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
