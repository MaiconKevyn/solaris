const { test } = require("node:test");
const assert = require("node:assert/strict");
const model = import("../src/shapeText.mjs");
const base = { titleStyle: { bold: false, size: 20, font: "system" }, ink: "#16365f" };

test("trechos sobrepostos preservam estilos independentes e se juntam ao remover a diferença", async () => {
  const { formatText, selectedStyle } = await model;
  const bold = formatText(base, 10, { from: 1, to: 7 }, "bold", true);
  const both = formatText(bold, 10, { from: 3, to: 9 }, "italic", true);
  assert.deepEqual(both.titleRuns, [
    { from: 1, to: 3, style: { bold: true } },
    { from: 3, to: 7, style: { bold: true, italic: true } },
    { from: 7, to: 9, style: { italic: true } },
  ]);
  assert.equal(selectedStyle(both, 10, { from: 3, to: 9 }).bold, null);
  assert.equal(selectedStyle(both, 10, { from: 3, to: 9 }).italic, true);
  const normal = formatText(both, 10, { from: 1, to: 7 }, "bold", false);
  assert.deepEqual(normal.titleRuns, [{ from: 3, to: 9, style: { italic: true } }]);
  const all = formatText(both, 10, { from: 5, to: 5 }, "bold", true);
  assert.equal(all.titleStyle.bold, true);
  assert.deepEqual(all.titleRuns, normal.titleRuns);
});

test("edição com emoji e quebra de linha desloca, substitui e remove o trecho certo", async () => {
  const { editRuns, formatText } = await model;
  const text = "🌞 Sol\ne Lua";
  const { titleRuns } = formatText(base, text.length, { from: 3, to: 8 }, "size", 24);
  const moved = editRuns(titleRuns, 0, 2, 0);
  assert.deepEqual(moved, [{ from: 1, to: 6, style: { size: 24 } }]);
  assert.deepEqual(editRuns(moved, 1, 6, 3), [{ from: 1, to: 4, style: { size: 24 } }]);
  assert.deepEqual(editRuns(moved, 1, 6, 0), []);
});

test("abertura ignora atributos, intervalos e fontes inválidos", async () => {
  const { normalizeRuns } = await model;
  const runs = normalizeRuns([
    { from: -1, to: 3, style: { italic: true } },
    { from: 1, to: 4, style: { ink: "#aa3311", bold: true, font: "__proto__", size: 999, html: "<i>" } },
    { from: 2, to: 5, style: { italic: true } },
    { from: 4, to: 5, style: { ink: "url(x)", size: 24 } },
    { from: 5, to: 8, style: { bold: true } },
  ], 6, { system: {} }, [20, 24]);
  assert.deepEqual(runs, [
    { from: 1, to: 4, style: { ink: "#aa3311", bold: true } },
    { from: 4, to: 5, style: { size: 24 } },
  ]);
});

test("limpar uma seleção preserva o destaque ao redor e limpar a nota restaura o padrão", async () => {
  const { formatText, normalizeRuns } = await model;
  const marked = formatText(base, 9, { from: 1, to: 8 }, "highlight", true);
  const part = formatText(marked, 9, { from: 3, to: 6 }, "clear", {});
  assert.deepEqual(normalizeRuns(part.titleRuns, 9, {}, []), [
    { from: 1, to: 3, style: { highlight: true } },
    { from: 6, to: 8, style: { highlight: true } },
  ]);
  assert.equal(part.ink, base.ink);
  const defaults = { font: "hand", size: 21 };
  assert.deepEqual(formatText(part, 9, { from: 3, to: 3 }, "clear", defaults),
    { titleStyle: defaults, titleRuns: [], ink: "" });
});
