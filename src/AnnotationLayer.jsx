import React, { useRef, useState } from "react";
import { t } from "../desktop/i18n.mjs";
import { nearAnnotation, shapePath, shapeTools } from "./annotationGeometry";
import { pointsToSmoothPath } from "./pdfAnnotations";
import { highlighterOpacity } from "./pdfHighlighter";

export function VectorMark({ item }) {
  const { kind, color, width, x, y, w, h } = item;
  if (kind === "rect") {
    return <rect x={Math.min(x, x + w)} y={Math.min(y, y + h)} width={Math.abs(w)} height={Math.abs(h)}
      rx="6" fill={color} fillOpacity=".12" stroke={color} strokeWidth={width || 3} />;
  }
  const shape = shapeTools.includes(kind);
  const highlight = kind === "highlighter";
  return <path d={shape ? shapePath(item) : pointsToSmoothPath(item.points)}
    fill={kind === "ellipse" ? color : "none"} fillOpacity=".12" stroke={color}
    strokeWidth={width || (highlight ? 22 : 3.5)} strokeLinecap="round" strokeLinejoin="round"
    opacity={highlight ? highlighterOpacity(item.opacity) : undefined}
    style={highlight ? { mixBlendMode: "multiply" } : undefined} />;
}

export default function AnnotationLayer({ settings, items = [], editing, onChange, viewBox, transform,
  className = "", noteLabel = "Anotação de texto", onWheel }) {
  const group = useRef(null);
  const gesture = useRef(null);
  const [draft, setDraft] = useState(null);
  const [erased, setErased] = useState(null);
  const newNote = useRef(null);
  const tool = settings.tool;
  const point = e => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(group.current.getScreenCTM().inverse());
    return [p.x, p.y];
  };

  function extend(e) {
    const current = gesture.current;
    if (!current || current.pointer !== e.pointerId) return;
    const [x, y] = point(e);
    if (current.erased) {
      for (const item of items) {
        if (!nearAnnotation(x, y, item)) continue;
        current.erased.add(item.id);
        if (item.clipId) {
          for (const part of items) if (part.clipId === item.clipId) current.erased.add(part.id);
        }
      }
      setErased(new Set(current.erased));
    } else {
      const mark = current.mark;
      if (shapeTools.includes(mark.kind)) {
        mark.w = x - mark.x;
        mark.h = y - mark.y;
      } else {
        const last = mark.points.at(-1);
        if (mark.kind === "highlighter" && (settings.straightHighlight || e.shiftKey)) {
          mark.points = [mark.points[0], [x, mark.points[0][1]]];
        } else if (Math.hypot(x - last[0], y - last[1]) > 0.6) mark.points.push([x, y]);
      }
      setDraft({ ...mark });
    }
  }

  function start(e) {
    if (!editing || gesture.current || e.button !== 0 || !e.isPrimary || e.target.closest("foreignObject")) return;
    e.preventDefault();
    e.stopPropagation();
    const [x, y] = point(e);
    const highlight = tool === "highlighter";
    const mark = { id: crypto.randomUUID(), kind: tool, color: highlight ? settings.highlightColor : settings.penColor };
    if (tool === "text") {
      newNote.current = mark.id;
      onChange([...items, { ...mark, x, y, text: "" }]);
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    if (tool === "eraser") {
      gesture.current = { pointer: e.pointerId, erased: new Set() };
      extend(e);
      return;
    }
    mark.width = highlight ? settings.highlightSize : settings.penSize;
    if (highlight) mark.opacity = settings.highlightOpacity;
    if (shapeTools.includes(tool)) Object.assign(mark, { x, y, w: 0, h: 0 });
    else mark.points = [[x, y]];
    gesture.current = { pointer: e.pointerId, mark };
    setDraft(mark);
  }

  function finish(e, cancelled = false) {
    const current = gesture.current;
    if (!current || current.pointer !== e.pointerId) return;
    if (!cancelled) {
      extend(e);
      if (current.erased?.size) onChange(items.filter(i => !current.erased.has(i.id)));
      if (current.mark) {
        const mark = current.mark;
        const largeEnough = mark.kind === "ellipse" ? Math.min(Math.abs(mark.w), Math.abs(mark.h)) >= 2 : Math.hypot(mark.w, mark.h) >= 3;
        if (mark.points || largeEnough) onChange([...items, mark]);
      }
    }
    gesture.current = null;
    setDraft(null);
    setErased(null);
  }

  return <svg className={`annotation-layer ${className} ${editing ? "editing tool-" + tool : "readonly"}`}
    viewBox={viewBox} onWheel={onWheel} onPointerDown={start} onPointerMove={extend}
    onPointerUp={e => finish(e)} onPointerCancel={e => finish(e, true)} onLostPointerCapture={e => finish(e, true)}
    onDoubleClick={e => { if (editing) e.stopPropagation(); }}>
    <g ref={group} transform={transform}>
      {(draft ? [...items, draft] : items).filter(i => !erased?.has(i.id)).map(item => item.kind === "text"
        ? <foreignObject key={item.id} x={item.x} y={item.y} width="190" height="90" className="annotation-note-host">
            <div className={"pdf-text-note" + (editing ? " editable" : "")}>
              {editing ? <>
                <textarea aria-label={t(noteLabel)} autoFocus={item.id === newNote.current} rows={2}
                  placeholder={t("Digite uma anotação…")} style={{ color: item.color }} value={item.text}
                  onChange={e => onChange(items.map(i => i.id === item.id ? { ...i, text: e.target.value } : i), false)} />
                <button type="button" className="pdf-note-del" title={t("Remover nota")} aria-label={t("Remover nota")}
                  onClick={() => onChange(items.filter(i => i.id !== item.id))}>×</button>
              </> : item.text && <div className="pdf-note-read" style={{ color: item.color }}>{item.text}</div>}
            </div>
          </foreignObject>
        : <VectorMark key={item.id} item={item} />)}
    </g>
  </svg>;
}
