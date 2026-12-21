import React, { memo, useLayoutEffect, useRef } from "react";
import { EditorView, keymap, placeholder } from "@codemirror/view";
import { Compartment, EditorState, StateEffect } from "@codemirror/state";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { python, pythonLanguage } from "@codemirror/lang-python";
import { bracketMatching, defaultHighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { classHighlighter, highlightTree } from "@lezer/highlight";
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  closeCompletion,
  completionKeymap,
  completeAnyWord,
} from "@codemirror/autocomplete";
import { oneDark } from "@codemirror/theme-one-dark";
import { t } from "../desktop/i18n.mjs";

const appearance = new Compartment();
const lock = new Compartment();
const theme = (dark) => (dark ? oneDark : syntaxHighlighting(defaultHighlightStyle));
const access = (disabled) => [EditorState.readOnly.of(disabled), EditorView.editable.of(!disabled)];

// The code is plain text with syntax spans. No editable DOM, timers or
// selection observers are needed while a cell is inactive.
const Code = memo(function Code({ source }) {
  if (!source) return <span className="cm-placeholder">Shift + Enter</span>;
  const parts = [];
  let pos = 0;
  highlightTree(pythonLanguage.parser.parse(source), classHighlighter, (from, to, style) => {
    if (pos < from) parts.push(source.slice(pos, from));
    parts.push(
      <span key={from} className={style}>
        {source.slice(from, to)}
      </span>,
    );
    pos = to;
  });
  parts.push(source.slice(pos));
  if (source.endsWith("\n")) parts.push(<br key="last" />);
  return parts;
});

export default function PythonEditor({
  source,
  dark,
  disabled,
  onChange,
  onRun,
  active = true,
  activate,
  sessions,
  id,
}) {
  const target = useRef(null),
    current = useRef(),
    editor = useRef(),
    activation = useRef(null);
  useLayoutEffect(() => { current.current = { onChange, onRun }; }, [onChange, onRun]);
  useLayoutEffect(() => {
    if (!active) return;
    const saved = sessions?.get(id);
    const extensions = [
      appearance.of(theme(dark)),
      lock.of(access(disabled)),
      EditorView.contentAttributes.of({ "aria-label": t("Código Python"), spellcheck: "false" }),
      placeholder("Shift + Enter"),
      python(),
      history(),
      closeBrackets(),
      bracketMatching(),
      EditorView.lineWrapping,
      autocompletion(),
      EditorState.languageData.of(() => [{ autocomplete: completeAnyWord }]),
      keymap.of([
        ...completionKeymap,
        ...["Shift-Enter", "Mod-Enter", "Ctrl-Enter"].map((key) => ({
          key,
          run: () => {
            if (!editor.current.disabled) current.current.onRun?.(key === "Shift-Enter");
            return true;
          },
        })),
        ...closeBracketsKeymap,
        indentWithTab,
        ...defaultKeymap,
        ...historyKeymap,
      ]),
      EditorView.updateListener.of((update) => {
        if (sessions && (update.selectionSet || update.docChanged)) {
          const { anchor, head } = update.state.selection.main;
          sessions.set(id, { selection: { anchor, head } });
        }
        if (update.docChanged) current.current.onChange(update.state.doc.toString());
      }),
    ];
    // Reconfigure immutable state before constructing the view. This restores
    // undo, redo and selection without dispatching an initial DOM update.
    const old = saved?.state;
    const state =
      old && old.doc.toString() === source
        ? old.update({ effects: StateEffect.reconfigure.of(extensions) }).state
        : EditorState.create({
            doc: source,
            selection:
              saved?.selection &&
              [saved.selection.anchor, saved.selection.head].every(
                (pos) => Number.isSafeInteger(pos) && pos >= 0 && pos <= source.length,
              )
                ? saved.selection
                : undefined,
            extensions,
          });
    const view = new EditorView({ parent: target.current, state });
    editor.current = { view, dark, disabled };
    sessions?.set(id, { selection: state.selection.main.toJSON() });
    const trigger = activation.current;
    activation.current = null;
    if (trigger instanceof MouseEvent) {
      // Delegate caret placement and drag handling to CodeMirror, including
      // wrapped lines, bidirectional text, zoom and modifier keys.
      view.contentDOM.dispatchEvent(trigger);
    } else if (trigger) view.focus();
    return () => {
      sessions?.set(id, { state: view.state, selection: view.state.selection.main.toJSON() });
      view.destroy();
      editor.current = null;
    };
  }, [active, id, sessions]);

  useLayoutEffect(() => {
    const live = editor.current;
    if (!live) return;
    // Locking the cell for execution doesn't reliably blur the editor.
    if (disabled && !live.disabled) closeCompletion(live.view);
    const effects = [];
    if (live.dark !== dark) effects.push(appearance.reconfigure(theme(dark)));
    if (live.disabled !== disabled) effects.push(lock.reconfigure(access(disabled)));
    live.dark = dark;
    live.disabled = disabled;
    if (effects.length) live.view.dispatch({ effects });
  }, [dark, disabled]);
  if (active) return <div className="nb-input" key="editor" ref={target} />;
  return (
    <pre
      key="preview"
      className="nb-input nb-code-preview"
      data-dark={dark}
      role="textbox"
      aria-label={t("Código Python")}
      aria-readonly={disabled}
      aria-multiline="true"
      tabIndex={disabled ? -1 : 0}
      onFocus={() => {
        if (disabled) return;
        activation.current = {};
        activate();
      }}
      onMouseDown={(e) => {
        if (disabled || e.button !== 0) return;
        e.preventDefault();
        activation.current = new MouseEvent("mousedown", e.nativeEvent);
        activate();
      }}
    >
      <Code source={source} />
    </pre>
  );
}
