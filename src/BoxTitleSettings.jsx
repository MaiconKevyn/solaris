import { getLanguage, t } from "../desktop/i18n.mjs";
import React, { useId } from "react";
import { AlignCenter, AlignLeft, AlignRight, CaseSensitive } from "lucide-react";

export const FONTS = {
  system: { label: "Sistema", css: "var(--ui, -apple-system), sans-serif" },
  arial: { label: "Arial", css: "Arial, sans-serif" },
  avenir: { label: "Avenir Next", css: "'Avenir Next', sans-serif" },
  georgia: { label: "Georgia", css: "Georgia, serif" },
  helvetica: { label: "Helvetica Neue", css: "'Helvetica Neue', Helvetica, sans-serif" },
  menlo: { label: "Menlo", css: "Menlo, monospace" },
  hand: { label: "Noteworthy", css: "Noteworthy, 'Bradley Hand', var(--ui, -apple-system), sans-serif" },
  times: { label: "Times New Roman", css: "'Times New Roman', serif" },
  verdana: { label: "Verdana", css: "Verdana, sans-serif" },
};
export const SIZES = [10, 12, 12.5, 14, 16, 18, 20, 24, 28, 32, 36, 48];
export const ALIGNMENTS = [
  { value: "left", label: "Alinhar à esquerda", Icon: AlignLeft },
  { value: "center", label: "Centralizar", Icon: AlignCenter },
  { value: "right", label: "Alinhar à direita", Icon: AlignRight },
];
const DEFAULT = { font: "system", size: 12.5, align: "left" };

export function normalizeTitleStyle(style) {
  return {
    font: typeof style?.font === "string" && Object.hasOwn(FONTS, style.font) ? style.font : DEFAULT.font,
    size: SIZES.includes(style?.size) ? style.size : DEFAULT.size,
    align: ALIGNMENTS.some(a => a.value === style?.align) ? style.align : DEFAULT.align,
  };
}

export function titleFontFamily(font) {
  return FONTS[font].css;
}

export default function BoxTitleSettings({ title, style, rename, changeStyle }) {
  const id = useId();
  return (
    <>
      <button type="button" className="icon" popovertarget={id}
        aria-label={t("Formatar título do box")} title={t("Formatar título do box")}>
        <CaseSensitive size={16} />
      </button>
      <div id={id} popover="auto" className="box-popover box-title-popover"
        role="group" aria-label={t("Formatação do título")}
        onMouseDown={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}>
        <label>{t("Título")}
          <input value={title} onChange={e => rename(e.target.value)} />
        </label>
        <div className="box-title-options">
          <label>{t("Fonte")}
            <select aria-label={t("Fonte do título")} value={style.font} onChange={e => changeStyle({ ...style, font: e.target.value })}>
              {Object.entries(FONTS).map(([id, font]) => <option key={id} value={id}>{t(font.label)}</option>)}
            </select>
          </label>
          <label>{t("Tamanho")}
            <select aria-label={t("Tamanho do título")} value={style.size} onChange={e => changeStyle({ ...style, size: Number(e.target.value) })}>
              {SIZES.map(size => <option key={size} value={size}>{size.toLocaleString(getLanguage())} px</option>)}
            </select>
          </label>
        </div>
        <div className="box-title-alignment" role="group" aria-label={t("Alinhamento do título")}>
          {ALIGNMENTS.map(({ value, label, Icon }) => (
            <button type="button" key={value} className="icon" title={t(label)} aria-label={t(label)}
              aria-pressed={style.align === value} onClick={() => changeStyle({ ...style, align: value })}>
              <Icon size={15} />
            </button>
          ))}
          <button type="button" className="box-title-reset" onClick={() => changeStyle(DEFAULT)}>
            {t("Restaurar padrão")}
          </button>
        </div>
      </div>
    </>
  );
}
