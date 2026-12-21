import React, { useEffect, useState } from "react";
import { ArrowUpRight, Globe, GripVertical, PanelsTopLeft, Pencil } from "lucide-react";
import { t } from "../desktop/i18n.mjs";
import "./linkCard.css";

export function CreateCard({ vault, url, insert, notify, disabled, previewLabel, iconOnly }) {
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
  const action = pending ? t("Buscando prévia…") : t("Criar cartão");
  return <button type="button" className={iconOnly ? "create-card inline-card-action" : "create-card"}
    disabled={disabled || pending} aria-label={previewLabel ? t("Criar cartão de {0}", previewLabel) : undefined}
    title={previewLabel ? action : t("Buscar título e miniatura no site")} onMouseDown={e => e.preventDefault()} onClick={create}>
    <PanelsTopLeft size={iconOnly ? 13 : 15} />{!iconOnly && action}
  </button>;
}

export default function LinkCard({ vault, url, children, notify, inline, photo, edit, range }) {
  const [image, setImage] = useState(null);
  const href = url.href;
  const domain = url.host.replace(/^www\./, "");
  useEffect(() => {
    if (photo) return;
    let active = true;
    window.solaris.readThumbnail(vault, href).then(src => {
      if (active) setImage(src);
    }).catch(() => {});
    return () => { active = false; };
  }, [vault, href, Boolean(photo)]);
  const card = <a className="link-card" data-inline={inline || undefined} href={href} title={href} onClick={e => {
    e.preventDefault();
    window.solaris.external(vault, href).catch(error => notify(error.message));
  }}>
    <span className="link-card-art" aria-hidden="true">
      {photo || (image ? <img src={image} alt="" onError={() => setImage(null)} /> : <Globe size={28} strokeWidth={1.5} />)}
    </span>
    <span className="link-card-copy">
      <strong dir="auto">{children}</strong>
      <span dir="ltr">{domain + (url.pathname === "/" ? "" : url.pathname)}</span>
    </span>
    <ArrowUpRight size={16} aria-hidden="true" />
  </a>;
  if (!edit) return card;
  return <span className="editable-card" data-card-start={range?.start} data-card-end={range?.end}>
    {card}
    {range && <button type="button" className="move-card" title={t("Arraste para mover o cartão")}
      aria-label={t("Mover cartão")} aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight">
      <GripVertical size={16} />
    </button>}
    <button type="button" className="edit-card" title={t("Editar cartão")} aria-label={t("Editar cartão")}
      onClick={edit}><Pencil size={14} /></button>
  </span>;
}
