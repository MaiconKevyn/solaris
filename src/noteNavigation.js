// Select the exact original line in a wrapped textarea without moving focus.
export function revealLine(editor, paper, hit, text) {
  const lines = text.split("\n");
  const start = lines
    .slice(0, hit.line - 1)
    .reduce((n, s) => n + s.length + 1, 0);
  const at =
    lines[hit.line - 1]?.toLowerCase().indexOf(hit.term.toLowerCase()) ?? -1;
  if (editor && at >= 0) {
    const pos = start + at;
    editor.setSelectionRange(pos, pos + hit.term.length);
    const mirror = document.createElement("div");
    const style = getComputedStyle(editor);
    for (const prop of [
      "font",
      "lineHeight",
      "letterSpacing",
      "padding",
      "whiteSpace",
      "overflowWrap",
      "tabSize",
    ])
      mirror.style[prop] = style[prop];
    Object.assign(mirror.style, {
      position: "fixed",
      visibility: "hidden",
      width: editor.clientWidth + "px",
      top: "0",
      left: "0",
    });
    mirror.textContent = text.slice(0, pos) + "|";
    document.body.appendChild(mirror);
    editor.scrollTop = mirror.offsetHeight - editor.clientHeight / 2;
    mirror.remove();
  }
  if (!paper) return;
  const block = paper.querySelector("[data-search-line]");
  if (!block) return;
  const nodes = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  let target = block.getBoundingClientRect();
  for (let n; (n = nodes.nextNode()); ) {
    const offset = n.data.toLowerCase().indexOf(hit.term.toLowerCase());
    if (offset < 0) continue;
    const range = new Range();
    range.setStart(n, offset);
    range.setEnd(n, offset + hit.term.length);
    CSS.highlights.set("solaris-hit", new Highlight(range));
    target = range.getBoundingClientRect();
    break;
  }
  paper.scrollTop +=
    target.top -
    paper.getBoundingClientRect().top -
    paper.clientHeight / 2 +
    Math.min(target.height / 2, 25);
}
export function toggleTask(text, line) {
  const lines = text.split("\n");
  const i = line - 1;
  if (!lines[i]) return text;
  lines[i] = lines[i].replace(
    /^([\s>]*(?:[-*+]|\d+[.)])\s+\[)([ xX])\]/,
    (_, prefix, value) => prefix + (value === " " ? "x" : " ") + "]",
  );
  return lines.join("\n");
}
