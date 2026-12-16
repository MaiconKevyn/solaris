const path = require("node:path");
const { watch } = require("node:fs");
const { setImmediate: pause } = require("node:timers/promises");
const { destination } = require("./links.mjs");
const { parseNotebook, sourceText } = require("./notebook.mjs");
const { IndexParser } = require("./index-parser.cjs");
const { insertFile } = require("./entries.mjs");
const { IndexSnapshot } = require("./index-snapshot.cjs");
const { getLanguage, t } = require("./i18n.mjs");
const references = (content) => content.includes("[") ? require("./markdown.mjs").references(content) : [];
const searchable = new Set(["board", "note", "html", "notebook", "latex"]);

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
  constructor(vault, profile) {
    this.vault = vault;
    this.files = new Map();
    this.dirty = new Set();
    this.serial = Promise.resolve();
    this.version = 0;
    this.entries = [];
    this.parser = new IndexParser(documentFields);
    // Never put an index in the vault it describes, even if the user opens
    // a parent of the application profile as a notebook.
    const relative = profile && path.relative(vault.root, profile);
    if (relative === ".." || relative?.startsWith(".." + path.sep))
      this.snapshot = new IndexSnapshot(profile, vault.root);
    this.persisted = Promise.resolve();
    this.reused = 0;
  }
  start(entries, verify = false) {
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
    // Give the first interactive frame priority. An explicit search, a move
    // or a backlink request consumes the pending list immediately.
    if (!this.ready && !verify) {
      this.initial = entries;
      if (!this.startTimer)
        this.startTimer = setTimeout(() => this.sync().catch(() => this.dirty.add("*")), 150).unref();
    } else {
      this.sync(entries, verify).catch(() => this.dirty.add("*"));
    }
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
    clearTimeout(this.startTimer);
    clearTimeout(this.writeTimer);
    this.parser.stop();
    this.files.clear();
  }
  persist() {
    const files = [...this.files.values()];
    this.persisted = this.persisted.then(() => this.snapshot.write(files)).catch(() => {});
    return this.persisted;
  }

  async reconcile(dirty) {
    // File events can be resolved individually. Folders, unknown parents,
    // symlinks and event storms require a canonical walk.
    if (!this.ready || dirty.size > 32 || dirty.has("*")) return this.vault.list();
    let entries = this.entries;
    for (const name of dirty) {
      const old = entries.find(e => e.name === name);
      if (old?.kind === "folder") return this.vault.list();
      let kind;
      try {
        kind = await this.vault.regularFileKind(name);
      } catch (error) {
        if (error.code !== "ENOENT") return this.vault.list();
        if (old) entries = entries.filter(e => e !== old);
        continue;
      }
      if (!kind) return this.vault.list();
      if (old?.kind === kind) continue;
      entries = insertFile(entries, { name, kind }, getLanguage());
      if (!entries) return this.vault.list();
    }
    return entries;
  }

  sync(entries, verify = false) {
    clearTimeout(this.startTimer);
    this.startTimer = null;
    entries ??= this.initial;
    this.initial = null;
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
      // Changes may have arrived after startup enumeration. Reconcile them
      // even if a caller supplied a snapshot taken before the event.
      const list = all ? (entries || await this.vault.list())
        : entries && !dirty.size ? entries
        : entries ? await this.vault.list()
        : await this.reconcile(dirty);
      const persist = this.snapshot && list.length >= 1000;
      const records = persist && !this.ready && !all && await this.snapshot.read();
      if (this.snapshot && (verify || (!persist && !this.ready) || (this.large && !persist))) {
        clearTimeout(this.writeTimer);
        await this.persisted;
        await this.snapshot.clear().catch(() => {});
      }
      this.large = !!persist;
      let changed = !records && !this.ready;
      const included = new Set();
      const jobs = [];
      for (const entry of list) {
        if (!searchable.has(entry.kind)) continue;
        included.add(entry.name);
        if (all || !this.files.has(entry.name) || dirty.has(entry.name))
          jobs.push(entry);
      }
      for (const name of this.files.keys())
        if (!included.has(name)) {
          this.files.delete(name);
          changed = true;
        }
      let cursor = 0;
      const worker = async () => {
        while (!this.closed && cursor < jobs.length) {
          const entry = jobs[cursor++];
          try {
            const stamp = persist ? await this.vault.fileStamp(entry.name) : undefined;
            const cached = records && records.get(entry.name);
            if (this.closed) return;
            if (cached && cached.kind === entry.kind && cached.stamp === stamp && !dirty.has(entry.name)) {
              this.files.set(entry.name, { ...cached, lower: cached.text.toLowerCase() });
              this.reused++;
              continue;
            }
            const doc = await this.vault.read(entry.name);
            if (this.closed) return;
            const previous = this.files.get(entry.name);
            if (!verify && previous?.revision === doc.revision && previous?.stamp === stamp) continue;
            changed = true;
            const fields = await this.parser.parse(entry, doc.content);
            if (this.closed) return;
            this.files.set(entry.name, { ...entry, stamp, revision: doc.revision, ...fields });
          } catch {
            changed = true;
            this.files.delete(entry.name);
          }
        }
      };
      await Promise.all(
        Array.from({ length: Math.min(jobs.length, 10) }, worker),
      );
      if (this.closed) return;
      this.entries = list;
      if (persist && (changed || (records && records.size !== this.files.size))) {
        clearTimeout(this.writeTimer);
        this.writeTimer = setTimeout(() => this.persist(), 1500).unref();
      }
      if (this.ready && !this.closed && dirty.size) this.onChange?.([...dirty]);
      this.ready = true;
    });
    this.serial = update.catch(() => {
      this.dirty.add("*");
    });
    return update;
  }
  async search(query, limit = 60, scope) {
    const id = ++this.version,
      needle = String(query).trim().toLowerCase();
    if (!needle) return [];
    await this.sync();
    const hits = [];
    const roots = scope && new Set(scope.names);
    let scanned = 0;
    for (const entry of this.entries) {
      if (++scanned % 512 === 0) await pause();
      if (id !== this.version || this.closed) return [];
      const doc = this.files.get(entry.name);
      if (!doc?.lower.includes(needle)) continue;
      if (roots && roots.has(entry.name.split("/", 1)[0]) === scope.exclude) continue;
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
