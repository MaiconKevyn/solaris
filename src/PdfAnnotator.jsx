import { DocumentZoom } from "./DocumentShell";
import { PageText, PdfSelection, SideNotes, StudyDivider } from "./PdfStudy";
import { Columns2, NotebookPen, StickyNote, X, Plus } from "lucide-react";
import { useLanguage } from "./useLanguage";
import { t } from "../desktop/i18n.mjs";
import React, { memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as pdfjsLib from "pdfjs-dist";
import { flushViewState, getViewState, patchViewState } from "./viewState";
import { clampDocumentZoom } from "./ZoomControls";
import { createPdfAutosave } from "./pdfAutosave";
import { useDocumentWheelZoom } from "./documentWheelZoom";
import AnnotationToolbar, { useAnnotationTools } from "./AnnotationToolbar";
import AnnotationLayer from "./AnnotationLayer";
import {
  getCachedPageBitmap,
  getCachedPdf,
  cachedPdfRevision,
  releaseInactivePdf,
  setCachedPageBitmap,
  setCachedPdf,
  updateCachedPdfAnnotations,
} from "./pdfCache";
import PdfFind from "./PdfFind";
import { ChevronLeft, ChevronRight, LayoutGrid } from "lucide-react";

pdfjsLib.GlobalWorkerOptions.workerSrc = "solaris://app/pdf.worker.min.mjs";

const MAX_PDF_ZOOM = 5;
const MIN_PDF_ZOOM = 0.6;
const MIN_FIT_ZOOM = 0.2;
const PDF_SCALE = 1.25;
// Bound the bitmap on Retina displays and oversized pages. The canvas,
// selectable text and annotations share the full CSS size at every zoom.
const MAX_PAGE_PIXELS = 20 * 1024 * 1024;
const MAX_PAGE_SIDE = 8192;

const NO_MARKS = [];

// Observe a whole document with one observer, including pages reached by a jump.
function usePageObserver(scrollRef, zoom) {
  const targets = useRef(new Map());
  const observer = useRef(null);
  const observe = useCallback((element, setNear) => {
    const subscriptions = targets.current;
    subscriptions.set(element, setNear);
    observer.current?.observe(element);
    return () => {
      subscriptions.delete(element);
      observer.current?.unobserve(element);
    };
  }, []);
  const margin = zoom > 2 ? 80 : 500;
  useEffect(() => {
    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) targets.current.get(entry.target)?.(entry.isIntersecting);
    }, { root: scrollRef.current, rootMargin: margin + "px 0px" });
    observer.current = io;
    for (const el of targets.current.keys()) io.observe(el);
    return () => {
      observer.current = null;
      io.disconnect();
    };
  }, [scrollRef, margin]);
  return observe;
}

const PdfPage = memo(function PdfPage({
  vault,
  file,
  pdfDoc,
  pageNumber,
  metric,
  zoom,
  initialNear,
  match,
  observe,
  density,
  editMode,
  settings,
  items,
  onChange,
}) {
  useLanguage();
  const shellRef = useRef(null);
  const canvasRef = useRef(null);
  const width = Math.max(1, Math.round(metric.width * PDF_SCALE * zoom));
  const height = Math.max(1, Math.round(metric.height * PDF_SCALE * zoom));
  const [shouldRender, setShouldRender] = useState(initialNear);

  useEffect(() => observe(shellRef.current, setShouldRender), [observe]);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!shouldRender || !canvas) return;
    let active = true;
    let renderTask = null;
    const dpr = Math.min(
      density, 2,
      Math.sqrt(MAX_PAGE_PIXELS / (width * height)),
      MAX_PAGE_SIDE / Math.max(width, height),
    );

    // Reuse a completed raster independently of annotations and selectable text.
    const cachedBmp = getCachedPageBitmap(vault, file, pdfDoc, pageNumber, zoom, dpr);
    if (cachedBmp) {
      canvas.width = cachedBmp.width;
      canvas.height = cachedBmp.height;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(cachedBmp, 0, 0);
      }
      return;
    }

    let idle;
    const render = async () => {
      const page = await pdfDoc.getPage(pageNumber);
      if (!active) return;
      const viewport = page.getViewport({ scale: width / metric.width * dpr });

      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      renderTask = page.render({ canvasContext: canvas.getContext("2d"), viewport });
      await renderTask.promise;
      if (active) {
        idle = requestIdleCallback(() =>
          setCachedPageBitmap(vault, file, pdfDoc, pageNumber, zoom, dpr, canvas),
        );
      }
    };
    // Don't start superseded zoom/resize work. Delay prefetch behind visible pages.
    let frame = requestAnimationFrame(() => {
      const begin = () => render().catch(() => {});
      const { top, bottom } = canvas.getBoundingClientRect();
      if (bottom < 0 || top > innerHeight) frame = requestAnimationFrame(begin);
      else begin();
    });
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      if (idle !== undefined) cancelIdleCallback(idle);
      renderTask?.cancel?.();
    };
  }, [vault, file, pdfDoc, pageNumber, zoom, shouldRender, width, height, metric, density]);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas) return () => { canvas.width = canvas.height = 0; };
  }, [shouldRender]);

  const vbHeight = metric.annotationHeight;

  return (
    <div
      ref={shellRef}
      className="pdf-page-shell"
      data-page={pageNumber}
      style={{ width, height }}
    >
      {shouldRender && <canvas ref={canvasRef} className="pdf-page-canvas" />}
      {shouldRender && !editMode && <PageText doc={pdfDoc} number={pageNumber} width={width}/>}
      {match?.rects.map((rect,i)=><span key={i} className="pdf-search-match" style={rect}/>)}
      {(shouldRender || items.length > 0) && <AnnotationLayer className="pdf-annot-svg" viewBox={`0 0 1000 ${vbHeight}`} settings={settings}
        editing={editMode} items={items} onChange={(next, history) => onChange(pageNumber, next, history)}
        noteLabel="Anotação de texto no PDF" />}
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
  setWorkspace, sourceTarget, sideName, openSide, closeSide, insertSide, children,
  exportRef,
  fitWidthRef,
  notify,
}) {
  const savedViewRef = useRef(getViewState(vaultName, file));
  const initialView = savedViewRef.current;
  const [pdfDoc, setPdfDoc] = useState(null);
  const [numPages, setNumPages] = useState(0);
  const [pageMetrics, setPageMetrics] = useState([]);
  const initialPage = Math.max(1, Number(initialView?.page) || 1);
  const [pageInput,setPageInput]=useState(null);
  const [match,setMatch]=useState(null);
  const [currentPage, setCurrentPage] = useState(initialPage);
  const [zoom, setZoom] = useState(() => Number.isFinite(initialView?.zoom)
    ? Math.max(MIN_FIT_ZOOM, Math.min(MAX_PDF_ZOOM, initialView.zoom)) : 1);
  const [fitWidth, setFitWidth] = useState(initialView?.pdfFitWidth === true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const controls = useAnnotationTools(initialView);
  const { tool, penColor, highlightColor, penSize, highlightSize, highlightOpacity, straightHighlight } = controls.settings;

  const [pagesData, setPagesData] = useState({});
  const [writable, setWritable] = useState(false);
  const editMode = editRequested && writable;
  const [undoStack, setUndoStack] = useState([]);
  const [redoStack, setRedoStack] = useState([]);
  const [saveState, setSaveState] = useState("Salvo");
  const [targetBoard, setTargetBoard] = useState(boards[0]?.name || "");

  const scrollRef = useRef(null);
  const [showNotes,setShowNotes] = useState(false);
  const [splitWidth,setSplitWidth] = useState(50);
  const [readerWidth,setReaderWidth] = useState(0);
  const [studyZoom,setStudyZoom] = useState(null);
  const split = !!sideName || showNotes;
  useLayoutEffect(()=>{
    if (!split) return;
    setWorkspace("study");
    return ()=>setWorkspace("");
  },[split,setWorkspace]);
  const destination = sideName || (boards.some(b=>b.name===targetBoard) ? targetBoard : boards[0]?.name);
  // Keep one scale throughout mixed-size documents, including landscape pages.
  const pageWidth = useMemo(() =>
    pageMetrics.reduce((max, page) => Math.max(max, page.width), 0) * PDF_SCALE, [pageMetrics]);
  const fit = readerWidth && pageWidth
    ? Math.max(MIN_FIT_ZOOM, Math.min(MAX_PDF_ZOOM, readerWidth / pageWidth)) : zoom;
  const displayZoom = split ? studyZoom ?? fit : zoom;
  const minZoom = split ? MIN_FIT_ZOOM : Math.min(MIN_PDF_ZOOM, fit, zoom);
  useImperativeHandle(fitWidthRef, () => () => {
    if (split) setStudyZoom(null);
    else setFitWidth(true);
  }, [split]);
  // Restore at the saved scale first so resizing can preserve the reading position.
  useLayoutEffect(() => {
    if (fitWidth && !split) setZoom(fit);
  }, [fitWidth, split, fit]);
  const observe = usePageObserver(scrollRef, displayZoom);
  const [density, setDensity] = useState(window.devicePixelRatio || 1);
  useEffect(() => {
    const update = () => setDensity(window.devicePixelRatio || 1);
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  const splitRef = useRef(split);
  splitRef.current = split;
  useLayoutEffect(()=>{
    const el = scrollRef.current;
    const observer = new ResizeObserver(([entry]) => setReaderWidth(Math.floor(entry.contentRect.width)));
    observer.observe(el);
    return ()=>observer.disconnect();
  },[]);
  function pin(source) {
    if(!sideName){setSplitWidth(50);setStudyZoom(null)}
    setShowNotes(false);
    openSide(destination, {type:"sticky",title:t("Trecho"),file,...source,
      backgroundColor:"#fffdf2",width:350,height:235});
    showSource(source);
  }
  function highlight({sourcePage,sourceRects,quote}) {
    const metric=pageMetrics[sourcePage-1];
    const h=1000*metric.height/metric.width;
    const id=crypto.randomUUID();
    const marks=sourceRects.map(([x,y,w,height],i)=>({
      kind:"highlighter",id:i?crypto.randomUUID():id,clipId:id,
      ...(!i && {quote,sourceRects}),color:"#ffe14b",opacity:0.5,width:h*height,
      points:[[1000*x,h*(y+height/2)],[1000*(x+w),h*(y+height/2)]],
    }));
    setMatch(null);
    changePage(sourcePage,[...(pagesData[sourcePage]||[]),...marks]);
  }
  const scrollRafRef = useRef(null);
  const restoredRef = useRef(false);
  const zoomAnchor = useRef(null);
  const readingAnchor = useRef(null);
  const autosaveRef = useRef(null);
  const latestPagesRef = useRef({});
  latestPagesRef.current = pagesData;
  const viewSnapshotRef = useRef(null);
  viewSnapshotRef.current = {
    page: currentPage,
    zoom,
    pdfFitWidth: fitWidth,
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
        // Shrinking the document can clamp scrollTop before a layout effect runs.
        // Keep the last visible position relative to the page at its old size.
        const page = scroller.children[(extra.page ?? viewSnapshotRef.current.page) - 1];
        if (page?.offsetHeight) {
          const offset = scroller.scrollTop - page.offsetTop;
          readingAnchor.current = {
            page, v: Math.max(0, offset) / page.offsetHeight, y: Math.max(0, -offset),
          };
        }
        const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
        scrollPatch.scrollTop = splitRef.current ? 0 : Math.round(scroller.scrollTop);
        if (!splitRef.current) scrollPatch.scrollLeft = Math.round(scroller.scrollLeft);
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

  // Verify the disk revision before displaying even a warm cache entry.
  useEffect(() => {
    let active = true;
    let autosave;
    let unsubscribe;
    let pendingTask;
    function destroyPending() {
      if (!pendingTask) return;
      pendingTask.destroy().catch(() => {});
      pendingTask = null;
    }
    function display({ doc, annotations, metrics, autosave: job }) {
      autosave = job;
      autosaveRef.current = job;
      setWritable(Boolean(job));
      if (job) unsubscribe = job.subscribe(setSaveState);
      else setSaveState("Este PDF não permite salvar anotações no original.");
      setPagesData(annotations);
      setPageMetrics(metrics);
      setPdfDoc(doc);
      setNumPages(doc.numPages);
      setCurrentPage(Math.min(doc.numPages, initialPage));
      setLoading(false);
    }

    (async () => {
      const known = cachedPdfRevision(vault, file);
      let { bytes, revision } = await window.solaris.readPdfForMarkup(vault, file, known);
      if (!active) return;
      const cached = getCachedPdf(vault, file, revision);
      if (cached) return display(cached);
      // The warm entry might have been evicted while disk verification ran.
      if (!bytes) ({ bytes, revision } = await window.solaris.readPdfForMarkup(vault, file));
      if (!active) return;
      const markup = await import("./pdfAnnotationFile");
      if (!active) return;
      const data = await markup.readPdfAnnotationFile(bytes).catch(() => ({
        baseBytes: bytes, pages: null, writable: false,
      }));
      if (!active) return;
      const legacy = data.pages === null ? await window.solaris.readAnnotations(vault, file) : null;
      if (!active) return;
      const annotations = data.pages ?? legacy?.pages ?? {};
      const loadingTask = pdfjsLib.getDocument({ data: data.baseBytes.slice() });
      pendingTask = loadingTask;
      const doc = await loadingTask.promise;
      if (!active) return;
      const metrics = await Promise.all(
        Array.from({ length: doc.numPages }, (_, idx) =>
          doc.getPage(idx + 1).then(p => markup.pdfAnnotationMetrics(p.getViewport({ scale: 1 }))),
        ),
      );
      if (!active) return;
      const job = data.writable ? createPdfAutosave(file, revision, async (target, base, pages) => {
        const annotated = await markup.writePdfAnnotationFile(data.baseBytes, metrics, pages);
        return window.solaris.savePdfOriginal(vault, target, annotated, base);
      }) : null;
      const entry = {
        doc, loadingTask, metrics, annotations, autosave: job, revision,
        sourceBytes: data.baseBytes.byteLength * (job ? 2 : 1),
      };
      setCachedPdf(vault, file, entry);
      pendingTask = null;
      display(entry);
      if (job && data.pages === null && Object.values(annotations).some((items) => items?.length))
        job.schedule(annotations);
    })().catch((err) => {
      destroyPending();
      if (active) {
        setError(err?.message || t("Não foi possível abrir o PDF."));
        setLoading(false);
      }
    });

    return () => {
      active = false;
      destroyPending();
      if (scrollRafRef.current) cancelAnimationFrame(scrollRafRef.current);
      saveCurrentView();
      flushViewState();
      unsubscribe?.();
      releaseInactivePdf(vault, file);
      autosave?.flush().catch(() => {});
    };
  }, [vault, file, saveCurrentView, initialPage]);

  // Restore saved scroll position immediately once page shells have exact dimensions
  useLayoutEffect(() => {
    if (loading || !pdfDoc || !pageMetrics.length || restoredRef.current) return;
    const scroller = scrollRef.current;
    if (!scroller) return;
    const saved = savedViewRef.current;
    if (saved) {
      if (Number.isFinite(saved.scrollLeft)) scroller.scrollLeft = saved.scrollLeft;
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
    saveCurrentView();
  }, [loading, pdfDoc, pageMetrics, saveCurrentView]);

  // Manual zoom follows the pointer or reader center. Layout changes keep the top line.
  useLayoutEffect(() => {
    const anchor = zoomAnchor.current ?? readingAnchor.current;
    zoomAnchor.current = null;
    const scroller = scrollRef.current;
    if (!anchor || !scroller) return;
    const { page, x, y, u, v } = anchor;
    if (u !== undefined) scroller.scrollLeft = page.offsetLeft + u * page.offsetWidth - x;
    scroller.scrollTop = page.offsetTop + v * page.offsetHeight - y;
    saveCurrentView();
  }, [displayZoom, saveCurrentView]);

  // A width change at the top of the document need not fire a scroll event.
  useEffect(() => {
    if (!restoredRef.current) return;
    saveCurrentView();
  }, [
    fitWidth,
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

  const changePage = useCallback((page, items, history = true) => {
    mutatePages(previous => ({ ...previous, [page]: items }), history);
  }, [mutatePages]);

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
    if (!editMode && !showNotes) return;
    const onKey = (e) => {
      if (e.target.closest?.(".board-root")) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        if (/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName)) return;
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editMode, showNotes, handleUndo, handleRedo]);

  // A match near a page edge can center the viewport over a gap. Keep the
  // explicit destination until the user actually scrolls to another location.
  const destinationRef = useRef(null);
  const selectPage = useCallback((page) => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    destinationRef.current = { page, top: scroller.scrollTop };
    setCurrentPage(page);
    saveCurrentView({ page });
  }, [saveCurrentView]);
  useLayoutEffect(() => {
    if (!match) return;
    const el = scrollRef.current?.querySelector(".pdf-search-match");
    el?.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
    selectPage(match.page);
  }, [match, selectPage]);
  const jumpToPage = (p) => {
    const clamped = Math.max(1, Math.min(numPages, p));
    setMatch(null);
    const scroller = scrollRef.current;
    const el = scroller?.querySelector(`[data-page="${clamped}"]`);
    if (scroller && el) {
      scroller.scrollTop = Math.max(0, el.offsetTop - 16);
      selectPage(clamped);
    }
  };

  function showSource(node) {
    const rects=(node.sourceRects||[]).map(([x,y,w,h])=>({
      left:x*100+"%",top:y*100+"%",width:w*100+"%",height:h*100+"%"
    }));
    jumpToPage(node.sourcePage);
    setMatch({page:node.sourcePage,rects});
  }
  useEffect(()=>{
    if (!loading && pdfDoc && sourceTarget?.file===file) showSource(sourceTarget);
  },[loading,pdfDoc,sourceTarget]);

  const adjustZoom = (delta, event) => {
    if (!split) setFitWidth(false);
    const next = (z) => clampDocumentZoom((z ?? fit) + delta, minZoom, MAX_PDF_ZOOM);
    if (next(displayZoom) === displayZoom) return;
    const scroller = scrollRef.current;
    const page = event?.target.closest(".pdf-page-shell") ||
      scroller?.querySelector(`[data-page="${currentPage}"]`);
    if (page) {
      const rect = scroller.getBoundingClientRect();
      const x = event ? event.clientX - rect.left : rect.width / 2;
      const y = event ? event.clientY - rect.top : rect.height / 2;
      zoomAnchor.current = {
        page, x, y,
        u: (scroller.scrollLeft + x - page.offsetLeft) / page.offsetWidth,
        v: (scroller.scrollTop + y - page.offsetTop) / page.offsetHeight,
      };
    }
    if (split) setStudyZoom(next);
    else setZoom(next);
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
      const target = destinationRef.current;
      if (target && Math.abs(target.top - s.scrollTop) < 1) return;
      destinationRef.current = null;
      const shells = s.children;
      const mid = s.scrollTop + s.clientHeight * 0.35;
      // Search by page origin, counting the gap after each page as its tail.
      let lo = 0, hi = shells.length;
      while (lo + 1 < hi) {
        const index = (lo + hi) >>> 1;
        if (shells[index].offsetTop <= mid) lo = index;
        else hi = index;
      }
      const detected = Number(shells[lo]?.dataset.page);
      if (!detected) return;
      setCurrentPage(detected);
      saveCurrentView({ page: detected });
    });
  };

  useImperativeHandle(exportRef, () => async () => {
    if (!pdfDoc || loading) throw new Error(error || t("Aguarde o PDF terminar de carregar."));
    const pages = latestPagesRef.current;
    const { exportAnnotatedPdf } = await import("./exportAnnotatedPdf");
    return exportAnnotatedPdf(pdfDoc, pages);
  }, [pdfDoc, loading, error]);

  const totalAnnotations = Object.values(pagesData).reduce(
    (sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
    0,
  );

  return (
    <div className="pdf-annotator">
      {editMode && <AnnotationToolbar compact controls={controls} label="Ferramentas de anotação de PDF"
        undo={undoStack.length ? handleUndo : null} redo={redoStack.length ? handleRedo : null}
        clear={pagesData[currentPage]?.length ? clearCurrentPage : null} />}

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
            <input className="page-jump" aria-label={t("Ir para página")} inputMode="numeric"
              value={pageInput ?? currentPage} disabled={!numPages} onFocus={e=>e.target.select()}
              onChange={e=>setPageInput(e.target.value.replace(/\D/g,""))}
              onKeyDown={e=>{
                if(e.key==="Enter")e.target.blur();
                if(e.key==="Escape"){setPageInput(null);e.target.value=String(currentPage);e.target.blur();}
              }}
              onBlur={e=>{
                if (e.target.value) jumpToPage(Number(e.target.value));
                setPageInput(null);
              }} />
            <span>/ {numPages}</span>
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

          <DocumentZoom
            zoom={displayZoom}
            min={minZoom}
            max={MAX_PDF_ZOOM}
            onReset={() => adjustZoom(1 - displayZoom)}
            onStep={adjustZoom}
            outLabel={t("Diminuir zoom do PDF")}
            inLabel={t("Aumentar zoom do PDF")}
          />
          {split && <button className="chip-btn" onClick={() => setStudyZoom(null)}>{t("Ajustar à largura")}</button>}

          <PdfFind doc={pdfDoc} page={currentPage} onSelect={setMatch}/>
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

        <div className="doc-subbar-group study-actions">
          <button className="chip-btn" aria-label={t("Anotações")} title={t("Anotações")} aria-pressed={showNotes} onClick={()=>{
            if(sideName) closeSide();
            setSplitWidth(68);setStudyZoom(null);setShowNotes(!showNotes);
          }}><NotebookPen size={15}/>{t("Anotações")}</button>
          {boards.length>0 && <select aria-label={t("Escolher quadro para fixar PDF")} value={destination}
            onChange={e=>{
              setTargetBoard(e.target.value);
              if (sideName) openSide(e.target.value);
            }}>
            {boards.map(b=><option key={b.name} value={b.name}>{b.name}</option>)}
          </select>}
          <button className="chip-btn" aria-label={t("Lado a lado")} aria-pressed={!!sideName} onClick={()=>{
            setShowNotes(false);
            if (sideName) closeSide(); else {setSplitWidth(50);setStudyZoom(null);openSide(destination)}
          }} title={destination?t("Lado a lado"):t("Criar quadro ao lado")}>
            <Columns2 size={15}/>{t("Lado a lado")}</button>
          <button className="icon" aria-label={t("Criar quadro ao lado")} title={t("Criar quadro ao lado")}
            onClick={()=>{setShowNotes(false);setStudyZoom(null);setSplitWidth(50);openSide(null)}}><Plus size={15}/></button>
          {destination && <button className="secondary-btn" title={t("Fixar no Quadro")} aria-label={t("Fixar no Quadro")}
            onClick={()=>onPinToBoard(destination,{type:"pdf",file,title:file.split("/").pop()})}>
            <LayoutGrid size={14}/><span>{t("Fixar no Quadro")}</span>
          </button>}
        </div>
      </div>

      <div className={"study-split"+(split?" active":"")} style={{"--reader":Math.min(72,Math.max(28,splitWidth))+"%"}}>
      <div className="study-reader">
      {!editMode && <PdfSelection reader={scrollRef} pin={pin} highlight={writable?highlight:null} notify={notify}/>}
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
              zoom={displayZoom}
              match={match?.page===p ? match : null}
              initialNear={p === Math.min(initialPage, numPages)}
              observe={observe}
              density={density}
              editMode={editMode}
              settings={controls.settings}
              items={pagesData[p] || NO_MARKS}
              onChange={changePage}
            />
          ))}
      </div>
      </div>
      {split && <StudyDivider setWidth={setSplitWidth}/>}
      {sideName ? <section className="study-board">
        <div className="study-title"><LayoutGrid size={15}/><strong title={sideName}>{sideName.split("/").pop()}</strong>
          <button className="chip-btn" onClick={()=>insertSide.current?.({type:"sticky",file,sourcePage:currentPage})}>
            <StickyNote size={14}/>{t("Post-it")}</button>
          <button className="icon" aria-label={t("Fechar quadro lateral")} onClick={closeSide}><X size={15}/></button>
        </div>
        {children}
      </section> : showNotes && <SideNotes pages={pagesData} current={currentPage} change={changePage}
        undo={undoStack.length ? handleUndo : null} redo={redoStack.length ? handleRedo : null}
        metrics={pageMetrics} writable={writable} jump={jumpToPage} close={()=>setShowNotes(false)} pin={pin}/>}
      </div>
    </div>
  );
}
