import { DocumentZoom, runTool, useDocumentFullscreen } from "./DocumentShell";
import { EditorDivider } from "./WorkspaceSplit";
import { setPreviewWidth } from "../desktop/htmlPreview.mjs";
import { listenForPreviewLaser } from "../desktop/keyboard.mjs";
import AnnotationLayer from "./AnnotationLayer";
import AnnotationToolbar, { useAnnotationTools } from "./AnnotationToolbar";
import { readHtmlMarks, writeHtmlMarks } from "./htmlAnnotations";
import { t } from "../desktop/i18n.mjs";
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Code2,
  Columns2,
  Eye,
  LayoutGrid,
  Pencil,
  ShieldCheck,
} from "lucide-react";
import { vaultFileUrl } from "./Board";
import { getViewState, patchViewState } from "./viewState";
import { useViewerZoom } from "./useViewerZoom";
import { documentWheelStep, listenForDocumentZoom, useDocumentWheelZoom } from "./documentWheelZoom";
import { watchVideoCatalog } from "./watchVideoCatalog";

export function PdfViewer({ vault, file, boards, onPinToBoard }) {
  const [targetBoard, setTargetBoard] = useState(boards[0]?.name || "");
  const src = vaultFileUrl(vault, file);

  return (
    <div className="doc-viewer">
      <div className="doc-subbar">
        <span className="badge-pill">
          <ShieldCheck size={13} />{" "}{t("PDF Local · Leitor Nativo")}
        </span>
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
      <div className="pdf-frame-wrap">
        <iframe
          key={src}
          title={file}
          src={src}
          className="pdf-iframe"
        />
      </div>
    </div>
  );
}

function leaveFullscreen() {
  if (document.fullscreenElement?.matches(".html-iframe")) document.exitFullscreen();
  else if (document.querySelector(".universal-tools[data-full=true]")) runTool("fullscreen");
}

const previewLaserActive = () => !!document.querySelector(".surface-laser");

function handlePreviewLaser(frame, key) {
  if (!frame || document.activeElement !== frame || !document.hasFocus() || document.fullscreenElement ||
      document.querySelector("dialog[open], [role=dialog], [role=menu], :popover-open")) return;
  if (key === "l") runTool("laser");
  else if (key === "s") runTool("spot");
  else if (key === "escape" && previewLaserActive()) runTool("laser");
}

export function HtmlViewer({
  pageLayout,
  vault,
  vaultName,
  revision,
  body,
  busy,
  edit,
  file,
  boards,
  onPinToBoard,
}) {
  const saved = getViewState(vaultName, file);
  const [viewMode, setViewMode] = useState(saved?.htmlViewMode || "preview");
  const [allowScripts, setAllowScripts] = useState(saved?.allowScripts ?? true);
  const url = vaultFileUrl(vault, file);
  const { source, items, layout } = useMemo(() => readHtmlMarks(body), [body]);
  const full = useDocumentFullscreen();
  const expand = layout ? layout.expand === true : full || pageLayout === "full";
  const controls = useAnnotationTools();
  const [annotating, setAnnotating] = useState(false);
  const [history, setHistory] = useState({ undo: [], redo: [] });
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const visibleInk = viewMode !== "code" && annotating && !busy;
  function changeMarks(next, record = true) {
    if (busy) return;
    if (record) setHistory(prev => ({ undo: [...prev.undo.slice(-39), items], redo: [] }));
    edit(writeHtmlMarks(source, next, layout || {
      pageWidth: iframeRef.current.clientWidth, initialZoom: zoom, expand,
    }));
  }
  function restore(from, to) {
    const stack = history[from];
    if (busy || !stack.length) return;
    setHistory({ [from]: stack.slice(0, -1), [to]: [...history[to], items] });
    changeMarks(stack.at(-1), false);
  }
  useEffect(() => {
    if (!visibleInk) return;
    const onKey = e => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z" || e.target.closest("textarea,input")) return;
      e.preventDefault();
      if (e.shiftKey) restore("redo", "undo");
      else restore("undo", "redo");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const preview = useMemo(() => {
    // srcdoc inherits the app's script policy. Give interactive documents their
    // own sandboxed navigation; keep static drafts and scroll tracking inline.
    if (allowScripts && /<script\b|\son[a-z]+\s*=/i.test(source)) return null;
    const doc = new DOMParser().parseFromString(source, "text/html");
    const base = doc.querySelector("base[href]") || doc.createElement("base");
    try {
      base.href = new URL(base.getAttribute("href") || "", url).href;
    } catch {
      base.href = url;
    }
    doc.head.prepend(base);
    const doctype = doc.doctype ? new XMLSerializer().serializeToString(doc.doctype) : "";
    return doctype + doc.documentElement.outerHTML;
  }, [allowScripts, url, source]);
  const interactive = preview === null;
  const [frameRevision, setFrameRevision] = useState(revision);
  const lastSavedSource = useRef(source);
  useEffect(() => {
    if (source !== lastSavedSource.current) {
      lastSavedSource.current = source;
      setFrameRevision(revision);
    }
  }, [revision]);
  const [targetBoard, setTargetBoard] = useState(boards[0]?.name || "");
  const codeRef = useRef(null);
  const workspaceRef = useRef(null);
  const iframeRef = useRef(null);
  const paneRef = useRef(null);
  const [paneWidth, setPaneWidth] = useState(0);
  useLayoutEffect(() => {
    const pane = paneRef.current;
    if (!pane) return;
    const measure = () => setPaneWidth(pane.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(pane);
    return () => observer.disconnect();
  }, [viewMode]);
  const iframeCleanupRef = useRef(null);
  const syncWidth = useCallback(() => {
    const frame = iframeRef.current;
    if (!frame) return;
    if (interactive) frame.contentWindow.postMessage({ type: "solaris:preview-width", expand }, "*");
    else if (frame.contentDocument?.body) setPreviewWidth(frame.contentDocument, expand);
  }, [interactive, expand]);
  useLayoutEffect(syncWidth, [syncWidth]);
  useLayoutEffect(() => {
    if (viewMode === "code") {
      iframeCleanupRef.current?.();
      iframeCleanupRef.current = null;
    }
  }, [viewMode]);
  const { zoom, step, reset } = useViewerZoom(vaultName, file);
  // Reflow would move words underneath existing ink. Keep the annotated document’s
  // layout width and scale the paper when switching panes or changing zoom.
  const frameScale = layout && paneWidth
    ? zoom * paneWidth / (layout.pageWidth * layout.initialZoom)
    : zoom;
  useDocumentWheelZoom(workspaceRef, step);

  useEffect(() => {
    if (!interactive || viewMode === "code") return;
    const onMessage = (event) => {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) return;
      if (event.data?.type === "solaris:preview-laser") return handlePreviewLaser(iframeRef.current, event.data.key);
      if (event.data?.type === "solaris:preview-escape") return leaveFullscreen();
      if (event.data?.type === "solaris:document-scroll") {
        const { x, y } = event.data;
        if (Number.isFinite(x) && Number.isFinite(y)) setOffset({ x, y });
        return;
      }
      if (event.data?.type !== "solaris:document-wheel-zoom") return;
      // Wheel pixels reported by a frame are in its zoomed coordinate system.
      const delta = documentWheelStep(event.data.deltaY, event.data.deltaMode, Number(iframeRef.current.style.zoom) || 1);
      if (delta) step(delta);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [interactive, viewMode, step]);

  useEffect(() => {
    const s = getViewState(vaultName, file);
    if (codeRef.current && Number.isFinite(s?.codeScrollTop)) {
      codeRef.current.scrollTop = s.codeScrollTop;
    }
  }, [vaultName, file, viewMode]);

  useEffect(() => {
    patchViewState(vaultName, file, { htmlViewMode: viewMode });
  }, [vaultName, file, viewMode]);

  useEffect(() => {
    return () => {
      iframeCleanupRef.current?.();
      const patch = {};
      if (codeRef.current) patch.codeScrollTop = Math.round(codeRef.current.scrollTop);
      if (!interactive) {
        try {
          const y = iframeRef.current?.contentWindow?.scrollY;
          if (Number.isFinite(y)) patch.previewScrollTop = Math.round(y);
        } catch {
          // opaque sandbox
        }
      }
      if (Object.keys(patch).length) patchViewState(vaultName, file, patch);
    };
  }, [vaultName, file, interactive]);

  const handleIframeLoad = () => {
    syncWidth();
    iframeCleanupRef.current?.();
    iframeCleanupRef.current = null;
    if (interactive) {
      iframeRef.current?.contentWindow?.postMessage({ type: "solaris:read-scroll" }, "*");
      if (source.includes('<meta name="solaris-video-catalog" content="1">'))
        iframeCleanupRef.current = watchVideoCatalog(iframeRef.current, vault, file);
      return;
    }
    try {
      const win = iframeRef.current?.contentWindow;
      if (!win) return;
      const s = getViewState(vaultName, file);
      if (Number.isFinite(s?.previewScrollTop) && s.previewScrollTop > 0) {
        win.scrollTo(0, s.previewScrollTop);
      }
      setOffset({ x: win.scrollX, y: win.scrollY });
      const onScroll = () => {
        setOffset({ x: win.scrollX, y: win.scrollY });
        patchViewState(vaultName, file, {
          previewScrollTop: Math.round(win.scrollY),
        });
      };
      win.addEventListener("scroll", onScroll, { passive: true });
      const previewEscape = event => {
        if (event.key === "Escape" && !event.defaultPrevented && !event.repeat && !event.isComposing) leaveFullscreen();
      };
      win.addEventListener("keydown", previewEscape);
      const stopLaser = listenForPreviewLaser(win, key => handlePreviewLaser(iframeRef.current, key), previewLaserActive);
      const stopZoom = listenForDocumentZoom(win, step, iframeRef.current);
      iframeCleanupRef.current = () => {
        win.removeEventListener("scroll", onScroll);
        win.removeEventListener("keydown", previewEscape);
        stopLaser();
        stopZoom();
      };
    } catch {
      // ignore sandbox access restrictions
    }
  };

  return (
    <div className="doc-viewer">
      <div className="doc-subbar">
        <div className="segment">
          {[
            ["preview", Eye, t("Visualizar")],
            ["split", Columns2, t("Dividido")],
            ["code", Code2, t("Código")],
          ].map(([key, Icon, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={viewMode === key}
              onClick={() => setViewMode(key)}
            >
              <Icon size={13} />
              {label}
            </button>
          ))}
        </div>

        <div className="doc-subbar-group">
          <button type="button" className="chip-btn" disabled={busy || viewMode === "code"}
            aria-pressed={visibleInk} onClick={() => setAnnotating(v => !v)}><Pencil size={14} />{t("Anotar")}</button>
          <DocumentZoom zoom={zoom} onStep={step} onReset={reset} />
          <span className="badge-pill">
            <ShieldCheck size={13} />{" "}{t("Sandbox Offline")}
          </span>
          <label className="mini-check">
            <input
              type="checkbox"
              checked={allowScripts}
              onChange={(e) => {
                setAllowScripts(e.target.checked);
                patchViewState(vaultName, file, { allowScripts: e.target.checked }, true);
              }}
            />
            {t("Permitir JS local")}
          </label>
          {boards.length > 0 && (
            <>
              <select
                aria-label={t("Escolher quadro para fixar HTML")}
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
                    type: "html",
                    file,
                    title: file.split("/").pop(),
                  })
                }
              >
                <LayoutGrid size={13} />{" "}{t("Fixar no Quadro")}
              </button>
            </>
          )}
        </div>
      </div>

      {visibleInk && <AnnotationToolbar controls={controls} label="Ferramentas de anotação de HTML"
        undo={history.undo.length ? () => restore("undo", "redo") : null}
        redo={history.redo.length ? () => restore("redo", "undo") : null} />}
      <div ref={workspaceRef} className={"html-workspace mode-" + viewMode}>
        {(viewMode === "code" || viewMode === "split") && (
          <textarea
            ref={codeRef}
            className="html-code-editor"
            style={{ zoom }}
            aria-label={t("Editor HTML")}
            readOnly={busy}
            spellCheck={false}
            value={source}
            onScroll={(e) =>
              patchViewState(vaultName, file, {
                codeScrollTop: Math.round(e.currentTarget.scrollTop),
              })
            }
            onChange={(e) => edit(writeHtmlMarks(e.target.value, items, layout))}
          />
        )}
        {viewMode === "split" && (
          <EditorDivider storageKey={vaultName} file={file} field="htmlRatio" initial={50}
            label={t("Redimensionar editor e visualização")} />
        )}
        {(viewMode === "preview" || viewMode === "split") && (
          <div className="html-preview-pane html-annotation-pane" ref={paneRef}>
            <div className="html-page-stage" style={layout ? { flex: "none", width: layout.pageWidth * frameScale } : undefined}>
              <iframe
                key={interactive ? "interactive" : "static"}
                ref={iframeRef}
                title={file}
                className="html-iframe"
                allowFullScreen
                style={{ zoom: frameScale }}
                sandbox={interactive ? "allow-scripts" : "allow-same-origin"}
                src={interactive ? url + "?documentZoom=1&revision=" + encodeURIComponent(frameRevision || "") : undefined}
                srcDoc={interactive ? undefined : preview}
                onLoad={handleIframeLoad}
              />
              {(visibleInk || items.length > 0) && <AnnotationLayer className="html-ink" settings={controls.settings}
                editing={visibleInk} items={items} transform={`scale(${frameScale}) translate(${-offset.x} ${-offset.y})`}
                onChange={changeMarks} onWheel={e => {
                  if (e.metaKey || !visibleInk) return;
                  const factor = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? iframeRef.current.clientHeight : 1 / frameScale;
                  const delta = { x: e.deltaX * factor, y: e.deltaY * factor };
                  const frame = iframeRef.current.contentWindow;
                  if (interactive) frame.postMessage({ type: "solaris:scroll-by", ...delta }, "*");
                  else frame.scrollBy(delta.x, delta.y);
                }} />}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function WordViewer({ vault, vaultName, file }) {
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState("");
  const iframe = useRef(null);
  const stopPreview = useRef(null);
  const { zoom, step, reset } = useViewerZoom(vaultName, file);

  useEffect(() => {
    let active = true;
    window.solaris.readWordPreview(vault, file).then((html) => {
      if (!active) return;
      const doc = new DOMParser().parseFromString(html, "text/html");
      const policy = doc.createElement("meta");
      policy.httpEquiv = "Content-Security-Policy";
      policy.content = "default-src 'none'; style-src 'unsafe-inline'; img-src data:";
      doc.head.prepend(policy);
      doc.querySelectorAll("a[href]").forEach((link) => link.removeAttribute("href"));
      setPreview("<!doctype html>" + doc.documentElement.outerHTML);
    }).catch(() => {
      if (active) setError(t("Não foi possível visualizar o documento do Word."));
    });
    return () => {
      active = false;
      stopPreview.current?.();
    };
  }, [vault, file]);

  return (
    <div className="doc-viewer">
      <div className="doc-subbar">
        <span className="badge-pill">{t("Prévia do Word")}</span>
        <DocumentZoom zoom={zoom} onStep={step} onReset={reset} />
      </div>
      {error && <p className="hint" role="alert">{error}</p>}
      {!error && !preview && <p className="hint">{t("Abrindo documento do Word…")}</p>}
      {preview && (
        <div className="html-preview-pane">
          <iframe
            ref={iframe}
            title={file}
            className="html-iframe word-iframe"
            sandbox="allow-same-origin"
            srcDoc={preview}
            style={{ zoom }}
            onLoad={() => {
              stopPreview.current?.();
              const win = iframe.current.contentWindow;
              const stopZoom = listenForDocumentZoom(win, step, iframe.current);
              const stopLaser = listenForPreviewLaser(win, key => handlePreviewLaser(iframe.current, key), previewLaserActive);
              stopPreview.current = () => { stopZoom(); stopLaser(); };
            }}
          />
        </div>
      )}
    </div>
  );
}
