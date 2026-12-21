import React, { useEffect, useState } from "react";
import { ArrowUpRight, Globe, PanelsTopLeft } from "lucide-react";
import { t } from "../desktop/i18n.mjs";
import "./linkCard.css";

export function CreateCard({ vault, url, insert, notify, disabled }) {
  const [pending, setPending] = useState(false);
  async function create(event) {
    const button = event.currentTarget;
    setPending(true);
    try {
      const { title } = await window.solaris.createLinkPreview(vault, url.href);
      if (button.isConnected) insert(title || url.hostname);
    } catch (error) {
      if (button.isConnected) notify(error.message);
    } finally {
      setPending(false);
    }
  }
  return <button type="button" className="create-card" disabled={disabled || pending}
    title={t("Buscar título e miniatura no site")} onMouseDown={e => e.preventDefault()} onClick={create}>
    <PanelsTopLeft size={15} /> {pending ? t("Buscando prévia…") : t("Criar cartão")}
  </button>;
}

export default function LinkCard({ vault, url, children, notify }) {
  const [image, setImage] = useState(null);
  const href = url.href;
  const domain = url.host.replace(/^www\./, "");
  useEffect(() => {
    let active = true;
    window.solaris.readThumbnail(vault, href).then(src => {
      if (active) setImage(src);
    }).catch(() => {});
    return () => { active = false; };
  }, [vault, href]);
  return <a className="link-card" href={href} title={href} onClick={e => {
    e.preventDefault();
    window.solaris.external(vault, href).catch(error => notify(error.message));
  }}>
    <span className="link-card-art" aria-hidden="true">
      {image ? <img src={image} alt="" onError={() => setImage(null)} /> : <Globe size={28} strokeWidth={1.5} />}
    </span>
    <span className="link-card-copy">
      <strong dir="auto">{children}</strong>
      <span dir="ltr">{domain + (url.pathname === "/" ? "" : url.pathname)}</span>
    </span>
    <ArrowUpRight size={16} aria-hidden="true" />
  </a>;
}
