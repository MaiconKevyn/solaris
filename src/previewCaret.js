// Preview can add spacers for blank lines. Use its line map so identical
// paragraphs and repeated words still point into the right source block.
export function markPreviewSource(root, sourceLines) {
  function visit(node) {
    const start = node.position?.start;
    const line = sourceLines[start?.line];
    if (line && node.type === "element" && node.tagName !== "input") {
      node.properties["data-source-start"] = line + ":" + start.column;
    }
    node.children?.forEach(visit);
  }
  visit(root);
}

export function previewCaret(box, type, value, x, y) {
  const source = value.replace(/\r\n?/g, "\n");
  const caret = document.caretPositionFromPoint(x, y);
  const text = caret?.offsetNode;
  if (text?.nodeType !== Node.TEXT_NODE || !box.contains(text)) return source.length;
  if (type === "markdown") {
    const block = text.parentElement.closest("[data-source-start]");
    if (!block) return source.length;
    const [line, column] = block.dataset.sourceStart.split(":").map(Number);
    let start = 0;
    for (let i = 1; i < line; i++) start = source.indexOf("\n", start) + 1;
    start += column - 1;
    // Walk in reading order, skipping Markdown delimiters and generated UI.
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    for (let part; (part = walker.nextNode());) {
      if (part.parentElement.closest("button, .code-box-head")) continue;
      const at = source.indexOf(part.data, start);
      if (part === text) return at < 0 ? start : at + caret.offset;
      if (at >= 0) start = at + part.length;
    }
    return start;
  }
  const preview = type === "code" ? box.querySelector("pre code") : box.firstElementChild;
  if (!preview?.contains(text)) return source.length;
  const range = new Range();
  range.selectNodeContents(preview);
  range.setEnd(text, caret.offset);
  return range.toString().length;
}
