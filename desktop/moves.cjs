const path = require("node:path").posix;
const { randomUUID, createHash } = require("node:crypto");
const { sourceText } = require("./notebook.mjs");
const { destination, remapForMoves } = require("./links.mjs");
const { isPdf } = require("./documentFormats.mjs");
const { selectedAncestor, selectionRoots } = require("./entries.mjs");
const { t } = require("./i18n.mjs");
const hash = (value) => createHash("sha256").update(value).digest("hex");
const under = (name, base) => name === base || name.startsWith(base + "/");
const stale = () =>
  new Error(
    t("Um arquivo mudou no disco. Atualize os arquivos e tente novamente."),
  );

function patched(doc, content, edits) {
  const book = doc.kind === "notebook" && JSON.parse(content);
  const board = doc.kind === "board" && JSON.parse(content);
  for (const { ref, replacement } of edits.sort(
    (a, b) => (b.ref.start || 0) - (a.ref.start || 0),
  )) {
    const splice = (s) =>
      s.slice(0, ref.start) + replacement + s.slice(ref.end);
    if (book) {
      const cell = book.cells[ref.cell];
      cell.source = splice(sourceText(cell.source));
    } else if (!board) content = splice(content);
    else if (ref.style === "file") board.nodes[ref.node].file = replacement;
    else board.nodes[ref.node].text = splice(board.nodes[ref.node].text);
  }
  if (book) return JSON.stringify(book, null, 1);
  return board ? JSON.stringify(board, null, 2) : content;
}

async function planMove(vault, from, to, pdfRevision) {
  await vault.resolve(from);
  if (under(to, from)) throw new Error(t("Destino inválido."));
  const index = vault.index;
  await index.sync(await vault.list());
  const entries = index.entries;
  if (entries.some((entry) => entry.name === to))
    throw new Error(t("Já existe um item com esse nome no destino."));
  return planChanges(vault, [{ from, to, pdfRevision }]);
}

async function planSelectionMove(vault, names, folder) {
  if (folder) await vault.resolve(folder);
  await vault.index.sync(await vault.list());
  const entries = new Map(vault.index.entries.map(entry => [entry.name, entry.kind]));
  const roots = selectionRoots(names);
  if (!roots.length || roots.some(name => !entries.has(name))) throw stale();
  if (folder && (entries.get(folder) !== "folder" || selectedAncestor(new Set(roots), folder)))
    throw new Error(t("Destino inválido."));
  const key = name => name.normalize("NFC").toLowerCase();
  const taken = new Set(Array.from(entries.keys(), key));
  const moves = [];
  for (const from of roots) {
    const to = path.join(folder, path.basename(from));
    if (from === to) continue;
    if (taken.has(key(to)))
      throw new Error(t("O nome “{0}” já está em uso.", path.basename(to)));
    taken.add(key(to));
    moves.push({ from, to });
  }
  if (!moves.length) return null;
  return planChanges(vault, moves);
}

async function planPdfRenames(vault, folder, proposals) {
  await vault.resolve(folder);
  await vault.index.sync(await vault.list());
  const key = name => name.normalize("NFC").toLowerCase();
  const entries = vault.index.entries.filter(entry => path.dirname(entry.name) === folder);
  const sources = new Set(entries.filter(entry => entry.kind === "pdf").map(entry => entry.name));
  // Reserve existing names even when their owner is moving. Each change can
  // then be applied and reverted without staging files or overwriting another.
  const taken = new Set(entries.map(entry => key(entry.name)));
  const moves = [], conflicts = [];
  for (const { from, to, pdfRevision } of proposals) {
    if (!sources.delete(from) || !isPdf(from) || !isPdf(to) || path.dirname(to) !== folder ||
        from === to || !/^[a-f0-9]{64}$/.test(pdfRevision)) throw stale();
    if (key(from) !== key(to) && taken.has(key(to))) {
      conflicts.push({ from, to });
      continue;
    }
    taken.add(key(to));
    moves.push({ from, to, pdfRevision });
  }
  if (!moves.length) return { moves: [], conflicts };
  const plan = await planChanges(vault, moves, true);
  return { ...plan, conflicts };
}

async function planChanges(vault, moves, batch = false) {
  const index = vault.index;
  const entries = index.entries;
  const move = remapForMoves(moves);
  const future = entries.map((e) => ({ ...e, name: move(e.name) }));
  const plan = {
    id: randomUUID(),
    moves,
    batch,
    edits: [],
    checks: [],
    ambiguous: 0,
  };
  for (const doc of index.files.values()) {
    if (move(doc.name) !== doc.name) plan.checks.push([doc.name, doc.revision]);
    if (!doc.refs.length || /\.canvas$/i.test(doc.name)) continue;
    const edits = [];
    for (const ref of doc.refs) {
      const { name, choices } = destination(
        ref.raw,
        doc.name,
        entries,
        ref.style,
      );
      if (!name) {
        if (choices?.some((n) => move(n) !== n)) plan.ambiguous++;
        continue;
      }
      const target = move(name),
        source = move(doc.name);
      if (destination(ref.raw, source, future, ref.style).name === target)
        continue;
      let replacement = target;
      if (ref.style === "wiki") {
        replacement = "/" + target;
        if (/\.md$/i.test(target) && !/\.md$/i.test(ref.raw))
          replacement = replacement.slice(0, -3);
        if (destination(replacement, source, future, "wiki").name !== target)
          replacement = "/" + target;
        if (/[\]#|]/.test(replacement))
          throw new Error(
            t("O nome não pode ser representado em um wikilink."),
          );
      } else if (ref.style === "markdown") {
        replacement = path
          .relative(path.dirname(source), target)
          .split("/")
          .map((part) =>
            encodeURIComponent(part)
              .replace(/\(/g, "%28")
              .replace(/\)/g, "%29"),
          )
          .join("/");
      }
      if (destination(replacement, source, future, ref.style).name !== target)
        throw stale();
      edits.push({ ref, replacement });
    }
    if (!edits.length) continue;
    const original = await vault.read(doc.name);
    if (original.revision !== doc.revision) throw stale();
    const after = patched(doc, original.content, edits);
    plan.edits.push({
      name: doc.name,
      next: move(doc.name),
      before: original.content,
      after,
      examples: edits.map((e) => [e.ref.raw, e.replacement]),
    });
  }
  vault.plannedMove = plan;
  return {
    id: plan.id,
    moves: moves.map(({ from, to }) => ({ from, to })),
    batch,
    ambiguous: plan.ambiguous,
    changes: plan.edits.map(({ name, examples }) => ({ name, examples })),
  };
}

async function commitMove(vault, id, update = true, undo = false) {
  const plan = undo ? vault.lastMove : vault.plannedMove;
  if (!plan || plan.id !== id) throw stale();
  const { moves, batch, checks } = plan;
  const move = remapForMoves(moves);
  const edits = update ? plan.edits : [];
  for (const [name, revision] of checks)
    if ((await vault.read(name)).revision !== revision) throw stale();
  for (const item of edits)
    if ((await vault.read(item.name)).revision !== hash(item.before))
      throw stale();
  const written = [], moved = [];
  try {
    for (const item of moves) {
      const { from, to, pdfRevision } = item;
      // A PDF can be replaced during extraction or while reviewing links.
      if (pdfRevision && (await vault.readPdfForMarkup(from, pdfRevision)).revision !== pdfRevision)
        throw stale();
      await vault.rename(from, to);
      moved.push(item);
    }
    for (const item of edits) {
      await vault.writeWithRevision(
        item.next,
        item.after,
        hash(item.before),
        true,
      );
      written.push(item);
    }
  } catch (error) {
    const failed = [];
    for (const item of written.reverse()) {
      try {
        await vault.writeWithRevision(
          item.next,
          item.before,
          hash(item.after),
          true,
        );
      } catch {
        failed.push(item.next);
      }
    }
    for (const { from, to } of moved.reverse()) {
      try {
        await vault.rename(to, from);
      } catch {
        failed.push(to);
      }
    }
    if (failed.length)
      throw new Error(
        t(
          "Não foi possível reverter todos os arquivos. Confira {0}",
          failed.join(", "),
        ),
      );
    throw error;
  }
  if (vault.history) {
    for (const [name] of checks) {
      await vault.history
        .move(name, move(name))
        .catch(() => {});
    }
  }
  vault.plannedMove = null;
  vault.lastMove = undo
    ? null
    : {
        moves: moves.map(({ from, to, pdfRevision }) => ({ from: to, to: from, pdfRevision })),
        batch,
        id,
        checks: checks.map(([name, revision]) => {
          const edited = edits.find((e) => e.name === name);
          return [
            move(name),
            edited ? hash(edited.after) : revision,
          ];
        }),
        edits: edits.map((e) => ({
          name: e.next,
          next: e.name,
          before: e.after,
          after: e.before,
        })),
      };
  return { moves: moves.map(({ from, to }) => ({ from, to })), batch, id, updated: edits.map((e) => e.next) };
}
module.exports = { planMove, planSelectionMove, planPdfRenames, commitMove };
