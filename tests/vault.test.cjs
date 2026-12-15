const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { Vault } = require("../desktop/vault.cjs");

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "solaris-vault-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return new Vault(root);
}
test("listas aninhadas, desenhos e criação exclusiva", async (t) => {
  const v = await fixture(t);
  await v.create("Notas", "folder");
  await v.create("Notas/A.md", "note");
  await v.create("Mapa.excalidraw", "drawing");
  assert.equal(
    JSON.parse((await v.read("Mapa.excalidraw")).content).type,
    "excalidraw",
  );
  assert.deepEqual(
    (await v.list()).map((e) => e.kind),
    ["folder", "note", "drawing"],
  );
  await assert.rejects(v.create("Notas/A.md", "note"), { code: "EEXIST" });
});
test("importação de pasta preserva a origem e rejeita cópia para dentro dela", async t => {
  const vault = await fixture(t);
  const source = await fixture(t);
  await source.create("lote", "folder");
  const original = path.join(source.root, "lote");
  await fs.writeFile(path.join(original, ".metadados"), "dados");
  await fs.writeFile(path.join(original, "anexo"), Buffer.from([0, 255, 1]));
  assert.deepEqual(await vault.importFiles("", [original]), []);
  assert.equal(await fs.readFile(path.join(vault.root, "lote/.metadados"), "utf8"), "dados");
  assert.deepEqual(await vault.list(), [{ name: "lote", kind: "folder" }, { name: "lote/anexo", kind: "attachment" }]);
  assert.match((await source.importFiles("lote", [original]))[0], /fora da pasta de origem/);
  await assert.rejects(fs.stat(path.join(original, "lote")), { code: "ENOENT" });
});

test("criação imediata reserva nomes por pasta e por extensão", async (t) => {
  const v = await fixture(t);
  await v.create("100", "folder");
  await v.create("100/Sem título.md", "note");
  const original = await v.read("100/Sem título.md");
  const notes = await Promise.all([
    v.createUntitled("100", "note"),
    v.createUntitled("100", "note"),
  ]);
  assert.deepEqual(notes.sort(), ["100/Sem título 2.md", "100/Sem título 3.md"]);
  assert.equal((await v.read(notes[0])).content, "");
  assert.deepEqual(await v.read(original.name), original);
  assert.equal(await v.createUntitled("100", "board"), "100/Sem título.sboard");
  for (const layout of ["canvas", "grid", "pages"]) {
    const path = await v.createUntitled("100", "board", layout);
    assert.ok(path.startsWith("100/") && path.endsWith(".sboard"));
    assert.equal(JSON.parse((await v.read(path)).content).layout, layout);
  }
  assert.equal(await v.createUntitled("", "note"), "Sem título.md");
});

test("edições concorrentes preservam os dois textos", async (t) => {
  const v = await fixture(t);
  await v.create("A.md", "note");
  const { revision } = await v.read("A.md");
  const [a, b] = await Promise.all([
    v.save("A.md", "primeiro", revision),
    v.save("A.md", "segundo", revision),
  ]);
  assert.equal(a.name, "A.md");
  assert.ok(b.conflict);
  assert.equal((await v.read("A.md")).content, "primeiro");
  assert.equal((await v.read(b.name)).content, "segundo");
});
test("exclusão externa preserva o rascunho sem recriar o original", async (t) => {
  const v = await fixture(t);
  await v.create("A.md", "note");
  const doc = await v.read("A.md");
  await fs.unlink(path.join(v.root, doc.name));
  const result = await v.save(doc.name, "alteração", doc.revision);
  assert.ok(result.conflict);
  assert.equal((await v.read(result.name)).content, "alteração");
  await assert.rejects(v.read(doc.name), { code: "ENOENT" });
});
test("limites do cofre e arquivos ocultos", async (t) => {
  const v = await fixture(t);
  await fs.symlink(os.tmpdir(), path.join(v.root, "atalho"));
  await fs.mkdir(path.join(v.root, ".obsidian"));
  await assert.rejects(v.create("../fora.md", "note"));
  await assert.rejects(v.create("atalho/fora.md", "note"));
  await assert.rejects(v.create(".obsidian/config.md", "note"));
  assert.deepEqual(await v.list(), []);
});
test("quadros modulares (.sboard), HTML, PDF e exportação em pastas", async (t) => {
  const v = await fixture(t);
  await v.create("Planejamento.sboard", "board");
  await v.create("Pagina.html", "html");
  const board = JSON.parse((await v.read("Planejamento.sboard")).content);
  assert.equal(board.type, "solaris-board");
  assert.ok(Array.isArray(board.nodes));
  const html = await v.read("Pagina.html");
  assert.match(html.content, /<!doctype html>/i);

  const exp1 = await v.writeExport("Exportados/Relatorio.html", "<h1>Ok</h1>");
  assert.equal(exp1.name, "Exportados/Relatorio.html");
  const exp2 = await v.writeExport("Exportados/Relatorio.html", "<h1>Ok 2</h1>");
  assert.equal(exp2.name, "Exportados/Relatorio (2).html");
  const pdf = await v.writeExport(
    "Exportados/Relatorio.pdf",
    Buffer.from("%PDF-1.4\n"),
  );
  assert.equal(pdf.name, "Exportados/Relatorio.pdf");

  const entries = await v.list();
  assert.equal(
    entries.find((e) => e.name === "Planejamento.sboard")?.kind,
    "board",
  );
  assert.equal(
    entries.find((e) => e.name === "Exportados/Relatorio.pdf")?.kind,
    "pdf",
  );
  assert.equal(
    entries.find((e) => e.name === "Exportados/Relatorio.html")?.kind,
    "html",
  );
});
test("renomear, mover, remover e snippets CSS em .solaris/snippets", async (t) => {
  const v = await fixture(t);
  await v.create("Original.md", "note");
  await v.rename("Original.md", "original.md");
  await v.rename("original.md", "Arquivos/Renomeado.md");
  const listAfterRename = await v.list();
  assert.ok(listAfterRename.some((e) => e.name === "Arquivos/Renomeado.md"));
  assert.ok(!listAfterRename.some((e) => e.name === "Original.md"));

  await v.saveSnippet("destaque.css", ".prose h1 { color: red; }");
  const snippets = await v.listSnippets();
  assert.equal(snippets.length, 1);
  assert.equal(snippets[0].name, "destaque.css");
  // .solaris must stay hidden from regular vault listing
  assert.ok(!(await v.list()).some((e) => e.name.includes(".solaris")));

  await v.deleteSnippet("destaque.css");
  assert.deepEqual(await v.listSnippets(), []);
  await v.remove("Arquivos/Renomeado.md");
  assert.ok(!(await v.list()).some((e) => e.name === "Arquivos/Renomeado.md"));
});
test("duplicar arquivo, busca de conteúdo e backlinks", async (t) => {
  const v = await fixture(t);
  await v.create("scion", "folder");
  await v.create("scion/Alvo.md", "note");
  await v.create("scion/Origem.md", "note");
  const { revision } = await v.read("scion/Origem.md");
  await v.save("scion/Origem.md", "Veja [[Alvo]] para detalhes únicos.", revision);

  const dup = await v.duplicate("scion/Alvo.md");
  assert.equal(dup.name, "scion/Alvo (cópia).md");

  const hits = await v.searchContent("detalhes únicos");
  assert.equal(hits.length, 1);
  assert.equal(hits[0].name, "scion/Origem.md");

  const links = await v.backlinks("scion/Alvo.md");
  assert.equal(links.length, 1);
  assert.equal(links[0].name, "scion/Origem.md");
});
test("anotações de PDF salvas em .solaris/annotations acompanham renomeação", async (t) => {
  const v = await fixture(t);
  await v.writeExport("Estudo.pdf", Buffer.from("%PDF-1.4\n"));
  const initial = await v.readAnnotations("Estudo.pdf");
  assert.deepEqual(initial.pages, {});
  await v.saveAnnotations("Estudo.pdf", {
    pages: {
      1: [{ id: "a1", kind: "highlighter", color: "#facc15", points: [[10, 10], [100, 10]] }],
    },
  });
  const saved = await v.readAnnotations("Estudo.pdf");
  assert.equal(saved.pages["1"].length, 1);
  assert.equal(saved.pages["1"][0].kind, "highlighter");
  assert.ok(!(await v.list()).some((e) => e.name.includes(".solaris")));

  await v.rename("Estudo.pdf", "Arquivos/Estudo-Final.pdf");
  const moved = await v.readAnnotations("Arquivos/Estudo-Final.pdf");
  assert.equal(moved.pages["1"].length, 1);
});

test("savePastedImage salva imagens coladas sem sobrescrever e respeita limites do cofre", async (t) => {
  const v = await fixture(t);
  const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const first = await v.savePastedImage("", pngHeader, { extension: ".png", suggestedName: "image.png" });
  assert.equal(first, "Imagem colada.png");
  const second = await v.savePastedImage("", pngHeader, { extension: ".png", suggestedName: "image.png" });
  assert.equal(second, "Imagem colada 2.png");

  await v.create("Boards", "folder");
  const named1 = await v.savePastedImage("Boards", pngHeader, { extension: ".png", suggestedName: "diagrama-api.png" });
  const named2 = await v.savePastedImage("Boards", pngHeader, { extension: ".png", suggestedName: "diagrama-api.png" });
  assert.equal(named1, "Boards/diagrama-api.png");
  assert.equal(named2, "Boards/diagrama-api 2.png");

  const stored = await fs.readFile(path.join(v.root, "Boards", "diagrama-api.png"));
  assert.deepEqual(stored, pngHeader);

  await assert.rejects(() => v.savePastedImage("", Buffer.alloc(0), { extension: ".png" }));
  await assert.rejects(() => v.savePastedImage("", pngHeader, { extension: ".exe" }));
  await assert.rejects(() => v.savePastedImage("../fora", pngHeader, { extension: ".png" }));
});

test("saveDroppedHtml salva arquivos HTML arrastados sem sobrescrever", async (t) => {
  const v = await fixture(t);
  const html = "<!doctype html><html><body><h1>Painel</h1></body></html>";

  const first = await v.saveDroppedHtml("", html, "relatorio.html");
  const second = await v.saveDroppedHtml("", html, "relatorio.html");
  assert.equal(first, "relatorio.html");
  assert.equal(second, "relatorio 2.html");
  assert.equal(await fs.readFile(path.join(v.root, "relatorio.html"), "utf8"), html);

  await assert.rejects(() => v.saveDroppedHtml("../fora", html, "relatorio.html"));
});
