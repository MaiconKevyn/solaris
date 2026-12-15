import { sourceText } from "../desktop/notebook.mjs";

// Outputs are immutable. Reuse large data URLs across edits and laser updates.
const plots = new WeakMap();
export function plotSource(output) {
  if (!output || typeof output !== "object") return "";
  if (!plots.has(output)) plots.set(output, readPlot(output));
  return plots.get(output);
}
function readPlot(output) {
  for (const mime of ["image/png", "image/jpeg"]) {
    const bytes = sourceText(output?.data?.[mime]).replace(/\s/g, "");
    if (bytes && /^[a-zA-Z0-9+/]+=*$/.test(bytes)) return "data:" + mime + ";base64," + bytes;
  }
  return "";
}

function clean(text) {
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*#`]/g, "")
    .trim()
    .slice(0, 120);
}

export function describeCells(cells) {
  let heading = "";
  return cells.map((cell, index) => {
    const source = sourceText(cell.source);
    const code = cell.cell_type === "code";
    const headings = code ? [] : [...source.matchAll(/^#{1,4}\s+(.+)/gm)].map((m) => clean(m[1]));
    if (headings.length) heading = headings.at(-1);
    const first = source.split("\n").find((line) => line.trim()) || "";
    const images = [];
    if (code)
      cell.outputs.forEach((output, i) => {
        const url = plotSource(output);
        if (url) images.push({ cell: cell.id, position: i, url, heading });
      });
    return { cell, index, code, source, heading, images, title: headings[0] || clean(first) };
  });
}

export function makeStep(item) {
  return { cell: item.cell.id, code: item.code && !item.cell.outputs.length, notes: "" };
}

export function highlights(items) {
  // A short route with one stop per figure. Keep a usable fallback for text-only books.
  const stops = items.flatMap((item) =>
    item.images.map((image) => ({ ...makeStep(item), plot: image.position })),
  );
  if (!stops.length)
    return items.filter((item) => item.source.trim() || item.cell.outputs?.length).map(makeStep);
  const intro = items.find((item) => !item.code && item.source.trim());
  if (intro && intro.index < items.find((i) => i.images.length).index)
    stops.unshift({ ...makeStep(intro), cover: true });
  const last = items.at(-1);
  if (last && !last.code && last !== intro && last.source.trim()) stops.push(makeStep(last));
  return stops;
}

export function resolveSteps(items, steps) {
  const byId = new Map(items.map((item) => [item.cell.id, item]));
  return steps.flatMap((step) => {
    const item = byId.get(step.cell);
    if (!item) return [];
    const image = item.images.find((i) => i.position === step.plot);
    const cover = step.cover && /^#\s/.test(item.source);
    const source = cover ? item.source.split(/\n\s*\n/, 1)[0] : item.source;
    return [
      {
        ...item,
        source,
        cover,
        customTitle: step.title,
        notes: step.notes,
        showCode: item.code && step.code,
        image,
      },
    ];
  });
}

export function reorder(steps, index, offset) {
  const next = index + offset;
  if (index < 0 || next < 0 || index >= steps.length || next >= steps.length) return steps;
  const list = steps.slice();
  list.splice(next, 0, ...list.splice(index, 1));
  return list;
}

export function gesture(points) {
  if (points.length < 2) return null;
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y);
  const x = Math.min(...xs),
    y = Math.min(...ys),
    width = Math.max(...xs) - x,
    height = Math.max(...ys) - y;
  const a = points[0],
    b = points.at(-1);
  if (width > 48 && height < Math.min(16, width * 0.1) && Math.abs(b.x - a.x) > width * 0.9)
    return { type: "underline", x, y: y + height / 2, width, height: 0 };
  if (
    width < 40 ||
    height < 28 ||
    Math.hypot(a.x - b.x, a.y - b.y) > Math.min(width, height) * 0.38
  )
    return null;
  // Require the path to surround the center. Four occupied corners distinguish
  // rectangles from ellipses independently of the direction of the gesture.
  const corners = new Set(),
    sides = new Set();
  let inside = 0;
  for (const p of points) {
    const dx = (p.x - x) / width - 0.5,
      dy = (p.y - y) / height - 0.5;
    const quadrant = (dx > 0 ? 1 : 0) + (dy > 0 ? 2 : 0);
    sides.add(quadrant);
    if (Math.abs(dx) > 0.409 && Math.abs(dy) > 0.409) corners.add(quadrant);
    if (Math.hypot(dx, dy) < 0.29) inside++;
  }
  if (sides.size < 4 || inside > points.length * 0.15) return null;
  return { type: corners.size === 4 ? "zoom" : "ring", x, y, width, height };
}
