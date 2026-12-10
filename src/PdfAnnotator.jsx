import { useLanguage } from "./useLanguage";
import { t } from "../desktop/i18n.mjs";
import React, { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import * as pdfjsLib from "pdfjs-dist";
import { flushViewState, getViewState, patchViewState } from "./viewState";
import ZoomControls from "./ZoomControls";
import { createPdfAutosave } from "./pdfAutosave";
import { pointsToSmoothPath } from "./pdfAnnotations";
import { useDocumentWheelZoom } from "./documentWheelZoom";
import { highlighterOpacity } from "./pdfHighlighter";
import {
  getCachedPageBitmap,
  getCachedPdf,
  invalidatePdfCache,
  setCachedPageBitmap,
  setCachedPdf,
  updateCachedPdfAnnotations,
} from "./pdfCache";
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
  { label: "Vermelho puro", value: "#ff0000" },
  { label: "Bordô", value: "#881337" },
  { label: "Turquesa", value: "#2dd4bf" },
  { label: "Roxo", value: "#a78bfa" },
  { label: "Azul Marinho", value: "#1e3a8a" },
  { label: "Cinza claro", value: "#d3d3d3" },
];

const PEN_SIZES = [2.2, 4, 6.5];
const HIGHLIGHT_SIZES = [14, 22, 30];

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

const PdfPage = memo(function PdfPage({
  vault,
  file,
  pdfDoc,
  pageNumber,
  metric,
  zoom,
  initialNear,
  scrollContainerRef,
  editMode,
  tool,
  color,
  strokeWidth,
  highlightOpacity,
  straightHighlight,
  items,
  onAddItem,
  onEraseAt,
  onUpdateText,
  onDeleteItem,
  registerCanvas,
}) {
  useLanguage();
  const shellRef = useRef(null);
  const canvasRef = useRef(null);
  const svgRef = useRef(null);
  const computedDims = (() => {
    const bw = metric?.width || 544;
    const bh = metric?.height || 704;
    const w = Math.round(bw * 1.25 * zoom);
    const h = Math.round(bh * 1.25 * zoom);
    return { width: w, height: h, aspect: h / w };
  })();
  const [dims, setDims] = useState(computedDims);
  const [shouldRender, setShouldRender] = useState(initialNear);
  const [draft, setDraft] = useState(null);
  const erasingRef = useRef(false);

  useEffect(() => {
    setDims(computedDims);
  }, [computedDims.width, computedDims.height]);

  // Virtualize PDF page rendering with IntersectionObserver (pre-render 700px ahead)
  useEffect(() => {
    if (shouldRender) return;
    const el = shellRef.current;
    const root = scrollContainerRef?.current || null;
    if (!el || typeof IntersectionObserver === "undefined") {
      setShouldRender(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShouldRender(true);
          io.disconnect();
        }
      },
      { root, rootMargin: "700px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [shouldRender, scrollContainerRef]);

  useEffect(() => {
    if (!shouldRender) return;
    let active = true;
    let renderTask = null;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    // Fast path: blit cached high-DPI bitmap synchronously (< 0.5ms)
    const cachedBmp = getCachedPageBitmap(vault, file, pageNumber, zoom, dpr);
    const canvas = canvasRef.current;
    if (cachedBmp && canvas) {
      const cssWidth = Math.round(cachedBmp.width / dpr);
      const cssHeight = Math.round(cachedBmp.height / dpr);
      canvas.width = cachedBmp.width;
      canvas.height = cachedBmp.height;
      canvas.style.width = cssWidth + "px";
      canvas.style.height = cssHeight + "px";
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(cachedBmp, 0, 0);
      }
      registerCanvas(pageNumber, canvas, cssWidth, cssHeight);
      return () => {
        active = false;
      };
    }

    (async () => {
      const page = await pdfDoc.getPage(pageNumber);
      if (!active) return;
      const baseViewport = page.getViewport({ scale: 1 });
      const targetCssWidth = Math.round(baseViewport.width * 1.25 * zoom);
      const scale = targetCssWidth / baseViewport.width;
      const viewport = page.getViewport({ scale: scale * dpr });
      const cssWidth = Math.round(viewport.width / dpr);
      const cssHeight = Math.round(viewport.height / dpr);
      setDims({
        width: cssWidth,
        height: cssHeight,
        aspect: cssHeight / cssWidth,
      });
      const targetCanvas = canvasRef.current;
      if (!targetCanvas) return;
      targetCanvas.width = viewport.width;
      targetCanvas.height = viewport.height;
      targetCanvas.style.width = cssWidth + "px";
      targetCanvas.style.height = cssHeight + "px";
      const ctx = targetCanvas.getContext("2d");
      renderTask = page.render({ canvasContext: ctx, viewport });
      await renderTask.promise;
      if (active) {
        setCachedPageBitmap(vault, file, pageNumber, zoom, dpr, targetCanvas);
        registerCanvas(pageNumber, targetCanvas, cssWidth, cssHeight);
      }
    })().catch(() => {});

    return () => {
      active = false;
      renderTask?.cancel?.();
    };
  }, [vault, file, pdfDoc, pageNumber, zoom, shouldRender, registerCanvas]);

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
      ...(tool === "highlighter" ? { opacity: highlightOpacity } : {}),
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
      ref={shellRef}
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
                opacity={highlighterOpacity(item.opacity)}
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
                aria-label={t("Anotação de texto no PDF")}
                autoFocus={!item.text}
                placeholder={t("Digite uma anotação…")}
                rows={2}
                value={item.text}
                style={{ color: item.color }}
                onChange={(e) => onUpdateText(pageNumber, item.id, e.target.value)}
              />
              <button
                type="button"
                className="pdf-note-del"
                title={t("Remover nota")}
                aria-label={t("Remover nota")}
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
});

export default function PdfAnnotator({
  vault,
  vaultName,
  file,
  editMode: editRequested,
  boards,
  onPinToBoard,
  onExportAnnotated,
  notify,
}) {
  const savedViewRef = useRef(getViewState(vaultName, file));
  const initialView = savedViewRef.current;
  const cachedPdfInitial = getCachedPdf(vault, file);

  const [pdfDoc, setPdfDoc] = useState(cachedPdfInitial?.doc || null);
  const [numPages, setNumPages] = useState(cachedPdfInitial?.doc?.numPages || 0);
  const [pageMetrics, setPageMetrics] = useState(cachedPdfInitial?.metrics || []);
  const initialPage = Math.max(
    1,
    cachedPdfInitial?.doc?.numPages
      ? Math.min(cachedPdfInitial.doc.numPages, Number(initialView?.page) || 1)
      : Number(initialView?.page) || 1,
  );
  const [currentPage, setCurrentPage] = useState(initialPage);
  const [zoom, setZoom] = useState(
    Number.isFinite(initialView?.zoom)
      ? Math.max(0.6, Math.min(2, initialView.zoom))
      : 1,
  );
  const [loading, setLoading] = useState(!cachedPdfInitial);
  const [error, setError] = useState("");

  const [tool, setTool] = useState(initialView?.tool || "pen");
  const [penColor, setPenColor] = useState(
    initialView?.penColor || PEN_COLORS[0].value,
  );
  const [highlightColor, setHighlightColor] = useState(
    initialView?.highlightColor || HIGHLIGHT_COLORS[0].value,
  );
  const [penSize, setPenSize] = useState(
    Number.isFinite(initialView?.penSize) ? initialView.penSize : PEN_SIZES[1],
  );
  const [highlightSize, setHighlightSize] = useState(
    Number.isFinite(initialView?.highlightSize)
      ? initialView.highlightSize
      : HIGHLIGHT_SIZES[1],
  );
  const [highlightOpacity, setHighlightOpacity] = useState(
    highlighterOpacity(initialView?.highlightOpacity),
  );
  const [straightHighlight, setStraightHighlight] = useState(
    Boolean(initialView?.straightHighlight),
  );

  const [pagesData, setPagesData] = useState(cachedPdfInitial?.annotations || {});
  const [writable, setWritable] = useState(Boolean(cachedPdfInitial?.autosave));
  const editMode = editRequested && writable;
  const [undoStack, setUndoStack] = useState([]);
  const [redoStack, setRedoStack] = useState([]);
  const [saveState, setSaveState] = useState("Salvo");
  const [targetBoard, setTargetBoard] = useState(boards[0]?.name || "");

  const scrollRef = useRef(null);
  const scrollRafRef = useRef(null);
  const restoredRef = useRef(false);
  const pendingZoomRatioRef = useRef(null);
  const canvasesRef = useRef(new Map());
  const autosaveRef = useRef(null);
  const latestPagesRef = useRef({});
  latestPagesRef.current = pagesData;
  const viewSnapshotRef = useRef({
    page: currentPage,
    zoom,
    tool,
    penColor,
    highlightColor,
    penSize,
    highlightSize,
    highlightOpacity,
    straightHighlight,
  });
  viewSnapshotRef.current = {
    page: currentPage,
    zoom,
    tool,
    penColor,
    highlightColor,
    penSize,
    highlightSize,
    highlightOpacity,
    straightHighlight,
  };

  const saveCurrentView = useCallback(
    (extra = {}) => {
      if (!vaultName || !file) return;
      const scroller = scrollRef.current;
      const scrollPatch = {};
      if (scroller && restoredRef.current) {
        const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
        scrollPatch.scrollTop = Math.round(scroller.scrollTop);
        scrollPatch.scrollRatio = maxScroll > 0 ? scroller.scrollTop / maxScroll : 0;
      }
      patchViewState(vaultName, file, {
        ...viewSnapshotRef.current,
        ...scrollPatch,
        ...extra,
      });
    },
    [vaultName, file],
  );

  const scheduleSave = useCallback(
    (nextPages) => {
      updateCachedPdfAnnotations(vault, file, nextPages);
      autosaveRef.current?.schedule(nextPages);
    },
    [vault, file],
  );

  // Load PDF bytes + saved annotations + exact page metrics (instant on LRU cache hit)
  useEffect(() => {
    let active = true;
    let autosave = null;
    let unsubscribe;
    function watchSave(job) {
      autosave = job;
      autosaveRef.current = job;
      setWritable(Boolean(job));
      if (job) unsubscribe = job.subscribe(setSaveState);
      else setSaveState("Este PDF não permite salvar anotações no original.");
    }
    restoredRef.current = false;
    savedViewRef.current = getViewState(vaultName, file);
    canvasesRef.current.clear();

    const cached = getCachedPdf(vault, file);
    if (cached) {
      watchSave(cached.autosave);
      const savedPage = Math.max(
        1,
        Math.min(cached.doc.numPages, Number(savedViewRef.current?.page) || 1),
      );
      setPagesData(cached.annotations || {});
      setPageMetrics(cached.metrics);
      setPdfDoc(cached.doc);
      setNumPages(cached.doc.numPages);
      setCurrentPage(savedPage);
      setLoading(false);
    } else {
      setLoading(true);
      setError("");
      setPdfDoc(null);
      setPageMetrics([]);
      setUndoStack([]);
      setRedoStack([]);

      (async () => {
        const [{ bytes, revision }, markup] = await Promise.all([
          window.solaris.readPdfForMarkup(vault, file),
          import("./pdfAnnotationFile"),
        ]);
        if (!active) return;
        const data = await markup.readPdfAnnotationFile(bytes).catch(() => ({
          baseBytes: bytes, pages: null, writable: false,
        }));
        if (!active) return;
        const legacy = data.pages === null ? await window.solaris.readAnnotations(vault, file) : null;
        if (!active) return;
        const annPages = data.pages ?? legacy?.pages ?? {};
        setPagesData(annPages);
        const loadingTask = pdfjsLib.getDocument({ data: data.baseBytes.slice() });
        const loadedDoc = await loadingTask.promise;
        if (!active) {
          await Promise.resolve(loadingTask?.destroy?.()).catch(() => {});
          return;
        }
        const metrics = await Promise.all(
          Array.from({ length: loadedDoc.numPages }, (_, idx) =>
            loadedDoc.getPage(idx + 1).then((p) => {
              return markup.pdfAnnotationMetrics(p.getViewport({ scale: 1 }));
            }),
          ),
        );
        if (!active) return;
        const job = data.writable ? createPdfAutosave(file, revision, async (target, base, pages) => {
          const annotated = await markup.writePdfAnnotationFile(data.baseBytes, metrics, pages);
          return window.solaris.savePdfOriginal(vault, target, annotated, base);
        }) : null;
        watchSave(job);
        setCachedPdf(vault, file, {
          doc: loadedDoc,
          loadingTask,
          metrics,
          annotations: annPages,
          autosave: job,
        });
        if (job && data.pages === null && Object.values(annPages).some((items) => items?.length)) {
          job.schedule(annPages);
        }
        const savedPage = Math.max(
          1,
          Math.min(loadedDoc.numPages, Number(savedViewRef.current?.page) || 1),
        );
        setPageMetrics(metrics);
        setPdfDoc(loadedDoc);
        setNumPages(loadedDoc.numPages);
        setCurrentPage(savedPage);
        setLoading(false);
      })().catch((err) => {
        if (active) {
          setError(err?.message || t("Não foi possível abrir o PDF."));
          setLoading(false);
        }
      });
    }

    return () => {
      active = false;
      if (scrollRafRef.current) cancelAnimationFrame(scrollRafRef.current);
      saveCurrentView();
      flushViewState();
      unsubscribe?.();
      if (autosave?.conflict) invalidatePdfCache(vault, file);
      autosave?.flush().catch(() => {});
      // NOTE: Do NOT destroy pdfDoc here — it stays hot in pdfCache (LRU) for instant tab switches!
    };
  }, [vault, vaultName, file]);

  // Restore saved scroll position immediately once page shells have exact dimensions
  useLayoutEffect(() => {
    if (loading || !pdfDoc || !pageMetrics.length || restoredRef.current) return;
    const scroller = scrollRef.current;
    if (!scroller) return;
    const saved = savedViewRef.current;
    if (saved) {
      if (Number.isFinite(saved.scrollTop) && saved.scrollTop > 0) {
        scroller.scrollTop = saved.scrollTop;
      } else if (Number.isFinite(saved.scrollRatio) && saved.scrollRatio > 0) {
        const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
        scroller.scrollTop = Math.round(saved.scrollRatio * maxScroll);
      } else if (saved.page > 1) {
        const el = scroller.querySelector(`[data-page="${saved.page}"]`);
        if (el) scroller.scrollTop = Math.max(0, el.offsetTop - 16);
      }
    }
    restoredRef.current = true;
  }, [loading, pdfDoc, pageMetrics]);

  // Preserve reading position smoothly when user changes zoom
  useLayoutEffect(() => {
    if (pendingZoomRatioRef.current === null) return;
    const scroller = scrollRef.current;
    if (!scroller) return;
    const ratio = pendingZoomRatioRef.current;
    pendingZoomRatioRef.current = null;
    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    scroller.scrollTop = Math.round(ratio * maxScroll);
    saveCurrentView({ zoom });
  }, [zoom, saveCurrentView]);

  // Persist markup tool preferences whenever changed
  useEffect(() => {
    if (!restoredRef.current) return;
    saveCurrentView();
  }, [
    tool,
    penColor,
    highlightColor,
    penSize,
    highlightSize,
    highlightOpacity,
    straightHighlight,
    saveCurrentView,
  ]);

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
    const scroller = scrollRef.current;
    const el = scroller?.querySelector(`[data-page="${clamped}"]`);
    if (scroller && el) {
      scroller.scrollTop = Math.max(0, el.offsetTop - 16);
      saveCurrentView({ page: clamped });
    }
  };

  const adjustZoom = (delta) => {
    const scroller = scrollRef.current;
    if (scroller) {
      const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      pendingZoomRatioRef.current =
        maxScroll > 0 ? scroller.scrollTop / maxScroll : 0;
    }
    setZoom((z) => {
      const next = Math.max(0.6, Math.min(2, +(z + delta).toFixed(2)));
      saveCurrentView({ zoom: next });
      return next;
    });
  };

  useDocumentWheelZoom(scrollRef, adjustZoom);

  const handleScroll = () => {
    const scroller = scrollRef.current;
    if (!scroller || !restoredRef.current) return;
    if (scrollRafRef.current) return;
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const s = scrollRef.current;
      if (!s) return;
      const shells = s.querySelectorAll(".pdf-page-shell");
      const mid = s.scrollTop + s.clientHeight * 0.35;
      let detected = viewSnapshotRef.current.page;
      for (const sh of shells) {
        if (sh.offsetTop <= mid && sh.offsetTop + sh.offsetHeight >= mid) {
          detected = Number(sh.dataset.page);
          if (detected !== viewSnapshotRef.current.page) setCurrentPage(detected);
          break;
        }
      }
      saveCurrentView({ page: detected });
    });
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
            return `<path d="${pointsToSmoothPath(item.points)}" fill="none" stroke="${item.color}" stroke-width="${item.width || 22}" stroke-linecap="round" stroke-linejoin="round" opacity="${highlighterOpacity(item.opacity)}" style="mix-blend-mode:multiply;" />`;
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
  const opacityPercent = Math.round(highlightOpacity * 100);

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
          aria-label={t("Ferramentas de anotação de PDF")}
        >
          <div className="markup-group">
            {[
              ["pen", PenTool, t("Lápis")],
              ["highlighter", Highlighter, t("Marca-texto")],
              ["rect", Square, t("Destaque")],
              ["text", Type, t("Texto")],
              ["eraser", Eraser, t("Borracha")],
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
              <div className="markup-swatches" role="group" aria-label={t("Cores")}>
                {activeColors.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    className={
                      "color-swatch" + (activeColor === c.value ? " active" : "")
                    }
                    style={{ background: c.value }}
                    title={t(c.label)}
                    aria-label={t(c.label)}
                    aria-pressed={activeColor === c.value}
                    onClick={() =>
                      tool === "highlighter"
                        ? setHighlightColor(c.value)
                        : setPenColor(c.value)
                    }
                  />
                ))}
                {tool === "highlighter" && (
                  <input
                    className="markup-custom-color"
                    type="color"
                    title={t("Escolher cor personalizada")}
                    aria-label={t("Escolher cor personalizada")}
                    value={highlightColor}
                    onChange={(e) => setHighlightColor(e.target.value)}
                  />
                )}
              </div>
            </>
          )}

          {(tool === "pen" || tool === "highlighter" || tool === "rect") && (
            <>
              <div className="markup-sep" />
              <div className="markup-sizes" role="group" aria-label={t("Espessura")}>
                {activeSizes.map((sz, idx) => (
                  <button
                    key={sz}
                    type="button"
                    className={
                      "size-dot-btn" + (activeSize === sz ? " active" : "")
                    }
                    title={[t("Fino"), t("Médio"), t("Grosso")][idx]}
                    aria-label={[t("Fino"), t("Médio"), t("Grosso")][idx]}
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
            <label className="markup-opacity">
              {t("Opacidade")}
              <input
                type="range"
                min={5}
                max={100}
                value={opacityPercent}
                aria-valuetext={opacityPercent + "%"}
                onChange={(e) => setHighlightOpacity(e.target.valueAsNumber / 100)}
              />
              <span aria-hidden="true">{opacityPercent}%</span>
            </label>
          )}

          {tool === "highlighter" && (
            <label className="mini-check" title={t("Mantém o marca-texto perfeitamente reto na horizontal")}>
              <input
                type="checkbox"
                checked={straightHighlight}
                onChange={(e) => setStraightHighlight(e.target.checked)}
              />
              {t("Linha reta")}
            </label>
          )}

          <div className="markup-sep" />
          <div className="markup-group">
            <button
              type="button"
              className="icon"
              title={t("Desfazer (⌘Z)")}
              aria-label={t("Desfazer")}
              disabled={!undoStack.length}
              onClick={handleUndo}
            >
              <Undo2 size={15} />
            </button>
            <button
              type="button"
              className="icon"
              title={t("Refazer (⌘⇧Z)")}
              aria-label={t("Refazer")}
              disabled={!redoStack.length}
              onClick={handleRedo}
            >
              <Redo2 size={15} />
            </button>
            <button
              type="button"
              className="icon danger-icon"
              title={t("Limpar anotações desta página")}
              aria-label={t("Limpar página")}
              disabled={!(pagesData[currentPage] || []).length}
              onClick={clearCurrentPage}
            >
              <Trash2 size={15} />
            </button>
            <button
              type="button"
              className="mini-action-btn"
              title={t("Salvar uma cópia PDF com as anotações incorporadas no cofre")}
              onClick={handleExportAnnotatedPdf}
            >
              <Download size={12} />{" "}{t("Salvar cópia PDF")}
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
              aria-label={t("Página anterior")}
              disabled={currentPage <= 1}
              onClick={() => jumpToPage(currentPage - 1)}
            >
              <ChevronLeft size={14} />
            </button>
            <span>
              {numPages ? t("Pág. {0} / {1}", currentPage, numPages) : "PDF"}
            </span>
            <button
              type="button"
              className="icon"
              aria-label={t("Próxima página")}
              disabled={currentPage >= numPages}
              onClick={() => jumpToPage(currentPage + 1)}
            >
              <ChevronRight size={14} />
            </button>
          </div>

          <ZoomControls
            zoom={zoom}
            onStep={adjustZoom}
            outLabel={t("Diminuir zoom do PDF")}
            inLabel={t("Aumentar zoom do PDF")}
          />

          {(totalAnnotations > 0 || saveState !== "Salvo") && (
            <span className="badge-pill" role="status">
              {totalAnnotations > 0 && (
                <>{totalAnnotations} {totalAnnotations === 1 ? t("anotação") : t("anotações")} · </>
              )}
              {saveState.conflict
                ? t("O PDF mudou no disco. Anotações salvas em {0}.", saveState.conflict)
                : saveState.error
                  ? t("Erro ao salvar: ") + saveState.error
                  : t(saveState)}
            </span>
          )}
        </div>

        {boards.length > 0 && (
          <div className="doc-subbar-group">
            <select
              aria-label={t("Escolher quadro para fixar PDF")}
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
              <LayoutGrid size={13} />{" "}{t("Fixar no Quadro")}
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
        {loading && <p className="hint">{t("Renderizando páginas do PDF…")}</p>}
        {error && <p role="alert" className="hint">{error}</p>}
        {!loading &&
          !error &&
          pdfDoc &&
          Array.from({ length: numPages }, (_, idx) => idx + 1).map((p) => (
            <PdfPage
              key={p}
              vault={vault}
              file={file}
              pdfDoc={pdfDoc}
              pageNumber={p}
              metric={pageMetrics[p - 1]}
              zoom={zoom}
              initialNear={Math.abs(p - initialPage) <= 2}
              scrollContainerRef={scrollRef}
              editMode={editMode}
              tool={tool}
              color={activeColor}
              strokeWidth={activeSize}
              highlightOpacity={highlightOpacity}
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
