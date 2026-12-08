import { t } from "../desktop/i18n.mjs";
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
