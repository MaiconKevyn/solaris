const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash, randomUUID } = require("node:crypto");

const revision = (text) => createHash("sha256").update(text).digest("hex");
const isNote = (name) => /\.(md|markdown)$/i.test(name);
const isDrawing = (name) => /\.excalidraw$/i.test(name);
const isEditable = (name) => isNote(name) || isDrawing(name);
const emptyDrawing = () =>
  JSON.stringify(
    {
      type: "excalidraw",
      version: 2,
      source: "Solaris",
      elements: [],
      appState: {},
      files: {},
    },
    null,
    2,
  );

function components(relative) {
  if (
    typeof relative !== "string" ||
    relative.includes("\0") ||
    relative.includes("\\") ||
    relative.split("/").some((part) => !part || part.startsWith("."))
  ) {
    throw new Error("Use um caminho relativo ao cofre, com nomes visíveis.");
  }
  return relative.split("/");
}

class Vault {
  constructor(root) {
    this.root = root;
    this.id = randomUUID();
    this.queue = Promise.resolve();
  }

  // Walk each existing component. A symlink inside a vault must never grant access outside it.
  async resolve(relative, newFile = false) {
    const parts = components(relative);
    let current = this.root;
    for (const part of newFile ? parts.slice(0, -1) : parts) {
      current = path.join(current, part);
      if ((await fs.lstat(current)).isSymbolicLink())
        throw new Error("Links simbólicos não são abertos pelo Solaris.");
    }
    return path.join(this.root, ...parts);
  }

  async list(folder = "") {
    const result = [];
    const entries = await fs.readdir(
      folder ? await this.resolve(folder) : this.root,
      { withFileTypes: true },
    );
    for (const entry of entries.sort(
      (a, b) =>
        Number(b.isDirectory()) - Number(a.isDirectory()) ||
        a.name.localeCompare(b.name, "pt-BR"),
    )) {
      if (entry.name.startsWith(".") || entry.isSymbolicLink()) continue;
      const name = path.posix.join(folder, entry.name);
      if (entry.isDirectory()) {
        result.push({ name, kind: "folder" }, ...(await this.list(name)));
      } else if (entry.isFile()) {
        result.push({
          name,
          kind: isNote(name)
            ? "note"
            : isDrawing(name)
              ? "drawing"
              : "attachment",
        });
      }
    }
    return result;
  }

  async read(name) {
    if (!isEditable(name)) return { name, content: null };
    const raw = await fs.readFile(await this.resolve(name));
    const content = new TextDecoder("utf-8", {
      fatal: true,
      ignoreBOM: true,
    }).decode(raw);
    return { name, content, revision: revision(raw) };
  }

  async create(name, kind) {
    if (kind === "folder") {
      await fs.mkdir(await this.resolve(name, true));
      return;
    }
    if (!(
      (kind === "note" && isNote(name)) ||
      (kind === "drawing" && isDrawing(name))
    ))
      throw new Error("Extensão inválida.");
    const body =
      kind === "drawing"
        ? emptyDrawing()
        : "# " + path.parse(name).name + "\n\n";
    await fs.writeFile(await this.resolve(name, true), body, { flag: "wx" });
  }

  save(name, content, base) {
    const write = this.queue.then(() => this.write(name, content, base));
    this.queue = write.catch(() => {});
    return write;
  }

  async write(name, content, base) {
    if (!isEditable(name) || typeof content !== "string")
      throw new Error("Arquivo inválido.");
    const target = await this.resolve(name, true);
    const staged = path.join(path.dirname(target), ".solaris-" + randomUUID());
    try {
      const stat = await fs.lstat(target).catch((error) => {
        if (error.code !== "ENOENT") throw error;
      });
      if (stat && !stat.isFile())
        throw new Error("O destino não é um arquivo regular.");
      await fs.writeFile(staged, content, {
        flag: "wx",
        mode: stat?.mode ?? 0o600,
      });
      const current = stat ? await fs.readFile(target) : null;
      if (!current || revision(current) !== base) {
        const { dir, name: stem, ext } = path.parse(name);
        const copy = path.join(
          dir,
          stem + " (conflito " + randomUUID().slice(0, 8) + ")" + ext,
        );
        await fs.link(staged, await this.resolve(copy, true));
        return { name: copy, revision: revision(content), conflict: true };
      }
      await fs.rename(staged, target);
      return { name, revision: revision(content) };
    } finally {
      await fs.rm(staged, { force: true });
    }
  }
}
module.exports = { Vault, emptyDrawing };
