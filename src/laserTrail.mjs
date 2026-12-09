export const LASER_TTL_MS = 950;
export const LASER_MAX_WIDTH = 7.5;
export const LASER_MIN_DIST = 2;

export function appendLaserPoint(strokes, strokeId, point, now = Date.now()) {
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return strokes;
  const next = Array.isArray(strokes) ? [...strokes] : [];
  let idx = next.findIndex((s) => s.id === strokeId);
  if (idx === -1) {
    next.push({
      id: strokeId,
      active: true,
      points: [{ x: point.x, y: point.y, t: now }],
    });
    return next;
  }
  const stroke = next[idx];
  const last = stroke.points[stroke.points.length - 1];
  if (last) {
    const dx = point.x - last.x;
    const dy = point.y - last.y;
    if (dx * dx + dy * dy < LASER_MIN_DIST * LASER_MIN_DIST) {
      // Refresh timestamp on stationary hold so the glowing dot stays alive.
      const updatedPoints = [...stroke.points];
      updatedPoints[updatedPoints.length - 1] = { x: last.x, y: last.y, t: now };
      next[idx] = { ...stroke, active: true, points: updatedPoints };
      return next;
    }
  }
  next[idx] = {
    ...stroke,
    active: true,
    points: [...stroke.points, { x: point.x, y: point.y, t: now }],
  };
  return next;
}

export function finishLaserStroke(strokes, strokeId) {
  if (!Array.isArray(strokes)) return [];
  return strokes.map((s) => (s.id === strokeId ? { ...s, active: false } : s));
}

export function pruneLaserStrokes(strokes, now = Date.now(), ttl = LASER_TTL_MS) {
  if (!Array.isArray(strokes) || !strokes.length) return [];
  const kept = [];
  for (const stroke of strokes) {
    const pts = stroke.points.filter((pt) => now - pt.t <= ttl);
    if (pts.length > 0 || stroke.active) {
      kept.push({ ...stroke, points: pts });
    }
  }
  return kept;
}

export function computeLaserSegment(ageMs, ttl = LASER_TTL_MS, progress = 1) {
  const life = Math.max(0, Math.min(1, 1 - ageMs / ttl));
  const taper = Math.max(0.15, Math.min(1, progress));
  const alpha = +(life * life * 0.95).toFixed(3);
  const width = +(Math.max(1.2, LASER_MAX_WIDTH * life * (0.35 + 0.65 * taper))).toFixed(2);
  return { alpha, width, life };
}

export function hasActiveLaserTrail(strokes) {
  return Array.isArray(strokes) && strokes.some((s) => s.active || s.points.length > 0);
}
