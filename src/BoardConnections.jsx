import { ColorField } from "./StyleControls";
import React, { useId, useLayoutEffect, useRef, useState } from "react";
import { useLanguage } from "./useLanguage";
import { Trash2, X } from "lucide-react";
import { t } from "../desktop/i18n.mjs";
import { anchor, connectionPath, measureGridBoxes, sides } from "./connections.mjs";

// Nodes keep their identities across unrelated drags. Only recompute a path
// when an endpoint, the edge itself or its active state has changed.
const Edge = React.memo(function Edge({ a, b, grid, edge, prefix, index, edit, active, editLabel }) {
  const {
    d,
    label: [x, y],
  } = connectionPath(a, b, edge, grid);
  const color = edge.color || "var(--connector-color, var(--accent))";
  const id = prefix + "-" + index;
  const marker = "url(#" + id + ")";
  const size = 8 + Math.min(edge.width, 4);
  const horizontal = Math.abs(a.y - b.y) < Math.min(a.height, b.height) / 2 && y > Math.min(a.y, b.y);
  const beside = !horizontal && Math.abs(a.x - b.x) < Math.min(a.width, b.width) / 2;
  return (
    <g
      className={edit ? "board-edge-group" : undefined}
      data-active={active || undefined}
      onMouseDown={edit ? (e) => e.stopPropagation() : undefined}
      onDoubleClick={edit ? (e) => e.stopPropagation() : undefined}
      onClick={edit ? (e) => edit(edge.id, e) : undefined}
    >
      {edge.direction !== "none" && (
        <defs>
          <marker
            id={id}
            markerWidth={size}
            markerHeight={size}
            refX="10"
            refY="5"
            viewBox="0 0 10 10"
            markerUnits="userSpaceOnUse"
            orient="auto-start-reverse"
          >
            <path d="M0 0 10 5 0 10Z" fill={color} />
          </marker>
        </defs>
      )}
      <path
        className={edit ? "board-edge-line" : "export-edge"}
        d={d}
        fill="none"
        style={{
          stroke: color,
          strokeWidth: edge.width,
          strokeDasharray: edge.dashed ? "7 5" : "none",
          strokeLinejoin: "round",
        }}
        markerStart={["reverse", "both"].includes(edge.direction) ? marker : undefined}
        markerEnd={["forward", "both"].includes(edge.direction) ? marker : undefined}
      />
      {edit && (
        <path className="board-edge-hit" d={d}>
          <title>{editLabel}</title>
        </path>
      )}
      {edge.label && (
        <foreignObject
          x={beside ? x + 8 : x - 120}
          y={horizontal ? y - 45 : y - 30}
          width="240"
          height="60"
        >
          <div
            xmlns="http://www.w3.org/1999/xhtml"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: beside ? "start" : "center",
              height: "100%",
            }}
          >
            <span
              className="board-edge-label"
              title={edge.label}
              style={{
                color: "var(--fg,#292b26)",
                background: "var(--card,white)",
                padding: "2px 4px",
                borderRadius: 4,
                font: "600 12px/15px system-ui",
                textAlign: "center",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {edge.label}
            </span>
          </div>
        </foreignObject>
      )}
    </g>
  );
});

export function Connections({ boxes, edges, grid, prefix, edit, active, drag }) {
  const nodes = React.useMemo(() => new Map(boxes.map((n) => [n.id, n])), [boxes]);
  const editLabel = edit && t("Editar conexão");
  const source = nodes.get(drag?.id);
  const start = source && anchor(source, drag.side);
  return (
    <>
      {edges.map((edge, index) => {
        const a = nodes.get(edge.fromNode),
          b = nodes.get(edge.toNode);
        if (!a || !b) return null;
        return <Edge key={edge.id} a={a} b={b} edge={edge} grid={grid}
          prefix={prefix} index={index} edit={edit} editLabel={editLabel} active={active === edge.id} />;
      })}
      {source && (
        <line
          className="connection-preview"
          x1={start[0]}
          y1={start[1]}
          x2={drag.point.x}
          y2={drag.point.y}
          stroke="var(--accent)"
          strokeWidth={2}
          strokeDasharray="5 4"
        />
      )}
    </>
  );
}

export function ConnectionLayer({ board, ...props }) {
  useLanguage();
  const svg = useRef(null);
  const prefix = useId();
  const grid = board.layout === "grid";
  const [boxes, setBoxes] = useState([]);
  useLayoutEffect(() => {
    if (!grid) return;
    const container = svg.current.parentElement;
    const measure = () => setBoxes(measureGridBoxes(container));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    for (const box of container.querySelectorAll(":scope > .board-box")) observer.observe(box);
    return () => observer.disconnect();
  }, [grid, board.nodes, board.edges.length]);
  return (
    <svg ref={svg} className="board-edges" width="100%" height="100%">
      <Connections
        {...props}
        prefix={prefix}
        grid={grid}
        boxes={grid ? boxes : board.nodes}
        edges={board.edges}
      />
    </svg>
  );
}

export function ConnectionPorts({ id, zoom, drag, setDrag, drop }) {
  const scheduled = useRef(null);
  function cancelPreview() {
    if (scheduled.current) cancelAnimationFrame(scheduled.current.frame);
    scheduled.current = null;
  }
  useLayoutEffect(() => cancelPreview, []);
  function position(e, port = e.currentTarget) {
    const surface = port.closest(".board-bento, .board-canvas-inner");
    const rect = surface.getBoundingClientRect();
    const hit = document.elementFromPoint(e.clientX, e.clientY);
    const target = surface.contains(hit) ? hit.closest(".board-box")?.dataset.nodeId : null;
    return {
      id,
      side: port.dataset.side,
      target,
      targetSide: hit?.closest(".connection-port")?.dataset.side,
      inside: surface.closest(".board-viewport").contains(hit),
      point: { x: (e.clientX - rect.left) / zoom, y: (e.clientY - rect.top) / zoom },
    };
  }
  return sides.map((side) => (
    <button
      key={side}
      type="button"
      className="connection-port"
      data-side={side}
      title={t("Arraste para conectar ou criar um box")}
      tabIndex={-1}
      onPointerDown={(e) => {
        if (e.button !== 0 || !e.isPrimary) return;
        e.stopPropagation();
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        setDrag({ ...position(e), start: [e.clientX, e.clientY] });
      }}
      onPointerMove={(e) => {
        const port = e.currentTarget;
        if (!drag || !port.hasPointerCapture(e.pointerId)) return;
        if (scheduled.current) {
          scheduled.current.event = e;
          return;
        }
        const frame = requestAnimationFrame(() => {
          const { event } = scheduled.current;
          scheduled.current = null;
          if (port.hasPointerCapture(event.pointerId))
            setDrag({ ...position(event, port), start: drag.start });
        });
        scheduled.current = { frame, event: e };
      }}
      onPointerUp={(e) => {
        if (!drag || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
        cancelPreview();
        const [x, y] = drag.start;
        if (Math.hypot(x - e.clientX, y - e.clientY) > 4) drop(position(e), e);
        setDrag(null);
      }}
      onLostPointerCapture={() => { cancelPreview(); setDrag(null); }}
      onMouseDown={(e) => e.stopPropagation()}
    />
  ));
}

export function ConnectionPopup({ popup, edge, close, update, remove, types, add }) {
  const ref = useRef(null);
  const lastField = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const parent = el.parentElement;
    const place = () => {
      const bounds = parent.getBoundingClientRect();
      el.style.left =
        Math.max(6, Math.min(popup.x - bounds.left + 10, bounds.width - el.offsetWidth - 6)) + "px";
      el.style.top =
        Math.max(6, Math.min(popup.y - bounds.top + 10, bounds.height - el.offsetHeight - 6)) + "px";
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(parent);
    const outside = (e) => {
      if (!el.contains(e.target)) close();
    };
    const key = (e) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("pointerdown", outside, true);
    window.addEventListener("keydown", key);
    return () => {
      observer.disconnect();
      window.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("keydown", key);
    };
  }, [popup, close]);
  const change = (name, value) => {
    update({ [name]: value }, lastField.current !== name);
    lastField.current = ["label", "color"].includes(name) ? name : null;
  };
  const title = edge ? t("Editar conexão") : t("Criar box conectado");
  return (
    <div
      ref={ref}
      className="connection-popup"
      role="dialog"
      aria-label={title}
      onBlur={() => (lastField.current = null)}
    >
      <header>
        <strong>{title}</strong>
        <button type="button" className="icon" title={t("Fechar")} onClick={close}>
          <X size={15} />
        </button>
      </header>
      {edge ? (
        <>
          <input
            type="text"
            autoFocus
            aria-label={t("Texto da conexão")}
            placeholder={t("Texto da conexão")}
            value={edge.label}
            onKeyDown={(e) => {
              if (e.key === "Enter") close();
            }}
            onChange={(e) => change("label", e.target.value)}
          />
          <div>
            <select
              aria-label={t("Traçado")}
              value={edge.shape}
              onChange={(e) => change("shape", e.target.value)}
            >
              <option value="curve">{t("Curva")}</option>
              <option value="straight">{t("Reta")}</option>
              <option value="orthogonal">{t("Ortogonal")}</option>
            </select>
            <select
              aria-label={t("Direção")}
              value={edge.direction}
              onChange={(e) => change("direction", e.target.value)}
            >
              <option value="none">{t("Sem seta")}</option>
              <option value="forward">→ {t("Uma seta")}</option>
              <option value="reverse">← {t("Inversa")}</option>
              <option value="both">↔ {t("Duas setas")}</option>
            </select>
          </div>
          <div>
            <ColorField aria-label={t("Cor da conexão")}
              value={edge.color || popup.accent}
              onChange={(e) => change("color", e.target.value)}
            />
            <select
              aria-label={t("Espessura")}
              value={edge.width}
              onChange={(e) => change("width", Number(e.target.value))}
            >
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {n} px
                </option>
              ))}
            </select>
            <label>
              <input
                type="checkbox"
                checked={edge.dashed}
                onChange={(e) => change("dashed", e.target.checked)}
              />
              {t("Tracejada")}
            </label>
            <button type="button" className="icon" title={t("Excluir conexão")} onClick={remove}>
              <Trash2 size={15} />
            </button>
          </div>
        </>
      ) : (
        <div className="connection-choices">
          {Object.entries(types).map(([type, { Icon, label, color }]) => (
            <button type="button" key={type} onClick={() => add(type)}>
              <Icon size={15} color={color} />
              {t(label)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
