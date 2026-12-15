const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash, randomUUID } = require("node:crypto");
const { t } = require("./i18n.mjs");

const digest = (input) => createHash("sha256").update(input).digest("hex");
const filePattern = /^(\d+)-([a-f0-9]{64})-([a-f0-9]{64})\.rev$/;
const eligible = (name) => /\.(md|markdown|sboard|ipynb|tex)$/i.test(name);
const defaults = { days: 30, mb: 100 };
const normalize = (opts) => ({
  days: Math.min(
    3650,
    Math.max(1, Math.trunc(Number(opts?.days) || defaults.days)),
  ),
  mb: Math.min(4096, Math.max(1, Math.trunc(Number(opts?.mb) || defaults.mb))),
});

// Deliberately kept outside the notebook and isolated by canonical path.
class History {
  constructor(base, root) {
    this.dir = path.join(base, "versions", digest(root));
    this.config = path.join(this.dir, "settings.json");
  }
  async init() {
    if (this.records) return;
    await fs.mkdir(this.dir, { recursive: true, mode: 0o700 });
    const settings = await fs.readFile(this.config, "utf8").catch((e) => {
      if (e.code !== "ENOENT") throw e;
    });
    this.options = normalize(settings && JSON.parse(settings));
    const records = [];
    for (const entry of await fs.readdir(this.dir, { withFileTypes: true })) {
      const match = filePattern.exec(entry.name);
      if (!entry.isFile() || !match) continue;
      const stat = await fs.lstat(path.join(this.dir, entry.name));
      records.push({
        id: entry.name,
        time: Number(match[1]),
        key: match[2],
        hash: match[3],
        bytes: stat.size,
      });
    }
    this.records = records.sort((a, b) => b.time - a.time);
    await this.prune();
  }
  async prune() {
    let bytes = 0;
    const cutoff = Date.now() - this.options.days * 86400000;
    const kept = [];
    let exhausted = false;
    for (const entry of this.records) {
      if (
        exhausted ||
        entry.time < cutoff ||
        bytes + entry.bytes > this.options.mb * 1048576
      ) {
        exhausted = true;
        await fs.rm(path.join(this.dir, entry.id), { force: true });
      } else {
        kept.push(entry);
        bytes += entry.bytes;
      }
    }
    this.records = kept;
    this.used = bytes;
  }
  async save(name, bytes) {
    if (!eligible(name)) return;
    await this.init();
    const key = digest(name),
      hash = digest(bytes);
    if (bytes.length > this.options.mb * 1048576) return false;
    if (this.records.find((r) => r.key === key)?.hash === hash) return;
    const time = Date.now(),
      id = time + "-" + key + "-" + hash + ".rev";
    const file = path.join(this.dir, id),
      tmp = file + "." + randomUUID();
    try {
      await fs.writeFile(tmp, bytes, { flag: "wx", mode: 0o600 });
      await fs.rename(tmp, file);
    } finally {
      await fs.rm(tmp, { force: true });
    }
    this.records.unshift({ id, time, key, hash, bytes: bytes.length });
    await this.prune();
  }
  async move(from, to) {
    if (!eligible(from) || !eligible(to)) return;
    await this.init();
    const key = digest(from);
    for (const r of this.records)
      if (r.key === key) {
        const next = digest(to),
          id = r.time + "-" + next + "-" + r.hash + ".rev";
        await fs.rename(path.join(this.dir, r.id), path.join(this.dir, id));
        r.key = next;
        r.id = id;
      }
  }
  async list(name, options) {
    if (!eligible(name)) throw new Error(t("Arquivo inválido."));
    await this.init();
    if (options) {
      const next = normalize(options);
      const file = this.config + "." + randomUUID();
      await fs.writeFile(file, JSON.stringify(next), {
        mode: 0o600,
        flag: "wx",
      });
      await fs.rename(file, this.config);
      this.options = next;
    }
    await this.prune();
    const key = digest(name);
    return {
      options: this.options,
      used: this.used,
      versions: this.records.filter((e) => e.key === key),
    };
  }
  async read(name, id) {
    await this.init();
    const record = this.records.find(
      (r) => r.id === id && r.key === digest(name),
    );
    if (!record) throw new Error(t("Versão indisponível."));
    const file = path.join(this.dir, record.id);
    if (!(await fs.lstat(file)).isFile())
      throw new Error(t("Arquivo inválido."));
    const data = await fs.readFile(file);
    if (digest(data) !== record.hash)
      throw new Error(t("A cópia local foi alterada."));
    return data.toString("utf8");
  }
}
module.exports = { History };
