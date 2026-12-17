const { test } = require("node:test");
const assert = require("node:assert/strict");
const { newCell } = require("../desktop/notebook.mjs");
const { bookOutline, writeChapter } = require("../src/notebookBook.mjs");
const { describeCells, highlights, resolveSteps } = require("../src/notebookStudio.mjs");
const md = (source) => ({ ...newCell("markdown"), source });

test("Livro distingue o preâmbulo, os blocos de código e a numeração existente", () => {
  const cells = [
    md("# Estudo\n\n## Resumo\n\n### Índice"),
    md("~~~md\n## Exemplo\n~~~\n\n## 1  /  Luz\n\n### 1.1 / Medição"),
    { ...newCell(), source: "## Comentário" },
    md(["```\n## Exemplo\n```\n\n", "### Temperatura\n\n## Potência"]),
  ];
  const { chapters, byCell } = bookOutline(cells);
  assert.deepEqual(
    chapters.map((h) => [h.label, h.title]),
    [
      ["01", "Luz"],
      ["02", "Potência"],
    ],
  );
  assert.deepEqual(
    byCell.get(cells[3].id).map((h) => h.label),
    ["1.2", "02"],
  );
  assert.equal(byCell.get(cells[1].id)[1].title, "Medição");
});

test("Editar o segundo capítulo preserva textos, prefixos e metadados", () => {
  const cell = md(["## A\r\n\r\nAntes\r\n", "\r\n## 2. B ##\r\n\r\n**Depois**"]);
  cell.metadata = { tags: ["original"], solaris_chapters: { 0: { subtitle: "Abertura" } } };
  const h = bookOutline([cell]).chapters[1];
  const changed = writeChapter(cell, h, {
    ...h,
    title: "Título",
    subtitle: "Pergunta",
    color: "mint",
  });
  assert.equal(changed.source, cell.source.join("").replace("B ##", "Título ##"));
  assert.deepEqual(changed.metadata.tags, cell.metadata.tags);
  assert.deepEqual(
    bookOutline([changed]).chapters.map((c) => c.subtitle),
    ["Abertura", "Pergunta"],
  );
  assert.ok(Array.isArray(cell.source));
});

test("Aberturas separam o conteúdo sem duplicá-lo e preservam os roteiros manuais", () => {
  const cell = md("Introdução\n\n## Luz\n\n### Seção\nTexto\n\n## Sol\n\nFim");
  const items = describeCells([cell], bookOutline([cell]));
  const steps = highlights(items);
  const slides = resolveSteps(items, steps);
  assert.deepEqual(
    slides.map((s) => s.source.trim()),
    ["Introdução", "## Luz", "### Seção\nTexto", "## Sol", "Fim"],
  );
  assert.equal(slides[2].entries[0].label, "1.1");
  assert.equal(resolveSteps(items, [{ cell: cell.id }])[0].source, cell.source);
  assert.equal(highlights(items, false).length, 1);
  assert.equal(resolveSteps([], steps).length, 0);
});
