import { ColorField } from "./StyleControls";
import React, { useLayoutEffect, useRef, useState } from "react";
import { Check, Pipette, RotateCcw, X } from "lucide-react";
import { t } from "../desktop/i18n.mjs";
import { checkColor } from "./drawingColors.mjs";
import { defaultHighlight, highlightPaint } from "./notebookPassages.mjs";

const colors = [
  ["Amarelo", defaultHighlight.color],
  ["Laranja", "#ffae70"],
  ["Rosa", "#ff91b9"],
  ["Roxo", "#bc9bff"],
  ["Azul", "#80caff"],
  ["Verde", "#72dfa9"],
];

export default function NotebookHighlightPalette({
  anchor,
  initial,
  passage,
  paper,
  apply,
  close,
}) {
  const dialog = useRef(null);
  const [hex, setHex] = useState(initial.color);
  const [opacity, setOpacity] = useState(initial.opacity);
  const valid = /^#?[a-f0-9]{6}$/i.test(hex);
  const color = valid ? "#" + hex.replace(/^#/, "").toLowerCase() : initial.color;
  const percent = Math.round(opacity * 100);
  const title = passage
    ? passage.remove
      ? t("Editar grifo")
      : t("Personalizar grifo")
    : t("Cor e opacidade");
  useLayoutEffect(() => {
    const panel = dialog.current;
    panel.showModal();
    function position() {
      const { width, height } = panel.getBoundingClientRect();
      const left = anchor.left + (anchor.width - width) / 2;
      const top =
        anchor.bottom + height + 16 <= innerHeight ? anchor.bottom + 7 : anchor.top - height - 7;
      panel.style.left = Math.max(8, Math.min(innerWidth - width - 8, left)) + "px";
      panel.style.top = Math.max(8, Math.min(innerHeight - height - 8, top)) + "px";
    }
    position();
    window.addEventListener("resize", position);
    return () => {
      window.removeEventListener("resize", position);
      panel.close();
    };
  }, [anchor]);
  return (
    <dialog
      className="nb-ink-panel"
      ref={dialog}
      aria-label={title}
      onCancel={close}
      onMouseDown={(e) => {
        if (e.target === dialog.current) close();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) apply({ color, opacity });
        }}
      >
        <header>
          <strong>{title}</strong>
          <button type="button" className="icon" aria-label={t("Fechar")} onClick={close}>
            <X />
          </button>
        </header>
        <div className="nb-ink-swatches" role="group" aria-label={t("Cores")}>
          {colors.map(([label, value]) => (
            <button
              key={value}
              type="button"
              title={t(label)}
              aria-label={t(label)}
              aria-pressed={value === color}
              style={{ backgroundColor: value, color: checkColor(value) }}
              onClick={() => setHex(value)}
            >
              {color === value && <Check size={15} strokeWidth={2.6} />}
            </button>
          ))}
          <label title={t("Escolher cor personalizada")}>
            <Pipette size={15} />
            <ColorField aria-label={t("Escolher cor personalizada")}
              value={color}
              onChange={(e) => setHex(e.target.value)}
            />
          </label>
        </div>
        <div className="nb-ink-custom">
          <label htmlFor="nb-ink-hex">{t("Cor personalizada")}</label>
          <input
            id="nb-ink-hex"
            value={hex}
            maxLength={7}
            spellCheck={false}
            aria-invalid={!valid}
            onChange={(e) => setHex(e.target.value.trim())}
            onFocus={(e) => e.target.select()}
          />
        </div>
        <label className="nb-ink-opacity">
          {t("Opacidade")}
          <output>{percent}%</output>
          <input
            type="range"
            min="5"
            max="100"
            aria-label={t("Opacidade")}
            value={percent}
            aria-valuetext={percent + "%"}
            onChange={(e) => setOpacity(e.target.valueAsNumber / 100)}
          />
        </label>
        <div className="nb-ink-preview">
          <mark style={highlightPaint({ color, opacity }, paper)}>
            {passage?.text || t("Texto grifado")}
          </mark>
        </div>
        <div className="nb-ink-actions">
          <button
            type="button"
            onClick={() => {
              setHex(defaultHighlight.color);
              setOpacity(defaultHighlight.opacity);
            }}
          >
            <RotateCcw size={13} /> {t("Restaurar padrão")}
          </button>
          <button className="primary" disabled={!valid}>
            {t("Aplicar")}
          </button>
        </div>
      </form>
    </dialog>
  );
}
