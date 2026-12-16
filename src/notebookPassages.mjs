// Positions are UTF-16 offsets in the rendered text, matching DOM Range.
export function locateHighlight(text, mark) {
  if (
    !Number.isSafeInteger(mark?.start) ||
    mark.start < 0 ||
    typeof mark.quote !== "string" ||
    !mark.quote.trim()
  )
    return -1;
  if (text.startsWith(mark.quote, mark.start)) return mark.start;
  // Edits before a unique passage can shift it. Avoid guessing between duplicates.
  const index = text.indexOf(mark.quote);
  return index >= 0 && text.indexOf(mark.quote, index + 1) < 0 ? index : -1;
}

export function withHighlights(metadata, marks) {
  const next = { ...metadata };
  if (marks.length) next.solaris_highlights = marks;
  else delete next.solaris_highlights;
  return next;
}
