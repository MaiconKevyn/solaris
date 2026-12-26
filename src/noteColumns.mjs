import { fromMarkdown } from "mdast-util-from-markdown";
import { gfm } from "micromark-extension-gfm";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { minColumnWidth } from "./boardMarkdown.mjs";

const grammar = { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] };
const separator = "<!-- solaris:column -->";
const closing = "<!-- /solaris:columns -->";
const opening = /^<!-- solaris:columns (\d{1,2} \d{1,2}(?: \d{1,2})?)(?: w=(\d{1,3}))?(?: h=(\d{1,4}))?(?: id=([a-z0-9-]{1,48}))? -->$/;
export const heightLimits = [150, 1200];
export const widthLimits = [30, 100];
export const defaultHeight = 320;
export const equalWidths = count => count === 3 ? [34, 33, 33] : [50, 50];

function header({ widths, width = 100, height = defaultHeight, id }) {
  return `<!-- solaris:columns ${widths.join(" ")}` +
    (width === 100 ? "" : ` w=${width}`) +
    (height === defaultHeight ? "" : ` h=${height}`) +
    (id ? ` id=${id}` : "") + " -->";
}

function layout(marker) {
  const match = opening.exec(marker);
  if (!match) return;
  const widths = match[1].split(" ").map(Number);
  const width = Number(match[2] ?? 100), height = Number(match[3] ?? defaultHeight);
  if (width < widthLimits[0] || width > widthLimits[1] ||
      height < heightLimits[0] || height > heightLimits[1] ||
      Math.min(...widths) < minColumnWidth || widths.reduce((a, b) => a + b) !== 100) return;
  return { widths, width, height, id: match[4] };
}

function encode(cells, size, gap) {
  const start = header(size);
  const text = start + gap + cells.join(gap + separator + gap) + gap + closing;
  return { text, caret: start.length + gap.length };
}

const lineGap = source => source.includes("\r\n") ? "\r\n\r\n" : "\n\n";
const start = node => node.position.start.offset;
const end = node => node.position.end.offset;
const reserved = value => /^<!-- \/?solaris:columns?\b/.test(value);

// Never split a list, fenced example, table or other top-level Markdown node.
// Insertions inside a paragraph without a selection go after that paragraph.
export function insertColumns(source, range, count, id) {
  if (count !== 2 && count !== 3) return;
  const nodes = fromMarkdown(source, grammar).children;
  let { start: a, end: b } = range;
  if (a < 0 || b < a || b > source.length) return;
  const intersects = node => start(node) < b && end(node) > a;
  const selected = nodes.filter(intersects);
  let depth = 0;
  for (const node of nodes) {
    if (start(node) >= b) break;
    if (node.type !== "html" || !reserved(node.value)) continue;
    if (intersects(node)) return;
    if (node.value === closing) depth = Math.max(0, depth - 1);
    else if (node.value.startsWith("<!-- solaris:columns ")) depth++;
  }
  if (depth) return;
  const cells = Array(count).fill("");
  if (range.command) {
    if (selected.length !== 1 || selected[0].type !== "paragraph" ||
        !/^[ \t]*$/.test(source.slice(source.lastIndexOf("\n", a - 1) + 1, a)) ||
        !/^[ \t]*(?:\r?\n|$)/.test(source.slice(b))) return;
    a = source.lastIndexOf("\n", a - 1) + 1;
  } else if (selected.length && a !== b) {
    a = start(selected[0]);
    b = end(selected.at(-1));
    const headings = selected.filter(n => n.type === "heading");
    const anchors = headings[0] === selected[0] && headings.length >= count ? headings : selected;
    // Slice original spans, including spacing within each column.
    const cuts = [a];
    for (let i = 1; i < count; i++) {
      const next = anchors[Math.ceil(i * anchors.length / count)];
      cuts.push(next ? start(next) : b);
    }
    cuts.push(b);
    for (let i = 0; i < count; i++) {
      const part = source.slice(cuts[i], cuts[i + 1]);
      cells[i] = i === count - 1 ? part : part.replace(/(?:\r?\n)+$/, "");
    }
  } else if (selected.length) {
    a = b = end(selected[0]);
  }
  const gap = lineGap(source);
  const prefix = a && !source.slice(0, a).endsWith(gap) ? gap : "";
  const suffix = b < source.length && !source.slice(b).startsWith(gap) ? gap : "";
  const block = encode(cells, { widths: equalWidths(count), id }, gap);
  return { source, start: a, end: b, text: prefix + block.text + suffix, caret: prefix.length + block.caret };
}

// Group only root-level raw comments after Markdown parsing. The original HAST
// nodes keep their positions, definitions, checkbox lines, links and search hits.
export function groupNoteColumns(root, sourceRange, options) {
  const out = [], nodes = root.children, ids = new Map();
  let open, index = 0;
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (node.type !== "raw" || !reserved(node.value)) continue;
    if (node.value.startsWith("<!-- solaris:columns ")) {
      if (open) { open.invalid = true; open.depth++; continue; }
      open = { size: layout(node.value), markers: [i], depth: 1 };
    } else if (open && node.value === separator) {
      open.markers.push(i);
    } else if (open && node.value === closing && --open.depth === 0) {
      const { size, markers, invalid } = open;
      open = null;
      if (!size || invalid || size.widths.length !== markers.length) continue;
      markers.push(i);
      const ranges = markers.map(m => sourceRange(nodes[m].position));
      if (ranges.some((r, j) => !r || r.source.slice(r.start, r.end) !== nodes[markers[j]].value)) continue;
      const { source, start, end: headerEnd } = ranges[0];
      const gap = lineGap(source);
      const cells = [], children = [];
      for (let j = 0; j < size.widths.length; j++) {
        const raw = source.slice(ranges[j].end, ranges[j + 1].start);
        const offset = raw.startsWith(gap) ? gap.length : 0;
        const value = raw.slice(offset);
        cells.push({ start: ranges[j].end + offset, text: value.endsWith(gap) ? value.slice(0, -gap.length) : value });
        children.push({ type: "element", tagName: "div", properties: {},
          children: nodes.slice(markers[j] + 1, markers[j + 1]) });
      }
      const id = size.id || "anonymous";
      const occurrence = ids.get(id) || 0;
      ids.set(id, occurrence + 1);
      const block = { size, cells, source, start, headerEnd, end: ranges.at(-1).end, key: id + ":" + occurrence };
      for (; index < markers[0]; index++) out.push(nodes[index]);
      out.push({ type: "element", tagName: "solaris-columns", properties: {}, data: { block, options }, children });
      index = i + 1;
    } else if (open && node.value !== closing) open.invalid = true;
  }
  if (index) root.children = out.concat(nodes.slice(index));
}

// A textarea normalizes line endings. Only replace the original cell span,
// keeping layout, neighboring columns and surrounding whitespace verbatim.
export function replaceColumnText({ source, cells }, index, value) {
  const { start, text } = cells[index];
  const newline = source.includes("\r\n") ? "\r\n" : "\n";
  return source.slice(0, start) + value.replace(/\r\n?|\n/g, newline) + source.slice(start + text.length);
}

export function resizeNoteBlock(block, size) {
  const { source, start, headerEnd: end } = block;
  return { source, start, end, text: header(size) };
}

export function changeColumnCount(block, count) {
  const { source, start, end, cells, size } = block;
  if (![1, 2, 3].includes(count) || count === cells.length) return;
  const gap = lineGap(source);
  const next = cells.slice(0, count).map(c => c.text);
  if (count < cells.length)
    next[count - 1] = cells.slice(count - 1).map(c => c.text).filter(Boolean).join(gap);
  while (next.length < count) next.push("");
  const text = count === 1 ? next[0] : encode(next, { ...size, widths: equalWidths(count) }, gap).text;
  return { source, start, end, text };
}
