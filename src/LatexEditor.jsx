import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { EditorState, Compartment } from "@codemirror/state";
import { EditorView, keymap, lineNumbers, highlightActiveLine } from "@codemirror/view";
import { history, historyKeymap, defaultKeymap, indentWithTab } from "@codemirror/commands";
import { searchKeymap } from "@codemirror/search";
import { StreamLanguage, syntaxHighlighting, HighlightStyle, bracketMatching } from "@codemirror/language";
import { stex } from "@codemirror/legacy-modes/mode/stex";
import { tags } from "@lezer/highlight";
import { Download, Minus, Plus, Play, Sigma } from "lucide-react";
import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";
import { t } from "../desktop/i18n.mjs";
import "./latex.css";

GlobalWorkerOptions.workerSrc = "solaris://app/pdf.worker.min.mjs";
const colors = HighlightStyle.define([
  { tag: [tags.tagName, tags.keyword, tags.macroName], color: "var(--tex-command)" },
  { tag: [tags.string, tags.special(tags.variableName)], color: "var(--tex-string)" },
  { tag: tags.comment, color: "var(--muted)", fontStyle: "italic" },
  { tag: tags.bracket, color: "var(--tex-bracket)" },
]);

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
  return <div ref={frame} className="tex-sheet" style={{ width }} aria-label={t("Página {0}", number)} />;
}

export default function LatexEditor({ closeRef, vault, name, source, change, busy, notify }) {
  const parent = useRef(null), editor = useRef(null), preview = useRef(null);
  const settings = useRef(new Compartment());
  const edit = useRef(change);
  edit.current = change;
  const [width, setWidth] = useState(0), [zoom, setZoom] = useState(100);
  const [result, setResult] = useState(null), [issue, setIssue] = useState(null);
  const [pending, setPending] = useState(true), [request, setRequest] = useState(0);
  const queue = useRef(Promise.resolve());
  const manual = useRef(false);
  function compile() {
    manual.current = true;
    setRequest(n => n + 1);
  }

  // Each file view owns one CodeMirror instance, including its undo history.
  useLayoutEffect(() => {
    const view = new EditorView({
      parent: parent.current,
      doc: source,
      extensions: [
        lineNumbers(), history(), EditorView.lineWrapping, highlightActiveLine(),
        bracketMatching(), StreamLanguage.define(stex), syntaxHighlighting(colors),
        EditorView.contentAttributes.of({ "aria-label": t("Código LaTeX"), spellcheck: "false" }),
        settings.current.of(EditorState.readOnly.of(busy)),
        keymap.of([{ key: "Mod-Enter", run: () => { compile(); return true; } },
          indentWithTab, ...defaultKeymap, ...historyKeymap, ...searchKeymap]),
        EditorView.updateListener.of(update => {
          if (update.docChanged) edit.current(update.state.doc.toString());
        }),
      ],
    });
    editor.current = view;
    view.focus();
    return () => view.destroy();
  }, []);
  useLayoutEffect(() => {
    editor.current.dispatch({ effects: settings.current.reconfigure(EditorState.readOnly.of(busy)) });
  }, [busy]);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(preview.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let current = true;
    let loading;
    setPending(true);
    setIssue(null);
    const delay = manual.current || !editor.current.hasFocus ? 0 : 650;
    manual.current = false;
    const timer = setTimeout(() => {
      // Superseded requests never publish their PDF or their diagnostics.
      queue.current = queue.current.then(async () => {
        if (!current) return;
        const response = await window.solaris.compileLatex(vault, source);
        if (!current) return;
        if (response.error) return setIssue(response);
        loading = getDocument({ data: response.bytes.slice() });
        const pdf = await loading.promise;
        if (!current) return;
        setResult({ pdf, bytes: response.bytes, loading });
        loading = null;
      }).catch(error => {
        if (current) setIssue({ error: error.message.replace(/^.*?Error: /, "") });
      }).finally(() => { if (current) setPending(false); });
    }, delay);
    return () => { current = false; clearTimeout(timer); loading?.destroy(); };
  }, [source, request, vault]);
  // Release the PDF worker before Electron starts tearing down the window.
  useLayoutEffect(() => {
    if (!result) return;
    let closing;
    const release = () => closing ??= result.loading.destroy().catch(() => {});
    closeRef.current = release;
    return () => {
      closeRef.current = null;
      release();
    };
  }, [result, closeRef]);

  function goToError() {
    const view = editor.current;
    const line = view.state.doc.line(Math.min(issue.line, view.state.doc.lines));
    view.dispatch({ selection: { anchor: line.from, head: line.to }, scrollIntoView: true });
    view.focus();
  }
  async function save() {
    try {
      const saved = await window.solaris.saveLatexPdf(vault, name, result.bytes);
      if (saved) notify(t("PDF exportado: {0}", saved.name), true);
    } catch (error) { notify(error.message); }
  }
  return <div className="tex-workspace">
    <section className="tex-source">
      <div className="tex-tools">
        <Sigma size={16} /><strong>LaTeX</strong>
        <button type="button" className="primary" title={t("Compilar") + " (⌘↵)"} onClick={compile}>
          <Play size={13} />{t("Compilar")}
        </button>
      </div>
      <div className="tex-editor" ref={parent} />
      {issue && <div className="tex-error" role="alert">
        {issue.line && <button onClick={goToError}>{t("Linha {0}", issue.line)}</button>}
        {issue.error}
      </div>}
    </section>
    <section className="tex-output">
      <div className="tex-tools">
        <span role="status">{pending ? t("Compilando…") : issue ?
          (result ? t("Último PDF válido") : t("Sem prévia")) : "PDF · " + result?.pdf.numPages}</span>
        <button className="icon" title={t("Diminuir zoom")} disabled={zoom <= 50} onClick={() => setZoom(zoom - 10)}><Minus size={14} /></button>
        <button className="tex-fit" title={t("Ajustar à largura")} onClick={() => setZoom(100)}>{zoom}%</button>
        <button className="icon" title={t("Aumentar zoom")} disabled={zoom >= 300} onClick={() => setZoom(zoom + 10)}><Plus size={14} /></button>
        <button className="icon" title={t("Exportar PDF")} disabled={!result || pending || !!issue} onClick={save}><Download size={16} /></button>
      </div>
      <div className="tex-pages" ref={preview}>
        {result && Array.from({ length: result.pdf.numPages }, (_, index) =>
          <PdfPage key={index} pdf={result.pdf} number={index + 1} width={Math.round(width * zoom / 100)} onError={setIssue} />)}
      </div>
    </section>
  </div>;
}
