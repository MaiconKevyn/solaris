import React, { lazy, Suspense, useEffect, useRef, useState } from "react";
import { FilePlus2, Sigma } from "lucide-react";
import { t } from "../desktop/i18n.mjs";

const LatexPreview = lazy(() => import("./LatexPdf"));

function PreviewButton({ vault, file, navigate, interactive }) {
  const button = useRef(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting),
      { rootMargin: "150px" });
    observer.observe(button.current);
    return () => observer.disconnect();
  }, []);

  return <button type="button" ref={button} className="latex-box-open latex-box-preview"
    aria-label={t("Abrir código e PDF")} title={t("Abrir código e PDF")}
    onClick={event => {
      if (interactive && !event.shiftKey && !event.metaKey && !event.ctrlKey) navigate(file);
    }}>
    {visible && <Suspense fallback={t("Compilando…")}>
      <LatexPreview vault={vault} file={file} />
    </Suspense>}
  </button>;
}

export default function LatexBox({ vault, board, files, file, link, navigate, refresh, notify, interactive }) {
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
    {file && !missing
      ? <PreviewButton key={file} vault={vault} file={file} navigate={navigate} interactive={interactive} />
      : <button type="button" className="latex-box-open" disabled={creating} onClick={create}>
          <Sigma size={34} />
          <span><FilePlus2 size={15} />{t("Novo LaTeX (.tex)")}</span>
        </button>}
  </div>;
}
