import React, { useEffect, useState } from "react";
import { t } from "../desktop/i18n.mjs";
import { preview } from "./parsePreview.mjs";
import "./attachmentPreview.css";

export default function AttachmentPreview({ vault, name }) {
  const [data, setData] = useState(null);
  useEffect(() => {
    let current = true;
    window.solaris.previewText(vault,name).then(({ text, truncated }) => {
      if (current) setData({ ...preview(name,text,truncated), truncated });
    }).catch(() => { if (current) setData({ error:true }); });
    return () => { current = false; };
  }, [vault,name]);
  if (!data) return <p>{t("Abrindo…")}</p>;
  if (data.error) return <p role="alert">{t("Prévia indisponível")}</p>;
  return <section className="text-preview" tabIndex={0} aria-label={name}>
    <div role="status">{t("Apenas leitura")} · {name}
      {(data.truncated || data.clipped) && " · "+t("Prévia limitada")}
      {data.invalid && !data.truncated && " · "+t("Verifique o formato do arquivo")}
    </div>
    {data.rows ? <table aria-label={name}><tbody>{data.rows.map((row,i) =>
      <tr key={i}><th scope="row">{i+1}</th>{row.map((cell,j) =>
        <td key={j}>{cell}</td>)}</tr>)}</tbody></table> : <pre>{data.text}</pre>}
  </section>;
}
