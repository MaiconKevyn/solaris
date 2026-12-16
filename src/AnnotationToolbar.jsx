import { ColorField, CompactGroup } from "./StyleControls";
import React, { useState } from "react";
import { SlidersHorizontal, ArrowUpRight, Circle, Eraser, Highlighter, Minus, Pencil, Redo2, Square, Trash2, Type, Undo2 } from "lucide-react";
import { t } from "../desktop/i18n.mjs";
import { highlighterOpacity } from "./pdfHighlighter";

const PEN_COLORS = [
  { label: "Preto", value: "#1c1d1a" },
  { label: "Azul", value: "#1d4ed8" },
  { label: "Vermelho", value: "#dc2626" },
  { label: "Verde", value: "#15803d" },
  { label: "Terracota", value: "#b25b32" },
];

const HIGHLIGHT_COLORS = [
  { label: "Amarelo", value: "#facc15" },
  { label: "Verde", value: "#4ade80" },
  { label: "Rosa", value: "#f472b6" },
  { label: "Azul", value: "#38bdf8" },
  { label: "Laranja", value: "#fb923c" },
  { label: "Vermelho puro", value: "#ff0000" },
  { label: "Bordô", value: "#881337" },
  { label: "Turquesa", value: "#2dd4bf" },
  { label: "Roxo", value: "#a78bfa" },
  { label: "Azul Marinho", value: "#1e3a8a" },
  { label: "Cinza claro", value: "#d3d3d3" },
];

const PEN_SIZES = [2.2, 4, 6.5];
const HIGHLIGHT_SIZES = [14, 22, 30];

const tools = [
  ["pen", Pencil, "Lápis"], ["highlighter", Highlighter, "Marca-texto"],
  ["rect", Square, "Destaque"], ["ellipse", Circle, "Elipse"],
  ["line", Minus, "Linha"], ["arrow", ArrowUpRight, "Seta"],
  ["text", Type, "Texto"], ["eraser", Eraser, "Borracha"],
];

export function useAnnotationTools(initial = {}) {
  const [settings, setSettings] = useState(() => ({
    tool: initial?.tool || "pen",
    penColor: initial?.penColor || PEN_COLORS[0].value,
    highlightColor: initial?.highlightColor || HIGHLIGHT_COLORS[0].value,
    penSize: initial?.penSize || PEN_SIZES[1],
    highlightSize: initial?.highlightSize || HIGHLIGHT_SIZES[1],
    highlightOpacity: highlighterOpacity(initial?.highlightOpacity),
    straightHighlight: initial?.straightHighlight ?? true,
  }));
  return {
    settings,
    update: (key, value) => setSettings(previous => ({ ...previous, [key]: value })),
  };
}

export default function AnnotationToolbar({ controls, label, undo, redo, clear, compact = false }) {
  const { settings, update } = controls;
  const { tool, highlightOpacity, straightHighlight } = settings;
  const highlight = tool === "highlighter";
  const colorKey = highlight ? "highlightColor" : "penColor";
  const sizeKey = highlight ? "highlightSize" : "penSize";
  const color = settings[colorKey];
  const percent = Math.round(highlightOpacity * 100);
  return (
    <div className="pdf-markup-bar" role="toolbar" aria-label={t(label)}>
      <div className="markup-row">
        <div className="markup-group">
          {tools.map(([id, Icon, name]) => (
            <button key={id} type="button" className={"markup-tool-btn" + (tool === id ? " active" : "")}
              aria-label={t(name)} title={t(name)} aria-pressed={tool === id} onClick={() => update("tool", id)}>
              <Icon size={16} />
            </button>
          ))}
        </div>
        <span className="markup-sep" />
        <div className="markup-group">
          <button type="button" className="icon" title={t("Desfazer (⌘Z)")} aria-label={t("Desfazer")} disabled={!undo} onClick={undo}><Undo2 size={15} /></button>
          <button type="button" className="icon" title={t("Refazer (⌘⇧Z)")} aria-label={t("Refazer")} disabled={!redo} onClick={redo}><Redo2 size={15} /></button>
          {clear !== undefined && <button type="button" className="icon danger-icon" title={t("Limpar anotações desta página")} aria-label={t("Limpar página")} disabled={!clear} onClick={clear}><Trash2 size={15} /></button>}
        </div>
      </div>
      <CompactGroup label={t("Estilo da anotação")} icon={<SlidersHorizontal size={16}/>} enabled={compact}>
      <div className="markup-row markup-properties">
        <div className="markup-swatches" role="group" aria-label={t("Cores")}>
          {(highlight ? HIGHLIGHT_COLORS : PEN_COLORS).map(c => (
            <button type="button" key={c.value} className={"color-swatch" + (color === c.value ? " active" : "")}
              disabled={tool === "eraser"} style={{ background: c.value }} title={t(c.label)} aria-label={t(c.label)}
              aria-pressed={color === c.value} onClick={() => update(colorKey, c.value)} />
          ))}
          <ColorField className="markup-custom-color" disabled={tool === "eraser"}
            title={t("Escolher cor personalizada")} aria-label={t("Escolher cor personalizada")}
            value={color} onChange={e => update(colorKey, e.target.value)} />
        </div>
        <span className="markup-sep" />
        <div className="markup-sizes" role="group" aria-label={t("Espessura")}>
          {(highlight ? HIGHLIGHT_SIZES : PEN_SIZES).map((size, i) => {
            const name = t(["Fino", "Médio", "Grosso"][i]);
            return <button key={i} className={"size-dot-btn" + (size === settings[sizeKey] ? " active" : "")} type="button"
              title={name} aria-label={name} aria-pressed={size === settings[sizeKey]} disabled={tool === "eraser" || tool === "text"}
              onClick={() => update(sizeKey, size)}><span style={{ width: 5 + 3*i, height: 5 + 3*i, background: color }} /></button>;
          })}
        </div>
        <label className="markup-opacity" title={t("Opacidade")}>{t("Opacidade")}
          <input type="range" min="5" max="100" disabled={!highlight} aria-label={t("Opacidade")} value={percent}
            aria-valuetext={percent + "%"} onChange={e => update("highlightOpacity", e.target.valueAsNumber / 100)} />
          <span aria-hidden="true">{percent}%</span>
        </label>
        <label className="mini-check" title={t("Linha reta")}><input type="checkbox" disabled={!highlight} checked={straightHighlight}
          onChange={e => update("straightHighlight", e.target.checked)} />{t("Linha reta")}</label>
      </div>
      </CompactGroup>
    </div>
  );
}
