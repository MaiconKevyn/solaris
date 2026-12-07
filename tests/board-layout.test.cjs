const { test } = require("node:test");
const assert = require("node:assert/strict");
const layout = import("../src/boardLayout.mjs");

test("inserção em espaço livre com tamanhos variados e zoom", async () => {
  const { freePosition } = await layout;
  for (const width of [280, 780, 1650]) {
    const boxes = [{ id: "moved", x: 170, y: 100, width: 710, height: 394 }];
    for (let i = 0; i < 24; i++) {
      const size = { width: 280 + (i % 4) * 40, height: 200 + (i % 3) * 65 };
      const next = { ...size, ...freePosition(boxes, size, width) };
      for (const b of boxes) {
        assert.ok(next.x + next.width + 20 <= b.x || b.x + b.width + 20 <= next.x ||
          next.y + next.height + 20 <= b.y || b.y + b.height + 20 <= next.y);
      }
      boxes.push(next);
    }
  }
});

test("arraste e redimensionamento param nas quatro bordas dos vizinhos", async () => {
  const { limitGesture } = await layout;
  const box = { id: "moving", x: 300, y: 300, width: 250, height: 200 };
  const sides = [
    { x: 35, y: 300 }, { x: 585, y: 300 }, { x: 300, y: 75 }, { x: 300, y: 530 },
  ].map((p, id) => ({ ...p, id, width: 250, height: 200 }));
  assert.equal(limitGesture(box, sides, { x: 0, y: 300 }, false).x, 285);
  assert.equal(limitGesture(box, sides, { x: 800, y: 300 }, false).x, 335);
  assert.equal(limitGesture(box, sides, { x: 300, y: 0 }, false).y, 275);
  assert.equal(limitGesture(box, sides, { x: 300, y: 990 }, false).y, 330);
  const resized = limitGesture(box, sides, { width: 550, height: 510 }, true);
  assert.deepEqual([resized.width, resized.height], [285, 230]);
});

test("separar uma pilha antiga mantém os blocos livres e seus conteúdos", async () => {
  const { hasOverlap, separateBoxes } = await layout;
  const nodes = [36, 96, 600].map((x, i) => ({
    id: String(i), x, y: 36, width: 320, height: 240, text: "nota " + i,
  }));
  assert.ok(hasOverlap(nodes));
  const result = separateBoxes(nodes, 930);
  assert.ok(!hasOverlap(result));
  assert.equal(result[0], nodes[0]);
  assert.equal(result[2], nodes[2]);
  assert.deepEqual(result.map(n => [n.text, n.id]), nodes.map(n => [n.text, n.id]));
});
