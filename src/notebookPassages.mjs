import { checkColor } from "./drawingColors.mjs";

export const defaultHighlight = { color: "#ffe477", opacity: 0.85 };

// Only validated values from notebook metadata may reach a highlight CSS rule.
export function highlightStyle(value) {
  const color = value?.color;
  const opacity = value?.opacity;
  return {
    color:
      typeof color === "string" && /^#[a-f0-9]{6}$/i.test(color)
        ? color.toLowerCase()
        : defaultHighlight.color,
    opacity: Number.isFinite(opacity)
      ? Math.max(5, Math.min(100, Math.round(opacity * 100))) / 100
      : defaultHighlight.opacity,
  };
}

// Choose the text color against the translucent ink on this notebook's paper.
export function highlightPaint({ color, opacity }, paper) {
  const byte = (n) => Math.round(n).toString(16).padStart(2, "0");
  const bg = /^#[a-f0-9]{6}$/i.test(paper) ? paper : "#ffffff";
  const mixed = [1, 3, 5]
    .map((i) =>
      byte(
        parseInt(color.slice(i, i + 2), 16) * opacity +
          parseInt(bg.slice(i, i + 2), 16) * (1 - opacity),
      ),
    )
    .join("");
  return { backgroundColor: color + byte(255 * opacity), color: checkColor("#" + mixed) };
}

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
