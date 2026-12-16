import React, { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { t } from "../desktop/i18n.mjs";
import ZoomControls from "./ZoomControls";
import ExcalidrawPreview from "./ExcalidrawPreview";

const fit = { zoom: 1, x: 0, y: 0 };
const min = 0.25, max = 8;
const clamp = (n, limit) => Math.max(-limit, Math.min(limit, n));

// Offsets are fractions of the viewport, independent of board zoom and box size.
export function drawingView({ zoom, x, y }) {
  if (![zoom, x, y].every(Number.isFinite)) return fit;
  zoom = Math.max(min, Math.min(max, zoom));
  return { zoom, x: clamp(x, zoom / 2), y: clamp(y, zoom / 2) };
}

export default function DrawingViewport({ view = fit, active, save, finish, openFile, ...preview }) {
  const surface = useRef(null);
  const drag = useRef(null);
  const [draft, setDraft] = useState(null);
  const current = draft || view;
  const frame = useRef(null);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  const wheelTime = useRef(-Infinity);

  function zoomTo(value, x = 0, y = 0, history = true) {
    const zoom = Math.max(min, Math.min(max, value));
    if (zoom === view.zoom || drag.current) return;
    const ratio = zoom / view.zoom;
    save(drawingView({ zoom, x: x + (view.x - x) * ratio, y: y + (view.y - y) * ratio }), history);
  }

  useEffect(() => {
    if (!active) {
      wheelTime.current = -Infinity;
      drag.current = null;
      cancelAnimationFrame(frame.current);
      frame.current = null;
      setDraft(null);
      return;
    }
    const el = surface.current;
    function wheel(e) {
      e.preventDefault();
      e.stopPropagation();
      const rect = e.currentTarget.getBoundingClientRect();
      const now = performance.now();
      zoomTo(view.zoom * Math.exp(-e.deltaY * 0.008),
        (e.clientX - rect.left) / rect.width - 0.5,
        (e.clientY - rect.top) / rect.height - 0.5, now - wheelTime.current > 350);
      wheelTime.current = now;
    }
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  });

  function pan(e) {
    const start = drag.current;
    if (!start || start.id !== e.pointerId) return;
    start.next = drawingView({
      zoom: view.zoom,
      x: view.x + (e.clientX - start.x) / start.rect.width,
      y: view.y + (e.clientY - start.y) / start.rect.height,
    });
    if (frame.current === null) frame.current = requestAnimationFrame(() => {
      frame.current = null;
      setDraft(start.next);
    });
  }

  function finishPan(e) {
    const start = drag.current;
    if (start?.id !== e.pointerId) return;
    if (e.type === "pointerup" && (start.next || start.x !== e.clientX || start.y !== e.clientY))
      pan(e);
    cancelAnimationFrame(frame.current);
    frame.current = null;
    drag.current = null;
    if (start.next && active) save(start.next, true);
    setDraft(null);
  }

  return <div className="box-excalidraw-stage">
    <div ref={surface} className="drawing-viewport" data-panning={active || undefined}
      style={{ "--drawing-transform": `translate(${current.x * 100}%, ${current.y * 100}%) scale(${current.zoom})` }}
      onDoubleClick={active ? undefined : openFile}
      onPointerDown={e => {
        if (!active || e.button !== 0 || !e.isPrimary) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, rect: e.currentTarget.getBoundingClientRect() };
      }}
      onPointerMove={pan}
      onPointerUp={finishPan}
      onLostPointerCapture={finishPan}>
      <ExcalidrawPreview {...preview} allowQuickEdit={!active && preview.allowQuickEdit} />
    </div>
    {active && <div className="drawing-view-controls" onMouseDown={e => e.stopPropagation()}>
      <ZoomControls zoom={view.zoom} min={min} max={max} step={0.2}
        onStep={delta => zoomTo(Math.round((view.zoom + delta) * 100) / 100)}
        onReset={() => save(undefined, true)} resetLabel={t("Encaixar desenho")} resetTitle={t("Encaixar desenho")}>
        <button type="button" className="icon" title={t("Concluir edição")} aria-label={t("Concluir edição")} onClick={finish}>
          <Check size={16} />
        </button>
      </ZoomControls>
    </div>}
  </div>;
}
