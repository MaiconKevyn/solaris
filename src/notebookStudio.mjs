import { standaloneImage } from "./notebookImages.mjs";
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

export function describeCells(cells, outline) {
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
    const standalone = standaloneImage(cell);
    return {
      standalone,
      cell,
      index,
      code,
      source,
      heading,
      images,
      entries: outline?.byCell.get(cell.id),
      title: standalone?.alt || headings[0] || clean(first),
    };
  });
}

export function makeStep(item) {
  return { cell: item.cell.id, code: item.code && !item.cell.outputs.length, notes: "" };
}

function figureSteps(items) {
  // A short route with one stop per figure. Keep a usable fallback for text-only books.
  if (!items.some((item) => item.images.length))
    return items.filter((item) => item.source.trim() || item.cell.outputs?.length).map(makeStep);
  // Keep attached diagrams in document order even when the route is plot-based.
  const attached = (item) => item.cell.attachments && item.source.includes("attachment:");
  const stops = items.flatMap((item) =>
    attached(item)
      ? [makeStep(item)]
      : item.images.map((image) => ({ ...makeStep(item), plot: image.position })),
  );
  const intro = items.find((item) => !item.code && item.source.trim());
  if (intro && !attached(intro) && intro.index < items.find((i) => i.images.length).index)
    stops.unshift({ ...makeStep(intro), cover: true });
  const last = items.at(-1);
  if (last && !last.code && !attached(last) && last !== intro && last.source.trim())
    stops.push(makeStep(last));
  return stops;
}

// Keep route references small. Recompute the boundaries against the current
// Markdown when a saved copy of the automatic route is presented again.
const cachedParts = new WeakMap();
function fragments(item) {
  if (cachedParts.has(item)) return cachedParts.get(item);
  const parts = new Map();
  let key = -1,
    start = 0;
  let sections = [];
  const lines = item.source.split(/\r?\n/);
  function body(end) {
    const source = lines.slice(start, end).join("\n");
    if (source.trim())
      parts.set("body" + key, {
        source,
        title: clean(source.trim().split("\n", 1)[0]),
        entries: sections,
      });
  }
  for (const h of item.entries) {
    if (!h.chapter) {
      sections.push({ ...h, line: h.line - start });
      continue;
    }
    body(h.line - 1);
    sections = [];
    key = h.key;
    parts.set("chapter" + key, {
      source: h.raw,
      entries: [{ ...h, line: 1 }],
      chapter: h,
      title: h.title,
    });
    start = h.line;
  }
  body(lines.length);
  cachedParts.set(item, parts);
  return parts;
}

export function highlights(items, useBook = true) {
  const sequence = figureSteps(items);
  if (!useBook || !items.some((item) => item.entries?.some((h) => h.chapter))) return sequence;
  const stops = new Map();
  for (const step of sequence) {
    if (!stops.has(step.cell)) stops.set(step.cell, []);
    stops.get(step.cell).push(step);
  }
  return items.flatMap((item) => {
    const original = stops.get(item.cell.id) || [];
    if (!item.entries?.some((h) => h.chapter)) return original;
    const steps = [];
    for (const [part, fragment] of fragments(item)) {
      if (fragment.chapter) steps.push({ ...makeStep(item), part });
      else if (original.length) steps.push({ ...original[0], part });
    }
    return steps;
  });
}

export function stepContent(item, step) {
  if (!item || !step.part) return item;
  if (!item.entries) return null;
  const fragment = fragments(item).get(step.part);
  return fragment ? { ...item, ...fragment } : null;
}

export function resolveSteps(items, steps) {
  const byId = new Map(items.map((item) => [item.cell.id, item]));
  return steps.flatMap((step) => {
    const item = stepContent(byId.get(step.cell), step);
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
