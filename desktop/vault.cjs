const { getLanguage, t } = require("./i18n.mjs");
const { canvasPreview } = require("./canvas.mjs");
const { newNotebook } = require("./notebook.mjs");
const { SearchIndex } = require("./search-index.cjs");
const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash, randomUUID } = require("node:crypto");

const revision = (text) => createHash("sha256").update(text).digest("hex");
const decode = (bytes) => new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
const { classify, isNote, isNotebook, isLatex, isDrawing, isBoard, isHtml, isPdf, isTextPreview } =
  require("./documentFormats.mjs");
const emptyLatex = () => String.raw`\documentclass[12pt,a4paper]{article}
\usepackage[margin=2.5cm]{geometry}
\usepackage{amsmath,amssymb}

\begin{document}

\section{${t("Introdução")}}
${t("Escreva seu texto aqui.")}

\[
  E = mc^2
\]

\end{document}
`;
const isEditable = (name) =>
  isNote(name) || isLatex(name) || isNotebook(name) || isDrawing(name) || isBoard(name) || isHtml(name);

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

const emptyBoard = (title = t("Quadro"), layout = "canvas") =>
  JSON.stringify(
    {
      version: 1,
      type: "solaris-board",
      title,
      layout: ["grid", "pages"].includes(layout) ? layout : "canvas",
      nodes: [],
      edges: [],
    },
    null,
    2,
  );

const emptyHtml = (title = t("Documento")) => `<!doctype html>
<html lang="${getLanguage()}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title.replace(/[<>&"]/g, "")}</title>
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif;
      max-width: 720px;
      margin: 40px auto;
      padding: 0 20px;
      line-height: 1.6;
      color: #292b26;
      background: #fdfcf9;
    }
    h1 { font-family: Georgia, serif; }
  </style>
</head>
<body>
  <h1>${title.replace(/[<>&"]/g, "")}</h1>
  <p>${t("Documento HTML local salvo no Solaris.")}</p>
</body>
</html>
`;

function components(relative) {
  if (
    typeof relative !== "string" ||
    relative.includes("\0") ||
    relative.includes("\\") ||
    relative.split("/").some((part) => !part || part.startsWith("."))
  ) {
    throw new Error(t("Use um caminho relativo à pasta do Solaris, com nomes visíveis."));
  }
  return relative.split("/");
}

function validateSnippetName(name) {
  if (
    typeof name !== "string" ||
    !/^[a-zA-Z0-9À-ÿ _-]{1,64}\.css$/.test(name.trim())
  ) {
    throw new Error(t("Informe um nome válido para o snippet (.css)."));
  }
  return name.trim();
}

class Vault {
  constructor(root, profile) {
    this.root = root;
    this.identity = root;
    this.id = randomUUID();
    this.queue = Promise.resolve();
    this.index = new SearchIndex(this, profile);
  }

  profilePath(file) {
    return path.join(this.identity, path.relative(this.root, file));
  }

  // Walk each existing component. A symlink inside a vault must never grant access outside it.
  async resolve(relative, newFile = false, metadata) {
    const parts = components(relative);
    let current = this.root;
    for (const part of newFile ? parts.slice(0, -1) : parts) {
      current = path.join(current, part);
      const stat = await fs.lstat(current, metadata ? { bigint: true } : undefined);
      if (stat.isSymbolicLink())
        throw new Error(t("Links simbólicos não são abertos pelo Solaris."));
      if (metadata) metadata.stat = stat;
    }
    return path.join(this.root, ...parts);
  }

  async ensureFolder(folder) {
    if (!folder) return this.root;
    const parts = components(folder);
    let current = this.root;
    for (const part of parts) {
      current = path.join(current, part);
      const stat = await fs.lstat(current).catch((e) => {
        if (e.code !== "ENOENT") throw e;
      });
      if (!stat) {
        await fs.mkdir(current);
      } else if (stat.isSymbolicLink()) {
        throw new Error(t("Links simbólicos não são abertos pelo Solaris."));
      } else if (!stat.isDirectory()) {
        throw new Error(t("Um arquivo já existe com o nome dessa pasta."));
      }
    }
    return current;
  }

  // Finder documents can contain HTML without a filename extension. Only read
  // a short prefix when the name itself doesn't tell us what the file is.
  async fileKind(name) {
    const kind = classify(name);
    if (kind !== "attachment" || path.extname(name)) return kind;
    const handle = await fs.open(await this.resolve(name), "r");
    try {
      const prefix = Buffer.alloc(4096);
      const { bytesRead } = await handle.read(prefix, 0, prefix.length, 0);
      const html = /^\s*(?:<!--[\s\S]*?-->\s*)*(?:<!doctype\s+html\b|<(?:html|head|body)(?:\s|>))/i;
      return html.test(prefix.toString("utf8", 0, bytesRead)) ? "html" : kind;
    } finally {
      await handle.close();
    }
  }

  async fileStamp(name) {
    const metadata = {};
    await this.resolve(name, false, metadata);
    const { stat } = metadata;
    if (!stat.isFile()) throw new Error(t("O destino não é um arquivo regular."));
    return [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(":");
  }

  async regularFileKind(name) {
    const stat = await fs.lstat(await this.resolve(name));
    return stat.isFile() ? this.fileKind(name) : null;
  }

  async list(folder = "") {
    const entries = await fs.readdir(
      folder ? await this.resolve(folder) : this.root,
      { withFileTypes: true },
    );
    const sorted = entries
      .filter((entry) => !entry.name.startsWith(".") && !entry.isSymbolicLink())
      .sort(
        (a, b) =>
          Number(b.isDirectory()) - Number(a.isDirectory()) ||
          a.name.localeCompare(b.name, getLanguage()),
      );
    const result = [];
    for (const entry of sorted) {
      const name = path.posix.join(folder, entry.name);
      if (entry.isDirectory()) {
        result.push({ name, kind: "folder" });
        for (const child of await this.list(name)) result.push(child);
      } else if (entry.isFile()) {
        const kind = await this.fileKind(name).catch(() => classify(name));
        result.push({ name, kind });
      }
    }
    return result;
  }

  // Validate a cache hit against the current file, even when the watcher
  // has not delivered an external write or rename yet.
  async previewText(name) {
    if (typeof name !== "string" || !isTextPreview(name)) throw new Error(t("Prévia indisponível"));
    const file = await this.resolve(name);
    if (!(await fs.lstat(file)).isFile()) throw new Error(t("Prévia indisponível"));
    const handle = await fs.open(file, "r");
    try {
      const limit = 256 * 1024;
      const buffer = Buffer.alloc(limit + 1);
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
      const truncated = bytesRead > limit;
      const text = new TextDecoder("utf-8", { fatal:true }).decode(
        buffer.subarray(0,Math.min(limit,bytesRead)), { stream:truncated });
      return { text, truncated };
    } finally { await handle.close(); }
  }

  async openDocument(name, knownRevision) {
    const file = await this.resolve(name);
    const kind = await this.fileKind(name);
    if (!isEditable(name) && kind !== "html") {
      const stat = await fs.lstat(file, { bigint: true });
      if (!stat.isFile()) throw new Error(t("O destino não é um arquivo regular."));
      return { name, kind, content: null, stamp: [stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(":") };
    }
    const raw = await fs.readFile(file);
    const hash = revision(raw);
    if (hash === knownRevision) return { name, kind, revision: hash, unchanged: true };
    return { name, kind, revision: hash, content: decode(raw) };
  }

  async read(name) {
    if (!isEditable(name) && await this.fileKind(name) !== "html") return { name, content: null };
    const raw = await fs.readFile(await this.resolve(name));
    return { name, content: decode(raw), revision: revision(raw) };
  }

  async importFiles(folder, sources, onNotebook, copied) {
    const errors = [];
    for (const source of sources) {
      const base = path.basename(source);
      const name = folder ? folder + "/" + base : base;
      try {
        if (!source) throw new Error(t("Arquivo sem origem no disco."));
        const target = await this.resolve(name, true);
        const stat = await fs.stat(source);
        if (stat.isFile()) {
          await fs.copyFile(source, target, fs.constants.COPYFILE_EXCL);
          if (isNotebook(name) && onNotebook)
            await onNotebook(target, source).catch(() => {});
        } else if (stat.isDirectory()) {
          await this.copyFolder(source, target);
        } else {
          throw new Error(t("Selecione um arquivo ou uma pasta."));
        }
        copied?.push(name);
      } catch (error) {
        errors.push(error.code === "EEXIST" ? name + t(" já existe") : (base || t("Arquivo")) + " — " + error.message);
      }
    }
    return errors;
  }

  async savePastedImage(folder, bytes, { extension = ".png", suggestedName = "" } = {}) {
    const allowedExt = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".avif", ".svg"]);
    const ext = String(extension || "").toLowerCase();
    if (!allowedExt.has(ext)) throw new Error(t("Formato de imagem não suportado."));
    const buf = Buffer.isBuffer(bytes)
      ? bytes
      : bytes instanceof Uint8Array
        ? Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
        : null;
    if (!buf || buf.byteLength === 0) throw new Error(t("Imagem inválida ou vazia."));
    if (buf.byteLength > 24 * 1024 * 1024) {
      throw new Error(t("Imagem grande demais para salvar (> 24 MB)."));
    }
    const cleanFolder = typeof folder === "string" ? folder.trim().replace(/^\/+|\/+$/g, "") : "";
    const rawBase = path.basename(String(suggestedName || ""));
    const parsedStem = path.parse(rawBase).name
      .replace(/[\\/:*?"<>|\x00-\x1f]/g, " ")
      .replace(/^\.+/, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 64);
    const generic = /^(?:image|pasted image|clipboard|imagem)$/i.test(parsedStem);
    const baseStem = parsedStem && !generic ? parsedStem : t("Imagem colada");

    for (let index = 1; ; index++) {
      const stem = index === 1 ? baseStem : `${baseStem} ${index}`;
      const name = cleanFolder ? `${cleanFolder}/${stem}${ext}` : `${stem}${ext}`;
      try {
        await fs.writeFile(await this.resolve(name, true), buf, { flag: "wx" });
        return name;
      } catch (error) {
        if (error.code !== "EEXIST") throw error;
      }
    }
  }

  async saveDroppedHtml(folder, content, suggestedName = "") {
    if (typeof content !== "string") throw new Error(t("Conteúdo HTML inválido."));
    const buf = Buffer.from(content, "utf8");
    if (buf.byteLength > 16 * 1024 * 1024) {
      throw new Error(t("Conteúdo HTML grande demais (> 16 MB)."));
    }
    const cleanFolder = typeof folder === "string" ? folder.trim().replace(/^\/+|\/+$/g, "") : "";
    const rawBase = path.basename(String(suggestedName || ""));
    const rawExt = path.extname(rawBase).toLowerCase();
    const ext = rawExt === ".htm" ? ".htm" : ".html";
    const parsedStem = path.parse(rawBase).name
      .replace(/[\\/:*?"<>|\x00-\x1f]/g, " ")
      .replace(/^\.+/, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 64);
    const baseStem = parsedStem || t("Documento HTML");

    for (let index = 1; ; index++) {
      const stem = index === 1 ? baseStem : `${baseStem} ${index}`;
      const name = cleanFolder ? `${cleanFolder}/${stem}${ext}` : `${stem}${ext}`;
      try {
        await fs.writeFile(await this.resolve(name, true), buf, { flag: "wx" });
        return name;
      } catch (error) {
        if (error.code !== "EEXIST") throw error;
      }
    }
  }

  async copyFolder(source, target) {
    const from = await fs.realpath(source);
    const parent = await fs.realpath(path.dirname(target));
    const relative = path.relative(from, parent);
    if (!relative || (!path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(".." + path.sep))) {
      throw new Error(t("Escolha um destino fora da pasta de origem."));
    }
    // Reserve the top-level name exclusively. Never merge into an existing tree.
    await fs.mkdir(target);
    try {
      for (const child of await fs.readdir(from)) {
        await fs.cp(path.join(from, child), path.join(target, child), {
          recursive: true, force: false, errorOnExist: true, verbatimSymlinks: true,
        });
      }
    } catch (error) {
      await fs.rm(target, { recursive: true, force: true });
      throw error;
    }
  }

  async createUntitled(folder, kind, layout) {
    return (await this.createDocument(folder, kind, layout)).name;
  }

  async createDocument(folder, kind, layout) {
    const extensions = { note: ".md", notebook: ".ipynb", latex: ".tex", drawing: ".excalidraw", board: ".sboard", html: ".html" };
    if (!Object.hasOwn(extensions, kind)) throw new Error(t("Tipo de arquivo inválido."));
    for (let index = 1; ; index++) {
      const stem = kind === "notebook" && layout === "example"
        ? t("Energia solar") + (index === 1 ? "" : " " + index)
        : index === 1 ? t("Sem título") : t("Sem título {0}", index);
      const base = stem + extensions[kind];
      const name = folder ? folder + "/" + base : base;
      try {
        const content = await this.create(name, kind, { blankNote: true, layout });
        return { name, kind, content, revision: revision(content) };
      } catch (error) {
        if (error.code !== "EEXIST") throw error;
      }
    }
  }

  async create(name, kind, { blankNote = false, layout } = {}) {
    if (kind === "folder") {
      await fs.mkdir(await this.resolve(name, true));
      return;
    }
    const valid =
      (kind === "note" && isNote(name)) ||
      (kind === "notebook" && isNotebook(name)) ||
      (kind === "latex" && isLatex(name)) ||
      (kind === "drawing" && isDrawing(name)) ||
      (kind === "board" && /\.sboard$/i.test(name)) ||
      (kind === "html" && isHtml(name));
    if (!valid) throw new Error(t("Extensão inválida."));
    const stem = path.parse(name).name;
    if (kind === "notebook") {
      const content = layout === "example"
        ? await fs.readFile(path.join(__dirname, "Energia solar.ipynb"), "utf8")
        : JSON.stringify(newNotebook(), null, 1);
      await fs.writeFile(await this.resolve(name, true), content, { flag: "wx" });
      this.index.changed(name);
      return content;
    }
    const body = kind === "latex" ? emptyLatex() :
      kind === "drawing"
        ? emptyDrawing()
        : kind === "board"
          ? emptyBoard(stem, layout)
          : kind === "html"
            ? emptyHtml(stem)
            : blankNote ? "" : "# " + stem + "\n\n";
    await fs.writeFile(await this.resolve(name, true), body, { flag: "wx" });
    this.index.changed(name);
    return body;
  }

  async createLinkedNote(name) {
    if (!isNote(name)) throw new Error(t("Arquivo inválido."));
    const dir = path.posix.dirname(name);
    if (dir !== ".") await this.ensureFolder(dir);
    const content = await this.create(name, "note");
    return { name, content, revision: revision(content) };
  }

  async rename(oldName, newName) {
    const src = await this.resolve(oldName);
    const dir = path.posix.dirname(newName);
    if (dir && dir !== ".") await this.ensureFolder(dir);
    const dest = await this.resolve(newName, true);
    if (src === dest) return { name: newName };
    const exists = await fs.lstat(dest).catch((e) => {
      if (e.code !== "ENOENT") throw e;
    });
    if (exists) {
      // On case-insensitive volumes the new spelling can resolve to the source.
      const oldStat = await fs.lstat(src);
      const sameFile = oldStat.dev === exists.dev && oldStat.ino === exists.ino;
      const spellingChange = sameFile && path.dirname(src) === path.dirname(dest) &&
        !(await fs.readdir(path.dirname(dest))).some(
          (name) => name.normalize() === path.basename(dest).normalize(),
        );
      if (!spellingChange) throw new Error(t("Já existe um item com esse nome no destino."));
    }
    await fs.rename(src, dest);
    this.index.changed(oldName, newName);
    if (isPdf(oldName) && isPdf(newName)) {
      const oldSidecar = await this.annotationPath(oldName, false);
      if (oldSidecar) {
        const hasSidecar = await fs.lstat(oldSidecar).catch(() => null);
        if (hasSidecar && hasSidecar.isFile()) {
          const newSidecar = await this.annotationPath(newName, true);
          await fs.rename(oldSidecar, newSidecar).catch(() => {});
        }
      }
    }
    return { name: newName };
  }

  async remove(name) {
    const target = await this.resolve(name);
    await fs.rm(target, { recursive: true });
    this.index.changed(name);
  }

  async createCopy(name, content) {
    const { dir, name: stem, ext } = path.posix.parse(name);
    if (!isLatex(name) && !isNotebook(name) && !isNote(name) && !/\.sboard$/i.test(name)) throw new Error(t("Arquivo inválido."));
    for (let i = 1; ; i++) {
      const candidate = path.posix.join(dir, stem + (i === 1 ? "" : " " + i) + ext);
      try {
        await fs.writeFile(await this.resolve(candidate, true), content, { flag: "wx", mode: 0o600 });
        this.index.changed(candidate);
        return { name: candidate };
      } catch (error) {
        if (error.code !== "EEXIST") throw error;
      }
    }
  }

  async convertCanvas(name, base) {
    if (!/\.canvas$/i.test(name)) throw new Error(t("Arquivo Canvas inválido."));
    const doc = await this.read(name);
    if (doc.revision !== base) throw new Error(t("Arquivo alterado. Atualize os arquivos."));
    const { board, warnings } = canvasPreview(doc.content);
    const copied = await this.createCopy(name.replace(/\.canvas$/i, ".sboard"), JSON.stringify(board, null, 2));
    return { ...copied, warnings };
  }

  async duplicate(name) {
    const src = await this.resolve(name);
    const stat = await fs.lstat(src);
    if (!stat.isFile())
      throw new Error(t("Apenas arquivos podem ser duplicados."));
    const parsed = path.posix.parse(name);
    let n = 1;
    let copyName;
    while (true) {
      const suffix = n === 1 ? t(" (cópia)") : t(" (cópia {0})", n);
      const candidate = parsed.dir
        ? `${parsed.dir}/${parsed.name}${suffix}${parsed.ext}`
        : `${parsed.name}${suffix}${parsed.ext}`;
      const dest = await this.resolve(candidate, true);
      const exists = await fs.lstat(dest).catch((e) => {
        if (e.code !== "ENOENT") throw e;
      });
      if (!exists) {
        copyName = candidate;
        await fs.copyFile(src, dest, fs.constants.COPYFILE_EXCL);
        this.index.changed(copyName);
        break;
      }
      n++;
    }
    return { name: copyName };
  }

  searchContent(query, limit, scope) {
    return this.index.search(query, limit, scope);
  }

  backlinks(targetName) {
    return this.index.backlinks(targetName);
  }

  async writeExport(name, data, overwrite = false) {
    if (!isPdf(name) && !isHtml(name))
      throw new Error(t("A exportação suporta apenas arquivos .pdf ou .html."));
    const dir = path.posix.dirname(name);
    if (dir && dir !== ".") await this.ensureFolder(dir);
    let finalName = name;
    let target = await this.resolve(finalName, true);
    if (!overwrite) {
      const exists = await fs.lstat(target).catch((e) => {
        if (e.code !== "ENOENT") throw e;
      });
      if (exists) {
        const parsed = path.posix.parse(name);
        let n = 2;
        while (true) {
          const candidate = parsed.dir
            ? `${parsed.dir}/${parsed.name} (${n})${parsed.ext}`
            : `${parsed.name} (${n})${parsed.ext}`;
          const candTarget = await this.resolve(candidate, true);
          const taken = await fs.lstat(candTarget).catch((e) => {
            if (e.code !== "ENOENT") throw e;
          });
          if (!taken) {
            finalName = candidate;
            target = candTarget;
            break;
          }
          n++;
        }
      }
    }
    const staged = path.join(path.dirname(target), ".solaris-" + randomUUID());
    try {
      await fs.writeFile(staged, data, { flag: "wx", mode: 0o600 });
      await fs.rename(staged, target);
      return { name: finalName };
    } finally {
      await fs.rm(staged, { force: true });
    }
  }

  async snippetsDir(create = false) {
    const dotSolaris = path.join(this.root, ".solaris");
    const snippets = path.join(dotSolaris, "snippets");
    for (const dir of [dotSolaris, snippets]) {
      const stat = await fs.lstat(dir).catch((e) => {
        if (e.code !== "ENOENT") throw e;
      });
      if (stat && stat.isSymbolicLink())
        throw new Error(t("Links simbólicos não são abertos pelo Solaris."));
      if (!stat) {
        if (!create) return null;
        await fs.mkdir(dir);
      }
    }
    return snippets;
  }

  async listSnippets() {
    const dir = await this.snippetsDir(false);
    if (!dir) return [];
    const entries = await fs.readdir(dir, { withFileTypes: true });
    const list = [];
    for (const entry of entries.sort((a, b) =>
      a.name.localeCompare(b.name, getLanguage()),
    )) {
      if (
        !entry.isFile() ||
        entry.isSymbolicLink() ||
        !entry.name.endsWith(".css") ||
        entry.name.startsWith(".")
      )
        continue;
      const css = await fs.readFile(path.join(dir, entry.name), "utf8");
      list.push({ name: entry.name, css });
    }
    return list;
  }

  async saveSnippet(name, css) {
    const safe = validateSnippetName(name);
    if (typeof css !== "string") throw new Error(t("CSS inválido."));
    const dir = await this.snippetsDir(true);
    const target = path.join(dir, safe);
    const stat = await fs.lstat(target).catch((e) => {
      if (e.code !== "ENOENT") throw e;
    });
    if (stat && stat.isSymbolicLink())
      throw new Error(t("Links simbólicos não são abertos pelo Solaris."));
    const staged = path.join(dir, ".solaris-" + randomUUID());
    try {
      await fs.writeFile(staged, css, { flag: "wx", mode: 0o600 });
      await fs.rename(staged, target);
      return { name: safe, css };
    } finally {
      await fs.rm(staged, { force: true });
    }
  }

  async deleteSnippet(name) {
    const safe = validateSnippetName(name);
    const dir = await this.snippetsDir(false);
    if (!dir) return;
    const target = path.join(dir, safe);
    const stat = await fs.lstat(target).catch((e) => {
      if (e.code !== "ENOENT") throw e;
    });
    if (stat && stat.isSymbolicLink())
      throw new Error(t("Links simbólicos não são abertos pelo Solaris."));
    if (stat) await fs.unlink(target);
  }

  async annotationPath(pdfName, create = false) {
    components(pdfName);
    const dotSolaris = path.join(this.root, ".solaris");
    const annDir = path.join(dotSolaris, "annotations");
    for (const dir of [dotSolaris, annDir]) {
      const stat = await fs.lstat(dir).catch((e) => {
        if (e.code !== "ENOENT") throw e;
      });
      if (stat && stat.isSymbolicLink())
        throw new Error(t("Links simbólicos não são abertos pelo Solaris."));
      if (!stat) {
        if (!create) return null;
        await fs.mkdir(dir);
      }
    }
    const key = createHash("sha256").update(pdfName).digest("hex") + ".json";
    return path.join(annDir, key);
  }

  async readAnnotations(pdfName) {
    await this.resolve(pdfName);
    const file = await this.annotationPath(pdfName, false);
    if (!file) return { version: 1, file: pdfName, pages: {} };
    try {
      const parsed = JSON.parse(await fs.readFile(file, "utf8"));
      return {
        version: 1,
        file: pdfName,
        pages: parsed && typeof parsed.pages === "object" ? parsed.pages : {},
      };
    } catch (e) {
      if (e.code === "ENOENT") return { version: 1, file: pdfName, pages: {} };
      throw e;
    }
  }

  async saveAnnotations(pdfName, data) {
    await this.resolve(pdfName);
    const target = await this.annotationPath(pdfName, true);
    const payload = JSON.stringify(
      {
        version: 1,
        file: pdfName,
        updatedAt: new Date().toISOString(),
        pages: data && typeof data.pages === "object" ? data.pages : {},
      },
      null,
      2,
    );
    const staged = path.join(path.dirname(target), ".solaris-" + randomUUID());
    try {
      await fs.writeFile(staged, payload, { flag: "wx", mode: 0o600 });
      await fs.rename(staged, target);
      return { ok: true };
    } finally {
      await fs.rm(staged, { force: true });
    }
  }

  async readPdfForMarkup(name, knownRevision) {
    if (!isPdf(name)) throw new Error(t("Arquivo PDF inválido."));
    const file = await this.resolve(name);
    const stat = await fs.stat(file);
    if (!stat.isFile()) throw new Error(t("Arquivo PDF inválido."));
    if (stat.size > 80 * 1024 * 1024)
      throw new Error(t("PDF grande demais para abrir no editor (> 80 MB)."));
    const bytes = await fs.readFile(file);
    const hash = revision(bytes);
    return hash === knownRevision ? { revision: hash } : { bytes: new Uint8Array(bytes), revision: hash };
  }

  savePdfOriginal(name, bytes, base) {
    if (!isPdf(name) || !(bytes instanceof Uint8Array) ||
        !/^[a-f0-9]{64}$/.test(base) || Buffer.from(bytes.subarray(0, 5)).toString() !== "%PDF-") {
      throw new Error(t("Arquivo PDF inválido."));
    }
    if (bytes.byteLength > 80 * 1024 * 1024)
      throw new Error(t("PDF grande demais para abrir no editor (> 80 MB)."));
    const write = this.queue.then(() => this.writeWithRevision(name, bytes, base));
    this.queue = write.catch(() => {});
    return write;
  }

  save(name, content, base) {
    const write = this.queue.then(() => this.write(name, content, base));
    this.queue = write.catch(() => {});
    return write;
  }

  async write(name, content, base) {
    if (typeof content !== "string" || (!isEditable(name) && await this.fileKind(name) !== "html"))
      throw new Error(t("Arquivo inválido."));
    return this.writeWithRevision(name, content, base);
  }

  async writeWithRevision(name, content, base, strict = false) {
    if (/\.canvas$/i.test(name)) throw new Error(t("Canvas somente leitura"));
    const target = await this.resolve(name, true);
    const staged = path.join(path.dirname(target), ".solaris-" + randomUUID());
    try {
      const stat = await fs.lstat(target).catch((error) => {
        if (error.code !== "ENOENT") throw error;
      });
      if (stat && !stat.isFile())
        throw new Error(t("O destino não é um arquivo regular."));
      await fs.writeFile(staged, content, {
        flag: "wx",
        mode: stat?.mode ?? 0o600,
      });
      const current = stat ? await fs.readFile(await this.resolve(name)).catch((error) => {
        if (error.code !== "ENOENT") throw error;
        return null;
      }) : null;
      if (!current || revision(current) !== base) {
        if (strict) throw new Error(t("Arquivo alterado. Atualize os arquivos."));
        const { dir, name: stem, ext } = path.parse(name);
        const copy = path.join(
          dir,
          stem + t(" (conflito {0})", randomUUID().slice(0, 8)) + ext,
        );
        await fs.link(staged, await this.resolve(copy, true));
        return { name: copy, revision: revision(content), conflict: true };
      }
      const archived = await this.history?.save(name,current);
      if (this.history && (isNote(name) || isLatex(name) || isNotebook(name) || isBoard(name))) {
        const latest = await fs.readFile(await this.resolve(name));
        if (revision(latest) !== base) throw new Error(t("Arquivo alterado. Atualize os arquivos."));
      }
      await fs.rename(staged, target);
      this.index.changed(name);
      if (archived === false) return { name, revision:revision(content), historyFull:true };
      return { name, revision: revision(content) };
    } finally {
      await fs.rm(staged, { force: true });
    }
  }
}

module.exports = { Vault, emptyDrawing, emptyBoard, emptyHtml };
