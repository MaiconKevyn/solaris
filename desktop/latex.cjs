const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { createHash } = require("node:crypto");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { t } = require("./i18n.mjs");

const execute = promisify(execFile);

// Imported documents compile automatically. Keep even absolute TeX inputs
// outside the user's files and never grant the engine access to the vault.
const profile = `(version 1)
(allow default)
(deny file-read-data file-write* process-exec)
(allow process-exec (literal (param "BIN")))
(allow file-read-data (literal "/") (literal (param "BIN"))
  (subpath "/System") (subpath "/usr/lib") (subpath "/usr/share")
  (subpath "/Library/Fonts") (subpath "/dev") (subpath "/private/etc")
  (subpath "/private/var/db/timezone") (subpath "/opt/homebrew/Cellar")
  (subpath "/usr/local/Cellar"))
(allow file-read-data file-write* (subpath (param "WORK")) (subpath (param "CACHE")))`;

async function compiler() {
  for (const file of [
    process.resourcesPath && path.join(process.resourcesPath, "tectonic"),
    process.env.SOLARIS_TECTONIC,
    "/opt/homebrew/bin/tectonic",
    "/usr/local/bin/tectonic",
  ]) {
    if (file && path.isAbsolute(file) && await fs.access(file, fs.constants.X_OK).then(() => true, () => false))
      return fs.realpath(file);
  }
  throw new Error(t("Tectonic não encontrado. Instale com brew install tectonic."));
}

// Only stage the fixed sibling of an existing TeX document. Never resolve
// paths supplied by TeX or give the compiler access to the project folder.
async function readBibliography(vault, name) {
  if (typeof name !== "string" || await vault.regularFileKind(name) !== "latex")
    throw new Error(t("Arquivo inválido."));
  const sibling = path.join(path.dirname(name), "references.bib");
  let handle;
  try {
    const file = await vault.resolve(sibling);
    handle = await fs.open(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
  try {
    const stat = await handle.stat();
    if (!stat.isFile()) throw new Error(t("O destino não é um arquivo regular."));
    if (stat.size > 4 * 1024 * 1024) throw new Error(t("O arquivo references.bib deve ter até 4 MB."));
    return await handle.readFile();
  } finally {
    await handle.close();
  }
}

async function compileLatex(vault, name, source, knownBibRevision) {
  if (typeof source !== "string" || Buffer.byteLength(source) > 4 * 1024 * 1024)
    throw new Error(t("O código LaTeX deve ter até 4 MB."));
  const bib = await readBibliography(vault, name);
  const bibRevision = bib && createHash("sha256").update(bib).digest("hex");
  if (knownBibRevision === bibRevision) return { unchanged: true };
  const binary = await compiler();
  const cache = path.join(os.homedir(), "Library/Caches/TectonicProject.Tectonic");
  await fs.mkdir(cache, { recursive: true });
  // The first run fetches and builds the format. Subsequent runs use the cache.
  const ready = await fs.readdir(path.join(cache, "formats")).catch(() => []);
  const seconds = ready.length ? 60 : 300;
  const work = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), "solaris-tex-"));
  try {
    await fs.writeFile(path.join(work, "main.tex"), source);
    if (bib) await fs.writeFile(path.join(work, "references.bib"), bib);
    try {
      await execute("/usr/bin/sandbox-exec", [
        "-D", "BIN=" + binary, "-D", "WORK=" + work, "-D", "CACHE=" + cache,
        "-p", profile, binary, "--untrusted", "--color", "never", "main.tex",
      ], {
        cwd: work, timeout: seconds * 1000, killSignal: "SIGKILL", maxBuffer: 1024 * 1024,
        env: { HOME: os.homedir(), TMPDIR: work, TECTONIC_CACHE_DIR: cache, PATH: "/usr/bin:/bin" },
      });
    } catch (error) {
      if (error.killed) throw new Error(t("A compilação excedeu o limite de {0} segundos.", seconds));
      const log = error.stderr || error.stdout || "";
      const match = log.match(/error: main\.tex:(\d+): (.+)/);
      if (match) return { error: match[2], line: Number(match[1]) };
      return { error: log.match(/(?:error|caused by): (.+)/)?.[1] || t("Falha ao compilar LaTeX.") };
    }
    const pdf = path.join(work, "main.pdf");
    const stat = await fs.lstat(pdf).catch(() => null);
    if (!stat?.isFile()) return { error: t("A compilação não gerou páginas.") };
    if (stat.size > 40 * 1024 * 1024) throw new Error(t("O PDF gerado excede 40 MB."));
    return { bytes: new Uint8Array(await fs.readFile(pdf)), bibRevision };
  } finally {
    await fs.rm(work, { recursive: true, force: true });
  }
}

module.exports = { compileLatex };
