import { contentScale } from "./boardLayout.mjs";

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
export function fitShapeTitle(frame, baseSize, reference) {
  const label = frame.firstElementChild;
  const bounds = frame.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  // Use layout dimensions so zoom does not get counted twice. The manual
  // font size applies at the default dimensions of this kind of shape.
  const box = frame.parentElement;
  const scaleFactor = contentScale(box.clientWidth, box.clientHeight, reference.width, reference.height);
  fitText(baseSize * scaleFactor, size => {
    const scale = Math.min(1, size / 4);
    frame.style.fontSize = Math.max(4, size) + "px";
    label.style.width = 100 / scale + "%";
    label.style.transform = scale === 1 ? "" : `scale(${scale})`;
  }, () => {
    const rect = label.getBoundingClientRect();
    return rect.height <= bounds.height && label.scrollWidth <= label.clientWidth &&
      label.scrollHeight <= label.clientHeight;
  });
}
