import React, { useLayoutEffect, useRef } from "react";
import { StateEffect, StateField } from "@codemirror/state";
import { Decoration, EditorView, keymap, placeholder } from "@codemirror/view";
import { history, historyKeymap, insertNewline, invertedEffects, isolateHistory, standardKeymap } from "@codemirror/commands";
import { t } from "../desktop/i18n.mjs";
import { titleFontFamily } from "./BoxTitleSettings";
import { editRuns, formatText, segments, selectedStyle } from "./shapeText.mjs";

export function shapeFont(style, baseSize) {
  const decoration = [style.underline && "underline", style.strike && "line-through"].filter(Boolean).join(" ");
  return {
    fontFamily: titleFontFamily(style.font), fontSize: baseSize ? style.size / baseSize + "em" : style.size, color: style.ink || "inherit",
    backgroundColor: style.highlight ? "#ffc92880" : "",
    fontWeight: style.bold === undefined ? 600 : style.bold ? 700 : 400,
    fontStyle: style.italic ? "italic" : "normal", textDecorationLine: decoration || "none",
  };
}

// Keep the text and its inline formatting in the same undo history.
const setFormat = StateEffect.define();
const appearance = StateField.define({
  create: () => null,
  update(value, tr) {
    const effect = tr.effects.findLast(e => e.is(setFormat));
    if (effect) return effect.value;
    if (!tr.docChanged || !value.titleRuns.length) return value;
    let { titleRuns } = value;
    tr.changes.iterChanges((from, to, start, end) => {
      titleRuns = editRuns(titleRuns, start, start + to - from, end - start);
    });
    return { ...value, titleRuns };
  },
  provide: field => EditorView.decorations.compute([field, "doc"], state => {
    const { titleRuns, titleStyle, ink } = state.field(field);
    if (!titleRuns.length && !titleStyle.highlight) return Decoration.none;
    const marks = [];
    const css = document.createElement("span").style;
    for (const { from, to, style } of segments(state.doc.length, titleRuns)) {
      const font = shapeFont({ ...titleStyle, ink, ...style }, titleStyle.size);
      Object.assign(css, font);
      marks.push(Decoration.mark({ attributes: { style: css.cssText } }).range(from, to));
    }
    return Decoration.set(marks);
  }),
});

export default function ShapeEditor({ node, editorRef, setSession, update, finish, toggles, sticky = false }) {
  const callbacks = useRef();
  callbacks.current = { update, finish };
  useLayoutEffect(() => {
    const { id, title, titleStyle, ink, titleRuns = [] } = node;
    function format(key, value, focus = true) {
      const { state } = view;
      const next = formatText(state.field(appearance), state.doc.length, state.selection.main, key, value);
      view.dispatch({ effects: setFormat.of(next), annotations: isolateHistory.of("full") });
      if (focus) view.focus();
    }
    function toggleList(numbered) {
      const { doc, selection } = view.state;
      const { from, to } = selection.main;
      const first = doc.lineAt(from).number;
      const last = doc.lineAt(Math.max(from, to - 1)).number;
      const lines = Array.from({ length: last - first + 1 }, (_, i) => doc.line(first + i));
      const remove = lines.every(line => (numbered ? /^\d+\. / : /^• /).test(line.text));
      view.dispatch({
        changes: lines.map(({ from, text }, index) => ({
          from, to: from + (text.match(/^(?:•|\d+\.) /)?.[0].length || 0),
          insert: remove ? "" : numbered ? (index + 1) + ". " : "• ",
        })),
        annotations: isolateHistory.of("full"),
      });
      view.focus();
    }
    function focusAt(x, y) {
      if (!view.dom.isConnected) return;
      const anchor = view.posAtCoords({ x, y }, false) ?? view.state.doc.length;
      view.dispatch({ selection: { anchor } });
      view.focus();
    }
    function publish(state) {
      const { from, to } = state.selection.main;
      setSession({ id, from, to, format, toggleList, focusAt });
    }
    const view = new EditorView({
      parent: editorRef.current,
      doc: title,
      selection: { anchor: title.length },
      extensions: [
        appearance.init(() => ({ titleStyle, ink, titleRuns })),
        history(), EditorView.lineWrapping, placeholder(t(sticky ? "Escreva uma ideia…" : "Título")),
        EditorView.contentAttributes.of(sticky
          ? { class: "sticky-text", "aria-label": t("Texto do post-it"), role: "textbox", "aria-multiline": "true" }
          : { class: "shape-title", "aria-label": t("Título da forma") }),
        invertedEffects.of(tr => tr.startState.field(appearance) !== tr.state.field(appearance)
          ? [setFormat.of(tr.startState.field(appearance))] : []),
        keymap.of([
          ...toggles.filter(item => item.shortcut).map(({ shortcut, key }) => ({
            key: "Mod-" + shortcut,
            run({ state }) {
              const active = selectedStyle(state.field(appearance), state.doc.length, state.selection.main);
              format(key, !active[key]);
              return true;
            },
          })),
          { key: "Enter", shift: insertNewline, run: insertNewline },
          { key: "Mod-Enter", run: insertNewline },
          { key: "Escape", stopPropagation: true, run() { callbacks.current.finish(); return true; } },
          ...historyKeymap, ...standardKeymap,
        ]),
        EditorView.updateListener.of(change => {
          const current = change.state.field(appearance);
          if (change.docChanged || current !== change.startState.field(appearance)) {
            const patch = change.docChanged
              ? { ...current, title: change.state.doc.toString(), customTitle: true } : current;
            callbacks.current.update(patch, !change.docChanged && !change.transactions.some(tr =>
              tr.isUserEvent("undo") || tr.isUserEvent("redo")));
          }
          if (change.selectionSet || change.docChanged) publish(change.state);
        }),
      ],
    });
    publish(view.state);
    if (!sticky) view.focus();
    return () => {
      setSession(previous => previous?.id === id ? null : previous);
      view.destroy();
    };
  }, [node.id, editorRef, setSession]);

  return <div className="shape-editor" ref={editorRef}
    onMouseDown={event => event.stopPropagation()}
    onBlur={event => {
      if (!sticky && !event.relatedTarget?.closest(".shape-toolbar")) finish();
    }}/>;
}
