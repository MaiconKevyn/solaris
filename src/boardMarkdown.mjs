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
