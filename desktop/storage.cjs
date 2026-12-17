const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash, randomUUID } = require("node:crypto");
const { execFile } = require("node:child_process");
const { isDeepStrictEqual, promisify } = require("node:util");
const { t } = require("./i18n.mjs");
const exec = promisify(execFile);

const changed = () => new Error(t("Os arquivos mudaram durante a cópia. Tente novamente."));
const unavailable = () => new Error(t("Ative o iCloud Drive nos Ajustes do Sistema e tente novamente."));

async function cloudDrive(home) {
  const drive = path.join(home, "Library/Mobile Documents/com~apple~CloudDocs");
  // An empty directory can remain after signing out. Never create the provider root.
  const script = `ObjC.import("Foundation");
    function run(args) {
      const fm = $.NSFileManager.defaultManager;
      return !fm.ubiquityIdentityToken.isNil() && fm.isUbiquitousItemAtURL($.NSURL.fileURLWithPath(args[0]));
    }`;
  const result = await exec("/usr/bin/osascript", ["-l", "JavaScript", "-e", script, drive],
    { timeout: 10000 }).catch(() => null);
  if (result?.stdout.trim() !== "true") throw unavailable();
  return drive;
}

async function inventory(root, copied = false) {
  const entries = [];
  async function walk(relative) {
    const full = path.join(root, relative);
    const stat = await fs.lstat(full, { bigint: true });
    if (stat.isSymbolicLink() || !(stat.isDirectory() || stat.isFile()))
      throw new Error(t("A pasta contém um link ou arquivo especial. Verifique {0}.", relative));
    const dir = stat.isDirectory();
    entries.push({ relative, dir, size: dir ? 0 : Number(stat.size),
      stamp: copied ? "" : [stat.dev, stat.ino, stat.ctimeNs, stat.mtimeNs].join(":") });
    if (dir) {
      for (const name of (await fs.readdir(full)).sort())
        await walk(path.join(relative, name));
    }
  }
  await walk("");
  return entries;
}

async function hash(file) {
  const handle = await fs.open(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const digest = createHash("sha256");
    for await (const chunk of handle.createReadStream({ autoClose: false, highWaterMark: 1024 * 1024 }))
      digest.update(chunk);
    return digest.digest("hex");
  } finally {
    await handle.close();
  }
}

async function existing(file) {
  return fs.lstat(file).catch(error => {
    if (error.code !== "ENOENT") throw error;
  });
}

// The original canonical path remains the profile identity across moves.
// Never silently switch to an old local copy if the selected drive disappears.
async function savedStorage(profile) {
  const file = path.join(profile, "vault.json");
  const raw = await fs.readFile(file, "utf8").catch(error => {
    if (error.code !== "ENOENT") throw error;
  });
  if (raw == null) return;
  const saved = JSON.parse(raw);
  if (saved.storage) {
    if (!(await existing(saved.root))?.isDirectory() || await fs.realpath(saved.root) !== saved.root)
      throw new Error(t("A pasta do Solaris está indisponível. Verifique o local no Finder e reabra o app.\n{0}", saved.root));
    return saved;
  }
  // Legacy vault.json contained only a path.
  if ((await fs.stat(saved.root).catch(error => {
    if (error.code !== "ENOENT") throw error;
  }))?.isDirectory()) return { root: await fs.realpath(saved.root) };
}

async function targetFolder(parent, cloud) {
  if (!(await existing(parent))?.isDirectory()) throw unavailable();
  const base = path.join(await fs.realpath(parent), cloud ? "Solaris" : "Meu caderno");
  let folder = base;
  for (let index = 2; await existing(folder); index++) folder = base + " (" + index + ")";
  return folder;
}

async function cloudQuota() {
  const quota = await exec("/usr/bin/brctl", ["quota"], { timeout: 5000 }).catch(() => null);
  const remaining = quota?.stdout.match(/(\d+) bytes of quota remaining in personal account/);
  return remaining ? Number(remaining[1]) : Infinity;
}

async function migrate({ profile, source, identity = source, drive, quota, snapshot, progress = () => {} }) {
  const storage = drive ? "icloud" : "local";
  const root = await targetFolder(drive || profile, !!drive);
  if (root.startsWith(source + path.sep) || (await fs.realpath(profile)).startsWith(source + path.sep))
    throw new Error(t("O destino não pode ficar dentro da pasta de origem."));
  const entries = await inventory(source);
  const total = entries.reduce((sum, entry) => sum + entry.size, 0);
  const space = await fs.statfs(profile);
  if (space.bavail * space.bsize < total) throw new Error(t("Espaço insuficiente no Mac."));
  if (drive && quota && await quota() < total) throw new Error(t("Espaço insuficiente no iCloud Drive."));

  // Verify privately before exposing any partial data to iCloud. Both standard
  // storage locations are on the Mac's data volume. EXDEV fails safely.
  const stage = await fs.mkdtemp(path.join(profile, ".storage-"));
  const tmp = path.join(profile, ".vault-" + randomUUID());
  let published = false;
  let done = 0;
  try {
    for (const { relative, dir, size } of entries.slice(1)) {
      const from = path.join(source, relative);
      const to = path.join(stage, relative);
      if (dir) {
        await fs.mkdir(to, { mode: 0o700 });
        continue;
      }
      const stat = await fs.lstat(from);
      if (!stat.isFile() || stat.size !== size) throw changed();
      await fs.copyFile(from, to, fs.constants.COPYFILE_EXCL);
      await fs.utimes(to, stat.atime, stat.mtime);
      const [input, output] = await Promise.all([hash(from), hash(to)]);
      if (input !== output) throw changed();
      done += size;
      progress(done, total);
    }
    const expected = entries.map(entry => ({ ...entry, stamp: "" }));
    if (!isDeepStrictEqual(await inventory(stage, true), expected)) throw changed();
    if (snapshot && drive) {
      const metadata = path.join(stage, ".solaris");
      await fs.mkdir(metadata, { recursive: true, mode: 0o700 });
      await fs.writeFile(path.join(metadata, "settings-" + randomUUID() + ".json"),
        JSON.stringify(snapshot), { flag: "wx", mode: 0o600, flush: true });
    }
    const config = { root, identity, storage };
    await fs.writeFile(tmp, JSON.stringify(config), { flag: "wx", mode: 0o600, flush: true });
    if (!isDeepStrictEqual(await inventory(source), entries) || await existing(root))
      throw changed();
    await fs.rename(stage, root);
    published = true;
    await fs.rename(tmp, path.join(profile, "vault.json"));
    return config;
  } finally {
    await fs.rm(tmp, { force: true }).catch(() => {});
    if (!published) await fs.rm(stage, { force: true, recursive: true }).catch(() => {});
  }
}

module.exports = { cloudDrive, cloudQuota, savedStorage, migrate };
