import { ColorField } from "./StyleControls";
import React, { useRef, useState, useSyncExternalStore } from "react";
import { Check, Pipette, RotateCcw } from "lucide-react";
import { t } from "../desktop/i18n.mjs";
import { checkColor, papers } from "./drawingColors.mjs";

function parseHex(input) {
  const hex = input.trim().replace(/^#/, "");
  if (!/^([\da-f]{3}|[\da-f]{6})$/i.test(hex)) return null;
  return "#" + (hex.length === 3 ? hex.replace(/./g, "$&$&") : hex).toLowerCase();
}

export default function DrawingBackground({ api }) {
  const value = useSyncExternalStore(api.onChange, () => {
    const state = api.getAppState();
    return state.viewModeEnabled ? null : state.viewBackgroundColor;
  });
  const [draft, setDraft] = useState(null);
  const menu = useRef(null);
  if (value == null) return null;
  const selected = parseHex(value) ?? value;
  const title = t("Fundo do canvas");
  function apply(color) {
    setDraft(null);
    // Keep canvas shortcuts working after Escape dismisses the popup.
    menu.current?.closest(".excalidraw")?.focus({ preventScroll: true });
    if (color && color !== selected)
      api.runInspectorAction("changeViewBackgroundColor", { viewBackgroundColor: color });
  }
  const transparent = selected === "transparent";
  return (
    <div ref={menu} className="di-paper" role="group" aria-label={title}>
      <div className="di-paper-heading">
        <strong>{title}</strong>
        <button
          type="button"
          onClick={() => apply("#ffffff")}
          title={t("Restaurar fundo padrão")}
          aria-label={t("Restaurar fundo padrão")}
        >
          <RotateCcw size={15} />
        </button>
      </div>
      <div className="di-paper-grid">
        {papers.map((color) => (
          <button
            type="button"
            key={color}
            aria-label={title + " · " + color.toUpperCase()}
            title={color.toUpperCase()}
            style={{ backgroundColor: color, color: checkColor(color) }}
            aria-pressed={color === selected}
            onClick={() => apply(color)}
          >
            {color === selected && <Check size={17} strokeWidth={3} />}
          </button>
        ))}
      </div>
      <div className="di-paper-custom">
        <label className="di-paper-picker" title={t("Cor personalizada")}>
          <span style={{ backgroundColor: parseHex(value) ?? "#ffffff" }} />
          <Pipette size={15} />
          <ColorField aria-label={t("Cor personalizada") + " · " + title}
            value={parseHex(value) ?? "#ffffff"}
            onChange={(e) => apply(e.target.value)}
          />
        </label>
        <input
          type="text"
          spellCheck={false}
          aria-label={t("Código HEX do fundo")}
          aria-invalid={draft !== null && !parseHex(draft)}
          placeholder="#RRGGBB"
          value={draft ?? (transparent ? "" : selected.toUpperCase())}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          onBlur={() => {
            if (draft !== null) apply(parseHex(draft));
          }}
        />
        <button
          type="button"
          className="di-paper-clear"
          aria-pressed={transparent}
          onClick={() => apply("transparent")}
        >
          {t("Sem fundo")}
        </button>
      </div>
    </div>
  );
}
