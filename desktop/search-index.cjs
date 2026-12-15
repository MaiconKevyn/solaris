const { watch } = require("node:fs");
const { setImmediate: pause } = require("node:timers/promises");
const { destination } = require("./links.mjs");
const { parseNotebook, sourceText } = require("./notebook.mjs");
const { references } = require("./markdown.mjs");
const { t } = require("./i18n.mjs");

const htmlText = (html) =>
  html
    .replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(
      /&(?:amp|nbsp|lt|gt|quot);/g,
      (s) =>
        ({
          "&amp;": "&",
          "&nbsp;": " ",
          "&lt;": "<",
          "&gt;": ">",
          "&quot;": '"',
        })[s],
    );
function documentFields(entry, content) {
  const refs = [];
  let text = content;
  if (entry.kind === "html") text = htmlText(content);
  if (entry.kind === "note") refs.push(...references(content));
  if (entry.kind === "notebook") {
    const book = parseNotebook(content);
    if (!book) throw new Error("Invalid notebook");
    text = book.cells.map((cell, index) => {
      const source = sourceText(cell.source);
      if (cell.cell_type === "markdown")
        for (const ref of references(source)) refs.push({ ...ref, cell: index });
      return source;
    }).join("\n");
  }
  if (entry.kind === "board") {
    const board = JSON.parse(content);
    const lines = [board.title];
    for (const [node, box] of (board.nodes || []).entries()) {
      lines.push(
        box.title,
        box.caption,
        box.label,
        box.file,
        box.url,
        box.videoUrl,
      );
      if (box.file) refs.push({ node, style: "file", raw: box.file });
      if (typeof box.text !== "string") continue;
      lines.push(box.type === "html" ? htmlText(box.text) : box.text);
      if (["markdown", "text"].includes(box.type)) {
        for (const ref of references(box.text)) refs.push({ ...ref, node });
      }
    }
    text = lines.filter(Boolean).join("\n");
  }
  return { text, lower: text.toLowerCase(), refs };
}

class SearchIndex {
  constructor(vault) {
    this.vault = vault;
    this.files = new Map();
    this.dirty = new Set();
    this.serial = Promise.resolve();
    this.version = 0;
    this.entries = [];
  }
  start(entries) {
    if (this.closed) return;
    if (!this.started) {
      this.started = true;
      try {
        this.watcher = watch(
          this.vault.root,
          { recursive: true, persistent: false },
          (_, name) => {
            if (name && name.split("/").some((part) => part.startsWith(".")))
              return;
            this.changed(name || "*");
          },
        );
        this.watcher.on("error", () => {
          this.unwatched = true;
        });
      } catch {
        this.unwatched = true;
      }
    }
    this.sync(entries).catch(() => this.dirty.add("*"));
  }
  changed(...names) {
    if (this.closed) return;
    for (const name of names) this.dirty.add(name);
    clearTimeout(this.timer);
    if (this.started)
      this.timer = setTimeout(
        () => this.sync().catch(() => this.dirty.add("*")),
        90,
      ).unref();
  }
  stop() {
    this.closed = true;
    this.version++;
    this.watcher?.close();
    clearTimeout(this.timer);
    this.files.clear();
  }
  sync(entries, verify = false) {
    const update = this.serial.then(async () => {
      if (this.closed) return;
      if (
        !entries &&
        !verify &&
        !this.dirty.size &&
        this.ready &&
        !this.unwatched
      )
        return;
      const dirty = this.dirty;
      this.dirty = new Set();
      const all = verify || this.unwatched || dirty.has("*");
      const list = entries || (await this.vault.list());
      const included = new Set();
      const jobs = [];
      for (const entry of list) {
        if (!["board", "note", "html", "notebook", "latex"].includes(entry.kind)) continue;
        included.add(entry.name);
        if (all || !this.files.has(entry.name) || dirty.has(entry.name))
          jobs.push(entry);
      }
      for (const name of this.files.keys())
        if (!included.has(name)) this.files.delete(name);
      let cursor = 0;
      const worker = async () => {
        while (!this.closed && cursor < jobs.length) {
          const entry = jobs[cursor++];
          try {
            const doc = await this.vault.read(entry.name);
            if (this.closed) return;
            if (this.files.get(entry.name)?.revision !== doc.revision)
              this.files.set(entry.name, {
                ...entry,
                revision: doc.revision,
                ...documentFields(entry, doc.content),
              });
          } catch {
            this.files.delete(entry.name);
          }
        }
      };
      await Promise.all(
        Array.from({ length: Math.min(jobs.length, 10) }, worker),
      );
      this.entries = list;
      if (this.ready && !this.closed && dirty.size) this.onChange?.([...dirty]);
      this.ready = true;
    });
    this.serial = update.catch(() => {
      this.dirty.add("*");
    });
    return update;
  }
  async search(query, limit = 60) {
    const id = ++this.version,
      needle = String(query).trim().toLowerCase();
    if (!needle) return [];
    await this.sync();
    const hits = [];
    let scanned = 0;
    for (const entry of this.entries) {
      if (++scanned % 512 === 0) await pause();
      if (id !== this.version || this.closed) return [];
      const doc = this.files.get(entry.name);
      if (!doc?.lower.includes(needle)) continue;
      const lines = doc.text.split(/\r?\n/);
      const i = lines.findIndex((line) => line.toLowerCase().includes(needle));
      if (i < 0) continue;
      const offset = Math.max(0, lines[i].toLowerCase().indexOf(needle) - 45);
      hits.push({
        ...entry,
        line: i + 1,
        snippet:
          (offset ? "…" : "") + lines[i].slice(offset, offset + 140).trim(),
      });
      if (hits.length >= limit) break;
    }
    return hits;
  }
  async backlinks(target) {
    await this.sync();
    const hits = [];
    for (const entry of this.entries) {
      const doc = this.files.get(entry.name);
      if (!doc?.refs.length || doc.name === target) continue;
      const match = doc.refs.find(
        (ref) =>
          destination(ref.raw, doc.name, this.entries, ref.style).name ===
          target,
      );
      if (!match) continue;
      hits.push({
        ...entry,
        snippet:
          doc.kind === "board"
            ? t("Referenciado em um box do quadro")
            : doc.text
                .slice(doc.text.lastIndexOf("\n", match.start) + 1)
                .split("\n", 1)[0]
                .trim()
                .slice(0, 120),
      });
    }
    return hits;
  }
}
module.exports = { SearchIndex, documentFields };
