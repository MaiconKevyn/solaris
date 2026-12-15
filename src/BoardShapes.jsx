import React, { useId, useLayoutEffect, useRef, useState } from "react";
import { Bold, Check, Circle, Copy, Diamond, Italic, Pencil, RectangleHorizontal,
  Shapes, Square, Strikethrough, Trash2, Underline } from "lucide-react";
import { t } from "../desktop/i18n.mjs";
import { useFloatingToolbar } from "./CanvasTools";
import { ALIGNMENTS, FONTS, SIZES, normalizeTitleStyle, titleFontFamily } from "./BoxTitleSettings";
import { fitShapeTitle } from "./boardTextFit";
import "./boardShapes.css";

const textStyles = [
  { key: "bold", label: "Negrito", Icon: Bold, shortcut: "b" },
  { key: "italic", label: "Itálico", Icon: Italic, shortcut: "i" },
  { key: "underline", label: "Sublinhado", Icon: Underline, shortcut: "u" },
  { key: "strike", label: "Tachado", Icon: Strikethrough },
];

const shapes = [
  ["square", Square, "Quadrado", 156, 156],
  ["rectangle", RectangleHorizontal, "Retângulo", 220, 112],
  ["ellipse", Circle, "Elipse", 180, 132],
  ["diamond", Diamond, "Losango", 200, 156],
];
export const isShapeTool = tool => shapes.some(([id]) => id === tool);
export function shapeDefaults(kind) {
  const [, , , width, height] = shapes.find(([id]) => id === kind) || shapes[0];
  return { shape: kind, width, height, title: "", titleStyle: { size: 20, align: "center", bold: false } };
}
const color = (value, fallback) => /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
export function shapeStyle(raw) {
  const titleStyle = normalizeTitleStyle(raw.titleStyle);
  if (!raw.titleStyle?.align) titleStyle.align = "center";
  for (const { key } of textStyles) {
    if (typeof raw.titleStyle?.[key] === "boolean") titleStyle[key] = raw.titleStyle[key];
  }
  return {
    titleStyle,
    shape: isShapeTool(raw.shape) ? raw.shape : "square",
    stroke: raw.stroke === "transparent" ? "transparent" : color(raw.stroke, "#3169b0"),
    ink: color(raw.ink, "#16365f"),
    weight: [1, 2, 3, 5, 8].includes(raw.weight) ? raw.weight : 2,
  };
}

export function ShapeMenu({ active, choose }) {
  const menu = useId();
  return <>
    <button type="button" className="dock-btn shape-trigger" popovertarget={menu}
      title={t("Formas")} aria-label={t("Formas")} aria-pressed={isShapeTool(active)}>
      <Shapes size={16}/>{t("Formas")}
    </button>
    <div id={menu} popover="auto" className="shape-menu">
      {shapes.map(([id, Icon, label]) => (
        <button key={id} type="button" aria-pressed={active === id} onClick={e => {
          e.currentTarget.parentElement.hidePopover();
          choose(id);
        }}><Icon size={18}/>{t(label)}</button>
      ))}
    </div>
  </>;
}

function ShapeOutline({ node }) {
  const props = { fill: node.backgroundColor || "#dcecff", stroke: node.stroke,
    strokeWidth: node.weight, vectorEffect: "non-scaling-stroke", strokeLinejoin: "round" };
  return <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none"
    style={{ position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible" }}>
    {node.shape === "ellipse" ? <ellipse cx="50" cy="50" rx="50" ry="50" {...props}/> :
      node.shape === "diamond" ? <polygon points="50,0 100,50 50,100 0,50" {...props}/> :
      <rect width="100" height="100" {...props}/>}
  </svg>;
}

// The same geometry and label are used in the board and its HTML/PDF export.
export function ShapeFace({ node, edit, finish, rename, changeStyle }) {
  const style = node.titleStyle;
  const decoration = [style.underline && "underline", style.strike && "line-through"].filter(Boolean).join(" ");
  const frame = useRef(null);
  useLayoutEffect(() => {
    const el = frame.current;
    const reference = shapeDefaults(node.shape);
    const fit = () => fitShapeTitle(el, node.titleStyle.size, reference);
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, [node.shape, node.title, node.titleStyle, edit]);

  // Inscribed rectangles keep the corners of the text clear of the outline.
  const margin = node.shape === "diamond" ? 25 : node.shape === "ellipse" ? 15 : 5;
  const stroke = node.stroke === "transparent" ? 0 : node.weight / 2;
  const inset = `min(40%, calc(${margin}% + ${stroke}px))`;
  return <>
    <ShapeOutline node={node}/>
    <div ref={frame} className="shape-label" style={{ position: "absolute", inset, display: "grid",
      placeItems: "center", gridTemplate: "100% / 100%", overflow: "clip", color: node.ink,
      fontFamily: titleFontFamily(style.font), fontSize: style.size, lineHeight: 1.2,
      // Older shapes used a fixed semibold label.
      fontWeight: style.bold === undefined ? 600 : style.bold ? 700 : 400,
      fontStyle: style.italic ? "italic" : "normal", textDecorationLine: decoration || "none",
      textAlign: style.align,
      whiteSpace: "pre-wrap", overflowWrap: "anywhere", pointerEvents: edit ? "auto" : "none" }}>
      {edit ? <textarea autoFocus rows={1} className="shape-title" aria-label={t("Título da forma")}
        placeholder={t("Título")} value={node.title} onFocus={e => e.target.select()}
        onChange={e => rename(e.target.value)} onBlur={finish}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing) return;
          const toggle = (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey &&
            textStyles.find(item => item.shortcut === e.key.toLowerCase());
          if (toggle) {
            e.preventDefault();
            e.stopPropagation();
            if (!e.repeat) changeStyle({ ...style, [toggle.key]: !style[toggle.key] });
          } else if (e.key === "Enter") {
            e.stopPropagation();
            if (e.metaKey || e.ctrlKey) {
              e.preventDefault();
              // Keep the replacement of any selection in the native undo history.
              document.execCommand("insertText", false, "\n");
            }
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            finish();
          }
        }}/> : <span style={{ minWidth: 0, width: "100%", textDecorationLine: "inherit" }}>{node.title}</span>}
    </div>
  </>;
}

export function ShapeLayer({ kind, toWorld, insert }) {
  const start = useRef(null);
  const [draft, setDraft] = useState(null);
  function bounds(e) {
    const a = start.current;
    const b = toWorld(e.clientX, e.clientY);
    const dx = Math.round(b.x - a.x), dy = Math.round(b.y - a.y);
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 4) return null;
    let width = Math.max(24, Math.abs(dx)), height = Math.max(24, Math.abs(dy));
    if (kind === "square" || e.shiftKey) width = height = Math.max(width, height);
    return { x: a.x - (dx < 0 ? width : 0), y: a.y - (dy < 0 ? height : 0), width, height };
  }
  return <div className="shape-layer"
    onPointerDown={e => {
      if (!e.isPrimary || e.button !== 0) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      start.current = toWorld(e.clientX, e.clientY);
    }}
    onPointerMove={e => { if (start.current && e.isPrimary) setDraft(bounds(e)); }}
    onPointerCancel={() => { start.current = null; setDraft(null); }}
    onPointerUp={e => {
      if (!start.current || !e.isPrimary || e.button !== 0) return;
      const rect = bounds(e);
      const spec = shapeDefaults(kind);
      const point = rect ? { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 } : start.current;
      start.current = null;
      insert(point, rect ? { ...spec, width: rect.width, height: rect.height } : spec);
    }}>
    {draft && <div style={{ position: "absolute", left: draft.x, top: draft.y,
      width: draft.width, height: draft.height, opacity: .72 }}>
      <ShapeOutline node={shapeStyle({ shape: kind })}/>
    </div>}
  </div>;
}

const shapeColors = [
  "#ffffff", "#e5e7eb", "#94a3b8", "#475569", "#1e293b", "#000000",
  "#fee2e2", "#ffedd5", "#fef3c7", "#dcfce7", "#dcecff", "#ede9fe",
  "#ef4444", "#f97316", "#eab308", "#16a34a", "#3169b0", "#9333ea",
  "#991b1b", "#9a3412", "#854d0e", "#166534", "#16365f", "#581c87",
];

export function ShapeColor({ label, title, value, change, allowTransparent = false }) {
  const id = useId();
  const popover = useRef(null);
  const transparent = value === "transparent";
  const [hex, setHex] = useState("");
  function apply(next) {
    if (next !== value) change(next);
    popover.current.hidePopover();
  }
  return <>
    <button type="button" className="shape-color" popovertarget={id} title={t(title)}
      onClick={() => setHex(transparent ? "" : value)}>
      <span className={transparent ? "transparent-sample" : undefined} style={{ backgroundColor: value }} />{t(label)}
    </button>
    <div id={id} ref={popover} popover="auto" className="box-popover shape-palette">
      <strong>{t(title)}</strong>
      {allowTransparent && <button type="button" className="shape-color shape-clear-fill"
        aria-pressed={transparent} onClick={() => apply("transparent")}>
        <span className="transparent-sample" />{t("Transparente")}
        {transparent && <Check size={14} />}
      </button>}
      <div className="shape-swatches">
        {shapeColors.map(color => <button type="button" key={color} title={color} aria-label={color}
          aria-pressed={color === value} style={{ backgroundColor: color }} onClick={() => apply(color)} />)}
      </div>
      <form onSubmit={e => {
        e.preventDefault();
        apply("#" + hex.trim().replace(/^#/, "").toLowerCase());
      }}>
        <input type="color" aria-label={t(title)} title={t("Cor personalizada")} value={transparent ? "#dcecff" : value}
          onChange={e => { setHex(e.target.value); change(e.target.value); }} />
        <input type="text" aria-label="HEX" value={hex} required pattern="#?[a-fA-F0-9]{6}"
          placeholder="#123456" spellCheck={false} onFocus={e => e.target.select()}
          onChange={e => setHex(e.target.value)} />
        <button type="submit" title={t("Aplicar")}><Check size={16}/></button>
      </form>
    </div>
  </>;
}

export function ShapeToolbar({ node, viewport, zoom, update, edit, duplicate, remove }) {
  const bar = useFloatingToolbar(node, viewport, zoom);
  const style = node.titleStyle;
  const format = patch => update({ titleStyle: { ...style, ...patch } });
  return <div key={node.id} ref={bar} role="toolbar" className="shape-toolbar" aria-label={t("Estilo da forma")}>
    <div className="shape-tools">
      <button title={t("Editar título")} onClick={edit}><Pencil size={16}/></button>
      <ShapeColor allowTransparent label="Fundo" title="Cor de fundo" value={node.backgroundColor || "#dcecff"}
        change={backgroundColor => update({ backgroundColor })} />
      <ShapeColor allowTransparent label="Borda" title="Cor da borda" value={node.stroke} change={stroke => update({ stroke })} />
      <ShapeColor label="Texto" title="Cor do texto" value={node.ink} change={ink => update({ ink })} />
      <select aria-label={t("Espessura")} title={t("Espessura")} value={node.weight}
        onChange={e => update({ weight: +e.target.value })}>
        {[1, 2, 3, 5, 8].map(n => <option key={n} value={n}>{n} px</option>)}
      </select>
      <button title={t("Duplicar")} onClick={duplicate}><Copy size={16}/></button>
      <button title={t("Excluir forma")} onClick={remove}><Trash2 size={16}/></button>
    </div>
    <div className="shape-tools shape-text-tools">
      <select aria-label={t("Fonte")} title={t("Fonte")} value={style.font}
        onChange={e => format({ font: e.target.value })}>
        {Object.entries(FONTS).map(([id, font]) =>
          <option key={id} value={id} style={{ fontFamily: font.css }}>{t(font.label)}</option>)}
      </select>
      <select aria-label={t("Tamanho da fonte")} title={t("Tamanho da fonte")} value={style.size}
        onChange={e => format({ size: +e.target.value })}>
        {SIZES.map(n => <option key={n}>{n}</option>)}
      </select>
      {textStyles.map(({ key, label, Icon, shortcut }) =>
        <button type="button" key={key} aria-label={t(label)} aria-pressed={!!style[key]}
          title={t(label) + (shortcut ? " (⌘" + shortcut.toUpperCase() + ")" : "")}
          onMouseDown={e => e.preventDefault()} onClick={() => format({ [key]: !style[key] })}>
          <Icon size={16}/>
        </button>)}
      <div className="shape-alignment" role="group" aria-label={t("Alinhar texto")}>
        {ALIGNMENTS.map(({ value, label, Icon }) =>
          <button type="button" key={value} title={t(label)} aria-label={t(label)}
            aria-pressed={style.align === value} onMouseDown={e => e.preventDefault()}
            onClick={() => format({ align: value })}><Icon size={16}/></button>)}
      </div>
    </div>
  </div>;
}
