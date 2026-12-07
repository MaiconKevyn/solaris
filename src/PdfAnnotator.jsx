import React, { useCallback, useEffect, useRef, useState } from "react";
import * as pdfjsLib from "pdfjs-dist";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Eraser,
  Highlighter,
  LayoutGrid,
  Minus,
  PenTool,
  Redo2,
  Square,
  Trash2,
  Type,
  Undo2,
  ZoomIn,
  ZoomOut,
  X,
} from "lucide-react";

pdfjsLib.GlobalWorkerOptions.workerSrc = "solaris://app/pdf.worker.min.mjs";

const PEN_COLORS = [
  { label: "Preto", value: "#1c1d1a" },
  { label: "Azul", value: "#1d4ed8" },
  { label: "Vermelho", value: "#dc2626" },
  { label: "Verde", value: "#15803d" },
  { label: "Terracota", value: "#b25b32" },
];

const HIGHLIGHT_COLORS = [
  { label: "Amarelo", value: "#facc15" },
  { label: "Verde", value: "#4ade80" },
  { label: "Rosa", value: "#f472b6" },
  { label: "Azul", value: "#38bdf8" },
  { label: "Laranja", value: "#fb923c" },
];

const PEN_SIZES = [2.2, 4, 6.5];
const HIGHLIGHT_SIZES = [14, 22, 30];

function pointsToSmoothPath(pts) {
  if (!pts || pts.length === 0) return "";
  if (pts.length === 1) {
    const [x, y] = pts[0];
    return `M ${x.toFixed(1)} ${y.toFixed(1)} L ${(x + 0.1).toFixed(1)} ${(y + 0.1).toFixed(1)}`;
  }
  let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const midX = (pts[i][0] + pts[i + 1][0]) / 2;
    const midY = (pts[i][1] + pts[i + 1][1]) / 2;
    d += ` Q ${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)}, ${midX.toFixed(1)} ${midY.toFixed(1)}`;
  }
  const last = pts[pts.length - 1];
  d += ` L ${last[0].toFixed(1)} ${last[1].toFixed(1)}`;
  return d;
}

function pointNearStroke(px, py, item, threshold) {
  if (item.kind === "rect") {
    const x1 = Math.min(item.x, item.x + item.w);
    const x2 = Math.max(item.x, item.x + item.w);
    const y1 = Math.min(item.y, item.y + item.h);
    const y2 = Math.max(item.y, item.y + item.h);
    const pad = threshold;
    const onVert =
      (Math.abs(px - x1) <= pad || Math.abs(px - x2) <= pad) &&
      py >= y1 - pad &&
      py <= y2 + pad;
    const onHoriz =
      (Math.abs(py - y1) <= pad || Math.abs(py - y2) <= pad) &&
      px >= x1 - pad &&
      px <= x2 + pad;
    return onVert || onHoriz;
  }
  if (!Array.isArray(item.points)) return false;
  const tol = Math.max(threshold, (item.width || 4) * 0.75);
  const tolSq = tol * tol;
  for (const [x, y] of item.points) {
    const dx = px - x;
    const dy = py - y;
    if (dx * dx + dy * dy <= tolSq) return true;
  }
  return false;
}

function PdfPage({
  pdfDoc,
  pageNumber,
  zoom,
  editMode,
  tool,
  color,
  strokeWidth,
  straightHighlight,
  items,
  onAddItem,
  onEraseAt,
  onUpdateText,
  onDeleteItem,
  registerCanvas,
}) {
  const canvasRef = useRef(null);
  const svgRef = useRef(null);
  const [dims, setDims] = useState({ width: 680, height: 880, aspect: 1.294 });
  const [draft, setDraft] = useState(null);
  const erasingRef = useRef(false);

  useEffect(() => {
    let active = true;
    let renderTask = null;
    (async () => {
      const page = await pdfDoc.getPage(pageNumber);
      if (!active) return;
      const baseViewport = page.getViewport({ scale: 1 });
      const targetCssWidth = Math.round(baseViewport.width * 1.25 * zoom);
      const scale = targetCssWidth / baseViewport.width;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const viewport = page.getViewport({ scale: scale * dpr });
      const cssWidth = Math.round(viewport.width / dpr);
      const cssHeight = Math.round(viewport.height / dpr);
      setDims({
        width: cssWidth,
        height: cssHeight,
        aspect: cssHeight / cssWidth,
      });
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      canvas.style.width = cssWidth + "px";
      canvas.style.height = cssHeight + "px";
      const ctx = canvas.getContext("2d");
      renderTask = page.render({ canvasContext: ctx, viewport });
      await renderTask.promise;
      if (active) registerCanvas(pageNumber, canvas, cssWidth, cssHeight);
    })().catch(() => {});

    return () => {
      active = false;
      renderTask?.cancel?.();
    };
  }, [pdfDoc, pageNumber, zoom, registerCanvas]);

  const vbHeight = Math.round(1000 * dims.aspect);

  const getCoords = (e) => {
    const rect = svgRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 1000;
    const y = ((e.clientY - rect.top) / rect.height) * vbHeight;
    return [Math.max(0, Math.min(1000, x)), Math.max(0, Math.min(vbHeight, y))];
  };

  const handlePointerDown = (e) => {
    if (!editMode || e.button !== 0) return;
    if (e.target.closest(".pdf-text-note")) return;
    e.preventDefault();
    const [x, y] = getCoords(e);

    if (tool === "eraser") {
      erasingRef.current = true;
      onEraseAt(pageNumber, x, y);
      return;
    }

    if (tool === "text") {
      onAddItem(pageNumber, {
        id: "ann-" + crypto.randomUUID().slice(0, 8),
        kind: "text",
        x,
        y,
        color,
        text: "",
      });
      return;
    }

    e.currentTarget.setPointerCapture?.(e.pointerId);
    if (tool === "rect") {
      setDraft({
        id: "ann-" + crypto.randomUUID().slice(0, 8),
        kind: "rect",
        x,
        y,
        w: 0,
        h: 0,
        color,
        width: strokeWidth,
      });
      return;
    }

    setDraft({
      id: "ann-" + crypto.randomUUID().slice(0, 8),
      kind: tool, // "pen" | "highlighter"
      color,
      width: strokeWidth,
      points: [[x, y]],
    });
  };

  const handlePointerMove = (e) => {
    if (!editMode) return;
    if (erasingRef.current && tool === "eraser") {
      const [x, y] = getCoords(e);
      onEraseAt(pageNumber, x, y);
      return;
    }
    if (!draft) return;
    const [x, y] = getCoords(e);

    if (draft.kind === "rect") {
      setDraft((prev) => (prev ? { ...prev, w: x - prev.x, h: y - prev.y } : null));
      return;
    }

    setDraft((prev) => {
      if (!prev) return null;
      if (prev.kind === "highlighter" && (straightHighlight || e.shiftKey)) {
        const start = prev.points[0];
        return { ...prev, points: [start, [x, start[1]]] };
      }
      const last = prev.points[prev.points.length - 1];
      const dx = x - last[0];
      const dy = y - last[1];
      if (dx * dx + dy * dy < 3.5) return prev;
      return { ...prev, points: [...prev.points, [x, y]] };
    });
  };

  const handlePointerUp = () => {
    erasingRef.current = false;
    if (!draft) return;
    const finished = draft;
    setDraft(null);
    if (finished.kind === "rect") {
      if (Math.abs(finished.w) < 6 && Math.abs(finished.h) < 6) return;
    }
    onAddItem(pageNumber, finished);
  };

  const allVectorItems = draft ? [...items, draft] : items;
  const textItems = items.filter((i) => i.kind === "text");

  return (
    <div
      className="pdf-page-shell"
      data-page={pageNumber}
      style={{ width: dims.width, height: dims.height }}
    >
      <canvas ref={canvasRef} className="pdf-page-canvas" />
      <svg
        ref={svgRef}
        viewBox={`0 0 1000 ${vbHeight}`}
        className={
          "pdf-annot-svg" +
          (editMode ? ` editing tool-${tool}` : " readonly")
        }
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {allVectorItems.map((item) => {
          if (item.kind === "highlighter") {
            return (
              <path
                key={item.id}
                d={pointsToSmoothPath(item.points)}
                fill="none"
                stroke={item.color}
                strokeWidth={item.width || 22}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity="0.36"
                style={{ mixBlendMode: "multiply" }}
              />
            );
          }
          if (item.kind === "pen") {
            return (
              <path
                key={item.id}
                d={pointsToSmoothPath(item.points)}
                fill="none"
                stroke={item.color}
                strokeWidth={item.width || 3.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            );
          }
          if (item.kind === "rect") {
            const rx = Math.min(item.x, item.x + item.w);
            const ry = Math.min(item.y, item.y + item.h);
            const rw = Math.abs(item.w);
            const rh = Math.abs(item.h);
            return (
              <rect
                key={item.id}
                x={rx}
                y={ry}
                width={rw}
                height={rh}
                rx="6"
                fill={item.color}
                fillOpacity="0.12"
                stroke={item.color}
                strokeWidth={item.width || 3}
              />
            );
          }
          return null;
        })}
      </svg>

      {textItems.map((item) => (
        <div
          key={item.id}
          className={"pdf-text-note" + (editMode ? " editable" : "")}
          style={{
            left: `${(item.x / 1000) * 100}%`,
            top: `${(item.y / vbHeight) * 100}%`,
            borderColor: item.color,
          }}
        >
          {editMode ? (
            <>
              <textarea
                aria-label="Anotação de texto no PDF"
                autoFocus={!item.text}
                placeholder="Digite uma anotação…"
                rows={2}
                value={item.text}
                style={{ color: item.color }}
                onChange={(e) => onUpdateText(pageNumber, item.id, e.target.value)}
              />
              <button
                type="button"
                className="pdf-note-del"
                title="Remover nota"
                aria-label="Remover nota"
                onClick={() => onDeleteItem(pageNumber, item.id)}
              >
                <X size={11} />
              </button>
            </>
          ) : (
            item.text && (
              <div className="pdf-note-read" style={{ color: item.color }}>
                {item.text}
              </div>
            )
          )}
        </div>
      ))}

      <span className="pdf-page-badge">{pageNumber}</span>
    </div>
  );
}

export default function PdfAnnotator({
  vault,
  file,
  editMode,
  boards,
  onPinToBoard,
  onExportAnnotated,
  notify,
}) {
  const [pdfDoc, setPdfDoc] = useState(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [tool, setTool] = useState("pen");
  const [penColor, setPenColor] = useState(PEN_COLORS[0].value);
  const [highlightColor, setHighlightColor] = useState(HIGHLIGHT_COLORS[0].value);
  const [penSize, setPenSize] = useState(PEN_SIZES[1]);
  const [highlightSize, setHighlightSize] = useState(HIGHLIGHT_SIZES[1]);
  const [straightHighlight, setStraightHighlight] = useState(false);

  const [pagesData, setPagesData] = useState({});
  const [undoStack, setUndoStack] = useState([]);
  const [redoStack, setRedoStack] = useState([]);
  const [saveState, setSaveState] = useState("Salvo");
  const [targetBoard, setTargetBoard] = useState(boards[0]?.name || "");

  const scrollRef = useRef(null);
  const canvasesRef = useRef(new Map());
  const saveTimerRef = useRef(null);
  const latestPagesRef = useRef({});
  latestPagesRef.current = pagesData;

  const persistNow = useCallback(
    (dataToSave) => {
      clearTimeout(saveTimerRef.current);
      return window.solaris
        .saveAnnotations(vault, file, { pages: dataToSave })
        .then(() => setSaveState("Anotações salvas"))
        .catch((e) => setSaveState("Erro ao salvar: " + e.message));
    },
    [vault, file],
  );

  const scheduleSave = useCallback(
    (nextPages) => {
      setSaveState("Salvando anotações…");
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        persistNow(nextPages);
      }, 320);
    },
    [persistNow],
  );

  // Load PDF bytes + saved annotations
  useEffect(() => {
    let active = true;
    let loadingTask = null;
    let loadedDoc = null;
    setLoading(true);
    setError("");
    setPdfDoc(null);
    setUndoStack([]);
    setRedoStack([]);
    canvasesRef.current.clear();

    (async () => {
      const [bytes, saved] = await Promise.all([
        window.solaris.readPdfBytes(vault, file),
        window.solaris.readAnnotations(vault, file),
      ]);
      if (!active) return;
      setPagesData(saved?.pages || {});
      loadingTask = pdfjsLib.getDocument({ data: bytes });
      loadedDoc = await loadingTask.promise;
      if (!active) {
        await Promise.resolve(loadingTask?.destroy?.()).catch(() => {});
        return;
      }
      setPdfDoc(loadedDoc);
      setNumPages(loadedDoc.numPages);
      setCurrentPage(1);
      setLoading(false);
    })().catch((err) => {
      if (active) {
        setError(err?.message || "Não foi possível abrir o PDF.");
        setLoading(false);
      }
    });

    return () => {
      active = false;
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
        window.solaris
          .saveAnnotations(vault, file, { pages: latestPagesRef.current })
          .catch(() => {});
      }
      try {
        Promise.resolve(loadedDoc?.destroy?.()).catch(() => {});
      } catch {
        // ignore pdfjs cleanup error
      }
      try {
        Promise.resolve(loadingTask?.destroy?.()).catch(() => {});
      } catch {
        // ignore pdfjs cleanup error
      }
    };
  }, [vault, file]);

  const mutatePages = useCallback(
    (updater, recordUndo = true) => {
      setPagesData((prev) => {
        if (recordUndo) {
          setUndoStack((u) => [...u.slice(-30), prev]);
          setRedoStack([]);
        }
        const next = updater(prev);
        scheduleSave(next);
        return next;
      });
    },
    [scheduleSave],
  );

  const handleAddItem = useCallback(
    (pageNum, item) => {
      mutatePages((prev) => ({
        ...prev,
        [pageNum]: [...(prev[pageNum] || []), item],
      }));
    },
    [mutatePages],
  );

  const handleEraseAt = useCallback(
    (pageNum, x, y) => {
      setPagesData((prev) => {
        const list = prev[pageNum] || [];
        const filtered = list.filter(
          (item) => item.kind === "text" || !pointNearStroke(x, y, item, 16),
        );
        if (filtered.length === list.length) return prev;
        setUndoStack((u) => [...u.slice(-30), prev]);
        setRedoStack([]);
        const next = { ...prev, [pageNum]: filtered };
        scheduleSave(next);
        return next;
      });
    },
    [scheduleSave],
  );

  const handleUpdateText = useCallback(
    (pageNum, id, text) => {
      mutatePages(
        (prev) => ({
          ...prev,
          [pageNum]: (prev[pageNum] || []).map((item) =>
            item.id === id ? { ...item, text } : item,
          ),
        }),
        false,
      );
    },
    [mutatePages],
  );

  const handleDeleteItem = useCallback(
    (pageNum, id) => {
      mutatePages((prev) => ({
        ...prev,
        [pageNum]: (prev[pageNum] || []).filter((item) => item.id !== id),
      }));
    },
    [mutatePages],
  );

  const handleUndo = useCallback(() => {
    if (!undoStack.length) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((u) => u.slice(0, -1));
    setRedoStack((r) => [...r, pagesData]);
    setPagesData(prev);
    scheduleSave(prev);
  }, [undoStack, pagesData, scheduleSave]);

  const handleRedo = useCallback(() => {
    if (!redoStack.length) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, pagesData]);
    setPagesData(next);
    scheduleSave(next);
  }, [redoStack, pagesData, scheduleSave]);

  const clearCurrentPage = () => {
    if (!(pagesData[currentPage] || []).length) return;
    mutatePages((prev) => ({ ...prev, [currentPage]: [] }));
  };

  useEffect(() => {
    if (!editMode) return;
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        if (document.activeElement?.tagName === "TEXTAREA") return;
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editMode, handleUndo, handleRedo]);

  const registerCanvas = useCallback((pageNum, canvas, w, h) => {
    canvasesRef.current.set(pageNum, { canvas, w, h });
  }, []);

  const jumpToPage = (p) => {
    const clamped = Math.max(1, Math.min(numPages, p));
    setCurrentPage(clamped);
    const el = scrollRef.current?.querySelector(`[data-page="${clamped}"]`);
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleScroll = () => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const shells = scroller.querySelectorAll(".pdf-page-shell");
    const mid = scroller.scrollTop + scroller.clientHeight * 0.35;
    for (const sh of shells) {
      if (sh.offsetTop <= mid && sh.offsetTop + sh.offsetHeight >= mid) {
        setCurrentPage(Number(sh.dataset.page));
        break;
      }
    }
  };

  const handleExportAnnotatedPdf = async () => {
    if (!pdfDoc || !onExportAnnotated) return;
    await persistNow(latestPagesRef.current);
    const pageImages = [];
    for (let p = 1; p <= numPages; p++) {
      const entry = canvasesRef.current.get(p);
      if (!entry?.canvas) continue;
      const bgDataUrl = entry.canvas.toDataURL("image/png");
      const aspect = entry.h / entry.w;
      const vbH = Math.round(1000 * aspect);
      const list = latestPagesRef.current[p] || [];
      const svgParts = list
        .map((item) => {
          if (item.kind === "highlighter") {
            return `<path d="${pointsToSmoothPath(item.points)}" fill="none" stroke="${item.color}" stroke-width="${item.width || 22}" stroke-linecap="round" stroke-linejoin="round" opacity="0.36" style="mix-blend-mode:multiply;" />`;
          }
          if (item.kind === "pen") {
            return `<path d="${pointsToSmoothPath(item.points)}" fill="none" stroke="${item.color}" stroke-width="${item.width || 3.5}" stroke-linecap="round" stroke-linejoin="round" />`;
          }
          if (item.kind === "rect") {
            const rx = Math.min(item.x, item.x + item.w);
            const ry = Math.min(item.y, item.y + item.h);
            return `<rect x="${rx}" y="${ry}" width="${Math.abs(item.w)}" height="${Math.abs(item.h)}" rx="6" fill="${item.color}" fill-opacity="0.12" stroke="${item.color}" stroke-width="${item.width || 3}" />`;
          }
          if (item.kind === "text" && item.text) {
            const safe = item.text
              .replaceAll("&", "&amp;")
              .replaceAll("<", "&lt;")
              .replaceAll(">", "&gt;");
            return `<text x="${item.x}" y="${item.y + 18}" fill="${item.color}" font-size="18" font-family="-apple-system, sans-serif" font-weight="600">${safe}</text>`;
          }
          return "";
        })
        .join("");
      pageImages.push(`
        <div class="pdf-export-page">
          <img src="${bgDataUrl}" />
          <svg viewBox="0 0 1000 ${vbH}">${svgParts}</svg>
        </div>
      `);
    }
    const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    @page { margin: 0; }
    body { margin: 0; background: #fff; }
    .pdf-export-page { position: relative; width: 100vw; page-break-after: always; }
    .pdf-export-page img { display: block; width: 100%; height: auto; }
    .pdf-export-page svg { position: absolute; inset: 0; width: 100%; height: 100%; }
  </style>
</head>
<body>${pageImages.join("")}</body>
</html>`;
    onExportAnnotated(html);
  };

  const activeColor = tool === "highlighter" ? highlightColor : penColor;
  const activeColors = tool === "highlighter" ? HIGHLIGHT_COLORS : PEN_COLORS;
  const activeSize = tool === "highlighter" ? highlightSize : penSize;
  const activeSizes = tool === "highlighter" ? HIGHLIGHT_SIZES : PEN_SIZES;

  const totalAnnotations = Object.values(pagesData).reduce(
    (sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
    0,
  );

  return (
    <div className="pdf-annotator">
      {/* GoodNotes / Apple Markup Floating Bar — ONLY visible in Edit Mode */}
      {editMode && (
        <div
          className="pdf-markup-bar"
          role="toolbar"
          aria-label="Ferramentas de anotação de PDF"
        >
          <div className="markup-group">
            {[
              ["pen", PenTool, "Lápis"],
              ["highlighter", Highlighter, "Marca-texto"],
              ["rect", Square, "Destaque"],
              ["text", Type, "Texto"],
              ["eraser", Eraser, "Borracha"],
            ].map(([id, Icon, label]) => (
              <button
                key={id}
                type="button"
                className={"markup-tool-btn" + (tool === id ? " active" : "")}
                aria-pressed={tool === id}
                title={label}
                onClick={() => setTool(id)}
              >
                <Icon size={15} />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {tool !== "eraser" && (
            <>
              <div className="markup-sep" />
              <div className="markup-swatches" role="group" aria-label="Cores">
                {activeColors.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    className={
                      "color-swatch" + (activeColor === c.value ? " active" : "")
                    }
                    style={{ background: c.value }}
                    title={c.label}
                    aria-label={c.label}
                    onClick={() =>
                      tool === "highlighter"
                        ? setHighlightColor(c.value)
                        : setPenColor(c.value)
                    }
                  />
                ))}
              </div>
            </>
          )}

          {(tool === "pen" || tool === "highlighter" || tool === "rect") && (
            <>
              <div className="markup-sep" />
              <div className="markup-sizes" role="group" aria-label="Espessura">
                {activeSizes.map((sz, idx) => (
                  <button
                    key={sz}
                    type="button"
                    className={
                      "size-dot-btn" + (activeSize === sz ? " active" : "")
                    }
                    title={["Fino", "Médio", "Grosso"][idx]}
                    aria-label={["Fino", "Médio", "Grosso"][idx]}
                    onClick={() =>
                      tool === "highlighter" ? setHighlightSize(sz) : setPenSize(sz)
                    }
                  >
                    <span
                      style={{
                        width: 5 + idx * 3,
                        height: 5 + idx * 3,
                        background: activeColor,
                      }}
                    />
                  </button>
                ))}
              </div>
            </>
          )}

          {tool === "highlighter" && (
            <label className="mini-check" title="Mantém o marca-texto perfeitamente reto na horizontal">
              <input
                type="checkbox"
                checked={straightHighlight}
                onChange={(e) => setStraightHighlight(e.target.checked)}
              />
              Linha reta
            </label>
          )}

          <div className="markup-sep" />
          <div className="markup-group">
            <button
              type="button"
              className="icon"
              title="Desfazer (⌘Z)"
              aria-label="Desfazer"
              disabled={!undoStack.length}
              onClick={handleUndo}
            >
              <Undo2 size={15} />
            </button>
            <button
              type="button"
              className="icon"
              title="Refazer (⌘⇧Z)"
              aria-label="Refazer"
              disabled={!redoStack.length}
              onClick={handleRedo}
            >
              <Redo2 size={15} />
            </button>
            <button
              type="button"
              className="icon danger-icon"
              title="Limpar anotações desta página"
              aria-label="Limpar página"
              disabled={!(pagesData[currentPage] || []).length}
              onClick={clearCurrentPage}
            >
              <Trash2 size={15} />
            </button>
            <button
              type="button"
              className="mini-action-btn"
              title="Salvar uma cópia PDF com as anotações incorporadas no cofre"
              onClick={handleExportAnnotatedPdf}
            >
              <Download size={12} /> Salvar cópia PDF
            </button>
          </div>
        </div>
      )}

      {/* Compact PDF Page / Zoom / Pin Bar */}
      <div className="doc-subbar">
        <div className="doc-subbar-group">
          <div className="zoom-group">
            <button
              type="button"
              className="icon"
              aria-label="Página anterior"
              disabled={currentPage <= 1}
              onClick={() => jumpToPage(currentPage - 1)}
            >
              <ChevronLeft size={14} />
            </button>
            <span>
              {numPages ? `Pág. ${currentPage} / ${numPages}` : "PDF"}
            </span>
            <button
              type="button"
              className="icon"
              aria-label="Próxima página"
              disabled={currentPage >= numPages}
              onClick={() => jumpToPage(currentPage + 1)}
            >
              <ChevronRight size={14} />
            </button>
          </div>

          <div className="zoom-group">
            <button
              type="button"
              className="icon"
              aria-label="Diminuir zoom do PDF"
              onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))}
            >
              <ZoomOut size={14} />
            </button>
            <span>{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              className="icon"
              aria-label="Aumentar zoom do PDF"
              onClick={() => setZoom((z) => Math.min(2, +(z + 0.15).toFixed(2)))}
            >
              <ZoomIn size={14} />
            </button>
          </div>

          {totalAnnotations > 0 && (
            <span className="badge-pill">
              {totalAnnotations}{" "}
              {totalAnnotations === 1 ? "anotação" : "anotações"} · {saveState}
            </span>
          )}
        </div>

        {boards.length > 0 && (
          <div className="doc-subbar-group">
            <select
              aria-label="Escolher quadro para fixar PDF"
              value={targetBoard || boards[0]?.name || ""}
              onChange={(e) => setTargetBoard(e.target.value)}
            >
              {boards.map((b) => (
                <option key={b.name} value={b.name}>
                  {b.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="secondary-btn"
              onClick={() =>
                onPinToBoard(targetBoard || boards[0].name, {
                  type: "pdf",
                  file,
                  title: file.split("/").pop(),
                })
              }
            >
              <LayoutGrid size={13} /> Fixar no Quadro
            </button>
          </div>
        )}
      </div>

      {/* Scrollable Rendered PDF Pages */}
      <div
        ref={scrollRef}
        className="pdf-canvas-viewer"
        onScroll={handleScroll}
      >
        {loading && <p className="hint">Renderizando páginas do PDF…</p>}
        {error && <p role="alert" className="hint">{error}</p>}
        {!loading &&
          !error &&
          pdfDoc &&
          Array.from({ length: numPages }, (_, idx) => idx + 1).map((p) => (
            <PdfPage
              key={p}
              pdfDoc={pdfDoc}
              pageNumber={p}
              zoom={zoom}
              editMode={editMode}
              tool={tool}
              color={activeColor}
              strokeWidth={activeSize}
              straightHighlight={straightHighlight}
              items={pagesData[p] || []}
              onAddItem={handleAddItem}
              onEraseAt={handleEraseAt}
              onUpdateText={handleUpdateText}
              onDeleteItem={handleDeleteItem}
              registerCanvas={registerCanvas}
            />
          ))}
      </div>
    </div>
  );
}
