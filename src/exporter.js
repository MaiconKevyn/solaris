import { youtubeVideo } from "../desktop/youtube.mjs";
import { renderAnnotationSvg } from "./htmlAnnotations";
import { annotationExtent } from "./annotationGeometry";
import { getLanguage, t } from "../desktop/i18n.mjs";
import DOMPurify from "dompurify";
import { titleFontFamily } from "./BoxTitleSettings";
import { parseBoard } from "./Board";

function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function simpleMarkdownToHtml(md) {
  const lines = String(md || "").split("\n");
  const out = [];
  let inCode = false;
  let codeBuf = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      out.push("</ul>");
      inList = false;
    }
  };
  const inline = (s) =>
    escapeHtml(s)
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>")
      .replace(/`([^`]+)`/g, "<code>$1</code>");

  for (const line of lines) {
    if (line.trim().startsWith("```")) {
      closeList();
      if (inCode) {
        out.push(`<pre><code>${escapeHtml(codeBuf.join("\n"))}</code></pre>`);
        codeBuf = [];
        inCode = false;
      } else {
        inCode = true;
      }
      continue;
    }
    if (inCode) {
      codeBuf.push(line);
      continue;
    }
    if (/^###\s+/.test(line)) {
      closeList();
      out.push(`<h3>${inline(line.replace(/^###\s+/, ""))}</h3>`);
    } else if (/^##\s+/.test(line)) {
      closeList();
      out.push(`<h2>${inline(line.replace(/^##\s+/, ""))}</h2>`);
    } else if (/^#\s+/.test(line)) {
      closeList();
      out.push(`<h1>${inline(line.replace(/^#\s+/, ""))}</h1>`);
    } else if (/^[-*]\s+/.test(line)) {
      if (!inList) {
        out.push("<ul>");
        inList = true;
      }
      out.push(`<li>${inline(line.replace(/^[-*]\s+/, ""))}</li>`);
    } else if (/^>\s*/.test(line)) {
      closeList();
      out.push(`<blockquote>${inline(line.replace(/^>\s*/, ""))}</blockquote>`);
    } else if (!line.trim()) {
      closeList();
    } else {
      closeList();
      out.push(`<p>${inline(line)}</p>`);
    }
  }
  closeList();
  return out.join("\n");
}

function wrapDocument(title, bodyHtml, prefs) {
  const accent = prefs?.accent || "#b25b32";
  const font = prefs?.font || "serif";
  const width = prefs?.width || 720;
  return `<!doctype html>
<html lang="${getLanguage()}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <style>
    :root { --accent: ${accent}; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 40px 28px;
      font-family: ${font === "serif" ? 'Georgia, "Times New Roman", serif' : font === "monospace" ? "ui-monospace, Menlo, monospace" : '-apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif'};
      font-size: 16px;
      line-height: 1.65;
      color: #292b26;
      background: #fdfcf9;
    }
    main { max-width: ${Math.max(720, width)}px; margin: 0 auto; }
    h1, h2, h3 { line-height: 1.2; color: #1f211d; }
    h1 { font-size: 2.1em; margin-top: 0; }
    h2 { font-size: 1.4em; margin-top: 1.4em; border-bottom: 1px solid #e4e3da; padding-bottom: 4px; }
    a { color: var(--accent); }
    blockquote { border-left: 3px solid var(--accent); margin: 14px 0; padding: 6px 16px; color: #565850; background: #f5f4ee; border-radius: 0 6px 6px 0; }
    pre { background: #f3f2ec; padding: 14px; border-radius: 8px; overflow: auto; font-size: 13px; }
    code { font-family: ui-monospace, Menlo, monospace; background: #f3f2ec; padding: 2px 5px; border-radius: 4px; font-size: 0.88em; }
    pre code { background: transparent; padding: 0; }
    table { border-collapse: collapse; width: 100%; margin: 14px 0; }
    th, td { border: 1px solid #deded4; padding: 6px 10px; text-align: left; }
    img, svg { max-width: 100%; height: auto; }
    .export-board-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 16px; margin-top: 20px; }
    .export-box { border: 1px solid #deded4; border-radius: 12px; background: #ffffff; overflow: hidden; break-inside: avoid; }
    .export-box-head { padding: 10px 14px; background: #f3f2ec; border-bottom: 1px solid #deded4; font-family: -apple-system, sans-serif; font-size: 13px; font-weight: 600; display: flex; justify-content: space-between; }
    .export-box-head.full-title { display: grid; }
    .export-box-head.full-title .export-box-title { grid-row: 2; overflow-wrap: anywhere; }
    .export-box-head.full-title .export-box-type { justify-self: end; }
    .export-box-body { padding: 14px; font-size: 14px; }
    .export-meta { font-family: -apple-system, sans-serif; font-size: 12px; color: #62645c; margin-bottom: 24px; }
    .callout { border-left: 4px solid var(--accent); background: #f5f4ee; padding: 10px 14px; border-radius: 0 8px 8px 0; margin: 12px 0; }
    @media print { body { background: #ffffff; padding: 12px; } }
  </style>
</head>
<body>
  <main>
    ${bodyHtml}
  </main>
</body>
</html>`;
}

async function sceneToCleanSvg(scene) {
  if (!scene || !Array.isArray(scene.elements) || scene.elements.length === 0) {
    return `<p><em>${t("Cena Excalidraw vazia")}</em></p>`;
  }
  const { exportToSvg } = await import("@excalidraw/excalidraw");
  const svg = await exportToSvg({
    elements: scene.elements,
    appState: {
      ...(scene.appState || {}),
      exportWithDarkMode: false,
      exportBackground: true,
    },
    files: scene.files || {},
    exportPadding: 16,
  });
  return DOMPurify.sanitize(svg.outerHTML, {
    USE_PROFILES: { svg: true, svgFilters: true },
  });
}

export async function buildExportHtml({
  kind,
  name,
  body,
  vault,
  prefs,
  proseElement,
}) {
  const title = name.split("/").pop().replace(/\.[^.]+$/, "");

  if (kind === "html") {
    return body || wrapDocument(title, `<p>${t("Documento vazio.")}</p>`, prefs);
  }

  if (kind === "drawing") {
    let scene = null;
    try {
      scene = JSON.parse(body);
    } catch {
      scene = null;
    }
    const svgHtml = await sceneToCleanSvg(scene);
    return wrapDocument(
      title,
      `<h1>${escapeHtml(title)}</h1><div class="export-meta">${t("Exportado do Solaris · Desenho Excalidraw")}</div><div>${svgHtml}</div>`,
      prefs,
    );
  }

  if (kind === "board") {
    const board = parseBoard(body);
    if (!board) {
      return wrapDocument(title, `<p>${t("Quadro inválido.")}</p>`, prefs);
    }
    const grid = board.layout === "grid";
    const worldInk = grid ? board.gridAnnotations : board.annotations;
    const spatialInk = !grid && (worldInk?.length || board.nodes.some(n => n.annotations?.length));
    const cards = [];
    for (const node of board.nodes) {
      let inner = "";
      if (node.type === "excalidraw") {
        let scene = node.scene;
        if (!scene && node.file) {
          try {
            const res = await window.solaris.read(vault, node.file);
            scene = res?.content ? JSON.parse(res.content) : null;
          } catch {
            scene = null;
          }
        }
        inner = await sceneToCleanSvg(scene);
      } else if (node.type === "markdown") {
        inner = simpleMarkdownToHtml(node.text);
      } else if (node.type === "image" && node.file) {
        try {
          const dataUrl = await window.solaris.image(vault, node.file);
          inner = dataUrl
            ? `<img src="${dataUrl}" alt="${escapeHtml(node.title)}" />`
            : `<p>${escapeHtml(node.file)}</p>`;
        } catch {
          inner = `<p>${escapeHtml(node.file)}</p>`;
        }
      } else if (node.type === "youtube") {
        const video = youtubeVideo(node.videoUrl);
        if (video) inner = `<a href="${escapeHtml(video.link)}">${escapeHtml(video.link)}</a>`;
      } else if (node.type === "pdf") {
        inner = `<p><strong>${t("PDF vinculado:")}</strong> ${escapeHtml(node.file || t("Nenhum selecionado"))}</p>`;
      } else if (node.type === "html") {
        let htmlSrc = node.text || "";
        if (node.file) {
          try {
            const res = await window.solaris.read(vault, node.file);
            htmlSrc = res?.content || "";
          } catch {
            htmlSrc = "";
          }
        }
        inner = DOMPurify.sanitize(htmlSrc);
      } else if (node.type === "mermaid") {
        inner = `<pre><code>${escapeHtml(node.text)}</code></pre>`;
      }
      const { font, size, align } = node.titleStyle;
      const fullTitle = align !== "left" || size > 16;
      const position = spatialInk
        ? ` style="position:absolute;left:${node.x}px;top:${node.y}px;width:${node.width}px;height:${node.height}px"`
        : "";
      cards.push(`
        <section class="export-box"${position}>
          <div class="export-box-head${fullTitle ? " full-title" : ""}">
            <span class="export-box-title" style="font-family:${titleFontFamily(font)};font-size:${size}px;text-align:${align}">${escapeHtml(node.title)}</span>
            <span class="export-box-type" style="opacity:0.65;text-transform:uppercase;font-size:11px;">${escapeHtml(node.type)}</span>
          </div>
          <div class="export-box-body" style="position:relative">${inner}${renderAnnotationSvg(node.annotations)}</div>
        </section>
      `);
    }
    let content = `<div class="export-board-grid" style="position:relative">${renderAnnotationSvg(worldInk)}${cards.join("")}</div>`;
    if (spatialInk) {
      const extent = annotationExtent(worldInk);
      for (const node of board.nodes) {
        extent.width = Math.max(extent.width, node.x + node.width);
        extent.height = Math.max(extent.height, node.y + node.height);
      }
      const width = Math.ceil(extent.width + 16), height = Math.ceil(extent.height + 16);
      content = `<svg viewBox="0 0 ${width} ${height}" width="100%" xmlns="http://www.w3.org/2000/svg">
        <foreignObject width="${width}" height="${height}"><div xmlns="http://www.w3.org/1999/xhtml"
        style="position:relative;isolation:isolate;width:100%;height:100%"><div style="position:absolute;inset:0;z-index:-1">
        ${renderAnnotationSvg(worldInk)}</div>${cards.join("")}</div></foreignObject></svg>`;
    }
    return wrapDocument(
      title,
      `<h1>${escapeHtml(title)}</h1><div class="export-meta">${t("Exportado do Solaris · Quadro Modular")} (${board.nodes.length} boxes)</div>${content}`,
      prefs,
    );
  }

  // Markdown note
  let proseHtml = "";
  if (proseElement) {
    proseHtml = proseElement.innerHTML;
  } else {
    proseHtml = simpleMarkdownToHtml(body);
  }
  return wrapDocument(title, proseHtml, prefs);
}
