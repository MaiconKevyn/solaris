export function highlighterOpacity(value) {
  return Number.isFinite(value) ? Math.max(0.05, Math.min(1, value)) : 0.36;
}
