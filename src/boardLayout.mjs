const margin = 36;
const gap = 20;

function intervalsOverlap(a, sizeA, b, sizeB) {
  return a < b + sizeB && b < a + sizeA;
}

function overlaps(a, b) {
  return intervalsOverlap(a.x, a.width, b.x, b.width) &&
    intervalsOverlap(a.y, a.height, b.y, b.height);
}

// Try each available row from top to bottom, jumping past occupied intervals.
export function freePosition(nodes, box, canvasWidth = 1100) {
  const right = Math.max(canvasWidth - margin, margin + box.width);
  const byX = [...nodes].sort((a, b) => a.x - b.x);
  const rows = new Set([margin]);
  for (const n of nodes) rows.add(Math.max(margin, n.y + n.height + gap));
  for (const y of [...rows].sort((a, b) => a - b)) {
    let x = margin;
    for (const n of byX) {
      if (!intervalsOverlap(y, box.height, n.y - gap, n.height + 2 * gap)) continue;
      if (x + box.width + gap <= n.x) break;
      x = Math.max(x, n.x + n.width + gap);
    }
    if (x + box.width <= right) return { x, y };
  }
  throw new Error("Não foi possível posicionar o bloco.");
}

export function hasOverlap(nodes) {
  return nodes.some((node, i) => nodes.some((other, j) => j < i && overlaps(node, other)));
}

export function separateBoxes(nodes, canvasWidth) {
  const fixed = [];
  const displaced = [];
  for (const node of nodes) {
    if (fixed.some((other) => overlaps(node, other))) displaced.push(node);
    else fixed.push(node);
  }
  const moved = new Map();
  for (const node of displaced) {
    const next = { ...node, ...freePosition(fixed, node, canvasWidth) };
    fixed.push(next);
    moved.set(node.id, next);
  }
  return nodes.map((n) => moved.get(n.id) || n);
}

// Clip each axis separately so a moving box can slide along its neighbour.
export function limitGesture(node, others, wanted, resizing) {
  let { x, y, width, height } = node;
  if (resizing) width = wanted.width;
  else x = wanted.x;
  for (const other of others) {
    if (other.id === node.id || !intervalsOverlap(y, height, other.y, other.height)) continue;
    if (node.x + node.width <= other.x) {
      if (resizing) width = Math.min(width, other.x - x);
      else x = Math.min(x, other.x - width);
    } else if (!resizing && other.x + other.width <= node.x) {
      x = Math.max(x, other.x + other.width);
    }
  }

  if (resizing) height = wanted.height;
  else y = wanted.y;
  for (const other of others) {
    if (other.id === node.id || !intervalsOverlap(x, width, other.x, other.width)) continue;
    if (node.y + node.height <= other.y) {
      if (resizing) height = Math.min(height, other.y - y);
      else y = Math.min(y, other.y - height);
    } else if (!resizing && other.y + other.height <= node.y) {
      y = Math.max(y, other.y + other.height);
    }
  }
  return { ...node, x, y, width, height };
}
