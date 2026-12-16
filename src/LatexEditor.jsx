import React, { useLayoutEffect, useRef, useState } from "react";
import { EditorState, Compartment } from "@codemirror/state";
import { EditorView, keymap, lineNumbers, highlightActiveLine } from "@codemirror/view";
import { history, historyKeymap, defaultKeymap, indentWithTab } from "@codemirror/commands";
import { searchKeymap } from "@codemirror/search";
import { StreamLanguage, syntaxHighlighting, HighlightStyle, bracketMatching } from "@codemirror/language";
import { stex } from "@codemirror/legacy-modes/mode/stex";
import { tags } from "@lezer/highlight";
import { Download, Minus, Plus, Play, Sigma } from "lucide-react";
import { useLatexPdf, PdfPages } from "./LatexPdf";
import { t } from "../desktop/i18n.mjs";

const colors = HighlightStyle.define([
  { tag: [tags.tagName, tags.keyword, tags.macroName], color: "var(--tex-command)" },
  { tag: [tags.string, tags.special(tags.variableName)], color: "var(--tex-string)" },
  { tag: tags.comment, color: "var(--muted)", fontStyle: "italic" },
  { tag: tags.bracket, color: "var(--tex-bracket)" },
]);

export default function LatexEditor({ vault, name, source, change, busy, notify, onExport }) {
  const parent = useRef(null), editor = useRef(null);
  const settings = useRef(new Compartment());
  const edit = useRef(change);
  edit.current = change;
  const [zoom, setZoom] = useState(100);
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
    view.focus();
    return () => view.destroy();
  }, []);
  useLayoutEffect(() => {
    editor.current.dispatch({ effects: settings.current.reconfigure(EditorState.readOnly.of(busy)) });
  }, [busy]);
  function goToError() {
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
  return <div className="tex-workspace">
    <section className="tex-source">
      <div className="tex-tools">
        <Sigma size={16} /><strong>LaTeX</strong>
        <button type="button" className="primary" title={t("Compilar") + " (⌘↵)"} onClick={recompile}>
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
      <PdfPages pdf={result?.pdf} zoom={zoom} onError={setIssue} />
    </section>
  </div>;
}
