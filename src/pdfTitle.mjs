const clean = text => typeof text === "string" ? text.normalize("NFC")
  .replace(/[\u00ad\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "")
  .replace(/[\s\p{Cc}]+/gu, " ").trim() : "";
const key = text => text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const placeholders = new Set([
  "untitled", "no title", "sem titulo", "document", "documento", "documento sem titulo",
  "new document", "titulo", "title", "scan", "scanned document", "digitalizacao", "download",
  "unknown", "pdf", "main", "manuscript", "template", "default", "null", "undefined",
  "article", "original article", "research article", "open access", "preprint", "draft",
  "cover page", "full text", "camscanner", "scanned with camscanner", "scanned by camscanner",
]);
const sectionLabel = /^(?:\d+[.)]?\s*)?(?:abstract|resumo|introduction|introdução|keywords|palavras-chave|contents|sumário|references|referências)[.: —-]*$/i;

// PDF producers often store the source filename or a template label as Title.
function plausible(text) {
  if (!text || text.length > 1024 || !/\p{L}.*\p{L}/u.test(text)) return false;
  if (/[\ufffd\p{Co}]|https?:\/\/|www\.|\S+@\S+|^(?:doi\b|arxiv\b|isbn\b|issn\b|10\.\d{4,}\/)/iu.test(text)) return false;
  if (/^(?:[a-z]:[\\/]|[./\\]|file:|microsoft (?:word|powerpoint|excel)\b)|\.(?:docx?|pptx?|tex|dvi|indd|odt|rtf|ps)$/i.test(text)) return false;
  const label = text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  if (/^(?:folha|pagina|page)\s*\d+(?:\s*(?:de|of|\/)\s*\d+)?$/.test(label)) return false;
  if (placeholders.has(label.replace(/[\s_\d()-]+$/, "")) || sectionLabel.test(text)) return false;
  return /\s/.test(text) || (!/[_=]/.test(text) && text.replace(/\D/g, "").length < 5);
}

function pageLines(items, viewport) {
  const parts = [];
  for (const item of items) {
    const text = clean(item.str);
    if (!text || !item.height) continue;
    const [a, b, , , left, bottom] = item.transform;
    const [x, y] = viewport.convertToViewportPoint(left, bottom);
    const [endX, endY] = viewport.convertToViewportPoint(left + a, bottom + b);
    // Ignore vertical marginalia (e.g. arXiv identifiers) in displayed coordinates.
    if (Math.abs(endY - y) > Math.abs(endX - x) * 0.15 || y < 0 || y > viewport.height) continue;
    const scale = viewport.scale * (viewport.userUnit ?? 1);
    const size = item.height * scale;
    const right = x + item.width * scale;
    if (right > 0 && x < viewport.width) parts.push({ text, x, right, y, size });
  }
  const rows = [];
  for (const part of parts.sort((a, b) => a.y - b.y)) {
    const row = rows.at(-1);
    if (row && part.y - row[0].y < 0.25 * Math.min(part.size, row[0].size)) row.push(part);
    else rows.push([part]);
  }
  const lines = [];
  for (const row of rows) {
    let line;
    for (const part of row.sort((a, b) => a.x - b.x)) {
      const gap = line && part.x - line.right;
      if (!line || gap > 2 * line.size) {
        line = { ...part };
        lines.push(line);
      } else {
        line.text += (gap > 0.12 * line.size ? " " : "") + part.text;
        line.right = Math.max(line.right, part.right);
        line.size = Math.max(line.size, part.size);
      }
    }
  }
  return lines;
}

function pageHeading(lines, height, author) {
  // Estimate body type from the lower part of the page, away from the title.
  const sizes = lines.filter(line => line.y > height * 0.35 && line.text.length >= 20)
    .map(line => line.size).sort((a, b) => a - b);
  const body = sizes.length >= 3 ? sizes[Math.floor(sizes.length / 2)] : 0;
  const minimum = body ? Math.max(12, body * 1.23) : 16;
  const groups = [];
  for (const line of lines) {
    if (line.y > height * 0.6 || sectionLabel.test(line.text) || /^(?:abstract|resumo)\s*[:—-]/i.test(line.text)) break;
    if (line.size < minimum || line.y < height * 0.03 || key(line.text) === author) continue;
    const group = groups.at(-1);
    const prev = group?.last;
    // Join wrapped title lines with the same left edge or centre and type size.
    if (prev && Math.abs(line.size - prev.size) < prev.size * 0.09 &&
        line.y - prev.y > prev.size * 0.6 && line.y - prev.y < prev.size * 1.7 &&
        (Math.abs(line.x - prev.x) < prev.size ||
         Math.abs(line.x + line.right - prev.x - prev.right) < 2 * prev.size)) {
      group.text += (group.text.endsWith("-") ? "" : " ") + line.text;
      group.last = line;
    } else {
      groups.push({ text: line.text, size: line.size, y: line.y, last: line });
    }
  }
  const candidates = groups.filter(g => plausible(g.text) && key(g.text) !== author);
  // A large, single-word masthead above a full headline is usually the journal.
  const [best, other] = candidates
    .filter(g => candidates.length === 1 || g.y >= height * 0.1 || g.text.includes(" "))
    .sort((a, b) => b.size - a.size);
  if (!best || other?.size >= best.size * 0.94) return "";
  return best.text;
}

// Keep a single visible path component, including in wikilinks, and leave room
// for the original .pdf extension within a 255-byte filename.
function filenameStem(title) {
  const safe = title.replace(/(?:\.pdf)+$/i, "").replace(/[\\/:|]+/g, " - ").replace(/[#*?"<>[\]]/g, " ")
    .replace(/\s+/g, " ").replace(/^[.\s-]+|[.\s-]+$/g, "");
  let stem = "", bytes = 0;
  const encoder = new TextEncoder();
  for (const ch of safe) {
    bytes += encoder.encode(ch).length;
    if (bytes > 251) break;
    stem += ch;
  }
  return stem.trimEnd();
}

export function pdfTitleStem({ titles, author, items, viewport }) {
  const byline = key(clean(author));
  const candidates = titles.map(title => clean(title).replace(/\.pdf$/i, "").trim())
    .filter(title => plausible(title) && key(title) !== byline);
  const lines = pageLines(items, viewport);
  const top = lines.filter(line => line.y <= viewport.height * 0.6).map(line => key(line.text));
  const heading = pageHeading(lines, viewport.height, byline);
  // Prefer corroborated metadata (including punctuation and subtitle), then
  // the visible heading. A scan may only have the embedded document title.
  const headingKey = key(heading);
  const confirmed = candidates.find(title => {
    const id = key(title);
    if (headingKey.length > id.length && headingKey.startsWith(id)) return false;
    return top.includes(id) || (id.length >= 10 && top.join("").includes(id));
  });
  return filenameStem(confirmed || heading || candidates[0] || "");
}
