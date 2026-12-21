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

// Keep drag previews local. One release produces one undo entry, in document
// coordinates even when the page is zoomed or the HTML frame has scrolled.
function TextAnnotation({ item, editing, autoFocus, noteLabel, change, remove }) {
  const drag = useRef(null);
  const [position, setPosition] = useState(null);
  const field = useRef(null);

  function start(e) {
    if (!editing || e.button !== 0 || !e.isPrimary || e.target.closest("button")) return;
    e.stopPropagation();
    if (e.target === field.current && document.activeElement === field.current) return;
    e.preventDefault();
    const host = e.currentTarget;
    const svg = host.closest("svg");
    const inverse = host.closest("g").getScreenCTM().inverse();
    const bounds = svg.getBoundingClientRect();
    const corner = new DOMPoint(bounds.right, bounds.bottom).matrixTransform(inverse);
    drag.current = {
      pointer: e.pointerId, start: new DOMPoint(e.clientX, e.clientY), inverse,
      edit: document.activeElement === host, moved: false,
      maxX: Math.max(0, corner.x - host.offsetWidth), maxY: Math.max(0, corner.y - host.offsetHeight),
    };
    host.focus({ preventScroll: true });
    host.setPointerCapture(e.pointerId);
  }

  function move(e) {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    const dx = e.clientX - d.start.x, dy = e.clientY - d.start.y;
    if (!d.moved && Math.hypot(dx, dy) < 3) return;
    d.moved = true;
    const delta = new DOMPoint(dx, dy, 0, 0).matrixTransform(d.inverse);
    const next = {
      x: Math.max(0, Math.min(d.maxX, item.x + delta.x)),
      y: Math.max(0, Math.min(d.maxY, item.y + delta.y)),
    };
    setPosition(next);
    return next;
  }

  function cancel() {
    drag.current = null;
    setPosition(null);
  }

  function finish(e) {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    const next = move(e);
    cancel();
    if (next) {
      if (item.x !== next.x || item.y !== next.y) change(next, true);
    } else if (d.edit) {
      const caret = document.caretPositionFromPoint(d.start.x, d.start.y);
      const offset = caret?.offsetNode === field.current ? caret.offset : item.text.length;
      field.current.focus({ preventScroll: true });
      field.current.setSelectionRange(offset, offset);
    }
  }

  return <foreignObject x={position?.x ?? item.x} y={position?.y ?? item.y}
    width="190" height="90" className="annotation-note-host">
    <div className={"pdf-text-note" + (editing ? " editable" : "")} tabIndex={editing ? -1 : undefined}
      onPointerDown={start} onPointerMove={move} onPointerUp={finish}
      onLostPointerCapture={cancel} onPointerCancel={cancel}
      onKeyDown={e => {
        if (e.key !== "Escape" || e.nativeEvent.isComposing) return;
        e.stopPropagation();
        cancel();
        if (e.target === field.current) e.currentTarget.focus({ preventScroll: true });
        else e.currentTarget.blur();
      }}>
      {editing ? <>
        <textarea ref={field} aria-label={t(noteLabel)} autoFocus={autoFocus} rows={2}
          placeholder={t("Digite uma anotação…")} style={{ color: item.color }} value={item.text}
          onChange={e => change({ text: e.target.value }, false)} />
        <button type="button" className="pdf-note-del" title={t("Remover nota")} aria-label={t("Remover nota")}
          onClick={remove}>×</button>
      </> : item.text && <div className="pdf-note-read" style={{ color: item.color }}>{item.text}</div>}
    </div>
  </foreignObject>;
}

export default function AnnotationLayer({ settings, items = [], editing, onChange, viewBox, transform,
  className = "", noteLabel = "Anotação de texto", onWheel }) {
  const group = useRef(null);
  const gesture = useRef(null);
  const [draft, setDraft] = useState(null);
  const [erased, setErased] = useState(null);
  const newNote = useRef(null);
  React.useLayoutEffect(() => { newNote.current = null; }, [items]);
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
        ? <TextAnnotation key={item.id} item={item} editing={editing} noteLabel={noteLabel}
            autoFocus={item.id === newNote.current}
            change={(patch, history) => onChange(items.map(i => i.id === item.id ? { ...i, ...patch } : i), history)}
            remove={() => onChange(items.filter(i => i.id !== item.id))} />
        : <VectorMark key={item.id} item={item} />)}
    </g>
  </svg>;
}
