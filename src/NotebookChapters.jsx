import React, { useState } from "react";
import { Pencil, Plus, Presentation } from "lucide-react";
import { t } from "../desktop/i18n.mjs";
import { Panel } from "./NotebookDesign";

export default function NotebookChapters({ chapters, close, jump, save, present }) {
  const [editing, edit] = useState(null);
  const [draft, set] = useState({});
  function start(heading) {
    edit(heading || {});
    set(heading || { title: "", subtitle: "", section: "", font: "auto", scale: 1, color: "auto" });
  }
  const patch = (changes) => set({ ...draft, ...changes });
  const colors = {
    auto: t("Automático"),
    gold: t("Dourado"),
    violet: t("Violeta"),
    sky: t("Azul"),
    mint: t("Menta"),
    pink: t("Rosa"),
  };
  if (!editing)
    return (
      <Panel title={t("Capítulos")} close={close} className="nb-chapters">
        <div className="nb-panel-body">
          <p>{t("Use ## para capítulos e ### para seções em células Markdown.")}</p>
          {chapters.map((h) => (
            <div className="nb-chapter-item" key={h.cell + ":" + h.key}>
              <button onClick={() => jump(h)}>
                <b data-ink={h.color}>{h.label}</b>
                <span>{h.title}</span>
              </button>
              <button
                title={t("Apresentar a partir daqui")}
                aria-label={t("Apresentar a partir de {0}", h.title)}
                onClick={() => present(h)}
              >
                <Presentation size={16} />
              </button>
              <button
                title={t("Editar capítulo")}
                aria-label={t("Editar capítulo {0}", h.label)}
                onClick={() => start(h)}
              >
                <Pencil size={15} />
              </button>
            </div>
          ))}
        </div>
        <div className="nb-foot">
          <button className="nb-primary" onClick={() => start()}>
            <Plus size={15} />
            {t("Novo capítulo")}
          </button>
        </div>
      </Panel>
    );
  const existing = editing.chapter;
  return (
    <Panel
      title={existing ? t("Editar capítulo {0}", editing.label) : t("Novo capítulo")}
      close={close}
      className="nb-chapters"
    >
      <form
        className="nb-panel-body nb-chapter-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.title.trim()) save(existing ? editing : null, draft);
        }}
      >
        <label>
          {t("Título")}
          <input
            autoFocus
            required
            value={draft.title}
            onChange={(e) => patch({ title: e.target.value })}
          />
        </label>
        <label>
          {t("Subtítulo")}
          <textarea
              aria-label={t("Subtítulo")}
            rows={2}
            maxLength={280}
            value={draft.subtitle}
            onChange={(e) => patch({ subtitle: e.target.value })}
          />
        </label>
        {!existing && (
          <label>
            {t("Primeira seção")}
            <input value={draft.section} onChange={(e) => patch({ section: e.target.value })} />
          </label>
        )}
        <div className="nb-chapter-pair">
          <label>
            {t("Fonte dos títulos")}
            <select value={draft.font} onChange={(e) => patch({ font: e.target.value })}>
              <option value="auto">{t("Do estilo")}</option>
              <option value="serif">Iowan</option>
              <option value="sans">{t("Sistema")}</option>
            </select>
          </label>
          <label>
            {t("Tamanho")}
            <select value={draft.scale} onChange={(e) => patch({ scale: +e.target.value })}>
              <option value="0.85">{t("Compacto")}</option>
              <option value="1">{t("Normal")}</option>
              <option value="1.15">{t("Grande")}</option>
            </select>
          </label>
        </div>
        <div className="nb-inks" role="group" aria-label={t("Cor de destaque")}>
          {Object.entries(colors).map(([color, name]) => (
            <button
              type="button"
              key={color}
              title={name}
              data-ink={color}
              aria-label={name}
              aria-pressed={draft.color === color}
              onClick={() => patch({ color })}
            />
          ))}
        </div>
        <div className="nb-foot">
          {!existing && <small>{t("O capítulo será adicionado ao fim do notebook.")}</small>}
          <button type="button" onClick={() => edit(null)}>
            {t("Cancelar")}
          </button>
          <button className="nb-primary" disabled={!draft.title.trim()}>
            {t("Salvar")}
          </button>
        </div>
      </form>
    </Panel>
  );
}
