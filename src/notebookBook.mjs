import { newCell, sourceText } from "../desktop/notebook.mjs";

// Only scan Markdown lines, without rendering offscreen cells or reading outputs.
const cache = new WeakMap();
function headings(cell) {
  if (cell.cell_type !== "markdown") return [];
  if (cache.has(cell)) return cache.get(cell);
  const entries = [];
  let fence,
    ordinal = 0;
  for (const [index, raw] of sourceText(cell.source).split(/\r?\n/).entries()) {
    if (fence) {
      if (fence.test(raw)) fence = null;
      continue;
    }
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(raw)?.[1];
    if (marker) {
      fence = new RegExp("^ {0,3}" + marker[0] + "{" + marker.length + ",}\\s*$");
      continue;
    }
    const match = /^( {0,3}(#{2,3})[ \t]+)(\S.*)$/.exec(raw);
    if (!match) continue;
    let text = match[3].trimEnd();
    if (text.endsWith("#")) {
      const unmarked = text.replace(/#+$/, "");
      if (!unmarked) continue;
      if (/\s$/.test(unmarked)) text = unmarked.trimEnd();
    }
    const chapter = match[2] === "##";
    const number = (
      chapter ? /^(\d{1,3})\s*[./:–—-]\s+(?=\S)/ : /^(\d+\.\d+)(?:\s*[./:–—-])?\s+(?=\S)/
    ).exec(text);
    const prefix = number?.[0] || "";
    const key = chapter ? ordinal++ : null;
    entries.push({
      cell: cell.id,
      line: index + 1,
      raw,
      key,
      chapter,
      prefix,
      title: text.slice(prefix.length),
      start: match[1] + prefix,
      end: match[3].slice(text.length),
      explicit: number?.[1],
      options: chapter ? cell.metadata?.solaris_chapters?.[key] : undefined,
    });
  }
  cache.set(cell, entries);
  return entries;
}

export function bookOutline(cells) {
  const entries = cells.flatMap(headings);
  // A numbered series can follow unnumbered introductory headings (SEAM).
  const first = entries.findIndex((h) => h.chapter && Number(h.explicit) === 1);
  const chapters = [],
    byCell = new Map();
  let current,
    section = 0;
  for (const [index, h] of entries.entries()) {
    if (index < first && !h.options && !current) continue;
    if (h.chapter) {
      const number = Number(h.explicit) || (current?.number ?? 0) + 1;
      const options = h.options || {};
      current = {
        ...h,
        number,
        label: String(number).padStart(2, "0"),
        subtitle: typeof options.subtitle === "string" ? options.subtitle : "",
        color: ["violet", "sky", "mint", "pink", "gold"].includes(options.color)
          ? options.color
          : "auto",
        font: ["serif", "sans"].includes(options.font) ? options.font : "auto",
        scale: [0.85, 1.15].includes(options.scale) ? options.scale : 1,
      };
      chapters.push(current);
      section = 0;
    }
    if (!current) continue;
    if (!byCell.has(h.cell)) byCell.set(h.cell, []);
    if (!h.chapter) section = Number(h.explicit?.split(".")[1]) || section + 1;
    byCell.get(h.cell).push(
      h.chapter
        ? current
        : {
            ...h,
            label: h.explicit || current.number + "." + section,
            color: current.color,
            font: current.font,
            scale: current.scale,
          },
    );
  }
  return { chapters, byCell };
}

export function writeChapter(cell, heading, { title, subtitle, section, color, font, scale }) {
  let source;
  if (heading) {
    const lines = sourceText(cell.source).split(/(\r?\n)/);
    lines[(heading.line - 1) * 2] = heading.start + title.trim() + heading.end;
    source = title.trim() === heading.title ? cell.source : lines.join("");
  } else {
    cell = newCell("markdown");
    source = "## " + title.trim() + (section?.trim() ? "\n\n### " + section.trim() : "");
  }
  const options = { subtitle: subtitle.trim(), color, font, scale };
  const solaris_chapters = { ...cell.metadata.solaris_chapters, [heading?.key ?? 0]: options };
  return { ...cell, source, metadata: { ...cell.metadata, solaris_chapters } };
}
