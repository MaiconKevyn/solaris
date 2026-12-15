import React, { useEffect, useState } from "react";
import { Frame, Search, X, Plus, Pencil, Ungroup } from "lucide-react";
import { t } from "../desktop/i18n.mjs";

const colors = ["#41b89d", "#a381f9", "#ef994c", "#559aeb", "#df7394"];

export function bounds(nodes) {
  const x = Math.min(...nodes.map((n) => n.x));
  const y = Math.min(...nodes.map((n) => n.y));
  const width = Math.max(...nodes.map((n) => n.x + n.width)) - x;
  const height = Math.max(...nodes.map((n) => n.y + n.height)) - y;
  return { x, y, width, height };
}

export function canvasAreas(nodes) {
  const groups = new Map();
  for (const n of nodes) {
    if (!n.area) continue;
    if (!groups.has(n.area)) groups.set(n.area, []);
    groups.get(n.area).push(n);
  }
  return Array.from(groups, ([name, members], i) => ({
    name,
    members,
    ...bounds(members),
    color: colors[i % colors.length],
    label: String(i + 1).padStart(2, "0") + "  " + name,
  }));
}

export function AreaFrames({ areas, selected }) {
  return areas.map((a) => (
    <div
      key={a.name}
      className={"area-frame" + (a.members.every((n) => selected.has(n.id)) ? " chosen" : "")}
      style={{
        left: a.x - 9,
        top: a.y - 9,
        width: a.width + 18,
        height: a.height + 18,
        "--area": a.color,
      }}
    >
      <strong style={{ top: a.y >= 41 ? -32 : -Math.max(0, a.y - 9) }}>{a.label}</strong>
    </div>
  ));
}

export function CanvasNavigation({ nodes, areas, selected, focus, assign, close, editing, setEditing }) {
  const [query, setQuery] = useState("");
  useEffect(() => {
    if (editing) setQuery("");
  }, [editing]);
  const needle = query.trim().toLocaleLowerCase();
  const matches = nodes.filter((n) =>
    [n.title, n.text, n.file, n.caption, n.area, n.quote].join(" ").toLocaleLowerCase().includes(needle),
  );
  return (
    <div className="canvas-nav">
      <div className="canvas-nav-title">
        {t("Navegar")}
        <button className="icon" aria-label={t("Fechar navegação")} onClick={close}>
          <X size={15} />
        </button>
      </div>
      <label>
        <Search size={15} />
        <input
          type="search"
          placeholder={t("Buscar no quadro")}
          aria-label={t("Buscar no quadro")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && matches.length) focus([matches[0]]);
            if (e.key === "Escape") setQuery("");
          }}
        />
      </label>
      <div className="area-list">
        {!needle && (
          <>
            <h4>{t("Áreas")}</h4>
            {areas.map((a) => (
              <div
                key={a.name}
                className="area-row"
                data-current={a.members.every((n) => selected.has(n.id))}
              >
                <button title={a.name} onClick={() => focus(a.members)}>
                  <Frame size={16} color={a.color} />
                  <span>{a.label}</span>
                </button>
                <button className="icon" title={t("Renomear área")} onClick={() => setEditing(a)}>
                  <Pencil size={13} />
                </button>
                <button
                  className="icon"
                  title={t("Desagrupar área")}
                  onClick={() => assign(a.members, "")}
                >
                  <Ungroup size={13} />
                </button>
              </div>
            ))}
            {editing ? (
              <form
                key={editing.name}
                onSubmit={(e) => {
                  e.preventDefault();
                  const name = e.currentTarget.elements.area.value.trim();
                  if (!name) return;
                  assign(editing.members, name);
                  setEditing(null);
                }}
              >
                <input
                  autoFocus
                  name="area"
                  maxLength={60}
                  aria-label={t("Nome da área")}
                  placeholder={t("Nome da área")}
                  defaultValue={editing.name}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setEditing(null);
                  }}
                />
                <button type="submit">{t("Salvar")}</button>
                <button type="button" onClick={() => setEditing(null)}>
                  {t("Cancelar")}
                </button>
              </form>
            ) : (
              <button
                className="make-area"
                disabled={!selected.size}
                onClick={() =>
                  setEditing({ name: "", members: nodes.filter((n) => selected.has(n.id)) })
                }
              >
                <Plus size={14} />
                {t("Agrupar seleção")}
              </button>
            )}
            {!areas.length && !editing && (
              <p>{t("Use Shift + clique para selecionar blocos e agrupá-los em uma área.")}</p>
            )}
          </>
        )}
        <h4>
          {t("Blocos")} · {matches.length}
        </h4>
        {matches.map((n) => (
          <button
            className="area-node"
            key={n.id}
            data-current={selected.has(n.id)}
            title={n.title}
            onClick={() => focus([n])}
          >
            <span>{n.type === "sticky" && n.text ? n.text : n.title || n.text}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function CanvasMap({ viewport, nodes, areas, zoom, selected }) {
  const [view, setView] = useState(null);
  useEffect(() => {
    const el = viewport.current;
    const refresh = () =>
      setView({
        x: el.scrollLeft / zoom,
        y: el.scrollTop / zoom,
        width: (el.clientWidth - parseFloat(getComputedStyle(el).paddingLeft)) / zoom,
        height: el.clientHeight / zoom,
      });
    const observer = new ResizeObserver(refresh);
    observer.observe(el);
    el.addEventListener("scroll", refresh);
    refresh();
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", refresh);
    };
  }, [zoom, viewport]);
  if (!view || !nodes.length) return null;
  const b = bounds([...nodes, view, { x: 0, y: 0, width: 0, height: 0 }]);
  const areaColors = new Map(areas.map((a) => [a.name, a.color]));
  function pan(e) {
    const svg = e.currentTarget;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    viewport.current.scrollTo((p.x - view.width / 2) * zoom, (p.y - view.height / 2) * zoom);
  }
  return (
    <svg
      className="canvas-map"
      aria-label={t("Minimapa")}
      viewBox={`-20 -20 ${b.width + 40} ${b.height + 40}`}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        pan(e);
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) pan(e);
      }}
    >
      {areas.map((a) => (
        <rect
          key={a.name}
          x={a.x}
          y={a.y}
          width={a.width}
          height={a.height}
          fill={a.color}
          opacity=".45"
        />
      ))}
      {nodes.map((n) => (
        <rect
          key={n.id}
          x={n.x}
          y={n.y}
          width={n.width}
          height={n.height}
          rx="10"
          stroke={n.backgroundColor === "transparent"
            ? (n.stroke === "transparent" ? n.ink : n.stroke)
            : undefined}
          vectorEffect="non-scaling-stroke"
          fill={
            selected.has(n.id)
              ? "var(--accent)"
              : n.backgroundColor || (areaColors.get(n.area) ?? "var(--muted)")
          }
          opacity=".77"
        />
      ))}
      <rect
        {...view}
        stroke="var(--fg)"
        strokeWidth="1.6"
        vectorEffect="non-scaling-stroke"
        fill="none"
      />
    </svg>
  );
}
