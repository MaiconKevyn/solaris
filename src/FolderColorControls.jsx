import React from "react";
import { Folder } from "lucide-react";
import { t } from "../desktop/i18n.mjs";

const colors = [
  ["Vermelho", "#e05252"],
  ["Laranja", "#df8a27"],
  ["Amarelo", "#bf9a24"],
  ["Verde", "#269b6a"],
  ["Azul", "#3785e9"],
  ["Roxo", "#9865dc"],
  ["Rosa", "#d85c9c"],
];

export default function FolderColorControls({ name, value, onChange }) {
  return (
    <div className="fields">
      <div className="folder-color-preview">
        <Folder size={21} style={{ color: value || undefined }} />
        <span>{name}</span>
      </div>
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
      <label>
        {t("Cor personalizada")}
        <input type="color" value={value || "#808080"} onChange={event => onChange(event.target.value)} />
      </label>
      <button type="button" className="secondary-btn" onClick={() => onChange("")} disabled={!value}>
        {t("Restaurar padrão")}
      </button>
    </div>
  );
}
