import { columnTracks, markdownColumns } from "./boardMarkdown.mjs";
import { BoardText } from "./BoardText";
import { restoreConnectors } from "./drawingGeometry.mjs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ShapeFace } from "./BoardShapes";
import { StickyText } from "./StickyNote";
import { fitShapeTitle, fitText } from "./boardTextFit";
import { Connections } from "./BoardConnections";
import { canvasAreas } from "./CanvasNavigation";
import { youtubeVideo } from "../desktop/youtube.mjs";
import { renderAnnotationSvg } from "./htmlAnnotations";
import { annotationExtent } from "./annotationGeometry";
import { getLanguage, t } from "../desktop/i18n.mjs";
import DOMPurify from "dompurify";
import { titleFontFamily } from "./BoxTitleSettings";
import { parseNotebook, sourceText } from "../desktop/notebook.mjs";
import { NotebookOutput } from "./NotebookOutput";
import { CodeContent } from "./Preview";
import { renderNoteExport } from "./renderNoteExport";
import {
  PAGE_WIDTH,
  PAGE_HEIGHT,
  PAGE_STRIDE,
  boxScales,
} from "./boardLayout.mjs";
import { isDarkHex, parseBoard } from "./Board";

function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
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
    .export-box-body[data-type="code"] pre { font-size: calc(13px * var(--code-scale)); }
    .tok-keyword { color: #a64b2a; font-weight: 600; }
    .tok-string { color: #15803d; }
    .tok-comment { color: #666; font-style: italic; }
    .tok-number { color: #2563eb; }
    .tok-flag { color: #7c3aed; }
    table { border-collapse: collapse; width: 100%; margin: 14px 0; }
    th, td { border: 1px solid #deded4; padding: 6px 10px; text-align: left; }
    img, svg { max-width: 100%; height: auto; }
    .export-note-columns { display: grid; gap: 20px; margin-block: 1.25em; overflow-wrap: anywhere; }
    .export-note-columns > div { min-width: 0; }
    .export-note-columns > div > :first-child { margin-top: 0; }
    .export-note-columns pre { white-space: pre-wrap; overflow-wrap: anywhere; }
    @media print, (max-width: 680px) { .export-note-columns { display: block; } }
    .export-board-grid { display: grid; grid-template-columns: repeat(var(--columns,2), minmax(0,1fr)); gap: 16px; padding: 20px; }
    .diagram { margin: 12px 0; text-align:center; break-inside:avoid; }
    .export-scene { display:block; margin:10px auto; overflow:hidden; }
    .export-scene + .export-scene { break-before:page; }
    .export-text { display:grid; align-items:center; min-width:0; break-inside:avoid; }
    .export-shape { position:relative; break-inside:avoid; }
    .export-box { display:flex; flex-direction:column; border: 1px solid #deded4; border-radius: 12px; background: #ffffff; overflow: hidden; break-inside: avoid; }
    .export-box-head { padding: 10px 14px; background: #f3f2ec; border-bottom: 1px solid #deded4; font-family: -apple-system, sans-serif; font-size: 13px; font-weight: 600; display: flex; justify-content: space-between; }
    .export-box-head.full-title { display: grid; }
    .export-box-head.full-title .export-box-title { grid-row: 2; overflow-wrap: anywhere; }
    .export-box-head.full-title .export-box-type { justify-self: end; }
    .export-box-body { padding: 12px; font-size: 13.5px; flex:1; min-height:0; overflow:hidden; }
    .export-box-body[data-type="sticky"] { padding: 0; }
    .export-box:has([data-type="sticky"]) { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    .export-box-body[data-type="markdown"] { padding: 55px 14px 12px; }
    .export-box-body .prose { font: 13.5px/1.5 Georgia, serif; overflow-wrap:anywhere; }
    .export-box-body .prose :is(h1,h2,h3) { line-height:1.18; text-wrap:balance; }
    .export-box-body .prose h1 { font-size:1.4em; font-weight:500; margin:0 0 .44em; }
    .export-box-body .prose h2 { font-size:1.38em; margin:1.3em 0 .35em; font-weight:600; border:0; padding:0; }
    .export-box-body .prose p { margin:.58em 0; text-wrap:pretty; }
    .export-box-body .prose { display:flow-root; }
    .export-box-body img { object-fit:contain; }
    .export-box-body a[title="solaris-card"] { display:flex; align-items:center; gap:10px; }
    .export-box-body a[title="solaris-card"] img { width:30%; height:70px; object-fit:cover; border-radius:6px; }
    .export-box-body svg[data-solaris-annotations] { max-width:none; }
    .export-scene .export-box-head { min-height:32px; align-items:center; padding:4px 10px; }
    .md-spacer { height:1em; }
    .task-list-item { list-style:none; }
    @media print { .export-scene { max-height: 235mm; break-inside:avoid; } }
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
  const { exportToSvg, displayElement } = await import("./drawingEngine");
  const svg = await exportToSvg({
    elements: restoreConnectors(scene.elements).map(displayElement),
    appState: {
      ...(scene.appState || {}),
      exportWithDarkMode: false,
      exportBackground: true,
    },
    files: scene.files || {},
    exportPadding: 16,
  });
  for(const text of svg.querySelectorAll('text[font-family^="Solaris"]')){
    const face=text.getAttribute("font-family");
    text.setAttribute("font-family","Arial, Helvetica, sans-serif");
    if(face.includes("Bold")) text.setAttribute("font-weight","bold");
    if(face.includes("Italic")) text.setAttribute("font-style","italic");
  }
  return DOMPurify.sanitize(svg.outerHTML, {
    USE_PROFILES: { svg: true, svgFilters: true },
  });
}

// Static HTML and PDF cannot run the board's ResizeObserver. Fit the same
// markup at the exported board dimensions before serializing the label.
function exportShape(node, { width, height }) {
  const box = document.createElement("div");
  Object.assign(box.style, {
    position: "fixed", visibility: "hidden", width: width + "px", height: height + "px",
  });
  const markup = renderToStaticMarkup(React.createElement(ShapeFace, { node }));
  box.innerHTML = markup;
  document.body.appendChild(box);
  try {
    const frame = box.querySelector(".shape-label");
    fitShapeTitle(frame, node.titleStyle.size);
    return parseFloat(frame.style.fontSize) === node.titleStyle.size ? markup : box.innerHTML;
  } finally {
    box.remove();
  }
}

function exportSticky(node, layout, scales, showTitle) {
  const text = renderToStaticMarkup(React.createElement(StickyText, { node, canvas: layout === "canvas" }));
  const source = node.sourcePage ? escapeHtml(node.file + " · " + t("p. {0}", node.sourcePage)) : "";
  const quote = node.quote ? `<div style="font-family:Georgia,serif"><mark>“${escapeHtml(node.quote)}”</mark></div>` : "";
  const markup = `<div style="padding:3px 6px;overflow-wrap:anywhere;font:16px/1.4 -apple-system,sans-serif">${source ? "<small>" + source + "</small>" : ""}${quote}${text}</div>`;
  if (layout === "grid") return markup;
  const frame = document.createElement("div");
  Object.assign(frame.style, {
    position: "fixed", visibility: "hidden", width: Math.max(1, node.width - 2) + "px",
    height: Math.max(1, node.height - 2 - (showTitle ? Math.max(32, node.titleStyle.size * 1.65 + 9) * scales.chrome : 0)) + "px",
  });
  frame.innerHTML = markup;
  document.body.appendChild(frame);
  try {
    fitText(scales.content, scale => { frame.firstChild.style.zoom = scale; },
      () => frame.scrollWidth <= frame.clientWidth && frame.scrollHeight <= frame.clientHeight);
    return frame.innerHTML;
  } finally {
    frame.remove();
  }
}

export async function buildExportHtml({
  kind,
  name,
  body,
  vault,
  prefs,
  entries,
  exportName,
  format,
  gridFrame,
}) {
  const title = name
    .split("/")
    .pop()
    .replace(/\.[^.]+$/, "");

  if (kind === "html") {
    return (
      body || wrapDocument(title, `<p>${t("Documento vazio.")}</p>`, prefs)
    );
  }

  if (kind === "notebook") {
    const book = parseNotebook(body);
    if (!book) throw new Error(t("Notebook inválido ou incompatível."));
    const parts = [];
    for (const cell of book.cells) {
      const source = sourceText(cell.source);
      if (cell.cell_type === "markdown") {
        parts.push(await renderNoteExport({ body: source, name, vault, entries, exportName, format }));
      } else {
        parts.push(renderToStaticMarkup(React.createElement(CodeContent, { code: source, language: "python" })));
        for (const output of cell.outputs || [])
          parts.push(renderToStaticMarkup(React.createElement(NotebookOutput, { output })));
      }
    }
    return wrapDocument(title, '<style>pre{white-space:pre-wrap;overflow-wrap:anywhere}.nb-plot,table{break-inside:avoid}</style>' + parts.join("\n"), prefs);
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
    const paged = board.layout === "pages";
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
      } else if (node.type === "code") {
        inner = renderToStaticMarkup(React.createElement("div", { style: { "--code-scale": node.codeZoom ?? 1 } },
          React.createElement(CodeContent, { code: node.text, language: node.language })));
      } else if (node.type === "markdown") {
        const columns = await Promise.all(markdownColumns(node).map(body =>
          renderNoteExport({ body, name, vault, entries, exportName })));
        inner = columns.length === 1 ? columns[0] :
          `<div style="display:grid;grid-template-columns:${columnTracks(columns.length, node.markdownWidths?.[columns.length])};gap:16px">${columns.join("")}</div>`;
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
        if (video)
          inner = `<p>${t("Vídeo externo")}</p><a href="${escapeHtml(video.link)}">${escapeHtml(video.link)}</a>`;
      } else if (node.type === "latex") {
        inner = `<p><strong>LaTeX</strong> · ${escapeHtml(node.file || t("Nenhum selecionado"))}</p>`;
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
        inner = await renderNoteExport({
          body: "~~~mermaid\n" + node.text + "\n~~~",
          name,
          vault,
          entries,
          exportName,
        });
      }
      const { font, size, align } = node.titleStyle;
      const scales = grid ? { chrome: 1, content: 1 } : boxScales(node);
      const fullTitle = align !== "left" || size > 16;
      const position = !grid
        ? ` style="position:absolute;left:${node.x}px;top:${node.y}px;width:${node.width}px;height:${node.height}px"`
        : node.type === "shape" && node.shape === "square"
          ? ` style="width:min(100%,220px);aspect-ratio:1;place-self:center"`
          : ` style="min-height:${Math.max(220, Math.min(node.height, 360))}px"`;
      if (node.type === "freeText") {
        const text = renderToStaticMarkup(React.createElement(BoardText, { node }));
        cards.push(`<section class="export-text"${position}>${text}</section>`);
        continue;
      }
      if (node.type === "shape") {
        const shape = exportShape(node, gridFrame?.boxes?.find(box => box.id === node.id) ?? node);
        cards.push(`<section class="export-shape"${position}>${shape}</section>`);
        continue;
      }
      if (node.type === "sticky") {
        const paper = node.backgroundColor || "#ffffff";
        const color = isDarkHex(paper) ? "#fafaf8" : "#20221e";
        const showTitle = node.title.trim() && !(board.layout === "canvas" && !node.customTitle && node.title === t("Post-it"));
        const text = exportSticky(node, board.layout, scales, showTitle);
        cards.push(`<section class="export-box"${position}>
          ${showTitle ? `<div class="export-box-head" style="background:${paper};color:${color};zoom:${scales.chrome}">
            <span class="export-box-title" style="width:100%;font-family:${titleFontFamily(font)};font-size:${size}px;text-align:${align}">${escapeHtml(node.title)}</span>
          </div>` : ""}
          <div class="export-box-body" data-type="sticky" style="position:relative;background:${paper};color:${color}">${text}${renderAnnotationSvg(node.annotations)}</div>
        </section>`);
        continue;
      }
      cards.push(`
        <section class="export-box"${position}>
          <div class="export-box-head${fullTitle ? " full-title" : ""}" style="zoom:${scales.chrome}">
            <span class="export-box-title" style="font-family:${titleFontFamily(font)};font-size:${size}px;text-align:${align}">${escapeHtml(node.title)}</span>
            <span class="export-box-type" style="opacity:0.65;text-transform:uppercase;font-size:11px;">${escapeHtml(node.type)}</span>
          </div>
          <div class="export-box-body" data-type="${escapeHtml(node.type)}" style="position:relative;zoom:${scales.content};background:${node.backgroundColor || "#fff"}"><div style="zoom:${node.markdownZoom || (node.type === "mermaid" ? node.diagramZoom : 1)}">${inner}</div>${renderAnnotationSvg(node.annotations)}</div>
        </section>
      `);
    }
    const links = page => renderToStaticMarkup(React.createElement(Connections, {
      boxes: grid ? gridFrame?.boxes || [] : board.nodes,
      edges: board.edges, grid, prefix: "export-arrow-" + page,
    }));
    let content;
    if (grid) {
      const extent = annotationExtent(worldInk);
      const width = Math.max(gridFrame?.width || 720, extent.width);
      const height = Math.max(gridFrame?.height || 360, extent.height);
      const tracks = gridFrame
        ? "grid-template-columns:" +
          gridFrame.columns +
          ";grid-template-rows:" +
          gridFrame.rows + ";gap:" + gridFrame.gap
        : "";
      content = `<svg class="export-scene" data-layout="grid" viewBox="0 0 ${width} ${height}" width="100%" xmlns="http://www.w3.org/2000/svg">
        <foreignObject width="${width}" height="${height}"><div xmlns="http://www.w3.org/1999/xhtml"
          class="export-board-grid" style="position:relative;isolation:isolate;${tracks}">
          <div style="position:absolute;inset:0;z-index:-1">${renderAnnotationSvg(worldInk)}</div>
          ${cards.join("")}</div></foreignObject>${links(0)}</svg>`;
    } else {
      const extent = annotationExtent(worldInk);
      for (const node of board.nodes) {
        extent.width = Math.max(extent.width, node.x + node.width);
        extent.height = Math.max(extent.height, node.y + node.height);
      }
      const width = paged
        ? Math.max(PAGE_WIDTH, extent.width)
        : Math.ceil(extent.width + 16);
      const height = paged ? PAGE_HEIGHT : Math.ceil(extent.height + 16);
      const count = paged
        ? Math.max(
            1,
            board.pageCount || 1,
            Math.ceil(extent.height / PAGE_STRIDE),
          )
        : 1;
      const frames = paged ? "" : canvasAreas(board.nodes).map(a =>
        `<rect x="${a.x-9}" y="${a.y-9}" width="${a.width+18}" height="${a.height+18}" rx="16" fill="none" stroke="${a.color}" stroke-width="2"/>
         <text x="${a.x}" y="${Math.max(15,a.y-16)}" fill="#272727" font-size="15">${escapeHtml(a.label)}</text>`
      ).join("");
      const worldHeight = paged ? count * PAGE_STRIDE : height;
      content = Array.from({ length: count }, (_, page) => {
        const top = page * PAGE_STRIDE;
        const relevant = cards.filter(
          (_, i) =>
            board.nodes[i].y < top + height &&
            board.nodes[i].y + board.nodes[i].height > top,
        );
        return `<svg class="export-scene" data-layout="${board.layout}" viewBox="0 ${top} ${width} ${height}" width="100%" xmlns="http://www.w3.org/2000/svg">
          <rect x="0" y="${top}" width="${width}" height="${height}" fill="#faf9f5"/>
          ${frames}
          <foreignObject width="${width}" height="${worldHeight}"><div xmlns="http://www.w3.org/1999/xhtml"
            style="position:relative;isolation:isolate;width:100%;height:100%"><div style="position:absolute;inset:0;z-index:-1">
            ${renderAnnotationSvg(worldInk)}</div>${relevant.join("")}</div></foreignObject>${links(page)}</svg>`;
      }).join("");
    }
    return wrapDocument(
      title,
      `<h1>${escapeHtml(title)}</h1><div class="export-meta">${t("Exportado do Solaris · Quadro Modular")} (${board.nodes.length} boxes)</div>${content}`,
      prefs,
    );
  }

  const proseHtml = await renderNoteExport({
    body,
    name,
    entries,
    vault,
    exportName,
    format: { ...format, noteColumns: { exporting: true } },
  });
  return wrapDocument(title, proseHtml, prefs);
}
