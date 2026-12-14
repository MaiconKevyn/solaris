const assert = require("node:assert/strict");
const test = require("node:test");
const api = import("../src/connections.mjs");
const a = { x: 20, y: 20, width: 300, height: 200 };
const b = { ...a, x: 408 };

test("legacy links get safe defaults and preserve their endpoints", async () => {
  const { normalizeEdge } = await api;
  const original = { fromNode: "a", toNode: "b", label: "depois" };
  const edge = normalizeEdge(
    { ...original, width: -10, color: "url(bad)", shape: "other", fromSide: "bad" },
    1,
  );
  assert.deepEqual(edge, {
    ...original,
    id: "edge-1",
    shape: "curve",
    width: 2,
    direction: "forward",
    color: "",
    fromSide: null,
    toSide: null,
    dashed: false,
  });
  assert.deepEqual(normalizeEdge(edge), edge);
});

test("ports follow the cards after resizing and reversing their positions", async () => {
  const { connectionPath } = await api;
  for (const shape of ["straight", "curve", "orthogonal"]) {
    const edge = { fromSide: "right", toSide: "left", shape };
    const result = connectionPath(a, b, edge);
    assert.deepEqual(result.label, [364, 120]);
    assert.match(connectionPath({ ...a, width: 320 }, b, edge).d, /^M 340 120 /);
    assert.match(connectionPath(b, a, edge).d, /^M 408 120 .*320 120$/);
  }
});

test("Bento reroutes through the gutters after a row wraps", async () => {
  const { connectionPath } = await api;
  const edge = { shape: "orthogonal", fromSide: "right", toSide: "left" };
  assert.equal(connectionPath(a, b, edge, true).d, "M 320 120 L 408 120");
  assert.equal(connectionPath(a, { ...a, y: 272 }, edge, true).d, "M 170 220 L 170 272");
  assert.match(connectionPath(a, { ...b, y: 272 }, edge, true).d, /L 170 246 L 558 246/);
  assert.match(connectionPath(a, { ...b, x: 796 }, edge, true).d, /^M 170 20 L 170 8 /);
});
