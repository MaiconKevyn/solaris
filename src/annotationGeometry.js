export const shapeTools = ["rect", "ellipse", "line", "arrow"];

function arrowHead({ x, y, w, h, width }) {
  const length = Math.hypot(w, h);
  const head = Math.min(length / 2, Math.max(12, width * 4));
  const dx = length ? w * head / length : 0;
  const dy = length ? h * head / length : 0;
  const endX = x + w, endY = y + h;
  return [[endX - dx - dy / 2, endY - dy + dx / 2], [endX, endY], [endX - dx + dy / 2, endY - dy - dx / 2]];
}

export function shapePath(item) {
  const { x, y, w, h } = item;
  const x2 = x + w, y2 = y + h;
  if (item.kind === "ellipse") {
    const rx = Math.abs(w / 2), ry = Math.abs(h / 2);
    const cy = y + h / 2;
    return `M ${x} ${cy} A ${rx} ${ry} 0 1 0 ${x2} ${cy} A ${rx} ${ry} 0 1 0 ${x} ${cy} Z`;
  }
  let path = `M ${x} ${y} L ${x2} ${y2}`;
  if (item.kind === "arrow") path += " M " + arrowHead(item).map(p => p.join(" ")).join(" L ");
  return path;
}

function segmentDistance(x, y, [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}

export function nearAnnotation(x, y, mark, radius = 8) {
  const { w, h } = mark;
  let points = mark.points;
  if (mark.kind === "text") return false;
  if (mark.kind === "ellipse" && w && h) {
    const rx = Math.abs(w / 2), ry = Math.abs(h / 2);
    const dx = x - mark.x - w / 2, dy = y - mark.y - h / 2;
    const angle = Math.atan2(dy / ry, dx / rx);
    return Math.hypot(dx - rx * Math.cos(angle), dy - ry * Math.sin(angle)) <= radius + mark.width / 2;
  }
  if (shapeTools.includes(mark.kind)) {
    const ax = mark.x, ay = mark.y, bx = ax + w, by = ay + h;
    points = mark.kind === "rect"
      ? [[ax, ay], [bx, ay], [bx, by], [ax, by], [ax, ay]]
      : [[ax, ay], [bx, by]];
    if (mark.kind === "arrow") points.push(...arrowHead(mark));
  }
  return points?.some((p, i) => segmentDistance(x, y, points[i - 1] || p, p) <= radius + (mark.width || 4) / 2);
}

export function validAnnotation(mark) {
  if (!mark || typeof mark.id !== "string" || !/^#[\da-f]{6}$/i.test(mark.color)) return false;
  if (mark.kind === "pen" || mark.kind === "highlighter") {
    return Array.isArray(mark.points) && mark.points.length > 0 &&
      mark.points.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite));
  }
  if (![mark.x, mark.y].every(Number.isFinite)) return false;
  if (mark.kind === "text") return typeof mark.text === "string";
  return shapeTools.includes(mark.kind) && [mark.w, mark.h].every(Number.isFinite);
}

// The background can extend beyond the last box, including on an otherwise empty board.
export function annotationExtent(items = []) {
  let width = 0, height = 0;
  for (const item of items) {
    const points = item.points || [[item.x, item.y], [item.x + (item.w || 0), item.y + (item.h || 0)]];
    for (const [x, y] of points) {
      width = Math.max(width, x + (item.kind === "text" ? 190 : item.width || 4));
      height = Math.max(height, y + (item.kind === "text" ? 90 : item.width || 4));
    }
  }
  return { x: 0, y: 0, width, height };
}
