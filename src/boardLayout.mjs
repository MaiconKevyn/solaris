import { t } from "../desktop/i18n.mjs";
const margin = 36;
const gap = 20;

export const PAGE_WIDTH = 960;
export const PAGE_HEIGHT = 1240;
export const PAGE_GAP = 44;
export const PAGE_STRIDE = PAGE_HEIGHT + PAGE_GAP;
export const PAGE_PAD = 24;

function snapYIntoPage(y, boxHeight) {
  const safeTop = Math.max(PAGE_PAD, y);
  if (boxHeight > PAGE_HEIGHT - PAGE_PAD * 2) return safeTop;
  const pageIdx = Math.floor(safeTop / PAGE_STRIDE);
  const pageStart = pageIdx * PAGE_STRIDE;
  const pageEnd = pageStart + PAGE_HEIGHT - PAGE_PAD;
  if (safeTop < pageStart + PAGE_PAD) return pageStart + PAGE_PAD;
  if (safeTop + boxHeight > pageEnd) return (pageIdx + 1) * PAGE_STRIDE + PAGE_PAD;
  return safeTop;
}

export function computeInfiniteCanvasBounds(nodes, currentExtent, viewport = {}) {
  const zoom = Math.max(0.25, viewport.zoom || 1);
  const vpW = (viewport.clientWidth || 1100) / zoom;
  const vpH = (viewport.clientHeight || 720) / zoom;
  const scrollRight = ((viewport.scrollLeft || 0) + (viewport.clientWidth || 1100)) / zoom;
  const scrollBottom = ((viewport.scrollTop || 0) + (viewport.clientHeight || 720)) / zoom;

  const minW = Math.max(2200, Math.ceil(vpW + 900));
  const minH = Math.max(1600, Math.ceil(vpH + 800));

  let w = Math.max(minW, currentExtent?.w || 0);
  let h = Math.max(minH, currentExtent?.h || 0);

  for (const n of nodes || []) {
    w = Math.max(w, Math.ceil(n.x + n.width + 640));
    h = Math.max(h, Math.ceil(n.y + n.height + 640));
  }

  const threshold = 480 / zoom;
  if (scrollRight >= w - threshold) {
    w = Math.ceil(Math.max(w + 1000, scrollRight + 1000));
  }
  if (scrollBottom >= h - threshold) {
    h = Math.ceil(Math.max(h + 900, scrollBottom + 900));
  }
  return { w, h };
}

export function computePageCount(nodes, storedPageCount = 2, viewport = {}) {
  const zoom = Math.max(0.25, viewport.zoom || 1);
  let count = Math.max(2, Number.isFinite(storedPageCount) ? Math.floor(storedPageCount) : 2);
  for (const n of nodes || []) {
    const bottom = n.y + n.height + PAGE_PAD;
    const needed = Math.max(1, Math.floor(bottom / PAGE_STRIDE) + 1);
    if (needed > count) count = needed;
  }
  const scrollBottom = ((viewport.scrollTop || 0) + (viewport.clientHeight || 720)) / zoom;
  const totalHeight = count * PAGE_STRIDE - PAGE_GAP;
  if (scrollBottom >= totalHeight - PAGE_HEIGHT * 0.55) {
    const neededForScroll = Math.floor((scrollBottom + PAGE_HEIGHT * 0.85) / PAGE_STRIDE) + 1;
    count = Math.max(count + 1, neededForScroll);
  }
  return count;
}

export function activePageIndex(scrollTop, clientHeight, zoom, pageCount) {
  const z = Math.max(0.25, zoom || 1);
  const centerWorldY = ((scrollTop || 0) + (clientHeight || 720) * 0.38) / z;
  const idx = Math.floor(Math.max(0, centerWorldY) / PAGE_STRIDE);
  return Math.max(0, Math.min(Math.max(0, (pageCount || 1) - 1), idx));
}

export function clampNodeToPageWidth(node, pageWidth = PAGE_WIDTH) {
  const maxW = Math.max(220, pageWidth - PAGE_PAD * 2);
  const width = Math.min(node.width, maxW);
  const x = Math.max(PAGE_PAD, Math.min(pageWidth - PAGE_PAD - width, node.x));
  return { ...node, x, width };
}

export function fitNodesIntoPages(nodes, pageWidth = PAGE_WIDTH) {
  const fixed = [];
  const overflow = [];
  for (const node of nodes || []) {
    const maxW = Math.max(220, pageWidth - PAGE_PAD * 2);
    if (node.x >= PAGE_PAD / 2 && node.x + node.width <= pageWidth - PAGE_PAD / 2 && node.width <= maxW) {
      fixed.push(node);
    } else {
      overflow.push({ ...node, width: Math.min(node.width, maxW) });
    }
  }
  if (!overflow.length) return nodes;
  const moved = new Map();
  for (const node of overflow) {
    const pos = freePosition(fixed, node, pageWidth, { paginated: true });
    const next = { ...node, ...pos };
    fixed.push(next);
    moved.set(node.id, next);
  }
  return nodes.map((n) => moved.get(n.id) || n);
}

function intervalsOverlap(a, sizeA, b, sizeB) {
  return a < b + sizeB && b < a + sizeA;
}

function overlaps(a, b) {
  return intervalsOverlap(a.x, a.width, b.x, b.width) &&
    intervalsOverlap(a.y, a.height, b.y, b.height);
}

// Try each available row from top to bottom, jumping past occupied intervals.
export function freePosition(nodes, box, canvasWidth = 1100, options = null) {
  const paginated = Boolean(options?.paginated);
  const pad = paginated ? PAGE_PAD : margin;
  const originX = Math.max(0, Math.round(options?.minX || 0));
  const originY = Math.max(0, Math.round(options?.minY || 0));
  const right = Math.max(originX + canvasWidth - pad, originX + pad + box.width);
  const byX = [...nodes].sort((a, b) => a.x - b.x);
  const startY = paginated ? snapYIntoPage(originY + pad, box.height) : originY + pad;
  const rows = new Set([startY]);
  for (const n of nodes) {
    const candidate = n.y + n.height + gap;
    if (candidate >= originY) {
      rows.add(paginated ? snapYIntoPage(candidate, box.height) : Math.max(pad, candidate));
    }
  }
  const tried = new Set();
  const queue = [...rows].sort((a, b) => a - b);
  while (queue.length) {
    const y = queue.shift();
    if (tried.has(y)) continue;
    tried.add(y);
    let x = originX + pad;
    for (const n of byX) {
      if (!intervalsOverlap(y, box.height, n.y - gap, n.height + 2 * gap)) continue;
      if (x + box.width + gap <= n.x) break;
      x = Math.max(x, n.x + n.width + gap);
    }
    if (x + box.width <= right) return { x, y };
    if (paginated) {
      const nextPageY = (Math.floor(y / PAGE_STRIDE) + 1) * PAGE_STRIDE + PAGE_PAD;
      if (!tried.has(nextPageY)) queue.push(nextPageY);
      queue.sort((a, b) => a - b);
    }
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

// The harmonic mean responds to either edge, with more weight on the shorter axis.
export function contentScale(width, height, baseWidth, baseHeight) {
  return 2 / (baseWidth / width + baseHeight / height);
}

// Scale the contents independently of the frame, handles and connection ports.
export function boxScales({ type, width, height, markdownBreaks, text }) {
  const chrome = Math.min(1, width / 220, height / 150);
  if (type === "sticky") return { chrome, content: 1 };
  if (type === "markdown") {
    // Extra space in a collection is for more entries, not larger thumbnails.
    if (markdownBreaks?.length || /https?:\/\//i.test(text)) return { chrome, content: chrome };
    return { chrome, content: Math.min(width / 220, height / 150, contentScale(width, height, 320, 240)) };
  }
  return { chrome, content: chrome };
}

export function resizeBox(node, others, direction, dx, dy, maxWidth = Infinity, leftEdge = 12) {
  const right = node.x + node.width;
  const bottom = node.y + node.height;
  // A single board unit keeps the frame selectable when the pointer crosses the opposite edge.
  let x1 = node.x, x2 = right, y1 = node.y, y2 = bottom;
  if (direction.includes("w")) x1 = Math.min(right - 1, Math.max(leftEdge, node.x + Math.round(dx)));
  if (direction.includes("e")) x2 = Math.max(node.x + 1, Math.min(maxWidth, right + Math.round(dx)));
  if (direction.includes("n")) y1 = Math.min(bottom - 1, Math.max(12, node.y + Math.round(dy)));
  if (direction.includes("s")) y2 = Math.max(node.y + 1, bottom + Math.round(dy));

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
export function moveGroup(origNodes, selectedSet, rawDx, rawDy, snap = 0, maxWidth = Infinity, leftEdge = 12) {
  const moving = origNodes.filter((n) => selectedSet.has(n.id));
  if (!moving.length) return origNodes;
  const fixed = origNodes.filter((n) => !selectedSet.has(n.id));

  const minX = Math.min(...moving.map((n) => n.x));
  const maxRight = Math.max(...moving.map((n) => n.x + n.width));
  const minY = Math.min(...moving.map((n) => n.y));
  let dx = Math.round(rawDx);
  let dy = Math.round(rawDy);

  if (snap > 0) {
    dx = Math.round((minX + dx) / snap) * snap - minX;
    dy = Math.round((minY + dy) / snap) * snap - minY;
  }

  dx = Math.max(leftEdge - minX, dx);
  if (Number.isFinite(maxWidth)) {
    dx = Math.min(maxWidth - maxRight, dx);
  }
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
