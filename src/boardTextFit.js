import { boxScales } from "./boardLayout.mjs";

// Start at the preferred size on every pass so growing after a shrink is reversible.
export function fitText(maximum, apply, fits) {
  apply(maximum);
  if (fits()) return;
  let high = maximum, low = high / 2;
  // Find a fitting interval even for very long lines or many paragraphs.
  while (low > maximum / 65536) {
    apply(low);
    if (fits()) break;
    high = low;
    low /= 2;
  }
  for (let i = 0; i < 8; i++) {
    const mid = (low + high) / 2;
    apply(mid);
    if (fits()) low = mid;
    else high = mid;
  }
  apply(low);
}

// Measure the actual wrapped label, including explicit line breaks. At very
// small sizes, scale a larger layout to avoid browser font-size rounding.
export function fitShapeTitle(frame, baseSize) {
  const label = frame.firstElementChild;
  const bounds = frame.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  fitText(baseSize, size => {
    const scale = Math.min(1, size / 4);
    frame.style.fontSize = Math.max(4, size) + "px";
    label.style.width = 100 / scale + "%";
    label.style.transform = scale === 1 ? "" : `scale(${scale})`;
  }, () => {
    const rect = label.getBoundingClientRect();
    return rect.height <= bounds.height + .001 && label.scrollWidth <= label.clientWidth &&
      label.scrollHeight <= label.clientHeight;
  });
}

// The inscribed rectangles keep the text clear of curved and diagonal edges.
export function shapePadding(node) {
  const fraction = node.shape === "diamond" ? .25 : node.shape === "ellipse" ? .15 : 0;
  const stroke = node.stroke === "transparent" ? 0 : node.weight / 2;
  return { fraction, x: stroke + (fraction ? 0 : 4), y: stroke + (fraction ? 0 : 2) };
}

// Measure the rendered lines, including inline formatting and soft wraps.
// A range over the whole editor would also include full-width block elements.
export function compactTextBox(box, node, zoom) {
  const shape = node.type === "shape";
  const lines = box.querySelectorAll(".cm-line, .shape-label > span");
  if (!lines.length || box.querySelector(".cm-gap")) return null;
  const range = new Range();
  let width = 0, height = 0;
  for (const line of lines) {
    range.selectNodeContents(line);
    width = Math.max(width, range.getBoundingClientRect().width / zoom);
    height += line.getBoundingClientRect().height / zoom;
  }
  if (shape) {
    const pad = shapePadding(node);
    width = (width + pad.x * 2) / (1 - 2 * pad.fraction);
    height = (height + pad.y * 2) / (1 - 2 * pad.fraction);
  } else {
    const head = box.querySelector(".board-box-head");
    const header = head.getBoundingClientRect().height / zoom;
    const field = box.querySelector(".sticky-text").getBoundingClientRect();
    // Reserve both borders even when the tiny selection uses an outline.
    // Keep the width if a separate title or PDF excerpt also needs room.
    width = head.hasAttribute("data-untitled") && !node.sourcePage
      ? Math.min(node.width, width + box.clientWidth + 2 - field.width / zoom) : node.width;
    const body = height + box.clientHeight + 2 - field.height / zoom - header;
    const fullHeader = header / boxScales(node).chrome;
    // The grab strip also shrinks with the box. Resolve its final height.
    height = Math.ceil(body + header);
    while (height > 1) {
      const next = Math.ceil(body + fullHeader * boxScales({ type: "sticky", width, height }).chrome);
      if (next >= height) break;
      height = next;
    }
  }
  // Shrink in place so the adjustment cannot collide with other boxes.
  width = Math.min(node.width, Math.ceil(width - .001));
  height = Math.min(node.height, Math.ceil(height - .001));
  if (width === node.width && height === node.height) return null;
  return { width, height, x: node.x + (node.width - width) / 2, y: node.y + (node.height - height) / 2 };
}
