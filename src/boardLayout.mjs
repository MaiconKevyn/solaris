import { t } from "../desktop/i18n.mjs";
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
  throw new Error(t("Não foi possível posicionar o bloco."));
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
export function limitMove(node, others, wanted) {
  let { x, y } = wanted;
  for (const other of others) {
    if (other.id === node.id || !intervalsOverlap(node.y, node.height, other.y, other.height)) continue;
    if (node.x + node.width <= other.x) x = Math.min(x, other.x - node.width);
    else if (other.x + other.width <= node.x) x = Math.max(x, other.x + other.width);
  }
  for (const other of others) {
    if (other.id === node.id || !intervalsOverlap(x, node.width, other.x, other.width)) continue;
    if (node.y + node.height <= other.y) y = Math.min(y, other.y - node.height);
    else if (other.y + other.height <= node.y) y = Math.max(y, other.y + other.height);
  }
  return { ...node, x, y };
}

export function resizeBox(node, others, direction, dx, dy) {
  const right = node.x + node.width;
  const bottom = node.y + node.height;
  let x1 = node.x, x2 = right, y1 = node.y, y2 = bottom;
  if (direction.includes("w")) x1 = Math.max(12, Math.min(right - 220, node.x + Math.round(dx)));
  if (direction.includes("e")) x2 = Math.max(node.x + 220, right + Math.round(dx));
  if (direction.includes("n")) y1 = Math.max(12, Math.min(bottom - 150, node.y + Math.round(dy)));
  if (direction.includes("s")) y2 = Math.max(node.y + 150, bottom + Math.round(dy));

  // Keep the opposite edge fixed when the dragged edge reaches another box.
  for (const other of others) {
    if (other.id === node.id || !intervalsOverlap(node.y, node.height, other.y, other.height)) continue;
    if (other.x >= right) x2 = Math.min(x2, other.x);
    else if (other.x + other.width <= node.x) x1 = Math.max(x1, other.x + other.width);
  }
  for (const other of others) {
    if (other.id === node.id || !intervalsOverlap(x1, x2 - x1, other.x, other.width)) continue;
    if (other.y >= bottom) y2 = Math.min(y2, other.y);
    else if (other.y + other.height <= node.y) y1 = Math.max(y1, other.y + other.height);
  }
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

export function nodesInRect(nodes, rect) {
  const rx = Math.min(rect.x1, rect.x2);
  const ry = Math.min(rect.y1, rect.y2);
  const rw = Math.abs(rect.x2 - rect.x1);
  const rh = Math.abs(rect.y2 - rect.y1);
  return nodes
    .filter((n) =>
      intervalsOverlap(n.x, n.width, rx, rw) &&
      intervalsOverlap(n.y, n.height, ry, rh),
    )
    .map((n) => n.id);
}

// Move a selected group as a rigid body while respecting board margins and unselected obstacles.
export function moveGroup(origNodes, selectedSet, rawDx, rawDy, snap = 0) {
  const moving = origNodes.filter((n) => selectedSet.has(n.id));
  if (!moving.length) return origNodes;
  const fixed = origNodes.filter((n) => !selectedSet.has(n.id));

  const minX = Math.min(...moving.map((n) => n.x));
  const minY = Math.min(...moving.map((n) => n.y));
  let dx = Math.round(rawDx);
  let dy = Math.round(rawDy);

  if (snap > 0) {
    dx = Math.round((minX + dx) / snap) * snap - minX;
    dy = Math.round((minY + dy) / snap) * snap - minY;
  }

  dx = Math.max(12 - minX, dx);
  dy = Math.max(12 - minY, dy);

  for (const node of moving) {
    for (const other of fixed) {
      if (!intervalsOverlap(node.y, node.height, other.y, other.height)) continue;
      if (dx > 0 && node.x + node.width <= other.x) {
        dx = Math.min(dx, other.x - (node.x + node.width));
      } else if (dx < 0 && other.x + other.width <= node.x) {
        dx = Math.max(dx, other.x + other.width - node.x);
      }
    }
  }

  for (const node of moving) {
    const nx = node.x + dx;
    for (const other of fixed) {
      if (!intervalsOverlap(nx, node.width, other.x, other.width)) continue;
      if (dy > 0 && node.y + node.height <= other.y) {
        dy = Math.min(dy, other.y - (node.y + node.height));
      } else if (dy < 0 && other.y + other.height <= node.y) {
        dy = Math.max(dy, other.y + other.height - node.y);
      }
    }
  }

  return origNodes.map((n) =>
    selectedSet.has(n.id) ? { ...n, x: n.x + dx, y: n.y + dy } : n,
  );
}

// Arrange selected nodes cleanly: "left" | "top" | "row" | "grid".
export function alignNodes(nodes, selectedSet, mode) {
  const picked = nodes.filter((n) => selectedSet.has(n.id));
  if (picked.length < 2) return nodes;
  const minX = Math.min(...picked.map((n) => n.x));
  const minY = Math.min(...picked.map((n) => n.y));
  const updated = new Map();

  if (mode === "left") {
    const byY = [...picked].sort((a, b) => a.y - b.y || a.x - b.x);
    let cursorY = minY;
    for (const n of byY) {
      const y = Math.max(n.y, cursorY);
      updated.set(n.id, { ...n, x: minX, y });
      cursorY = y + n.height + gap;
    }
  } else if (mode === "top" || mode === "row") {
    const byX = [...picked].sort((a, b) => a.x - b.x || a.y - b.y);
    let cursorX = minX;
    for (const n of byX) {
      const x = mode === "row" ? cursorX : Math.max(n.x, cursorX);
      updated.set(n.id, { ...n, x, y: minY });
      cursorX = x + n.width + gap;
    }
  } else if (mode === "grid") {
    const byPos = [...picked].sort((a, b) => a.y - b.y || a.x - b.x);
    const cols = Math.max(2, Math.ceil(Math.sqrt(byPos.length)));
    let curX = minX;
    let curY = minY;
    let rowMaxH = 0;
    byPos.forEach((n, idx) => {
      if (idx > 0 && idx % cols === 0) {
        curX = minX;
        curY += rowMaxH + gap;
        rowMaxH = 0;
      }
      updated.set(n.id, { ...n, x: curX, y: curY });
      curX += n.width + gap;
      rowMaxH = Math.max(rowMaxH, n.height);
    });
  }

  return nodes.map((n) => updated.get(n.id) || n);
}
