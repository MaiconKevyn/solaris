import React, { useLayoutEffect, useRef } from "react";
import { Check, RotateCcw, X } from "lucide-react";
import { t } from "../desktop/i18n.mjs";

export const themes = ["auto", "editorial", "science", "minimal", "stage", "night"];
const fonts = {
  sans: "var(--ui)",
  book: "'Iowan Old Style', Georgia, serif",
  mono: "'SFMono-Regular', Menlo, monospace",
};
const scales = {
  heading: [100, 75, 150, 5],
  text: [18, 13, 26, 1],
  code: [14, 11, 22, 1],
  output: [14, 11, 24, 1],
};

export function designStyle(style = {}) {
  const css = {};
  for (const key of Object.keys(scales)) {
    const size = style[key];
    if (size) css["--nb-" + key + "-size"] = key === "heading" ? size / 100 : size + "px";
    const font = style[key + "Font"];
    if (fonts[font]) css["--nb-" + key + "-font"] = fonts[font];
  }
  return css;
}

export function Panel({ className = "", title, close, children }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      className={"nb-panel " + className}
      aria-label={title}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onMouseDown={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="nb-panel-inner">
        <header>
          <h2>{title}</h2>
          <button className="nb-icon" title={t("Fechar")} aria-label={t("Fechar")} onClick={close}>
            <X size={18} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

export default function NotebookDesign({ style, change, close }) {
  const labels = [
    t("Automático"),
    t("Editorial"),
    t("Científico"),
    t("Minimalista"),
    t("Projeção"),
    t("Noturno"),
  ];
  const names = {
    heading: t("Títulos"),
    text: "Markdown",
    code: t("Código"),
    output: t("Resultados"),
  };
  const patch = (values) => change({ ...style, ...values });
  return (
    <Panel className="nb-design" title={t("Estilo do notebook")} close={close}>
      <div className="nb-panel-body">
        <div className="nb-themes">
          {themes.map((key, i) => (
            <button
              key={key}
              aria-pressed={(style.theme || "auto") === key}
              onClick={() => patch({ theme: key })}
            >
              <span aria-hidden="true" className="nb-theme-sample" data-theme-nb={key}>
                Aa
                <span />
              </span>
              {labels[i]}
            </button>
          ))}
        </div>
        <label className="nb-book-option">
          <input type="checkbox" checked={style.book !== false}
            onChange={e => patch({ book: e.target.checked })} />
          {t("Livro · capítulos e seções na leitura e na apresentação")}
        </label>
        <div className="nb-specimen">
          <strong>{t("Produção de energia")}</strong>
          <p>{t("Média diária por usina")}</p>
          <code>energia.mean()</code>
          <samp>148,2 MWh</samp>
        </div>
        {Object.entries(scales).map(([key, [base, min, max, step]]) => (
          <div key={key} className="nb-scale">
            <b>{names[key]}</b>
            <select
              aria-label={t("Fonte de {0}", names[key])}
              value={style[key + "Font"] || ""}
              onChange={(e) => patch({ [key + "Font"]: e.target.value })}
            >
              <option value="">{t("Do tema")}</option>
              <option value="book">Iowan</option>
              <option value="sans">System</option>
              <option value="mono">Menlo</option>
            </select>
            <input
              type="range"
              aria-label={t("Tamanho de {0}", names[key])}
              min={min}
              max={max}
              step={step}
              value={style[key] || base}
              onChange={(e) => patch({ [key]: +e.target.value })}
            />
            <output>
              {style[key] || base}
              {key === "heading" ? "%" : " px"}
            </output>
          </div>
        ))}
      </div>
      <div className="nb-foot">
        <button onClick={() => change({})}>
          <RotateCcw size={14} />
          {t("Restaurar padrão")}
        </button>
        <button className="nb-primary" onClick={close}>
          <Check size={15} />
          {t("Concluir")}
        </button>
      </div>
    </Panel>
  );
}
