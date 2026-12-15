export const isBox = (e) => !!e && !e.isDeleted && ["rectangle", "diamond", "ellipse"].includes(e.type);

function rotate(x, y, angle) {
  const c = Math.cos(angle),
    s = Math.sin(angle);
  return { x: x * c - y * s, y: x * s + y * c };
}

export function edgePoints(box, gap = 0) {
  const w = box.width / 2,
    h = box.height / 2;
  return [
    [0, -h - gap],
    [w + gap, 0],
    [0, h + gap],
    [-w - gap, 0],
  ].map(([x, y], side) => {
    const p = rotate(x, y, box.angle || 0);
    return { x: box.x + w + p.x, y: box.y + h + p.y, side };
  });
}

export function boxAt(elements, point, margin = 0, exclude) {
  return elements.findLast((e) => {
    if (!isBox(e) || e.id === exclude || e.locked) return false;
    const w = e.width / 2,
      h = e.height / 2;
    const p = rotate(point.x - e.x - w, point.y - e.y - h, -e.angle || 0);
    const x = Math.abs(p.x) / (w + margin),
      y = Math.abs(p.y) / (h + margin);
    if (e.type === "ellipse") return x * x + y * y <= 1;
    if (e.type === "diamond") return x + y <= 1;
    return x <= 1 && y <= 1;
  });
}

export function closestEdge(box, point, source) {
  const points = edgePoints(box, 5);
  // A drop near the middle chooses the side facing the source.
  const centerDistance = Math.hypot(point.x - box.x - box.width / 2, point.y - box.y - box.height / 2);
  const to = centerDistance < Math.min(box.width, box.height) * 0.26 ? source : point;
  const distance = (p) => Math.hypot(p.x - to.x, p.y - to.y);
  return points.reduce((a, b) => (distance(a) <= distance(b) ? a : b));
}

// Ports are numbered clockwise from the top. Keep intentional diagonals,
// but don't turn subpixel offsets or slightly different sizes into a slope.
const opposite = (side) => (side + 2) % 4;
const center = (box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function faces(box, edge, point) {
  const c = center(box);
  return (edge.x - c.x) * (point.x - edge.x) + (edge.y - c.y) * (point.y - edge.y) > 0;
}

// A drop anywhere inside a wide box should normally choose the facing
// edge. Only a deliberate drop on the rim requests a specific side.
export function dropSide(box, pointer, origin) {
  const rim = edgePoints(box);
  const nearest = rim.reduce((a, b) => (distance(a, pointer) <= distance(b, pointer) ? a : b));
  if (distance(nearest, pointer) <= 14 && faces(box, nearest, origin)) return nearest.side;
  return facingSide(box, origin, opposite(origin.side));
}

function facingSide(box, point, preferred) {
  const rim = edgePoints(box);
  if (rim[preferred] && faces(box, rim[preferred], point)) return preferred;
  const candidates = rim.filter((p) => faces(box, p, point));
  return (candidates.length ? candidates : rim).reduce((a, b) =>
    distance(a, point) <= distance(b, point) ? a : b,
  ).side;
}

// A deliberate adjustment on the same rectangular edge is relative to its
// length, so it also survives resizing. Dropping near the middle resets it.
export function edgeOffset(box, point, side, zoom) {
  if (box.type !== "rectangle") return 0;
  const mid = edgePoints(box)[side];
  const local = rotate(point.x - mid.x, point.y - mid.y, -box.angle || 0);
  const [along, across, size] =
    side % 2 ? [local.y, local.x, box.height] : [local.x, local.y, box.width];
  if (Math.abs(across) * zoom > 14 || Math.abs(along) * zoom < 7 || !size) return 0;
  return Math.max(-0.4, Math.min(0.4, along / size));
}

function offsetPort(box, point, offset) {
  if (!offset || box.type !== "rectangle") return;
  const delta =
    point.side % 2
      ? rotate(0, offset * box.height, box.angle || 0)
      : rotate(offset * box.width, 0, box.angle || 0);
  point.x += delta.x;
  point.y += delta.y;
}

function routeSides(from, to, sides) {
  // When a box crosses its partner, neither end may keep pointing away
  // from the gap or run through the interior of a box.
  if (!from.angle && !to.angle) {
    const dx = to.x + to.width / 2 - from.x - from.width / 2;
    const dy = to.y + to.height / 2 - from.y - from.height / 2;
    const separateX = Math.abs(dx) >= (from.width + to.width) / 2;
    const separateY = Math.abs(dy) >= (from.height + to.height) / 2;
    if (separateX && !separateY) return dx > 0 ? [1, 3] : [3, 1];
    if (separateY && !separateX) return dy > 0 ? [2, 0] : [0, 2];
  }
  const first = facingSide(from, center(to), sides[0]);
  const last = facingSide(to, edgePoints(from)[first], sides[1]);
  return [first, last];
}

export function connectorRoute(from, to, { sides, offsets = [0, 0] }) {
  const [first, last] = routeSides(from, to, sides);
  const a = edgePoints(from)[first];
  const b = edgePoints(to)[last];
  const parallel = !from.angle && !to.angle && opposite(first) === last;
  const separation = parallel ? Math.abs(first % 2 ? a.x - b.x : a.y - b.y) : distance(a, b);
  const gap = Math.min(5, separation / 4);
  const start = edgePoints(from, gap)[first];
  const end = edgePoints(to, gap)[last];
  if (offsets[0] || offsets[1]) {
    if (first === sides[0]) offsetPort(from, start, offsets[0]);
    if (last === sides[1]) offsetPort(to, end, offsets[1]);
  } else if (parallel) {
    const axis = first % 2 ? "y" : "x";
    const size = first % 2 ? "height" : "width";
    const alignedEdge =
      from.type === "rectangle" &&
      to.type === "rectangle" &&
      (Math.abs(from[axis] - to[axis]) < 0.01 ||
        Math.abs(from[axis] + from[size] - to[axis] - to[size]) < 0.01);
    if (alignedEdge) {
      // Aligning the tops of boxes with different heights leaves different
      // centers. Use the middle of the shared span on their facing edges.
      start[axis] = end[axis] =
        (Math.max(from[axis], to[axis]) + Math.min(from[axis] + from[size], to[axis] + to[size])) / 2;
    } else if (Math.abs(start[axis] - end[axis]) <= Math.min(6, from[size] / 4, to[size] / 4)) {
      start[axis] = end[axis] = (start[axis] + end[axis]) / 2;
    }
  }
  return { start, end, gap };
}

export function connectorPatch(from, to, connector) {
  const { start, end, gap } = connectorRoute(from, to, connector);
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (Math.hypot(dx, dy) < 1) return null;
  return {
    x: start.x,
    y: start.y,
    width: Math.abs(dx),
    height: Math.abs(dy),
    points: [
      [0, 0],
      [dx, dy],
    ],
    startBinding: { elementId: from.id, focus: 0, gap },
    endBinding: { elementId: to.id, focus: 0, gap },
  };
}

export function isSimpleArrow(arrow) {
  return (
    arrow?.type === "arrow" &&
    !arrow.isDeleted &&
    !arrow.locked &&
    !arrow.elbowed &&
    !arrow.angle &&
    arrow.points?.length === 2 &&
    arrow.startBinding &&
    arrow.endBinding &&
    !arrow.boundElements?.some((e) => e.type === "text")
  );
}

export function endpoint(arrow, index) {
  const [x, y] = arrow.points[index ? arrow.points.length - 1 : 0];
  return { x: arrow.x + x, y: arrow.y + y };
}

// The old converter added half a unit at point zero. After a round-trip
// Excalidraw normalizes that offset, but retains both five-unit gaps.
function legacySides(arrow, from, to) {
  if (arrow.customData?.solarisConnector || arrow.strokeColor !== "#505764" || arrow.roughness !== 0)
    return null;
  const origin = arrow.points[0];
  const shifted =
    origin.some((n) => Math.abs(n) === 0.5) && origin.every((n) => Math.abs(n) === 0.5 || n === 0);
  const normalized =
    origin.every((n) => n === 0) &&
    arrow.strokeWidth === 2 &&
    (arrow.roundness == null || arrow.roundness.type === 2) &&
    Math.abs(arrow.startBinding.gap - 5) < 0.001 &&
    Math.abs(arrow.endBinding.gap - 5) < 0.001 &&
    arrow.endArrowhead === "arrow";
  if (!shifted && !normalized) return null;
  const start = endpoint(arrow, 0),
    end = endpoint(arrow, 1);
  return [closestEdge(from, start, end).side, closestEdge(to, end, start).side];
}

export function restoreConnectors(elements) {
  const byId = new Map(elements.map((e) => [e.id, e]));
  return elements.map((arrow) => {
    if (!isSimpleArrow(arrow)) return arrow;
    const from = byId.get(arrow.startBinding.elementId),
      to = byId.get(arrow.endBinding.elementId);
    if (!isBox(from) || !isBox(to) || from === to) return arrow;
    const sides = legacySides(arrow, from, to);
    if (!sides) return arrow;
    const patch = connectorPatch(from, to, { sides });
    return patch
      ? { ...arrow, ...patch, customData: { ...arrow.customData, solarisConnector: { sides } } }
      : arrow;
  });
}
