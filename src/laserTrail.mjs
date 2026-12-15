export const LASER_TTL_MS = 950;

// Points are owned by the overlay, outside React state. Keep the exact tip
// separately so subpixel moves don't add noise to the path.
export function addSample(points, x, y, t) {
  if (![x, y, t].every(Number.isFinite)) return;
  const last = points.at(-1);
  if (last) {
    t = Math.max(t, last.t);
    if ((x - last.x) ** 2 + (y - last.y) ** 2 < 1) return;
  }
  points.push({ x, y, t });
}

export function trimTrail(points, now) {
  const cutoff = now - LASER_TTL_MS;
  let index = 0;
  while (index < points.length && points[index].t <= cutoff) index++;
  if (!index) return;
  const before = points[index - 1];
  points.splice(0, index);
  if (!points.length) return;
  // Interpolate the tail between samples, even for sparse trackpad events.
  const after = points[0];
  const amount = (cutoff - before.t) / (after.t - before.t);
  points.unshift({
    x: before.x + (after.x - before.x) * amount,
    y: before.y + (after.y - before.y) * amount,
    t: cutoff,
  });
}

export function trailOpacity(age) {
  const fade = Math.max(0, Math.min(1, (age / LASER_TTL_MS - 0.2) / 0.8));
  return 1 - fade * fade * (3 - 2 * fade);
}

// Round each corner with a tangent quadratic. Limit the radius so a fast
// direction change doesn't pull the stroke away from the point being shown.
export function traceTrail(path, points) {
  path.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1],
      p = points[i],
      next = points[i + 1];
    const dx = p.x - prev.x,
      dy = p.y - prev.y;
    const ex = next.x - p.x,
      ey = next.y - p.y;
    const before = Math.min(0.5, 12 / Math.hypot(dx, dy));
    const after = Math.min(0.5, 12 / Math.hypot(ex, ey));
    path.lineTo(p.x - before * dx, p.y - before * dy);
    path.quadraticCurveTo(p.x, p.y, p.x + after * ex, p.y + after * ey);
  }
  const end = points.at(-1);
  path.lineTo(end.x, end.y);
}
