const test = require("node:test");
const assert = require("node:assert/strict");
const { parseNotebook, newNotebook, newCell } = require("../desktop/notebook.mjs");
const { describeCells, resolveSteps, reorder, highlights } = require("../src/notebookStudio.mjs");

test("Preferências referenciam as mesmas células legadas ao reabrir sem editar", () => {
  const book = newNotebook();
  const one = book.cells[0];
  delete one.id;
  book.cells.push({ ...one }, newCell("markdown"));
  const text = JSON.stringify(book);
  const ids = () => parseNotebook(text).cells.map((cell) => cell.id);
  assert.deepEqual(ids(), ids());
  assert.equal(new Set(ids()).size, 3);
});

test("Roteiros resolvem as células pelo ID e cada figura pela saída, sem alterar o notebook", () => {
  const intro = { ...newCell("markdown"), source: "# Sol\nResumo\n\n## Detalhes" };
  const code = {
    ...newCell(),
    source: "plot()",
    outputs: [
      { data: { "image/png": ["QU", "JD"] } },
      { text: "stream" },
      { data: { "image/jpeg": "QUJD" } },
    ],
  };
  const cells = [intro, code];
  const text = JSON.stringify(cells);
  const items = describeCells(cells);
  const steps = highlights(items);
  const slides = resolveSteps(items.toReversed(), steps);
  assert.equal(slides.length, 3);
  assert.equal(slides[0].source, "# Sol\nResumo");
  assert.equal(slides[1].image.url, "data:image/png;base64,QUJD");
  assert.equal(slides[2].image.position, 2);
  assert.equal(slides[1].showCode, false);
  assert.equal(resolveSteps(items.slice(1), steps).length, 2);
  const ordered = reorder(steps, 0, 1);
  assert.equal(ordered[1].cell, intro.id);
  assert.equal(steps[0].cell, intro.id);
  assert.equal(JSON.stringify(cells), text);
});

test("Sem gráficos a apresentação inclui código, texto e resultados", () => {
  const item = { ...newCell(), source: "print(1)" };
  const cells = describeCells([newCell(), item, { ...newCell("markdown"), source: "Análise" }]);
  const resolved = resolveSteps(cells, highlights(cells));
  assert.equal(resolved.length, 2);
  assert.equal(resolved[0].showCode, true);
  assert.equal(resolved[1].source, "Análise");
});

const { locateHighlight, withHighlights } = require("../src/notebookPassages.mjs");

test("Grifo acompanha o trecho único e distingue ocorrências repetidas ou removidas", () => {
  const mark = { start: 6, quote: "luz" };
  assert.equal(locateHighlight("luz e luz", mark), 6);
  assert.equal(locateHighlight("☀️ com luz", mark), 7);
  assert.equal(locateHighlight("luz ou luz", mark), -1);
  assert.equal(locateHighlight("sombra", mark), -1);
  for (const invalid of [null, {}, { start: -1, quote: "luz" }, { start: 0, quote: [] }])
    assert.equal(locateHighlight("luz", invalid), -1);
});

test("Remover o último grifo preserva as outras chaves dos metadados da célula", () => {
  const metadata = { tags: ["aula"], solaris: { custom: 3 } };
  const marked = withHighlights(metadata, [{ start: 0, quote: "Sol" }]);
  assert.equal(marked.solaris_highlights.length, 1);
  assert.ok(!Object.hasOwn(metadata, "solaris_highlights"));
  assert.deepEqual(withHighlights(marked, []), metadata);
});

const { highlightStyle, highlightPaint, defaultHighlight } = require("../src/notebookPassages.mjs");

test("Grifos antigos permanecem amarelos e os metadados não injetam CSS", () => {
  assert.deepEqual(highlightStyle({ start: 1, quote: "sol" }), defaultHighlight);
  assert.deepEqual(
    highlightStyle({ color: "#ffffff; } body { display:none", opacity: "10" }),
    defaultHighlight,
  );
  assert.deepEqual(highlightStyle({ color: "#ABCDEF", opacity: 0 }), {
    color: "#abcdef",
    opacity: 0.05,
  });
  assert.deepEqual(highlightStyle({ color: ["#112233"], opacity: 8 }), {
    color: "#ffe477",
    opacity: 1,
  });
});

test("O contraste do texto considera o fundo e a opacidade do grifo", () => {
  const subtle = { color: "#222222", opacity: 0.2 };
  assert.equal(highlightPaint(subtle, "#191921").color, "#ffffff");
  assert.equal(highlightPaint(subtle, "#f6fafd").color, "#000000");
  assert.equal(highlightPaint(defaultHighlight, "#191921").backgroundColor, "#ffe477d9");
});
