import { webUrl } from "./linkFormat.mjs";
import { youtubeVideo } from "../desktop/youtube.mjs";
import { t } from "../desktop/i18n.mjs";

const SUPPORTED_IMAGE_MIME_TO_EXT = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "image/avif": ".avif",
  "image/svg+xml": ".svg",
};

const SUPPORTED_IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|avif|svg)$/i;
const HTML_FILE_EXT_RE = /\.html?$/i;

export function isHtmlVaultEntry(entry) {
  if (!entry || typeof entry.name !== "string") return false;
  return entry.kind === "html" || HTML_FILE_EXT_RE.test(entry.name);
}

export function extractDroppedHtmlFiles(dataTransfer) {
  if (!dataTransfer?.files) return [];
  return Array.from(dataTransfer.files).filter((file) => {
    if (!file) return false;
    const type = String(file.type || "").toLowerCase();
    return type === "text/html" || HTML_FILE_EXT_RE.test(file.name || "");
  });
}

export function extractDraggedHtmlEntry(dataTransfer, entries = []) {
  if (!dataTransfer) return null;
  try {
    const raw = dataTransfer.getData("application/x-solaris-entry");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (isHtmlVaultEntry(parsed)) return { name: parsed.name, kind: parsed.kind || "html" };
    }
  } catch {
    // ignore malformed drag payload
  }
  const plain = String(dataTransfer.getData("text/plain") || "").trim();
  if (plain) {
    const match = (entries || []).find((e) => e.name === plain);
    if (match && isHtmlVaultEntry(match)) return match;
    if (HTML_FILE_EXT_RE.test(plain) && (entries || []).some((e) => e.name === plain)) {
      return { name: plain, kind: "html" };
    }
  }
  return null;
}

export function extractPastedImage(clipboardData) {
  if (!clipboardData) return null;
  const candidates = [];
  let hasUnsupportedImage = false;

  const items = clipboardData.items ? Array.from(clipboardData.items) : [];
  for (const item of items) {
    if (item?.kind !== "file") continue;
    const type = String(item.type || "").toLowerCase();
    const file = typeof item.getAsFile === "function" ? item.getAsFile() : null;
    if (SUPPORTED_IMAGE_MIME_TO_EXT[type] && file) {
      candidates.push({ file, mime: type, extension: SUPPORTED_IMAGE_MIME_TO_EXT[type] });
    } else if (file && SUPPORTED_IMAGE_EXT_RE.test(file.name || "")) {
      const ext = "." + file.name.split(".").pop().toLowerCase().replace("jpeg", "jpg");
      candidates.push({ file, mime: type || "", extension: ext });
    } else if (type.startsWith("image/")) {
      hasUnsupportedImage = true;
    }
  }

  if (!candidates.length && clipboardData.files) {
    for (const file of Array.from(clipboardData.files)) {
      if (!file) continue;
      const type = String(file.type || "").toLowerCase();
      if (SUPPORTED_IMAGE_MIME_TO_EXT[type]) {
        candidates.push({ file, mime: type, extension: SUPPORTED_IMAGE_MIME_TO_EXT[type] });
      } else if (SUPPORTED_IMAGE_EXT_RE.test(file.name || "")) {
        const ext = "." + file.name.split(".").pop().toLowerCase().replace("jpeg", "jpg");
        candidates.push({ file, mime: type || "", extension: ext });
      } else if (type.startsWith("image/")) {
        hasUnsupportedImage = true;
      }
    }
  }

  if (candidates.length) {
    // Prefer lossless PNG when multiple representations exist on the clipboard.
    const picked = candidates.find((c) => c.mime === "image/png") || candidates[0];
    return {
      file: picked.file,
      mime: picked.mime,
      extension: picked.extension,
      name: picked.file?.name || "",
      needsNativeFallback: false,
    };
  }

  if (hasUnsupportedImage) {
    return { file: null, mime: "", extension: ".png", name: "", needsNativeFallback: true };
  }
  return null;
}

export function computePastedImageBoxSize(naturalWidth, naturalHeight) {
  const CHROME_H = 88;
  const PAD = 16;
  if (!naturalWidth || !naturalHeight || naturalWidth <= 0 || naturalHeight <= 0) {
    return { width: 360, height: 280 };
  }
  const maxInnerW = 460;
  const maxInnerH = 340;
  const scale = Math.min(1, maxInnerW / naturalWidth, maxInnerH / naturalHeight);
  let innerW = Math.round(naturalWidth * scale);
  let innerH = Math.round(naturalHeight * scale);
  if (innerW < 220 && innerH < 160) {
    const up = Math.min(220 / innerW, 200 / innerH);
    innerW = Math.round(innerW * up);
    innerH = Math.round(innerH * up);
  }
  return {
    width: Math.max(260, Math.min(480, innerW + PAD)),
    height: Math.max(220, Math.min(430, innerH + CHROME_H)),
  };
}

const MERMAID_HEAD_RE =
  /^(?:flowchart(?:-v2|-elk)?|graph|sequenceDiagram|classDiagram(?:-v2)?|stateDiagram(?:-v2)?|erDiagram|gantt|pie|journey|gitGraph|mindmap|timeline|quadrantChart|requirementDiagram|C4Context|C4Container|C4Component|C4Dynamic|C4Deployment|sankey-beta|xychart-beta|block-beta|packet-beta|kanban|architecture-beta|radar-beta|zenuml)\b/i;

const MERMAID_LABELS = {
  flowchart: "Fluxograma",
  graph: "Grafo",
  sequencediagram: "Sequência",
  classdiagram: "Classes",
  statediagram: "Estados",
  erdiagram: "Entidade-Relacionamento",
  gantt: "Gantt",
  pie: "Pizza",
  journey: "Jornada",
  gitgraph: "Git Graph",
  mindmap: "Mapa Mental",
  timeline: "Linha do Tempo",
  quadrantchart: "Quadrante",
  xychart: "Gráfico XY",
};

function stripMermaidHeaderNoise(lines) {
  let i = 0;
  // Skip leading blank lines, %% comments/directives, and optional YAML frontmatter
  if (lines[0]?.trim() === "---") {
    const endIdx = lines.findIndex((l, idx) => idx > 0 && l.trim() === "---");
    if (endIdx > 0) i = endIdx + 1;
  }
  while (i < lines.length) {
    const t = lines[i].trim();
    if (!t || t.startsWith("%%")) {
      i++;
      continue;
    }
    break;
  }
  return lines[i]?.trim() || "";
}

function mermaidTitle(source) {
  const titleMatch = /^\s*title\s*[:\s]\s*(.+)$/im.exec(source);
  if (titleMatch) return titleMatch[1].trim().slice(0, 48);
  const firstCode = stripMermaidHeaderNoise(source.split(/\r?\n/));
  const head = firstCode.split(/[\s-]/)[0]?.toLowerCase() || "";
  return t(MERMAID_LABELS[head] || "Diagrama");
}

function unwrapMarkdownEscapes(source) {
  // Markdown copied as source can encode both indentation and hard line breaks.
  if (!/\\\r?\n|^[ \t]*&#x20;/im.test(source)) return source;
  return source
    .replace(/\\(?=\r?\n|$)/g, "")
    .replace(/^(?:[ \t]|&#x20;)+/gim, (indent) => indent.replace(/&#x20;/gi, " "))
    .replace(/([\]})])\\:::/g, "$1:::")
    .replace(/\\\*/g, "*");
}

export function detectPastedBoardContent(rawText) {
  const trimmed = String(rawText || "").trim();
  if (!trimmed) return null;

  const video = youtubeVideo(trimmed);
  if (video) return { type: "youtube", title: "YouTube", videoUrl: video.link, width: 480, height: 306 };

  const link = webUrl(trimmed);
  if (link) return { type: "markdown", title: link.hostname.replace(/^www\./, ""), text: trimmed, width: 340, height: 250 };

  const fenced = /^`{3,}\s*mermaid\s*\r?\n([\s\S]*?)\r?\n`{3,}\s*$/i.exec(trimmed);
  const source = fenced ? fenced[1].trim() : trimmed;
  const code = unwrapMarkdownEscapes(source);
  const header = stripMermaidHeaderNoise(code.split(/\r?\n/));
  if (code && (fenced || MERMAID_HEAD_RE.test(header))) {
    return {
      type: "mermaid",
      title: mermaidTitle(code),
      text: code,
      width: 460,
      height: 340,
    };
  }

  // Excalidraw JSON scene
  if (trimmed.startsWith("{") && trimmed.includes('"excalidraw"')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed?.type === "excalidraw" && Array.isArray(parsed.elements)) {
        return {
          type: "excalidraw",
          title: t("Desenho colado"),
          scene: parsed,
          width: 440,
          height: 320,
        };
      }
    } catch {
      // not valid JSON
    }
  }

  // Full HTML document
  if (/^(?:<!doctype\s+html|<html\b)/i.test(trimmed)) {
    return {
      type: "html",
      title: t("Bloco HTML"),
      text: trimmed,
      width: 420,
      height: 300,
    };
  }

  // Fallback: Markdown note box
  const firstLine = trimmed
    .split(/\r?\n/)
    .find((l) => l.trim())
    ?.replace(/^#+\s*/, "")
    .trim();
  return {
    type: "markdown",
    title: firstLine ? firstLine.slice(0, 36) : t("Nota colada"),
    text: trimmed,
    width: 340,
    height: 250,
  };
}
