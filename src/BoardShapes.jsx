import React, { useId, useRef, useState } from "react";
import { Circle, Copy, Diamond, Pencil, RectangleHorizontal, Shapes, Square, Trash2 } from "lucide-react";
import { t } from "../desktop/i18n.mjs";
import { useFloatingToolbar } from "./CanvasTools";
import "./boardShapes.css";

const shapes = [
  ["square", Square, "Quadrado", 156, 156],
  ["rectangle", RectangleHorizontal, "Retângulo", 220, 112],
  ["ellipse", Circle, "Elipse", 180, 132],
  ["diamond", Diamond, "Losango", 200, 156],
];
export const isShapeTool = tool => shapes.some(([id]) => id === tool);
export function shapeDefaults(kind) {
  const [, , , width, height] = shapes.find(([id]) => id === kind) || shapes[0];
  return { shape: kind, width, height, title: "", titleStyle: { size: 20, align: "center" } };
}
const color = (value, fallback) => /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
export function shapeStyle(raw) {
  return {
    shape: isShapeTool(raw.shape) ? raw.shape : "square",
    stroke: color(raw.stroke, "#3169b0"),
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
export function ShapeFace({ node, edit, finish, rename }) {
  const inset = node.shape === "diamond" ? "24%" : node.shape === "ellipse" ? "15%" : "6%";
  return <>
    <ShapeOutline node={node}/>
    <div style={{ position: "absolute", inset, display: "grid", placeItems: "center",
      gridTemplateColumns: "100%", overflow: "hidden", color: node.ink,
      font: `600 ${node.titleStyle.size}px/1.2 -apple-system, sans-serif`, textAlign: "center",
      whiteSpace: "pre-wrap", overflowWrap: "anywhere", pointerEvents: edit ? "auto" : "none" }}>
      {edit ? <textarea autoFocus rows={1} className="shape-title" aria-label={t("Título da forma")}
        placeholder={t("Título")} value={node.title} onFocus={e => e.target.select()}
        onChange={e => rename(e.target.value)} onBlur={finish}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Enter") {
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
        }}/> : node.title}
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

export function ShapeToolbar({ node, viewport, zoom, update, edit, duplicate, remove }) {
  const bar = useFloatingToolbar(node, viewport, zoom);
  return <div ref={bar} role="toolbar" className="shape-toolbar" aria-label={t("Estilo da forma")}>
    <button title={t("Editar título")} onClick={edit}><Pencil size={16}/></button>
    {[["backgroundColor", "Cor de fundo"], ["stroke", "Cor da borda"], ["ink", "Cor do texto"]].map(([key, label]) =>
      <input key={key} type="color" title={t(label)} aria-label={t(label)}
        value={node[key] || "#dcecff"} onChange={e => update({ [key]: e.target.value })}/>)}
    <select aria-label={t("Espessura")} title={t("Espessura")} value={node.weight}
      onChange={e => update({ weight: +e.target.value })}>
      {[1, 2, 3, 5, 8].map(n => <option key={n} value={n}>{n} px</option>)}
    </select>
    <select aria-label={t("Tamanho da fonte")} title={t("Tamanho da fonte")} value={node.titleStyle.size}
      onChange={e => update({ titleStyle: { ...node.titleStyle, size: +e.target.value } })}>
      {[10, 12, 12.5, 14, 16, 18, 20, 24, 28, 32, 36, 48].map(n => <option key={n}>{n}</option>)}
    </select>
    <button title={t("Duplicar")} onClick={duplicate}><Copy size={16}/></button>
    <button title={t("Excluir forma")} onClick={remove}><Trash2 size={16}/></button>
  </div>;
}
