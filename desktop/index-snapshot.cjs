const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash, randomUUID } = require("node:crypto");
const { setImmediate: yieldTurn } = require("node:timers/promises");

const hash = value => createHash("sha256").update(value).digest("hex");
const LIMIT = 16 * 1024 * 1024;

// Disposable, bounded snapshot. Never persist raw notebook outputs, attachment
// bytes, lower-case duplicates or the contents of small personal vaults.
class IndexSnapshot {
  constructor(profile, root) {
    this.dir = path.join(profile, "search-v1");
    this.file = path.join(this.dir, hash(root) + ".idx");
  }

  async read() {
    try {
      const stat = await fs.lstat(this.file);
      if (!stat.isFile() || stat.size > LIMIT || (stat.mode & 0o077)) return;
      const bytes = await fs.readFile(this.file, "utf8");
      const payload = bytes.slice(65);
      if (hash(payload) !== bytes.slice(0, 64)) return;
      const records = new Map();
      for (const line of payload.split("\n")) {
        if (!line) continue;
        const item = JSON.parse(line);
        if (!item.stamp || typeof item.text !== "string" || !Array.isArray(item.refs) ||
            !/^[0-9a-f]{64}$/.test(item.revision)) return;
        records.set(item.name, item);
        if (records.size % 256 === 0) await yieldTurn();
      }
      return records;
    } catch {
      return undefined;
    }
  }

  async write(files) {
    const lines = [];
    let bytes = 65;
    for (const { name, kind, revision, stamp, text, refs } of files) {
      if (!stamp || text.length > 1024 * 1024) continue;
      const line = JSON.stringify({ name, kind, revision, stamp, text, refs }) + "\n";
      bytes += Buffer.byteLength(line);
      if (bytes > LIMIT) break;
      lines.push(line);
      if (lines.length % 256 === 0) await yieldTurn();
    }
    const payload = lines.join("");
    const tmp = this.file + "." + randomUUID();
    await fs.mkdir(this.dir, { recursive: true, mode: 0o700 });
    try {
      await fs.writeFile(tmp, hash(payload) + "\n" + payload, { mode: 0o600, flag: "wx" });
      await fs.rename(tmp, this.file);
    } finally {
      await fs.rm(tmp, { force: true });
    }
  }

  async clear() {
    await fs.rm(this.file, { force: true });
  }
}
module.exports = { IndexSnapshot };
