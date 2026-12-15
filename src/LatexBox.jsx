import React, { useState } from "react";
import { Columns2, FilePlus2, Sigma } from "lucide-react";
import { t } from "../desktop/i18n.mjs";

export default function LatexBox({ vault, board, files, file, link, navigate, refresh, notify }) {
  const [creating, setCreating] = useState(false);
  const missing = file && !files.some(entry => entry.name === file);
  async function create() {
    setCreating(true);
    try {
      const folder = board.split("/").slice(0, -1).join("/");
      const name = await window.solaris.createUntitled(vault, folder, "latex");
      link(name);
      await refresh();
      navigate(name);
    } catch (error) {
      notify(error.message);
    } finally {
      setCreating(false);
    }
  }

  return <div className="box-media-wrap">
    <div className="box-mini-bar">
      <select aria-label={t("Vincular arquivo LaTeX")} value={file}
        disabled={creating} onChange={event => link(event.target.value)}>
        <option value="">{t("Selecione um arquivo .tex…")}</option>
        {missing && <option value={file}>{file}</option>}
        {files.map(entry => <option key={entry.name} value={entry.name}>{entry.name}</option>)}
      </select>
    </div>
    {missing && <span className="hint">{t("Arquivo não encontrado.")}</span>}
    <button className="latex-box-open" disabled={creating}
      onClick={file && !missing ? () => navigate(file) : create}>
      <Sigma size={34} />
      <span>{file && !missing ? <><Columns2 size={15} />{t("Abrir código e PDF")}</> :
        <><FilePlus2 size={15} />{t("Novo LaTeX (.tex)")}</>}</span>
    </button>
  </div>;
}
