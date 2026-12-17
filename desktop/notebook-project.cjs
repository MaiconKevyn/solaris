const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { sourceText } = require("./notebook.mjs");

const digest = (data) => createHash("sha256").update(JSON.stringify(data)).digest("hex");
const readState = async (file) => {
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) || {};
  } catch {
    return {};
  }
};
async function saveState(file, data) {
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  await fs.writeFile(file, JSON.stringify(data), { mode: 0o600 });
}
const stateFor = (base, file) => path.join(base, "jupyter-notebooks", digest(file) + ".json");

async function projectRoot(cwd, boundary) {
  for (let dir = cwd; ; dir = path.dirname(dir)) {
    const files = await fs.readdir(dir).catch(() => []);
    if (
      ["pyproject.toml", "requirements.txt", ".venv", ".git", ".conda"].some((n) =>
        files.includes(n),
      )
    )
      return dir;
    if (dir === boundary || dir === path.dirname(dir)) return null;
  }
}

// Record provenance outside the vault. Notebook metadata cannot choose a working directory.
async function rememberImport(base, file, source) {
  const cwd = path.dirname(await fs.realpath(source));
  const root = await projectRoot(cwd);
  await saveState(stateFor(base, file), root ? { cwd } : {});
}

async function children(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  return entries
    .filter((e) => e.isDirectory() && !e.name.startsWith("."))
    .slice(0, 100)
    .map((e) => path.join(dir, e.name));
}

// Older imports have no provenance. Limit lookup to conventional notebook folders
// and require a unique match on filename AND every code cell (outputs can differ).
async function findOriginal(home, file, cells) {
  if (!cells.some((code) => /\b(?:cwd|getcwd)\(\)/.test(code))) return null;
  const matches = [];
  for (const folder of ["PycharmProjects", "Projects"]) {
    const parents = await children(path.join(home, folder));
    const repos = [...parents, ...(await Promise.all(parents.map(children))).flat()];
    for (const root of repos) {
      const dir = path.join(root, "notebooks");
      if (!(await fs.lstat(dir).catch(() => null))?.isDirectory()) continue;
      for (const cwd of [dir, ...(await children(dir))]) {
        const source = path.join(cwd, path.basename(file));
        const stat = await fs.lstat(source).catch(() => null);
        if (!stat?.isFile() || stat.size > 32 * 1024 * 1024 || source === file) continue;
        const book = await readState(source);
        if (!Array.isArray(book.cells)) continue;
        const code = book.cells
          .filter((c) => c?.cell_type === "code")
          .map((c) => sourceText(c.source));
        if (digest(code) === digest(cells)) matches.push(cwd);
      }
    }
  }
  return matches.length === 1 ? matches[0] : null;
}

async function notebookProject(base, home, vault, file, cells, profileFile = file) {
  const state = stateFor(base, profileFile);
  const saved = await readState(state);
  const local = path.dirname(file);
  const root = await projectRoot(local, vault);
  if (!root) {
    const cwd = saved.cwd || (await findOriginal(home, file, cells));
    if (cwd && cwd !== local) {
      const project = await projectRoot(cwd);
      if (project && (await fs.stat(cwd).catch(() => null))?.isDirectory())
        return { cwd, root: project, state, trust: saved.trust };
    }
  }
  return { cwd: local, root: root || local, state, trust: saved.trust };
}

module.exports = { digest, rememberImport, notebookProject, saveState };
