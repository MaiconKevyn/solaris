// Keep a single readable Markdown source for search, copy and older readers.
// Breaks point to blank lines between independently editable columns.
export function markdownColumns({ text, markdownBreaks }) {
  if (!Array.isArray(markdownBreaks) || markdownBreaks.length > 2) return [text];
  const columns = [];
  let start = 0;
  for (const end of markdownBreaks) {
    if (!Number.isInteger(end) || end < start || text.slice(end, end + 2) !== "\n\n") return [text];
    columns.push(text.slice(start, end));
    start = end + 2;
  }
  return [...columns, text.slice(start)];
}

export function columnPatch(columns) {
  let text = columns[0];
  const breaks = [];
  for (const column of columns.slice(1)) {
    breaks.push(text.length);
    text += "\n\n" + column;
  }
  return { text, markdownBreaks: breaks.length ? breaks : undefined };
}

export function resizeColumns(columns, count) {
  const next = columns.slice(0, count);
  if (count < columns.length) next[count - 1] = columns.slice(count - 1).filter(Boolean).join("\n\n");
  while (next.length < count) next.push("");
  return columnPatch(next);
}

// Keep each layout's proportions on the box, independent of canvas and preview zoom.
export const minColumnWidth = 12;

export function savedColumnWidths(value) {
  const layouts = {};
  for (const count of [2, 3]) {
    const widths = value?.[count];
    if (Array.isArray(widths) && widths.length === count &&
        widths.every(width => Number.isFinite(width) && width >= minColumnWidth) &&
        Math.abs(widths.reduce((sum, width) => sum + width, 0) - 100) < 0.001)
      layouts[count] = widths;
  }
  return Object.keys(layouts).length ? layouts : undefined;
}

export function columnTracks(count, widths) {
  return widths ? widths.map(width => `minmax(0,${width}fr)`).join(" ")
    : `repeat(${count},minmax(0,1fr))`;
}

export function shiftColumnDivider(widths, index, delta) {
  const left = widths[index], right = widths[index + 1];
  const change = Math.max(minColumnWidth - left, Math.min(right - minColumnWidth, delta));
  const next = [...widths];
  next[index] = left + change;
  next[index + 1] = right - change;
  return next;
}

// Preserve the exact link source (including its local image and query string).
// A card on its own list line takes the marker and checkbox with it.
export function cardBlock(text, { start, end }) {
  const line = text.lastIndexOf("\n", start - 1) + 1;
  const next = text.indexOf("\n", end);
  const limit = next < 0 ? text.length : text[next - 1] === "\r" ? next - 1 : next;
  const marker = text.slice(line, start);
  if (/^[ \t]*(?:(?:[-+*]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?)?$/.test(marker) &&
      !text.slice(end, limit).trim()) {
    return { start: line, end: limit, line: true };
  }
  return { start, end, line: false };
}

export function moveMarkdownCard(columns, from, to) {
  const source = columns[from.column], target = columns[to.column];
  if (source == null || target == null || from.start < 0 || from.end > source.length ||
      from.end <= from.start) return;
  const same = from.column === to.column;
  const block = cardBlock(source, from);
  const card = source.slice(block.start, block.end);
  const anchor = to.start == null ? null : cardBlock(target, to);
  let at = anchor ? (to.after ? anchor.end : anchor.start) : target.length;

  let { start, end } = block;
  if (block.line) {
    const after = source.slice(end).match(/^(?:\r?\n){1,2}/);
    const before = source.slice(0, start).match(/(?:\r?\n){1,2}$/);
    if (after) end += after[0].length;
    else if (before) start -= before[0].length;
  }
  if (same && at >= start && at <= end) return;
  const next = [...columns];
  next[from.column] = source.slice(0, start) + source.slice(end);
  if (same && at > end) at -= end - start;
  const left = next[to.column].slice(0, at), right = next[to.column].slice(at);
  const gap = target.includes("\r\n") ? "\r\n" : "\n";
  const separator = /^\s*(?:[-+*]|\d+[.)])\s/.test(card) ? gap : gap + gap;
  const before = !left || left.endsWith("\n") ? "" : separator;
  const after = !right || /^\r?\n/.test(right) ? "" : separator;
  next[to.column] = left + before + card + after + right;
  if (!next.every((text, index) => text === columns[index])) return columnPatch(next);
}
