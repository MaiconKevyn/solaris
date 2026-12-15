import React, { useLayoutEffect, useRef } from "react";
import { EditorView, keymap, placeholder } from "@codemirror/view";
import { Compartment, EditorState } from "@codemirror/state";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { python } from "@codemirror/lang-python";
import { bracketMatching, defaultHighlightStyle, syntaxHighlighting } from "@codemirror/language";
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
  completeAnyWord,
} from "@codemirror/autocomplete";
import { oneDark } from "@codemirror/theme-one-dark";
import { t } from "../desktop/i18n.mjs";

// A cell keeps its editor, selection and undo stack across reorders and theme changes.
export default function PythonEditor({ source, dark, disabled, onChange, onRun }) {
  const target = useRef(null),
    current = useRef(),
    editor = useRef();
  current.current = { onChange, onRun };
  useLayoutEffect(() => {
    const appearance = new Compartment(),
      lock = new Compartment();
    const view = new EditorView({
      parent: target.current,
      doc: source,
      extensions: [
        appearance.of([]),
        lock.of([]),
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
              current.current.onRun(key === "Shift-Enter");
              return true;
            },
          })),
          ...closeBracketsKeymap,
          indentWithTab,
          ...defaultKeymap,
          ...historyKeymap,
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) current.current.onChange(update.state.doc.toString());
        }),
      ],
    });
    editor.current = { view, appearance, lock };
    return () => view.destroy();
  }, []);
  useLayoutEffect(() => {
    const { view, appearance, lock } = editor.current;
    view.dispatch({
      effects: [
        appearance.reconfigure(dark ? oneDark : syntaxHighlighting(defaultHighlightStyle)),
        lock.reconfigure([EditorState.readOnly.of(disabled), EditorView.editable.of(!disabled)]),
      ],
    });
  }, [dark, disabled]);
  return <div className="nb-input" ref={target} />;
}
