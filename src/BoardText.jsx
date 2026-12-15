import React from "react";
import { Bold, Copy, Italic, Pencil, Trash2, Underline } from "lucide-react";
import { t } from "../desktop/i18n.mjs";
import { ALIGNMENTS, FONTS, SIZES, normalizeTitleStyle, titleFontFamily } from "./BoxTitleSettings";
import { ShapeColor } from "./BoardShapes";
import { useFloatingToolbar } from "./CanvasTools";
import "./boardText.css";

const marks = [
  ["bold", "Negrito", Bold, "b"],
  ["italic", "Itálico", Italic, "i"],
  ["underline", "Sublinhado", Underline, "u"],
];

export function boardTextStyle(raw) {
  const titleStyle = normalizeTitleStyle(raw.titleStyle);
  for (const [key] of marks) titleStyle[key] = raw.titleStyle?.[key] === true;
  return { titleStyle, ink: /^#[0-9a-f]{6}$/i.test(raw.ink) ? raw.ink : "#222222" };
}

function typography({ titleStyle: style, ink }) {
  return {
    fontFamily: titleFontFamily(style.font), fontSize: style.size + "px", lineHeight: "1.25",
    fontWeight: style.bold ? "700" : "400", fontStyle: style.italic ? "italic" : "normal",
    textDecoration: style.underline ? "underline" : "none", textAlign: style.align,
    whiteSpace: "pre-wrap", overflowWrap: "anywhere", color: ink,
  };
}

// Persist dimensions in world coordinates so selection, links and exports match the text.
export function textBounds(node, maxWidth) {
  const probe = document.createElement("span");
  Object.assign(probe.style, typography(node), {
    position: "fixed", visibility: "hidden", width: "max-content",
    maxWidth: Math.max(24, maxWidth - 6) + "px",
  });
  probe.textContent = (node.title || t("Texto")) + "\u200b";
  document.body.appendChild(probe);
  const { width, height } = probe.getBoundingClientRect();
  probe.remove();
  return { width: Math.max(24, Math.ceil(width) + 6), height: Math.ceil(height) + 4 };
}

export function BoardText({ node, edit, update, finish }) {
  const style = typography(node);
  if (!edit) return <div style={{ ...style, padding: "2px 3px", pointerEvents: "none" }}>{node.title}</div>;
  return <textarea className="board-text-editor" autoFocus aria-label={t("Texto")}
    placeholder={t("Texto")} style={style} value={node.title}
    onFocus={e => e.target.select()} onBlur={finish}
    onChange={e => update({ title: e.target.value })}
    onKeyDown={e => {
      if (e.nativeEvent.isComposing) return;
      const mod = e.metaKey || e.ctrlKey;
      const mark = mod && marks.find(([, , , key]) => key === e.key.toLowerCase());
      if (mark) {
        e.preventDefault();
        update({ titleStyle: { ...node.titleStyle, [mark[0]]: !node.titleStyle[mark[0]] } });
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        e.currentTarget.blur();
      } else if (mod && e.key === "Enter") {
        e.preventDefault();
        document.execCommand("insertText", false, "\n");
      }
    }} />;
}

export function TextToolbar({ node, viewport, zoom, update, edit, duplicate, remove }) {
  const bar = useFloatingToolbar(node, viewport, zoom);
  const style = node.titleStyle;
  const format = patch => update({ titleStyle: { ...style, ...patch } });
  return <div ref={bar} className="shape-toolbar board-text-toolbar" role="toolbar" aria-label={t("Estilo do texto")}>
    <button title={t("Editar texto")} onClick={edit}><Pencil size={16}/></button>
    <ShapeColor label="Texto" title="Cor do texto" value={node.ink} change={ink => update({ ink })}/>
    <select aria-label={t("Fonte")} value={style.font} onChange={e => format({ font: e.target.value })}>
      {Object.entries(FONTS).map(([key, font]) => <option key={key} value={key}>{t(font.label)}</option>)}
    </select>
    <select aria-label={t("Tamanho da fonte")} value={style.size} onChange={e => format({ size: +e.target.value })}>
      {SIZES.map(size => <option key={size}>{size}</option>)}
    </select>
    {marks.map(([key, label, Icon]) => <button key={key} title={t(label)}
      aria-pressed={style[key]} onClick={() => format({ [key]: !style[key] })}><Icon size={15}/></button>)}
    {ALIGNMENTS.map(({ value, Icon, label }) => <button key={value} title={t(label)}
      aria-pressed={style.align === value} onClick={() => format({ align: value })}><Icon size={15}/></button>)}
    <button title={t("Duplicar")} onClick={duplicate}><Copy size={16}/></button>
    <button title={t("Excluir texto")} onClick={remove}><Trash2 size={16}/></button>
  </div>;
}
