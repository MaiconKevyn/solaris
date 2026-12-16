import assert from "node:assert/strict";
import test from "node:test";
import { stats, summarize, compare } from "./bench-summary.mjs";
import { mixed, notebook } from "./bench-fixtures.mjs";

test("Amostras incompletas, falhas e percentis de ordem mais próxima", () => {
  assert.deepEqual(stats([null, 22, 11]), { attempts: 3, failed: 1, median: 16.5, p95: null, max: 22 });
  assert.equal(stats(Array.from({ length: 30 }, (_, i) => i + 1)).p95, 29);
  assert.equal(stats([null]).median, null);
  const r = summarize({ samples: { create: [1, null] }, errors: [{ code: "watchdog" }] });
  assert.equal(r.checks.create.state, "review");
  assert.equal(r.checks.integrity.state, "review");
});
test("A comparação preserva grupos ausentes e detecta p95 20% maior", () => {
  const before = summarize({ samples: { create: Array(30).fill(10), long: [7] } });
  const after = summarize({ samples: { create: Array(30).fill(13) } });
  const { scenarios } = compare(before, after);
  assert.equal(scenarios.create.p95Pct, 30);
  assert.ok(scenarios.create.review);
  assert.ok(scenarios.long.review);
  assert.equal(after.checks.long.state, "missing");
  assert.throws(() => compare(before, { ...after, full: true }));
});
test("Caderno misto e notebook grande correspondem ao ensaio documentado", () => {
  assert.equal(new Set(mixed).size, 30);
  const data = notebook(true);
  const { cells } = JSON.parse(data);
  assert.equal(cells.length, 97);
  assert.equal(cells.filter((c) => c.cell_type === "code").length, 56);
  assert.equal(cells.flatMap((c) => c.outputs || []).length, 93);
  assert.equal(data.match(/image\/png/g).length, 12);
  assert.ok(data.length > 2e6 && data.length < 2.5e6);
  assert.equal(JSON.parse(notebook(false)).cells.length, 45);
});
test("Distingue aberturas frias independentes e o ensaio de edição sob carga", () => {
  const { checks } = summarize({ samples: {
    "cold.pdf": Array(10).fill(128),
    "scale.5000.create": Array(30).fill(19),
    "scale.5000.code.visible": Array(100).fill(20),
    "scale.50.code.hidden": [8],
  } });
  assert.equal(checks["cold.pdf"].state, "pass");
  assert.equal(checks["scale.5000.create"].state, "pass");
  assert.equal(checks["scale.5000.code.visible"].state, "review");
  assert.equal(checks["scale.50.code.hidden"].state, "provisional");
});
