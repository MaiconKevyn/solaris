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
  const { limitMove, resizeBox } = await layout;
  const box = { id: "moving", x: 300, y: 300, width: 250, height: 200 };
  const sides = [
    { x: 35, y: 300 }, { x: 585, y: 300 }, { x: 300, y: 75 }, { x: 300, y: 530 },
  ].map((p, id) => ({ ...p, id, width: 250, height: 200 }));
  assert.equal(limitMove(box, sides, { x: 0, y: 300 }).x, 285);
  assert.equal(limitMove(box, sides, { x: 800, y: 300 }).x, 335);
  assert.equal(limitMove(box, sides, { x: 300, y: 0 }).y, 275);
  assert.equal(limitMove(box, sides, { x: 300, y: 990 }).y, 330);
  const resized = resizeBox(box, sides, "se", 300, 310);
  assert.deepEqual([resized.width, resized.height], [285, 230]);
  assert.deepEqual(resizeBox(box, sides, "nw", -500, -500), { x: 285, y: 275, width: 265, height: 225 });
  assert.deepEqual(resizeBox(box, [], "nw", -500, -500), { x: 12, y: 12, width: 538, height: 488 });
  assert.deepEqual(resizeBox(box, [], "nw", 500, 500), { x: 330, y: 350, width: 220, height: 150 });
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

test("seleção em área, movimento de grupo e alinhamento", async () => {
  const { nodesInRect, moveGroup, alignNodes, hasOverlap } = await layout;
  const nodes = [
    { id: "a", x: 40, y: 40, width: 200, height: 140 },
    { id: "b", x: 300, y: 80, width: 200, height: 140 },
    { id: "c", x: 700, y: 40, width: 200, height: 140 },
  ];
  const hit = nodesInRect(nodes, { x1: 20, y1: 20, x2: 400, y2: 200 });
  assert.deepEqual(hit, ["a", "b"]);

  // Move group (a, b) together rightwards: stops cleanly before obstacle c (x=700)
  const moved = moveGroup(nodes, new Set(["a", "b"]), 300, 50);
  assert.equal(moved[1].x + moved[1].width, 700); // stopped at c.x
  assert.equal(moved[0].x, 40 + 200); // same rigid dx=200
  assert.equal(moved[0].y, 90);
  assert.equal(moved[1].y, 130);
  assert.equal(moved[2].x, 700); // unselected untouched

  // Move ALL boxes together freely without colliding with themselves
  const movedAll = moveGroup(nodes, new Set(["a", "b", "c"]), 120, 60);
  assert.deepEqual(movedAll.map((n) => n.x), [160, 420, 820]);
  assert.deepEqual(movedAll.map((n) => n.y), [100, 140, 100]);

  // Align in tidy row & grid
  const rowed = alignNodes(nodes, new Set(["a", "b", "c"]), "row");
  assert.ok(!hasOverlap(rowed));
  assert.deepEqual(rowed.map((n) => n.y), [40, 40, 40]);
});

test("detecção automática ao colar Mermaid, Excalidraw, HTML ou texto no board", async () => {
  const { detectPastedBoardContent } = await import("../src/boardPaste.mjs");

  const rawMermaid = detectPastedBoardContent("flowchart TD\n  A[Start] --> B[End]");
  assert.equal(rawMermaid.type, "mermaid");
  assert.match(rawMermaid.text, /A\[Start\] --> B\[End\]/);

  const fencedMermaid = detectPastedBoardContent("```mermaid\nsequenceDiagram\n  Alice->>Bob: Olá\n```");
  assert.equal(fencedMermaid.type, "mermaid");
  assert.equal(fencedMermaid.title, "Sequência");
  assert.equal(fencedMermaid.text, "sequenceDiagram\n  Alice->>Bob: Olá");

  const withDirective = detectPastedBoardContent("%%{init: {'theme': 'neutral'}}%%\ngraph LR\n  X --> Y");
  assert.equal(withDirective.type, "mermaid");

  const html = detectPastedBoardContent("<!doctype html><html><body><h1>Oi</h1></body></html>");
  assert.equal(html.type, "html");

  const md = detectPastedBoardContent("# Minhas ideias\n- Item 1");
  assert.equal(md.type, "markdown");
  assert.equal(md.title, "Minhas ideias");
});
