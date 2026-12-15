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

test("3.840 trajetos nas quatro direções mantêm o eixo ao alinhar centros ou bordas", async () => {
  const { connectorPatch } = await import("../src/drawingGeometry.mjs");
  let checked = 0;
  for (const side of [0, 1, 2, 3])
    for (const gap of [4, 18, 65, 150.25, 410])
      for (const span of [24, 75, 86, 192])
        for (const other of [32, 67, 96, 280])
          for (const alignment of [0, 0.5, 1])
            for (const previous of [0, 1, 2, 3]) {
              const horizontal = side % 2 === 1;
              const sign = side === 1 || side === 2 ? 1 : -1;
              const base = {
                ...box,
                x: -342.625,
                y: 28.125,
                width: horizontal ? 171 : span,
                height: horizontal ? span : 119,
              };
              const dest = {
                ...base,
                id: "t",
                width: horizontal ? 218 : other,
                height: horizontal ? other : 201,
              };
              const axis = horizontal ? "x" : "y",
                cross = horizontal ? "y" : "x",
                size = horizontal ? "width" : "height";
              dest[axis] += sign * (gap + (sign > 0 ? base[size] : dest[size]));
              dest[cross] += (span - other) * alignment;
              const result = connectorPatch(base, dest, { sides: [previous, (previous + 2) % 4] });
              const [dx, dy] = result.points[1];
              assert.equal(horizontal ? dy : dx, 0);
              assert.equal((horizontal ? dx : dy) * sign, gap - 2 * Math.min(5, gap / 4));
              assert.equal(result.startBinding.elementId, "r");
              assert.equal(result.endBinding.elementId, "t");
              checked++;
            }
  assert.equal(checked, 3840);
});

test("conexões reagem à troca de lado, altura, escala e ajustes explícitos", async () => {
  const { connectorPatch, edgeOffset, dropSide, edgePoints } = await import(
    "../src/drawingGeometry.mjs"
  );
  const pair = { sides: [1, 3] };
  const target = { ...box, id: "b", x: 300 };
  for (const type of ["rectangle", "diamond", "ellipse"])
    for (const delta of [-6, -2, 0.125, 0, 3, 6, 81, -91]) {
      const a = { ...box, type },
        b = { ...target, type, y: box.y + delta };
      const origin = edgePoints(a, 5)[1];
      assert.equal(dropSide(b, { x: b.x + 34, y: b.y + 34 }, origin), 3);
      const { points } = connectorPatch(a, b, pair);
      assert.equal(points[1][1], Math.abs(delta) <= 6 ? 0 : delta);
      assert.ok(points[1][0] > 0);
    }
  for (const zoom of [0.25, 0.5, 1, 2, 4]) {
    assert.equal(edgeOffset(target, { x: 300, y: 50 + 3 / zoom }, 3, zoom), 0);
    assert.equal(
      edgeOffset(target, { x: 300, y: 50 + 10 / zoom }, 3, zoom),
      Math.min(0.4, 10 / zoom / 60),
    );
  }
  const manual = { ...pair, offsets: [0, 0.25] };
  assert.deepEqual(connectorPatch(box, target, manual).points[1], [160, 15]);
  assert.deepEqual(connectorPatch(box, { ...target, height: 120 }, manual).points[1], [160, 60]);
  assert.deepEqual(connectorPatch(target, box, pair).points[1], [-160, 0]);
  assert.deepEqual(connectorPatch(box, { ...target, x: 10, y: 220 }, pair).points[1], [0, 130]);
  const rotated = connectorPatch({ ...box, angle: Math.PI / 2 }, target, pair);
  assert.ok(rotated.points[1].every(Number.isFinite));
});

test("repara o formato antigo sem alterar setas manuais, angulares, bloqueadas ou com rótulos", async () => {
  const { restoreConnectors } = await import("../src/drawingGeometry.mjs");
  const b = { ...box, id: "b", x: 300 };
  const legacy = {
    id: "a",
    type: "arrow",
    x: 135,
    y: 48,
    points: [
      [0.5, 0.5],
      [159.5, 3.5],
    ],
    startBinding: { elementId: box.id, focus: 0.3, gap: 5 },
    endBinding: { elementId: b.id, focus: 0.2, gap: 5 },
    strokeColor: "#505764",
    roughness: 0,
    strokeWidth: 2,
    endArrowhead: "arrow",
  };
  for (const a of [
    legacy,
    {
      ...legacy,
      points: [
        [0, 0],
        [159, 3],
      ],
    },
    {
      ...legacy,
      points: [
        [0, 0],
        [159, 3],
      ],
      roundness: { type: 2 },
    },
  ]) {
    const [, , corrected] = restoreConnectors([box, b, a]);
    assert.deepEqual(corrected.points, [
      [0, 0],
      [160, 0],
    ]);
    assert.equal(corrected.id, "a");
    assert.equal(restoreConnectors([box, b, corrected])[2], corrected);
  }
  for (const patch of [
    { strokeColor: "#aaa" },
    {
      points: [
        [0, 0],
        [100, 30],
        [200, 0],
      ],
    },
    { endBinding: null },
    { angle: 1 },
    { locked: true },
    { elbowed: true },
    { isDeleted: true },
    { boundElements: [{ type: "text" }] },
  ]) {
    const a = { ...legacy, ...patch };
    assert.equal(restoreConnectors([box, b, a])[2], a);
  }
});
