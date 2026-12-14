const normals = { top: [0, -1], right: [1, 0], bottom: [0, 1], left: [-1, 0] };
export const sides = Object.keys(normals);
const opposite = { left: "right", right: "left", top: "bottom", bottom: "top" };

export function normalizeEdge(edge, index = 0) {
  return {
    id: edge.id || "edge-" + index,
    fromNode: edge.fromNode,
    toNode: edge.toNode,
    label: typeof edge.label === "string" ? edge.label : "",
    shape: ["straight", "orthogonal"].includes(edge.shape) ? edge.shape : "curve",
    direction: ["none", "both", "reverse"].includes(edge.direction) ? edge.direction : "forward",
    width: [1, 2, 3, 4, 5, 6].includes(edge.width) ? edge.width : 2,
    color: typeof edge.color === "string" && /^#[0-9a-f]{6}$/i.test(edge.color) ? edge.color : "",
    dashed: edge.dashed === true,
    fromSide: sides.includes(edge.fromSide) ? edge.fromSide : null,
    toSide: sides.includes(edge.toSide) ? edge.toSide : null,
  };
}

export function newEdge(fromNode, toNode, fromSide = null, toSide = null) {
  return normalizeEdge({ id: "edge-" + crypto.randomUUID(), fromNode, toNode, fromSide, toSide });
}

// Read unscaled positions so zoom is applied exactly once, by the outer transform.
export function measureGridBoxes(grid) {
  return Array.from(grid.querySelectorAll(":scope > .board-box"), (box) => ({
    id: box.dataset.nodeId,
    x: box.offsetLeft,
    y: box.offsetTop,
    width: box.offsetWidth,
    height: box.offsetHeight,
  }));
}

const center = (n) => [n.x + n.width / 2, n.y + n.height / 2];
export function anchor(n, side) {
  const [x, y] = center(n),
    [dx, dy] = normals[side];
  return [x + (dx * n.width) / 2, y + (dy * n.height) / 2];
}
function ray(n, dx, dy) {
  const k = 0.5 / Math.max(Math.abs(dx) / n.width, Math.abs(dy) / n.height);
  const [x, y] = center(n);
  return Number.isFinite(k) ? [x + dx * k, y + dy * k] : [x, y];
}
function away(point, side, length) {
  return point.map((v, i) => v + normals[side][i] * length);
}

function polyline(points, round) {
  let d = "M " + points[0].join(" ");
  let best = 0,
    label = points[0];
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i],
      [u, v] = points[i - 1];
    const distance = Math.hypot(x - u, y - v);
    if (distance > best) {
      best = distance;
      label = [(x + u) / 2, (y + v) / 2];
    }
    if (round && i < points.length - 1) {
      const [nx, ny] = points[i + 1];
      const r = Math.min(12, distance / 2, Math.hypot(nx - x, ny - y) / 2);
      d +=
        " L " +
        (x + Math.sign(u - x) * r) +
        " " +
        (y + Math.sign(v - y) * r) +
        " Q " +
        x +
        " " +
        y +
        " " +
        (x + Math.sign(nx - x) * r) +
        " " +
        (y + Math.sign(ny - y) * r);
    } else d += " L " + x + " " + y;
  }
  return { d, label };
}

// Long Bento connections follow the gutters instead of passing under intervening cards.
function gridDetour(a, b, round) {
  const [x, y] = center(a),
    [u, v] = center(b);
  if (a.y === b.y && Math.abs(x - u) > a.width + b.width) {
    return polyline(
      [
        [x, a.y],
        [x, a.y - 12],
        [u, b.y - 12],
        [u, b.y],
      ],
      round,
    );
  }
  const start = y < v ? a.y + a.height : a.y;
  const end = y < v ? b.y : b.y + b.height;
  if (a.y !== b.y && Math.abs(end - start) > 60) {
    const lane = a.x + (x < u ? a.width + 16 : -16);
    const first = start + Math.sign(v - y) * 24,
      last = end - Math.sign(v - y) * 24;
    return polyline(
      [
        [x, start],
        [x, first],
        [lane, first],
        [lane, last],
        [u, last],
        [u, end],
      ],
      round,
    );
  }
  if (a.y !== b.y && a.x !== b.x) {
    const lane = (start + end) / 2;
    return polyline(
      [
        [x, start],
        [x, lane],
        [u, lane],
        [u, end],
      ],
      round,
    );
  }
  return null;
}

// Preserve the chosen port until moving a card puts its partner behind that port.
function facing(side, dx, dy) {
  if (!side) return null;
  const [nx, ny] = normals[side];
  return dx * nx + dy * ny >= 0 ? side : null;
}

export function connectionPath(a, b, edge = {}, grid = false) {
  const [ax, ay] = center(a),
    [bx, by] = center(b),
    dx = bx - ax,
    dy = by - ay;
  const fromSide = !grid && facing(edge.fromSide, dx, dy);
  const toSide = !grid && facing(edge.toSide, -dx, -dy);
  if (edge.shape === "straight") {
    const start = fromSide ? anchor(a, fromSide) : ray(a, dx, dy);
    const end = toSide ? anchor(b, toSide) : ray(b, -dx, -dy);
    return polyline([start, end], false);
  }
  if (grid) {
    const detour = gridDetour(a, b, edge.shape !== "orthogonal");
    if (detour) return detour;
  }
  const horizontal = grid
    ? a.y === b.y
    : Math.abs(dx) - (a.width + b.width) / 2 >= Math.abs(dy) - (a.height + b.height) / 2;
  const auto = horizontal ? (dx >= 0 ? "right" : "left") : dy >= 0 ? "bottom" : "top";
  const from = fromSide || auto,
    to = toSide || opposite[auto];
  const start = anchor(a, from),
    end = anchor(b, to);
  const [x, y] = start,
    [u, v] = end;
  const [sx, sy] = normals[from],
    [tx, ty] = normals[to];
  const gapX = (u - x) * sx,
    gapY = (v - y) * sy;
  const span = Math.hypot(u - x, v - y);
  const reach = Math.min(150, span * 0.45);
  if (edge.shape !== "orthogonal") {
    const c = away(start, from, reach),
      f = away(end, to, reach);
    const label = start.map((p, i) => (p + 3 * c[i] + 3 * f[i] + end[i]) / 8);
    return {
      d: "M " + start.join(" ") + " C " + c.join(" ") + ", " + f.join(" ") + ", " + end.join(" "),
      label,
    };
  }
  if (from === opposite[to] && gapX + gapY >= 0) {
    const mx = (x + u) / 2,
      my = (y + v) / 2;
    if (x === u || y === v) return polyline([start, end]);
    return polyline(sx ? [start, [mx, y], [mx, v], end] : [start, [x, my], [u, my], end]);
  }
  if (from === to) {
    const lane = sx
      ? sx > 0
        ? Math.max(x, u) + 24
        : Math.min(x, u) - 24
      : sy > 0
        ? Math.max(y, v) + 24
        : Math.min(y, v) - 24;
    return polyline(sx ? [start, [lane, y], [lane, v], end] : [start, [x, lane], [u, lane], end]);
  }
  if (gapX + gapY >= 0 && (x - u) * tx + (y - v) * ty >= 0)
    return polyline([start, sx ? [u, y] : [x, v], end]);
  const p = away(start, from, 20),
    q = away(end, to, 20);
  if (from === opposite[to]) {
    const lane = sx ? Math.min(a.y, b.y) - 16 : Math.min(a.x, b.x) - 16;
    return polyline(
      sx ? [start, p, [p[0], lane], [q[0], lane], q, end] : [start, p, [lane, p[1]], [lane, q[1]], q, end],
    );
  }
  return polyline([start, p, sx ? [p[0], q[1]] : [q[0], p[1]], q, end]);
}
