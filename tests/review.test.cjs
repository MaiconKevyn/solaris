const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { Vault } = require("../desktop/vault.cjs");
const { History } = require("../desktop/history.cjs");
const { planMove, planSelectionMove, planPdfRenames, commitMove } = require("../desktop/moves.cjs");
const { references } = require("../desktop/markdown.mjs");
const { destination } = require("../desktop/links.mjs");
const { documentFields } = require("../desktop/search-index.cjs");

async function fixture(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "solaris-test-"));
  const v = new Vault(path.join(dir, "vault"));
  await fs.mkdir(v.root);
  v.history = new History(dir, v.root);
  t.after(async () => {
    v.index.stop();
    await v.index.serial;
    await fs.rm(dir, { recursive: true, force: true });
  });
  return v;
}
test("Indexar conteúdo legível, ignorar código HTML, mídia e metadados do quadro", () => {
  const html =
    "<style>privado</style><script>privado</script><p>linha visível</p>";
  assert.equal(
    documentFields({ kind: "html" }, html).text.trim(),
    "linha visível",
  );
  const board = documentFields(
    { kind: "board" },
    JSON.stringify({
      nodes: [
        { type: "html", text: html },
        { type: "markdown", text: "[[Teste]]", title: "Bloco", id: "privado" },
        { type: "excalidraw", scene: { files: { data: "privado" } } },
        { type: "file", file: "A.pdf" },
      ],
    }),
  );
  assert.doesNotMatch(board.text, /privado/);
  assert.match(board.text, /Bloco/);
  assert.deepEqual(
    board.refs.map((r) => r.raw),
    ["Teste", "A.pdf"],
  );
});
test("Índice e varredura direta concordam depois de gravar, mover, remover e abrir outro cofre", async (t) => {
  const v = await fixture(t);
  await v.create("Teste.md", "note");
  await v.create("Outra.md", "note");
  const sample = async (owner) => {
    const files = await owner.list();
    const direct = [];
    for (const f of files) {
      if (f.kind !== "note") continue;
      const text = await fs.readFile(path.join(owner.root, f.name), "utf8");
      if (text.toLowerCase().includes("éxito")) direct.push(f.name);
    }
    assert.deepEqual(
      (await owner.searchContent("éxito")).map((f) => f.name),
      direct,
    );
  };
  await sample(v);
  const read = v.read.bind(v);
  let reads = 0;
  v.read = async (name) => {
    reads++;
    return read(name);
  };
  await v.save(
    "Outra.md",
    "Éxito após editar",
    (await read("Outra.md")).revision,
  );
  await sample(v);
  assert.equal(reads, 1);
  await v.rename("Outra.md", "Nova.md");
  await sample(v);
  await v.remove("Nova.md");
  await sample(v);
  const other = await fixture(t);
  await other.create("Nova.md", "note");
  await sample(other);
  const [superseded, latest] = await Promise.all([
    v.searchContent("Teste"),
    v.searchContent("Teste"),
  ]);
  assert.equal(superseded.length, 0);
  assert.equal(latest.length, 1);
});
test("Resolver apelidos, códigos, Markdown com espaços e referências circulares", () => {
  const entries = ["A/Guia.md", "B/Guia.md", "B/Meu guia.md"].map((name) => ({
    name,
    kind: "note",
  }));
  const refs = references(
    "[[Guia#Título|texto]] [descrição](<B/Meu guia.md>)\n\n    [[código]]\n\n~~~\n[[exemplo]]\n~~~",
  );
  assert.deepEqual(
    refs.map((r) => r.raw),
    ["Guia", "B/Meu guia.md"],
  );
  assert.equal(
    destination("B/Meu%20guia.md", "Nota.md", entries).name,
    "B/Meu guia.md",
  );
  assert.deepEqual(destination("Guia", "Nota.md", entries, "wiki").choices, [
    "A/Guia.md",
    "B/Guia.md",
  ]);
  assert.equal(
    destination("/B/Guia", "Nota.md", entries, "wiki").name,
    "B/Guia.md",
  );
  assert.deepEqual(destination("../privado.md", "Nota.md", entries), {});
});
test("Uma falha no segundo arquivo reverte o primeiro e o destino sem sobrescrever conteúdo", async (t) => {
  const v = await fixture(t);
  for (const file of ["Pesquisa", "A", "B"])
    await v.create(file + ".md", "note");
  for (const file of ["A.md", "B.md"])
    await v.save(file, "[[Pesquisa]]", (await v.read(file)).revision);
  const plan = await planMove(v, "Pesquisa.md", "Teste.md");
  assert.equal(plan.changes.length, 2);
  const write = v.writeWithRevision.bind(v);
  let count = 0;
  v.writeWithRevision = async (...args) => {
    if (++count === 2) throw Error("falha injetada");
    return write(...args);
  };
  await assert.rejects(commitMove(v, plan.id), /falha injetada/);
  assert.equal((await v.read("Pesquisa.md")).content, "# Pesquisa\n\n");
  await assert.rejects(v.read("Teste.md"), { code: "ENOENT" });
  for (const f of ["A.md", "B.md"])
    assert.equal((await v.read(f)).content, "[[Pesquisa]]");
});
test("Mover seleção evita conflitos, ciclos e repetição de itens dentro da pasta selecionada", async t => {
  const v = await fixture(t);
  for (const name of ["A/Nota.md", "B/Nota.md", "C/Outro.md", "Livre.md", "A/Sub/Filho.md"])
    await v.createLinkedNote(name);
  await assert.rejects(planSelectionMove(v, ["Livre.md", "A/Nota.md"], "B"), /em uso/);
  await assert.rejects(planSelectionMove(v, ["A/Nota.md", "B/Nota.md"], "C"), /em uso/);
  await assert.rejects(planSelectionMove(v, ["A", "Livre.md"], "A/Sub"), /inválido/);
  assert.equal(await planSelectionMove(v, ["Livre.md"], ""), null);
  const plan = await planSelectionMove(v, ["A/Nota.md", "A", "Livre.md", "C/Outro.md"], "C");
  assert.deepEqual(plan.moves, [{ from: "A", to: "C/A" }, { from: "Livre.md", to: "C/Livre.md" }]);
  await commitMove(v, plan.id);
  assert.equal((await v.read("C/A/Sub/Filho.md")).content, "# Filho\n\n");
  assert.equal((await v.read("C/Livre.md")).content, "# Livre\n\n");
  await commitMove(v, plan.id, true, true);
  assert.equal((await v.read("A/Nota.md")).content, "# Nota\n\n");
  assert.equal((await v.read("Livre.md")).content, "# Livre\n\n");
});

test("Lote de PDFs protege nomes ocupados e restringe os destinos à pasta original", async t => {
  const v = await fixture(t);
  const proposals = [];
  for (const name of ["a", "b", "c", "d", "Original"]) {
    const from = "Livros/" + name + ".pdf";
    await v.writeExport(from, Buffer.from("%PDF-" + name));
    const { revision } = await v.readPdfForMarkup(from);
    proposals.push({ from, to: "Livros/" + name + " novo.pdf", pdfRevision: revision });
  }
  const [first, second, third, fourth] = proposals;
  for (const to of ["Outra/a.pdf", "Livros/Sub/a.pdf", "Livros/texto.md"]) {
    await assert.rejects(planPdfRenames(v, "Livros", [{ ...first, to }]));
  }
  first.to = "Livros/Ação.pdf";
  second.to = "Livros/AÇÃO.PDF".normalize("NFD");
  third.to = "Livros/Original.pdf";
  fourth.to = first.from;
  const plan = await planPdfRenames(v, "Livros", proposals);
  assert.deepEqual(plan.conflicts.map(item => item.from), [second.from, third.from, fourth.from]);
  assert.equal(plan.moves.length, 2);
  await commitMove(v, plan.id);
  await commitMove(v, plan.id, true, true);
  for (const { from, pdfRevision } of proposals)
    assert.equal((await v.readPdfForMarkup(from)).revision, pdfRevision);
});

test("Uma troca de PDF no disco ou falha ao gravar links reverte o lote e as anotações", async t => {
  const v = await fixture(t);
  const proposals = [];
  for (const name of ["A", "B"]) {
    const from = "Pasta/" + name + ".pdf";
    await v.writeExport(from, Buffer.from("%PDF-" + name));
    const { revision } = await v.readPdfForMarkup(from);
    proposals.push({ from, to: "Pasta/Artigo " + name + ".pdf", pdfRevision: revision });
  }
  const [first, second] = proposals;
  await v.saveAnnotations(first.from, { pages: { 1: [{ id: "anotacao" }] } });
  const note = "[[Pasta/A.pdf]] [[Pasta/B.pdf]]";
  await fs.writeFile(path.join(v.root, "Guia.md"), note);
  const plan = await planPdfRenames(v, "Pasta", proposals);
  assert.equal(plan.changes.length, 1);
  assert.equal(plan.changes[0].examples.length, 2);
  const checkRollback = async () => {
    assert.equal((await v.readPdfForMarkup(first.from)).revision, first.pdfRevision);
    assert.equal((await v.readAnnotations(first.from)).pages[1][0].id, "anotacao");
    assert.equal((await v.read("Guia.md")).content, note);
    for (const { to } of proposals) await assert.rejects(v.resolve(to), { code: "ENOENT" });
  };
  const file = path.join(v.root, second.from);
  await fs.writeFile(file, "%PDF-alterado");
  await assert.rejects(commitMove(v, plan.id), /mudou no disco/);
  await checkRollback();
  assert.equal(await fs.readFile(file, "utf8"), "%PDF-alterado");
  await fs.writeFile(file, "%PDF-B");
  v.writeWithRevision = async () => { throw Error("falha injetada"); };
  await assert.rejects(commitMove(v, plan.id), /falha injetada/);
  await checkRollback();
  assert.equal((await v.readPdfForMarkup(second.from)).revision, second.pdfRevision);
});

test("Histórico rejeita leitura cruzada, expira versões antigas e não substitui arquivos", async (t) => {
  const v = await fixture(t);
  await v.createLinkedNote("Notas/Um.md");
  await assert.rejects(v.createLinkedNote("Notas/Um.md"), { code: "EEXIST" });
  const doc = await v.read("Notas/Um.md");
  await v.save(doc.name, "# Dois", doc.revision);
  const { versions } = await v.history.list(doc.name);
  const id = versions[0].id;
  await assert.rejects(v.history.read("Outra.md", id), /indisponível/);
  assert.equal(await v.history.read(doc.name, id), doc.content);
  const expired = id.replace(/^\d+/, String(Date.now() - 40 * 86400000));
  await fs.rename(
    path.join(v.history.dir, id),
    path.join(v.history.dir, expired),
  );
  const fresh = new History(path.dirname(v.root), v.root);
  assert.equal((await fresh.list(doc.name)).versions.length, 0);
  assert.equal((await v.read(doc.name)).content, "# Dois");
});
test("Cache de bitmaps limita a soma de RGBA dos documentos e libera o mais antigo", async (t) => {
  const cache = await import("../src/pdfCache.js");
  global.document = {
    createElement: () => ({ getContext: () => ({ drawImage() {} }) }),
  };
  t.after(() => {
    cache.invalidatePdfCache();
    delete global.document;
  });
  cache.setCachedPdf("A", "x.pdf", { doc: {}, revision: "r", sourceBytes: 1 });
  const a = cache.getCachedPdf("A", "x.pdf", "r");
  cache.setCachedPdf("B", "y.pdf", { doc: {}, revision: "r", sourceBytes: 1 });
  const b = cache.getCachedPdf("B", "y.pdf", "r");
  const canvas = { width: 2048, height: 2048 };
  for (let i = 1; i <= 3; i++)
    cache.setCachedPageBitmap("A", "x.pdf", a.doc, i, 1, 1, canvas);
  const first = cache.getCachedPageBitmap("A", "x.pdf", a.doc, 1, 1, 1);
  const second = cache.getCachedPageBitmap("A", "x.pdf", a.doc, 2, 1, 1);
  cache.setCachedPageBitmap("B", "y.pdf", b.doc, 1, 1, 1, canvas);
  assert.equal(a.bitmaps.size + b.bitmaps.size, 3);
  assert.equal(cache.getCachedPageBitmap("A", "x.pdf", a.doc, 3, 1, 1), null);
  cache.invalidatePdfCache("A");
  assert.equal(first.width + second.width, 0);
});
