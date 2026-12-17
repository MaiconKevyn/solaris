import { ColorField } from "./StyleControls";
import React from "react";
import { ChevronDown } from "lucide-react";
import SidebarFolderIcon from "./SidebarFolderIcon";
import { t } from "../desktop/i18n.mjs";
import { hexToRgba, isLightHexColor } from "./sidebarPreferences";

export const colors = [
  ["Vermelho", "#e05252"],
  ["Laranja", "#df8a27"],
  ["Amarelo", "#bf9a24"],
  ["Verde", "#269b6a"],
  ["Azul", "#3785e9"],
  ["Roxo", "#9865dc"],
  ["Rosa", "#d85c9c"],
];

export default function FolderColorControls({
  name,
  value,
  highlight,
  dark = false,
  accent = "#b25b32",
  onChange,
  onChangeHighlight,
}) {
  const hasHighlight = Boolean(highlight);
  const hlStyle = highlight?.style || "grouped";
  const hlCustomColor = highlight?.color || "";
  const useCustomColor = Boolean(hlCustomColor);
  const effectiveHlColor = hlCustomColor || value || accent || "#b25b32";

  const previewStyle = {};
  let previewIconColor = value || undefined;
  if (hasHighlight) {
    if (hlStyle === "solid") {
      const fg = isLightHexColor(effectiveHlColor) ? "#1d1f1b" : "#ffffff";
      previewStyle.backgroundColor = effectiveHlColor;
      previewStyle.color = fg;
      previewIconColor = fg;
    } else {
      if (hlStyle === "grouped")
        previewStyle.backgroundColor = hexToRgba(effectiveHlColor, dark ? 0.22 : 0.14);
      previewStyle.borderLeft = `3px solid ${effectiveHlColor}`;
    }
  }

  return (
    <div className="fields folder-appearance-fields">
      <div
        className={
          "folder-color-preview" +
          (hasHighlight ? " has-highlight style-" + hlStyle : "")
        }
        style={previewStyle}
      >
        <ChevronDown size={13} />
        <SidebarFolderIcon color={previewIconColor} />
        <span>{name}</span>
      </div>

      <div className="folder-section">
        <div className="folder-section-title">{t("Cor do ícone da pasta")}</div>
        <div className="bg-color-row" role="group" aria-label={t("Cor do ícone da pasta")}>
          {colors.map(([label, color]) => (
            <button
              key={color}
              type="button"
              className={"bg-color-swatch" + (value === color ? " active" : "")}
              style={{ backgroundColor: color }}
              aria-label={t(label)}
              aria-pressed={value === color}
              title={t(label)}
              onClick={() => onChange(color)}
            />
          ))}
        </div>
        <label className="folder-color-input-row">
          {t("Cor personalizada")}
          <ColorField value={value || "#808080"}
            onChange={(event) => onChange(event.target.value)}
          />
        </label>
      </div>

      <div className="folder-section folder-highlight-section">
        <label className="folder-highlight-toggle">
          <span>
            <strong>{t("Destacar pasta")}</strong>
            <small>{t("Escolha uma faixa de cor ou apenas a guia à esquerda.")}</small>
          </span>
          <input
            type="checkbox"
            checked={hasHighlight}
            onChange={(event) =>
              onChangeHighlight?.(
                event.target.checked ? { style: hlStyle, color: hlCustomColor } : null,
              )
            }
          />
        </label>

        <fieldset className="folder-highlight-options" disabled={!hasHighlight}>
            <div className="folder-option-block">
              <span className="folder-option-label">{t("Estilo do destaque")}</span>
              <div className="segment folder-segment" role="group" aria-label={t("Estilo do destaque")}>
                <button
                  type="button"
                  aria-pressed={hlStyle === "solid"}
                  onClick={() => onChangeHighlight?.({ style: "solid", color: hlCustomColor })}
                >
                  {t("Faixa sólida")}
                </button>
                <button
                  type="button"
                  aria-pressed={hlStyle === "grouped"}
                  onClick={() => onChangeHighlight?.({ style: "grouped", color: hlCustomColor })}
                >
                  {t("Tint suave + guia")}
                </button>
                <button
                  type="button"
                  aria-pressed={hlStyle === "guide"}
                  onClick={() => onChangeHighlight?.({ style: "guide", color: hlCustomColor })}
                >
                  {t("Apenas guia")}
                </button>
              </div>
            </div>

            <div className="folder-option-block">
              <span className="folder-option-label">{t("Cor do destaque")}</span>
              <div className="segment folder-segment" role="group" aria-label={t("Cor do destaque")}>
                <button
                  type="button"
                  aria-pressed={!useCustomColor}
                  onClick={() => onChangeHighlight?.({ style: hlStyle, color: "" })}
                >
                  {t("Mesma cor da pasta")}
                </button>
                <button
                  type="button"
                  aria-pressed={useCustomColor}
                  onClick={() =>
                    onChangeHighlight?.({
                      style: hlStyle,
                      color: hlCustomColor || value || accent || "#3785e9",
                    })
                  }
                >
                  {t("Cor própria")}
                </button>
              </div>
            </div>

            <fieldset className="folder-custom-hl-picker" disabled={!useCustomColor}>
                <div className="bg-color-row" role="group" aria-label={t("Cor do destaque")}>
                  {colors.map(([label, color]) => (
                    <button
                      key={"hl-" + color}
                      type="button"
                      className={"bg-color-swatch" + (hlCustomColor === color ? " active" : "")}
                      style={{ backgroundColor: color }}
                      aria-label={t("Destaque ") + t(label)}
                      aria-pressed={hlCustomColor === color}
                      title={t(label)}
                      onClick={() => onChangeHighlight?.({ style: hlStyle, color })}
                    />
                  ))}
                </div>
                <label className="folder-color-input-row">
                  {t("Cor personalizada do destaque")}
                  <ColorField value={hlCustomColor || effectiveHlColor}
                    onChange={(event) =>
                      onChangeHighlight?.({ style: hlStyle, color: event.target.value })
                    }
                  />
                </label>
            </fieldset>
        </fieldset>
      </div>

      <button
        type="button"
        className="secondary-btn"
        onClick={() => {
          onChange("");
          onChangeHighlight?.(null);
        }}
        disabled={!value && !hasHighlight}
      >
        {t("Restaurar padrão")}
      </button>
    </div>
  );
}
