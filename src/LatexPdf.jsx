import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";
import { t } from "../desktop/i18n.mjs";
import { trackLatexPdf } from "./latexTasks";
import { getViewState, patchViewState } from "./viewState";
import "./latex.css";

GlobalWorkerOptions.workerSrc = "solaris://app/pdf.worker.min.mjs";

// Reuse the exact compiled bytes when switching between a board and its editor.
// Never transfer cached buffers to PDF.js directly, since it detaches them.
const recent = new Map();
const inFlight = new Map();
// Limit background compilations without making the editor wait for unrelated boxes.
const previewSlots = [Promise.resolve(), Promise.resolve()];
let nextSlot = 0;
function schedulePreview(run) {
  const slot = nextSlot++ % previewSlots.length;
  const job = previewSlots[slot].then(run);
  previewSlots[slot] = job.then(() => {}, () => {});
  return job;
}

async function compile(vault, name, source, force) {
  const key = vault + "::" + name;
  const cached = recent.get(key);
  // Validate the sibling bibliography even when the TeX source is unchanged.
  const known = !force && cached?.source === source ? cached.response : null;
  const running = inFlight.get(key);
  if (!force && running?.source === source) return running.promise;
  const job = { source, promise: window.solaris.compileLatex(vault, name, source, known?.bibRevision)
    .then(response => response.unchanged ? known : response) };
  inFlight.set(key, job);
  try {
    const response = await job.promise;
    if (response.bytes && inFlight.get(key) === job) {
      recent.delete(key);
      recent.set(key, { source, response });
      if (recent.size > 8) recent.delete(recent.keys().next().value);
      let total = 0;
      for (const [id, item] of [...recent].reverse()) {
        total += item.response.bytes.byteLength + item.source.length * 2;
        if (total > 24 * 1024 * 1024) recent.delete(id);
      }
    }
    return response;
  } finally {
    if (inFlight.get(key) === job) inFlight.delete(key);
  }
}

export function useLatexPdf({ vault, name, source, editor }) {
  const [result, setResult] = useState(null), [issue, setIssue] = useState(null);
  const [pending, setPending] = useState(true), [request, setRequest] = useState(0);
  const queue = useRef(Promise.resolve());
  const manual = useRef(false);
  function recompile() {
    manual.current = true;
    setRequest(n => n + 1);
  }

  useEffect(() => {
    const bib = name.slice(0, name.lastIndexOf("/") + 1) + "references.bib";
    return window.solaris.onFilesChanged((id, names) => {
      if (id === vault && (names.includes(bib) || names.includes("*")))
        setRequest(n => n + 1);
    });
  }, [vault, name]);

  useEffect(() => {
    let current = true;
    let release;
    setPending(true);
    setIssue(null);
    if (source == null) return;
    const force = manual.current;
    const delay = force || !editor?.current?.hasFocus ? 0 : 650;
    manual.current = false;
    const timer = setTimeout(() => {
      // Superseded requests never publish their PDF or their diagnostics.
      queue.current = queue.current.then(async () => {
        if (!current) return;
        const run = () => current && compile(vault, name, source, force);
        const response = await (editor ? run() : schedulePreview(run));
        if (!current) return;
        if (response.error) return setIssue(response);
        const loading = getDocument({ data: response.bytes.slice() });
        release = trackLatexPdf(loading);
        const pdf = await loading.promise;
        if (!current) return;
        setResult({ pdf, bytes: response.bytes, release });
        release = null;
      }).catch(error => {
        if (current) setIssue({ error: error.message.replace(/^.*?Error: /, "") });
      }).finally(() => { if (current) setPending(false); });
    }, delay);
    return () => { current = false; clearTimeout(timer); release?.(); };
  }, [source, request, vault, name, editor]);
  useLayoutEffect(() => {
    if (result) return () => { result.release(); };
  }, [result]);

  return { result, pending, issue, setIssue, recompile };
}

function PdfPage({ pdf, number, width, onError }) {
  const frame = useRef(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting),
      { root: frame.current.parentElement, rootMargin: "500px" });
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const container = frame.current;
    if (!visible || !width) {
      container.replaceChildren();
      return;
    }
    let active = true, task;
    async function paint() {
      const page = await pdf.getPage(number);
      if (!active) return;
      const size = page.getViewport({ scale: 1 });
      const scale = Math.min(width * devicePixelRatio / size.width, 4096 / Math.max(size.width, size.height));
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      task = page.render({ canvas, viewport });
      await task.promise;
      if (active) {
        container.style.aspectRatio = size.width + "/" + size.height;
        container.replaceChildren(canvas);
      }
    }
    paint().catch(error => { if (active) onError({ error: error.message }); });
    return () => { active = false; task?.cancel(); };
  }, [pdf, number, width, visible, onError]);
  return <span ref={frame} className="tex-sheet" style={{ width }} aria-label={t("Página {0}", number)} />;
}

// Keep a page-relative reading position. Pages outside the viewport start with
// an estimated aspect ratio, so absolute scrollTop can point at the wrong page.
function usePagePosition(preview, pdf, zoom, { vaultName, viewKey, boxId, file } = {}, wholePage) {
  // Board boxes restore only the matching magnification. In the editor keep
  // the same anchor while zooming and changing between split and PDF views.
  const boxZoom = boxId == null ? null : zoom;
  useLayoutEffect(() => {
    if (!viewKey || !pdf) return;
    const pages = preview.current;
    const sheets = pages.children;
    const key = "latex:" + (boxId ?? "editor");
    const saved = getViewState(vaultName, viewKey)?.[key];
    let position = saved?.file === file && (boxZoom == null || saved.zoom === boxZoom) ? saved : null;
    if (wholePage && position) position = { ...position, x: 0, y: 0 };
    let appliedLeft, appliedTop, measuredWidth;

    function remember() {
      const width = sheets[0]?.offsetWidth;
      // Layout can clamp scrollTop before the resize observer restores it.
      if (!width || width !== measuredWidth ||
          (pages.scrollLeft === appliedLeft && pages.scrollTop === appliedTop)) return;
      const top = pages.scrollTop;
      // A small strip of the preceding sheet can remain above the page in view.
      const anchor = boxId == null && top > 0 ? top + pages.clientHeight / 2 : top;
      let page = 0, end = sheets.length;
      while (page + 1 < end) {
        const mid = Math.floor((page + end) / 2);
        if (sheets[mid].offsetTop <= anchor) page = mid;
        else end = mid;
      }
      const x = pages.scrollLeft / width;
      const y = (top - (page ? sheets[page].offsetTop : 0)) / width;
      position = { file, zoom: boxZoom, page, x, y };
      appliedLeft = pages.scrollLeft;
      appliedTop = top;
      patchViewState(vaultName, viewKey, { [key]: position });
    }

    // Reapply after layout, including when PDF.js replaces placeholder sizes.
    const observer = new ResizeObserver(() => {
      const width = sheets[0]?.offsetWidth;
      if (!width) return;
      measuredWidth = width;
      if (!position) return remember();
      const { page, x, y } = position;
      const sheet = sheets[Math.min(page, sheets.length - 1)];
      if (!sheet || !Number.isFinite(x) || !Number.isFinite(y)) return;
      pages.scrollLeft = x * width;
      pages.scrollTop = (page ? sheet.offsetTop : 0) + y * width;
      appliedLeft = pages.scrollLeft;
      appliedTop = pages.scrollTop;
    });
    for (const sheet of sheets) observer.observe(sheet);
    pages.addEventListener("scroll", remember);
    return () => {
      observer.disconnect();
      pages.removeEventListener("scroll", remember);
    };
  }, [preview, pdf, boxZoom, vaultName, viewKey, boxId, file, wholePage]);
}

export function PdfPages({ pdf, zoom = 100, onError, view, onFit }) {
  const preview = useRef(null);
  usePagePosition(preview, pdf, zoom, view, !!onFit);
  // Use the compiled paper size (Letter, A4, custom geometry) and the real
  // scrollport after padding and scrollbars, including when entering fullscreen.
  useLayoutEffect(() => {
    if (!pdf || !onFit) return;
    let active = true, observer;
    pdf.getPage(1).then(page => {
      if (!active) return;
      const size = page.getViewport({ scale: 1 });
      observer = new ResizeObserver(([{ contentRect: { width, height } }]) => {
        if (!width || !height) return;
        const fit = (height - 1) * size.width / (width * size.height);
        onFit(Math.max(0.01, Math.min(1, Math.floor(100 * fit) / 100)));
      });
      observer.observe(preview.current);
    }).catch(error => { if (active) onError({ error: error.message }); });
    return () => { active = false; observer?.disconnect(); };
  }, [pdf, onFit, onError]);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(preview.current);
    return () => observer.disconnect();
  }, []);

  return <span className="tex-pages" ref={preview}>
    {pdf && Array.from({ length: pdf.numPages }, (_, index) =>
      <PdfPage key={index} pdf={pdf} number={index + 1} width={Math.round(width * zoom / 100)} onError={onError} />)}
  </span>;
}

export default function LatexPreview({ vault, file, zoom, view }) {
  const [source, setSource] = useState(null);
  const [readError, setReadError] = useState("");
  const { result, issue, pending, setIssue } = useLatexPdf({ vault, name: file, source });
  useEffect(() => {
    let revision = 0;
    async function read() {
      const request = ++revision;
      try {
        const doc = await window.solaris.read(vault, file);
        if (request !== revision) return;
        setReadError("");
        setSource(doc.content);
      } catch (error) {
        if (request === revision) setReadError(error.message);
      }
    }
    read();
    const unsubscribe = window.solaris.onFilesChanged((id, names) => {
      if (id === vault && (names.includes(file) || names.includes("*"))) read();
    });
    return () => { revision++; unsubscribe(); };
  }, [vault, file]);

  const error = readError || issue?.error;
  return <>
    {result && <PdfPages view={view} pdf={result.pdf} zoom={Math.round(zoom * 100)} onError={setIssue} />}
    {(error || pending) && <span className="latex-box-status" role="status">
      {error ? (issue?.line ? t("Linha {0}", issue.line) + " · " : "") + error : t("Compilando…")}
    </span>}
  </>;
}
