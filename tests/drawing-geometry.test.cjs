const { test } = require("node:test");
const assert = require("node:assert/strict");

const box = { id: "r", x: 10, y: 20, width: 120, height: 60, type: "rectangle" };
test("conectores seguem as quatro arestas e a rotação da caixa", async () => {
  const { edgePoints, closestEdge, boxAt } = await import("../src/drawingGeometry.mjs");
  assert.deepEqual(
    edgePoints(box, 5).map((p) => [p.x, p.y]),
    [
      [70, 15],
      [135, 50],
      [70, 85],
      [5, 50],
    ],
  );
  assert.equal(closestEdge(box, { x: 70, y: 50 }, { x: 400, y: 50 }).side, 1);
  assert.equal(closestEdge(box, { x: 70, y: 78 }, { x: 400, y: 50 }).side, 2);
  const rotated = { ...box, angle: Math.PI / 2 };
  assert.equal(edgePoints(rotated)[1].y, 110);
  assert.equal(boxAt([rotated], { x: 70, y: 100 }), rotated);
  assert.equal(boxAt([rotated], { x: 120, y: 50 }), undefined);
});

test("arrastar ignora a origem, objetos bloqueados e cantos vazios", async () => {
  const { boxAt } = await import("../src/drawingGeometry.mjs");
  const diamond = { ...box, id: "d", type: "diamond" };
  const ellipse = { ...box, id: "e", type: "ellipse" };
  const items = [box, diamond, ellipse, { ...box, locked: true }, { ...box, isDeleted: true }];
  assert.equal(boxAt(items, { x: 70, y: 50 }), ellipse);
  assert.equal(boxAt(items, { x: 70, y: 50 }, 0, "e"), diamond);
  assert.equal(boxAt(items, { x: 11, y: 21 }), box);
  assert.equal(boxAt(items, { x: 11, y: 21 }, 0, "r"), undefined);
});
