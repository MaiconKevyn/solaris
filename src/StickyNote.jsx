import React, { useLayoutEffect, useRef } from "react";
import { ExternalLink, FileText, Highlighter, List, ListOrdered, RemoveFormatting } from "lucide-react";
import { t } from "../desktop/i18n.mjs";
import { ALIGNMENTS, FONTS, SIZES } from "./BoxTitleSettings";
import { FitTextButton, ShapeColor, TextControls, textStyles } from "./BoardShapes";
import ShapeEditor, { shapeFont } from "./ShapeEditor";
import { normalizeRuns, segments, selectedStyle } from "./shapeText.mjs";
import { useFloatingToolbar } from "./CanvasTools";
import { fitText } from "./boardTextFit";

const sizes = [...SIZES, 21, 40, 56, 64, 72].sort((a, b) => a - b);
const toggles = [...textStyles, { key: "highlight", label: "Destacar", Icon: Highlighter }];
const paperColors = [
  "#fff0aa", "#ffdfbd", "#ffd7df", "#ebdafa", "#cde7ff", "#cbf2dc",
  "#ffdc5c", "#ffb579", "#fca5b9", "#c4b5fd", "#93c5fd", "#86efac",
  "#854d0e", "#9a3412", "#881337", "#553582", "#16365f", "#14532d",
  "#ffffff", "#f5f3ec", "#e5e7eb", "#475569", "#1e293b", "#1a1a1a",
];

function defaults(canvas) {
  return { font: "hand", size: canvas ? 21 : 18, align: "left", bold: false,
    italic: false, underline: false, strike: false, highlight: false };
}

// Keep the editable body separate from the optional box title. Old notes
// inherit their original handwriting and layout-specific size.
export function stickyStyle(raw) {
  const style = raw.textStyle || {};
  const textStyle = {};
  if (typeof style.font === "string" && Object.hasOwn(FONTS, style.font)) textStyle.font = style.font;
  if (sizes.includes(style.size)) textStyle.size = style.size;
  if (ALIGNMENTS.some(a => a.value === style.align)) textStyle.align = style.align;
  for (const { key } of toggles) if (typeof style[key] === "boolean") textStyle[key] = style[key];
  return {
    textStyle,
    ink: typeof raw.ink === "string" && /^#[0-9a-f]{6}$/i.test(raw.ink) ? raw.ink : "",
    textRuns: normalizeRuns(raw.textRuns, typeof raw.text === "string" ? raw.text.length : 0, FONTS, sizes),
  };
}

function model(node, canvas) {
  return { id: node.id, title: node.text, titleStyle: { ...defaults(canvas), ...node.textStyle },
    titleRuns: node.textRuns, ink: node.ink };
}

export function StickyToolbar({ node, viewport, zoom, canvas, dark, session, fit, changePaper }) {
  const bar = useFloatingToolbar(node, viewport, zoom);
  const style = selectedStyle(model(node, canvas), node.text.length, session ?? { from: 0, to: 0 });
  const format = (key, value, focus) => session?.format(key, value, focus);
  return <div ref={bar} className="shape-toolbar sticky-toolbar" role="toolbar" aria-label={t("Formatar post-it")}>
    <div className="shape-tools">
      <ShapeColor label="Fundo" title="Cor do post-it" colors={paperColors}
        value={node.backgroundColor || (dark ? "#1a1a1a" : "#ffffff")} change={changePaper} />
      <ShapeColor label="Texto" title="Cor do texto" value={style.ink || (dark ? "#fafaf8" : "#20221e")}
        mixed={style.ink === null} change={(ink, focus) => format("ink", ink, focus)}
        automatic={() => format("ink", session && session.from !== session.to && session.to - session.from < node.text.length ? node.ink : "")} />
      <div className="sticky-actions">
        <FitTextButton fit={fit} />
        <button title={t("Lista")} onClick={() => session?.toggleList(false)}><List size={16}/></button>
        <button title={t("Lista numerada")} onClick={() => session?.toggleList(true)}><ListOrdered size={16}/></button>
        <button title={t("Limpar formatação")} onClick={() => format("clear", defaults(canvas))}>
          <RemoveFormatting size={16}/>
        </button>
      </div>
    </div>
    <TextControls style={style} format={format} toggles={toggles} sizes={sizes} />
  </div>;
}

function bodyStyle({ titleStyle, ink, titleRuns }) {
  const style = shapeFont({ ...titleStyle, ink });
  style.fontSize = "calc(" + titleStyle.size + "px * var(--paper-scale, 1))";
  style.lineHeight = 1.3;
  style.textAlign = titleStyle.align;
  style.whiteSpace = "pre-wrap";
  style.overflowWrap = "anywhere";
  style.backgroundColor = "";
  if (titleRuns.length || titleStyle.highlight) style.textDecorationLine = "none";
  return style;
}

// A static view for unselected notes and standalone HTML/PDF. Only the
// selected sticky needs an editor, regardless of how many notes are visible.
export function StickyText({ node, canvas, placeholder }) {
  const data = model(node, canvas);
  const { title, titleRuns, titleStyle, ink } = data;
  return <div className="sticky-text" data-placeholder={placeholder} style={bodyStyle(data)}>
    {titleRuns.length || titleStyle.highlight
      ? Array.from(segments(title.length, titleRuns), ({ from, to, style }) =>
        <span key={from} style={shapeFont({ ...titleStyle, ink, ...style }, titleStyle.size)}>
          {title.slice(from, to)}
        </span>)
      : title}
    {title.endsWith("\n") && <br/>}
  </div>;
}

export function StickyPaper({ node, scale, onSource, update, canvas, selected, setSession, revision }) {
  const paper = useRef(null);
  const field = useRef(null);
  const editor = useRef(null);
  const data = model(node, canvas);
  useLayoutEffect(() => {
    const el = paper.current;
    const text = field.current;
    if (scale == null) {
      el.style.removeProperty("--paper-scale");
      return;
    }
    const fits = element => element.scrollHeight <= element.clientHeight && element.scrollWidth <= element.clientWidth;
    const fit = () => {
      fitText(scale, value => el.style.setProperty("--paper-scale", value), () => fits(text) && fits(el));
      text.scrollTop = text.scrollLeft = 0;
    };
    const observer = new ResizeObserver(fit);
    observer.observe(el.parentElement);
    document.fonts.addEventListener("loadingdone", fit);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener("loadingdone", fit);
    };
  }, [scale, selected, node.text, node.textStyle, node.textRuns, node.quote, node.file, node.sourcePage]);

  return <div className="sticky-paper" data-fit={scale != null ? "" : undefined} ref={paper}>
    {node.file && node.sourcePage && <button className="sticky-source" title={node.file}
      onClick={() => onSource(node)}>
      <FileText size="1em"/><span>{node.file.split("/").pop()} · {t("p. {0}", node.sourcePage)}</span><ExternalLink size="1em"/>
    </button>}
    {node.quote && <blockquote><mark>“{node.quote}”</mark></blockquote>}
    <div ref={field} className="sticky-body" style={selected ? bodyStyle(data) : undefined}>
      {selected ? <ShapeEditor sticky key={revision} node={data} toggles={toggles}
        editorRef={editor} setSession={setSession}
        finish={() => paper.current.closest(".board-root").focus({ preventScroll: true })}
        update={({ title, titleStyle, titleRuns, ink }, undo) => update(node.id, {
          ...(title !== undefined && { text: title }), textStyle: titleStyle, textRuns: titleRuns, ink,
        }, undo)} />
        : <StickyText node={node} canvas={canvas} placeholder={t("Escreva uma ideia…")} />}
    </div>
  </div>;
}
