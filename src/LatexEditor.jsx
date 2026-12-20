import { useViewerZoom } from "./useViewerZoom";
import { useDocumentWheelZoom } from "./documentWheelZoom";
import { DocumentZoom } from "./DocumentShell";
import React, { useLayoutEffect, useRef, useState } from "react";
import { EditorState, Compartment } from "@codemirror/state";
import { EditorView, keymap, lineNumbers, highlightActiveLine } from "@codemirror/view";
import { history, historyKeymap, defaultKeymap, indentWithTab } from "@codemirror/commands";
import { searchKeymap } from "@codemirror/search";
import { StreamLanguage, syntaxHighlighting, HighlightStyle, bracketMatching } from "@codemirror/language";
import { stex } from "@codemirror/legacy-modes/mode/stex";
import { tags } from "@lezer/highlight";
import { Code2, Columns2, Download, FileText, Play } from "lucide-react";
import { useLatexPdf, PdfPages } from "./LatexPdf";
import { PaneDivider } from "./WorkspaceSplit";
import { getViewState, patchViewState } from "./viewState";
import { t } from "../desktop/i18n.mjs";

const colors = HighlightStyle.define([
  { tag: [tags.tagName, tags.keyword, tags.macroName], color: "var(--tex-command)" },
  { tag: [tags.string, tags.special(tags.variableName)], color: "var(--tex-string)" },
  { tag: tags.comment, color: "var(--muted)", fontStyle: "italic" },
  { tag: tags.bracket, color: "var(--tex-bracket)" },
]);

const minPaneWidth = 130;
const modes = [
  ["pdf", FileText, "PDF"],
  ["split", Columns2, "Dividido"],
  ["code", Code2, "Código"],
];

export default function LatexEditor({ storageKey, vault, name, source, change, busy, notify, onExport }) {
  const parent = useRef(null), editor = useRef(null);
  const settings = useRef(new Compartment());
  const edit = useRef(change);
  edit.current = change;
  const output = useRef(null), panes = useRef(null);
  const [mode, setMode] = useState(() => {
    const saved = getViewState(storageKey, name)?.texMode;
    return modes.some(([id]) => id === saved) ? saved : "split";
  });
  const [ratio, setRatio] = useState(() => {
    const saved = getViewState(storageKey, name)?.texRatio;
    return Number.isFinite(saved) ? saved : 46;
  });
  const [min, setMin] = useState(10);
  const split = Math.max(min, Math.min(100 - min, ratio));
  // Narrowing the window should not overwrite the preferred split.
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      setMin(Math.min(42, Math.max(10, Math.ceil(100 * minPaneWidth / entry.contentRect.width))));
    });
    observer.observe(panes.current);
    return () => observer.disconnect();
  }, []);
  function resize(value) {
    setRatio(value);
    patchViewState(storageKey, name, { texRatio: value });
  }
  function selectMode(value) {
    setMode(value);
    patchViewState(storageKey, name, { texMode: value });
  }

  const { zoom, step, reset } = useViewerZoom(storageKey, name, 0.5, 3);
  useDocumentWheelZoom(output, step);
  const { result, pending, issue, setIssue, recompile } = useLatexPdf({ vault, name, source, editor });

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
        keymap.of([{ key: "Mod-Enter", run: () => { recompile(); return true; } },
          indentWithTab, ...defaultKeymap, ...historyKeymap, ...searchKeymap]),
        EditorView.updateListener.of(update => {
          if (update.docChanged) edit.current(update.state.doc.toString());
        }),
      ],
    });
    editor.current = view;
    return () => view.destroy();
  }, []);
  useLayoutEffect(() => {
    if (mode !== "pdf") {
      editor.current.requestMeasure();
      editor.current.focus();
    }
  }, [mode]);
  useLayoutEffect(() => {
    editor.current.dispatch({ effects: settings.current.reconfigure(EditorState.readOnly.of(busy)) });
  }, [busy]);
  function goToError() {
    if (mode === "pdf") selectMode("split");
    const view = editor.current;
    const line = view.state.doc.line(Math.min(issue.line, view.state.doc.lines));
    view.dispatch({ selection: { anchor: line.from, head: line.to }, scrollIntoView: true });
    view.focus();
  }
  async function save() {
    try {
      const saved = await window.solaris.saveLatexPdf(vault, name, result.bytes);
      if (saved) {
        await onExport(saved.newRoot ? [saved.name] : []);
        notify(t("PDF exportado: {0}", saved.name), true);
      }
    } catch (error) { notify(error.message); }
  }
  const status = pending ? t("Compilando…") : issue
    ? (result ? t("Último PDF válido") : t("Sem prévia"))
    : "PDF · " + result?.pdf.numPages;
  return <div className="tex-workspace">
    <div className="tex-tools">
      <div className="segment" role="group" aria-label={t("Visualização LaTeX")}>
        {modes.map(([id, Icon, label]) =>
          <button key={id} type="button" aria-pressed={mode === id} title={t(label)}
            aria-label={t(label)} onClick={() => selectMode(id)}>
            <Icon size={14} /><span>{t(label)}</span>
          </button>
        )}
      </div>
      <span role="status" title={status}>{status}</span>
      <button type="button" className="primary" title={t("Compilar") + " (⌘↵)"}
        aria-label={t("Compilar")} onClick={recompile}>
        <Play size={13} /><span>{t("Compilar")}</span>
      </button>
      {mode !== "code" &&
        <DocumentZoom min={0.5} max={3} step={0.1} zoom={zoom} onStep={step} onReset={reset}/>}
      <button className="icon" title={t("Exportar PDF")} disabled={!result || pending || !!issue} onClick={save}>
        <Download size={16} />
      </button>
    </div>
    <div className="tex-panes" ref={panes} data-mode={mode} style={{ "--tex-split": split + "%" }}>
      <section className="tex-source" hidden={mode === "pdf"}>
        <div className="tex-editor" ref={parent} />
      </section>
      {mode === "split" && <PaneDivider ratio={split} resize={resize} min={min}
        label={t("Redimensionar código e PDF")} />}
      <section className="tex-output" ref={output} hidden={mode === "code"}>
        <PdfPages pdf={result?.pdf} zoom={Math.round(zoom*100)} onError={setIssue}
          view={{ vaultName: storageKey, viewKey: name, boxId: "editor", file: name }} />
      </section>
    </div>
    {issue && <div className="tex-error" role="alert">
      {issue.line && <button onClick={goToError}>{t("Linha {0}", issue.line)}</button>}
      {issue.error}
    </div>}
  </div>;
}
