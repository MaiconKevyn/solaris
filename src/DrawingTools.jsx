import React, { useEffect, useId, useRef, useState } from "react";
import { PanelRightOpen } from "lucide-react";
import { t } from "../desktop/i18n.mjs";
import { viewportCoordsToSceneCoords, CaptureUpdateAction, newElementWith } from "./drawingEngine";
import { boxAt, edgePoints, closestEdge, isBox } from "./drawingGeometry.mjs";
import {
  labelStyle,
  applyStyle,
  defaults,
  guidesKey,
  selection,
  readStyle,
  connectBoxes,
  currentItems,
} from "./drawingStyles";
import DrawingInspector from "./DrawingInspector";
import "./drawingTools.css";

const sides = ["Superior", "Direita", "Inferior", "Esquerda"];
const canInteract = (s) =>
  s.activeTool.type === "selection" &&
  !s.viewModeEnabled &&
  !s.editingTextElement &&
  !s.newElement &&
  !s.resizingElement &&
  !s.selectedElementsAreBeingDragged &&
  !s.openDialog;
function view(point, s) {
  return { x: (point.x + s.scrollX) * s.zoom.value, y: (point.y + s.scrollY) * s.zoom.value };
}
function snapshot(elements, s, ink, verticalAlign) {
  const { boxes, onlyBoxes } = selection(elements, s);
  const box = boxes[0];
  return {
    count: boxes.length,
    onlyBoxes,
    guides: s.objectsSnapModeEnabled,
    style: readStyle(elements, s, box, ink, verticalAlign),
    selected: onlyBoxes && boxes.length === 1 ? box.id : null,
    replaceMenu: onlyBoxes || ["rectangle", "ellipse", "diamond"].includes(s.activeTool.type),
    canInteract: canInteract(s),
    hide: s.viewModeEnabled || s.zenModeEnabled,
    // Include geometry in the snapshot because Excalidraw mutates elements in place.
    revision: box?.version,
    scrollX: s.scrollX,
    scrollY: s.scrollY,
    zoom: s.zoom.value,
  };
}

export default function DrawingTools({ api, stage }) {
  const focusCanvas = () => stage.current?.querySelector(".excalidraw")?.focus({ preventScroll: true });
  const marker = useId().replaceAll(":", "");
  const [open, setOpen] = useState(() => localStorage.getItem("solaris.drawing.panel") !== "closed");
  const [compact, setCompact] = useState(false);
  const [overlayOpen, setOverlayOpen] = useState(false);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      setCompact(entry.contentRect.width < 890);
    });
    observer.observe(stage.current.parentElement);
    return () => observer.disconnect();
  }, [stage]);
  const [native, setNative] = useState(false);
  const [brush, setBrush] = useState(null);
  const [hover, setHover] = useState(null);
  const [drag, setDrag] = useState(null);
  const [initial] = useState(defaults);
  const ink = useRef(initial.ink);
  const verticalAlign = useRef(initial.verticalAlign);
  const [model, setModel] = useState(null);
  const previous = useRef("");
  const refresh = (elements, s) => {
    const next = snapshot(elements, s, ink.current, verticalAlign.current);
    const key = JSON.stringify(next);
    if (key !== previous.current) {
      previous.current = key;
      setModel(next);
      if (!next.canInteract) {
        setHover(null);
        setBrush(null);
        setDrag(null);
      }
    }
  };

  useEffect(() => {
    if (!api) return;
    // Native labels inherit their border color. Seed the separate text style
    // only once, at label creation, leaving existing labels untouched.
    const existing = new Set(api.getSceneElements().map((e) => e.id));
    let mounted = true;
    function sync(elements, s) {
      if (s.isLoading) return;
      refresh(elements, s);
      const label = s.editingTextElement;
      if (!label?.containerId || existing.has(label.id)) return;
      existing.add(label.id);
      if (label.text) return;
      const box = elements.find((e) => e.id === label.containerId);
      if (!isBox(box)) return;
      const format = labelStyle(box.customData?.solarisLabel || {});
      const { ink: color = ink.current, ...attributes } = format;
      queueMicrotask(() => {
        if (!mounted || api.getAppState().editingTextElement?.id !== label.id) return;
        const styled = newElementWith(label, {
          textAlign: s.currentItemTextAlign,
          verticalAlign: verticalAlign.current,
          ...attributes,
          strokeColor: color,
        });
        if (styled === label) return;
        api.updateScene({
          elements: api.getSceneElementsIncludingDeleted().map((e) => (e.id === label.id ? styled : e)),
          appState: { editingTextElement: styled },
          captureUpdate: CaptureUpdateAction.NEVER,
        });
      });
    }
    sync(api.getSceneElements(), api.getAppState());
    const unsubscribe = api.onChange(sync);
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [api]);

  useEffect(() => {
    if (!api) return;
    const root = stage.current.parentElement;
    const clear = () => {
      setHover(null);
      setDrag(null);
      setBrush(null);
    };
    const key = (e) => {
      if (e.key === "Escape") {
        if (brush) {
          e.preventDefault();
          e.stopPropagation();
        }
        clear();
      }
    };
    function move(e) {
      if (e.buttons || e.target.closest(".di-port")) return;
      if (!e.target.matches("canvas.interactive")) {
        setHover(null);
        return;
      }
      const state = api.getAppState();
      if (!canInteract(state)) return;
      const found = boxAt(
        api.getSceneElements(),
        viewportCoordsToSceneCoords(e, state),
        brush ? 0 : 21 / state.zoom.value,
      );
      setHover(found?.id || null);
    }
    function paint(e) {
      if (!brush || e.button !== 0 || !e.target.matches("canvas.interactive")) return;
      e.preventDefault();
      e.stopPropagation();
      focusCanvas();
      const target = boxAt(api.getSceneElements(), viewportCoordsToSceneCoords(e, api.getAppState()));
      if (target && target.id !== brush.source) {
        applyStyle(api, [target], brush.style, { select: true });
      }
      if (!e.shiftKey) setBrush(null);
    }
    const leave = () => setHover(null);
    root.addEventListener("pointermove", move);
    root.addEventListener("pointerleave", leave);
    root.addEventListener("pointerdown", paint, true);
    window.addEventListener("keydown", key, true);
    window.addEventListener("blur", clear);
    return () => {
      root.removeEventListener("pointermove", move);
      root.removeEventListener("pointerleave", leave);
      root.removeEventListener("pointerdown", paint, true);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("blur", clear);
    };
  }, [api, brush, stage]);

  const show = (compact ? overlayOpen : open) && !model?.hide;
  function toggle(value) {
    setBrush(null);
    if (compact) {
      setOverlayOpen(value);
      return;
    }
    setOpen(value);
    localStorage.setItem("solaris.drawing.panel", value ? "open" : "closed");
  }
  const panel = show ? (
    <DrawingInspector
      style={model?.style || initial}
      count={model?.count || 0}
      onlyBoxes={model?.onlyBoxes}
      guides={!!model?.guides}
      run={(action, value, keepFocus) => {
        if (!api) return;
        setBrush(null);
        if (!keepFocus) focusCanvas();
        if (action === "objectsSnapMode") localStorage.setItem(guidesKey, model.guides ? "off" : "on");
        api.runInspectorAction(action, value);
      }}
      close={() => toggle(false)}
      native={native}
      toggleNative={() => setNative(!native)}
      notice={(message) => api?.setToast({ message, duration: 2000 })}
      canPaint={!!model?.selected && model.canInteract}
      brush={brush}
      toggleBrush={() => {
        setBrush(brush ? null : { source: model.selected, style: model.style });
        if (compact) setOverlayOpen(false);
      }}
      apply={(changes, reset, preview) => {
        if (!api) return;
        if (!preview) focusCanvas();
        setBrush(null);
        if (changes.verticalAlign) verticalAlign.current = changes.verticalAlign;
        if (changes.ink) ink.current = changes.ink;
        const elements = api.getSceneElements(),
          state = api.getAppState();
        const { boxes } = selection(elements, state);
        if (!reset && boxes.length) applyStyle(api, boxes, changes, { preview });
        else {
          api.updateScene({ appState: currentItems(changes), captureUpdate: CaptureUpdateAction.NEVER });
          refresh(elements, { ...state, ...currentItems(changes) });
        }
      }}
    />
  ) : null;

  if (!api || !model) return panel;
  const s = api.getAppState();
  const elements = api.getSceneElements();
  const source = elements.find((e) => e.id === (drag?.source || hover || model.selected));
  const ports =
    model.canInteract && isBox(source) && !brush && !source.locked
      ? edgePoints(source, 16 / s.zoom.value)
      : [];
  function dragPosition(e) {
    const state = api.getAppState();
    const point = viewportCoordsToSceneCoords(e, state);
    const origin = edgePoints(source, 5)[drag.side];
    const target = boxAt(api.getSceneElements(), point, 10 / state.zoom.value, source.id);
    const end = target ? closestEdge(target, point, origin) : point;
    return { target, end, origin };
  }
  const preview = drag && source && dragPosition(drag);
  const p = preview && view(preview.origin, s),
    q = preview && view(preview.end, s);
  const target = preview?.target || (brush && hover && source);
  return (
    <>
      {panel}
      <div
        className="di-overlay"
        data-replace={((show || brush) && !native && model.replaceMenu) || undefined}
        data-brush={!!brush || undefined}
      >
        {brush && !show && (
          <button className="di-cancel" onClick={() => setBrush(null)}>
            {t("Cancelar pincel")}
          </button>
        )}
        {!show && !model.hide && (
          <button
            className="di-open"
            aria-label={t("Estilo da caixa")}
            title={t("Estilo da caixa")}
            onClick={() => toggle(true)}
          >
            <PanelRightOpen size={18} />
          </button>
        )}
        {target && (
          <div
            className="di-highlight"
            style={{
              left: view(target, s).x,
              top: view(target, s).y,
              width: target.width * s.zoom.value,
              height: target.height * s.zoom.value,
              transform: `rotate(${target.angle}rad)`,
            }}
          />
        )}
        {preview && (
          <svg width="100%" height="100%">
            <defs>
              <marker id={marker} markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto">
                <path d="M0 0L6 3L0 6" fill="none" stroke="currentColor" />
              </marker>
            </defs>
            <line
              x1={p.x}
              y1={p.y}
              x2={q.x}
              y2={q.y}
              stroke="currentColor"
              strokeWidth="2"
              strokeDasharray={target ? undefined : "5 4"}
              markerEnd={`url(#${marker})`}
            />
          </svg>
        )}
        {ports.map((point, i) => {
          const pos = view(point, s);
          // The native rotation handle sits above the midpoint of the top edge.
          if (i === 0 && model.selected === source.id) {
            pos.x += Math.cos(source.angle) * 22;
            pos.y += Math.sin(source.angle) * 22;
          }
          return (
            <button
              className="di-port"
              key={i}
              aria-label={t("Conectar") + " · " + t(sides[i])}
              title={t("Arraste até outra caixa")}
              style={{ left: pos.x, top: pos.y }}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.preventDefault();
                e.stopPropagation();
                focusCanvas();
                e.currentTarget.setPointerCapture(e.pointerId);
                setDrag({ source: source.id, side: i, clientX: e.clientX, clientY: e.clientY });
              }}
              onPointerMove={(e) => {
                if (drag && e.currentTarget.hasPointerCapture(e.pointerId))
                  setDrag({ ...drag, clientX: e.clientX, clientY: e.clientY });
              }}
              onPointerCancel={() => setDrag(null)}
              onLostPointerCapture={() => setDrag(null)}
              onPointerUp={(e) => {
                if (!drag || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
                const { target, origin, end } = dragPosition(e);
                setDrag(null);
                setHover(null);
                if (target) connectBoxes(api, source, target, origin, end);
              }}
            />
          );
        })}
      </div>
    </>
  );
}
