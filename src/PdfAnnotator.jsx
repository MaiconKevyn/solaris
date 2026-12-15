import { PageText, PdfSelection, SideNotes, StudyDivider } from "./PdfStudy";
import { Columns2, NotebookPen, StickyNote, X, Plus } from "lucide-react";
import { useLanguage } from "./useLanguage";
import { t } from "../desktop/i18n.mjs";
import React, { memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import * as pdfjsLib from "pdfjs-dist";
import { flushViewState, getViewState, patchViewState } from "./viewState";
import ZoomControls, { clampDocumentZoom } from "./ZoomControls";
import { createPdfAutosave } from "./pdfAutosave";
import { useDocumentWheelZoom } from "./documentWheelZoom";
import AnnotationToolbar, { useAnnotationTools } from "./AnnotationToolbar";
import AnnotationLayer from "./AnnotationLayer";
import {
  getCachedPageBitmap,
  getCachedPdf,
  invalidatePdfCache,
  setCachedPageBitmap,
  setCachedPdf,
  updateCachedPdfAnnotations,
} from "./pdfCache";
import PdfFind from "./PdfFind";
import { ChevronLeft, ChevronRight, LayoutGrid } from "lucide-react";

pdfjsLib.GlobalWorkerOptions.workerSrc = "solaris://app/pdf.worker.min.mjs";

const MAX_PDF_ZOOM = 5;
const MIN_PDF_ZOOM = 0.6;
const MIN_STUDY_ZOOM = 0.2;
// Bound the bitmap on Retina displays and oversized pages. The canvas,
// selectable text and annotations share the full CSS size at every zoom.
const MAX_PAGE_PIXELS = 20 * 1024 * 1024;
const MAX_PAGE_SIDE = 8192;

const PdfPage = memo(function PdfPage({
  vault,
  file,
  pdfDoc,
  pageNumber,
  metric,
  zoom,
  initialNear,
  match,
  scrollContainerRef,
  editMode,
  settings,
  items,
  onChange,
}) {
  useLanguage();
  const shellRef = useRef(null);
  const canvasRef = useRef(null);
  const width = Math.max(1, Math.round(metric.width * 1.25 * zoom));
  const height = Math.max(1, Math.round(metric.height * 1.25 * zoom));
  const [shouldRender, setShouldRender] = useState(initialNear);

  // Virtualize PDF page rendering with IntersectionObserver (pre-render 700px ahead)
  useEffect(() => {
    const el = shellRef.current;
    const root = scrollContainerRef?.current || null;
    if (!el || typeof IntersectionObserver === "undefined") {
      setShouldRender(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        setShouldRender(entries.at(-1).isIntersecting);
      },
      { root, rootMargin: "700px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [scrollContainerRef]);

  useEffect(() => {
    if (!shouldRender) {
      const canvas=canvasRef.current;
      if(canvas && (canvas.width!==300 || canvas.height!==150)){
        canvas.width=300;
        canvas.height=150;
      }
      return;
    }
    let active = true;
    let renderTask = null;
    const dpr = Math.min(
      window.devicePixelRatio || 1, 2,
      Math.sqrt(MAX_PAGE_PIXELS / (width * height)),
      MAX_PAGE_SIDE / Math.max(width, height),
    );

    // Fast path: blit cached high-DPI bitmap synchronously (< 0.5ms)
    const cachedBmp = getCachedPageBitmap(vault, file, pageNumber, zoom, dpr);
    const canvas = canvasRef.current;
    if (cachedBmp && canvas) {
      canvas.width = cachedBmp.width;
      canvas.height = cachedBmp.height;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(cachedBmp, 0, 0);
      }
      return () => {
        active = false;
      };
    }

    (async () => {
      const page = await pdfDoc.getPage(pageNumber);
      if (!active) return;
      const viewport = page.getViewport({ scale: width / metric.width * dpr });

      const targetCanvas = canvasRef.current;
      if (!targetCanvas) return;
      targetCanvas.width = Math.max(1, Math.floor(width * dpr));
      targetCanvas.height = Math.max(1, Math.floor(height * dpr));
      const ctx = targetCanvas.getContext("2d");
      renderTask = page.render({ canvasContext: ctx, viewport });
      await renderTask.promise;
      if (active) {
        setCachedPageBitmap(vault, file, pageNumber, zoom, dpr, targetCanvas);
      }
    })().catch(() => {});

    return () => {
      active = false;
      renderTask?.cancel?.();
    };
  }, [vault, file, pdfDoc, pageNumber, zoom, shouldRender, width, height, metric]);

  const vbHeight = metric.annotationHeight;

  return (
    <div
      ref={shellRef}
      className="pdf-page-shell"
      data-page={pageNumber}
      style={{ width, height }}
    >
      <canvas ref={canvasRef} className="pdf-page-canvas" />
      {shouldRender && !editMode && <PageText doc={pdfDoc} number={pageNumber} width={width}/>}
      {match?.rects.map((rect,i)=><span key={i} className="pdf-search-match" style={rect}/>)}
      <AnnotationLayer className="pdf-annot-svg" viewBox={`0 0 1000 ${vbHeight}`} settings={settings}
        editing={editMode} items={items} onChange={(next, history) => onChange(pageNumber, next, history)}
        noteLabel="Anotação de texto no PDF" />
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
  const [pageInput,setPageInput]=useState(null);
  const [match,setMatch]=useState(null);
  const [currentPage, setCurrentPage] = useState(initialPage);
  const [zoom, setZoom] = useState(() =>
    clampDocumentZoom(initialView?.zoom, MIN_PDF_ZOOM, MAX_PDF_ZOOM));
  const [loading, setLoading] = useState(!cachedPdfInitial);
  const [error, setError] = useState("");

  const controls = useAnnotationTools(initialView);
  const { tool, penColor, highlightColor, penSize, highlightSize, highlightOpacity, straightHighlight } = controls.settings;

  const [pagesData, setPagesData] = useState(cachedPdfInitial?.annotations || {});
  const [writable, setWritable] = useState(Boolean(cachedPdfInitial?.autosave));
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
  const fit = readerWidth && pageMetrics.length
    ? Math.max(MIN_STUDY_ZOOM,Math.min(1,(readerWidth-30)/(pageMetrics[0].width*1.25))) : zoom;
  const displayZoom = split ? studyZoom ?? fit : zoom;
  const lastZoom = useRef(displayZoom);
  const splitRef = useRef(split);
  splitRef.current = split;
  useLayoutEffect(()=>{
    const el = scrollRef.current;
    const observer = new ResizeObserver(()=>setReaderWidth(el.clientWidth));
    observer.observe(el);
    return ()=>observer.disconnect();
  },[]);
  useLayoutEffect(()=>{
    if (lastZoom.current !== displayZoom && scrollRef.current && restoredRef.current) {
      const el = scrollRef.current;
      if (!zoomAnchor.current) {
        const ratio = displayZoom / lastZoom.current;
        const fixed = (viewSnapshotRef.current.page-1)*20 + 24;
        el.scrollTop = (el.scrollTop-fixed)*ratio+fixed;
      }
    }
    lastZoom.current = displayZoom;
  }, [displayZoom]);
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
  }, [loading, pdfDoc, pageMetrics]);

  // Keep the same spot on the page under the pointer (or reader center).
  useLayoutEffect(() => {
    const anchor = zoomAnchor.current;
    zoomAnchor.current = null;
    const scroller = scrollRef.current;
    if (!anchor || !scroller) return;
    const { page, x, y, u, v } = anchor;
    scroller.scrollLeft = page.offsetLeft + u * page.offsetWidth - x;
    scroller.scrollTop = page.offsetTop + v * page.offsetHeight - y;
    saveCurrentView();
  }, [displayZoom, saveCurrentView]);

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

  useLayoutEffect(()=>{
    if (!match) return;
    const el=scrollRef.current?.querySelector(".pdf-search-match");
    el?.scrollIntoView({block:"center",inline:"nearest"});
  },[match]);
  const jumpToPage = (p) => {
    const clamped = Math.max(1, Math.min(numPages, p));
    setMatch(null);
    setCurrentPage(clamped);
    const scroller = scrollRef.current;
    const el = scroller?.querySelector(`[data-page="${clamped}"]`);
    if (scroller && el) {
      scroller.scrollTop = Math.max(0, el.offsetTop - 16);
      saveCurrentView({ page: clamped });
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
    const min = split ? MIN_STUDY_ZOOM : MIN_PDF_ZOOM;
    const next = (z) => clampDocumentZoom((z ?? fit) + delta, min, MAX_PDF_ZOOM);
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
      {editMode && <AnnotationToolbar controls={controls} label="Ferramentas de anotação de PDF"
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

          <ZoomControls
            zoom={displayZoom}
            min={split ? MIN_STUDY_ZOOM : MIN_PDF_ZOOM}
            max={MAX_PDF_ZOOM}
            onReset={split ? () => setStudyZoom(null) : () => adjustZoom(1 - zoom)}
            resetLabel={split ? t("Ajustar à largura") : t("Redefinir zoom")}
            resetTitle={split ? t("Ajustar à largura") : t("Redefinir zoom para 100%")}
            onStep={adjustZoom}
            outLabel={t("Diminuir zoom do PDF")}
            inLabel={t("Aumentar zoom do PDF")}
          />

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
          <button className="chip-btn" aria-pressed={showNotes} onClick={()=>{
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
          <button className="chip-btn" aria-pressed={!!sideName} onClick={()=>{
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
              initialNear={Math.abs(p - initialPage) <= (displayZoom > 2 ? 0 : 2)}
              scrollContainerRef={scrollRef}
              editMode={editMode}
              settings={controls.settings}
              items={pagesData[p] || []}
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
