import React, { useEffect, useState } from "react";
import { ArrowUpRight, Globe, GripVertical, Images, PanelsTopLeft, Pencil } from "lucide-react";
import { t } from "../desktop/i18n.mjs";
import { noteWebLinks } from "./noteLinks.mjs";
import "./linkCard.css";

// Opening a note only reads local files. A user action can fill the cache and
// update every visible copy of the link without rewriting the Markdown.
const thumbnails = new EventTarget();

export function useThumbnail(vault, href) {
  const [image, setImage] = useState(null);
  useEffect(() => {
    setImage(null);
    if (!href) return;
    let pending = true;
    const update = event => {
      pending = false;
      setImage(event.detail);
    };
    thumbnails.addEventListener(href, update);
    window.solaris.readThumbnail(vault, href).then(src => {
      if (pending) setImage(src);
    }).catch(() => {});
    return () => {
      pending = false;
      thumbnails.removeEventListener(href, update);
    };
  }, [vault, href]);
  return image;
}

export async function fetchPhoto(vault, href, refresh = false) {
  let src = !refresh && await window.solaris.readThumbnail(vault, href);
  if (!src) {
    const { saved } = await window.solaris.createLinkPreview(vault, href);
    if (!saved) return false;
    src = await window.solaris.readThumbnail(vault, href);
  }
  if (src) thumbnails.dispatchEvent(new CustomEvent(href, { detail: src }));
  return Boolean(src);
}

export function CardPhotos({ source, vault, notify, compact }) {
  const [progress, setProgress] = useState("");
  if (!source.includes("solaris-card")) return null;
  async function load(event) {
    const button = event.currentTarget;
    const cards = noteWebLinks(source, { cardsOnly: true });
    const queue = [...new Set(cards.map(card => card.url.href))];
    const total = queue.length;
    if (!total) return notify(t("Não há cartões sem foto personalizada."));
    let done = 0, missing = 0;
    setProgress("0/" + total);
    async function worker() {
      while (button.isConnected && queue.length) {
        const href = queue.shift();
        try {
          if (!await fetchPhoto(vault, href)) missing++;
        } catch {
          missing++;
        }
        setProgress(++done + "/" + total);
      }
    }
    await Promise.all(Array.from({ length: Math.min(3, total) }, worker));
    setProgress("");
    if (button.isConnected && missing)
      notify(t("Fotos disponíveis em {0} de {1} links. Alguns sites não forneceram uma imagem.", total - missing, total));
  }
  return <button type="button" className="card-photos" aria-label={t("Buscar fotos")}
    title={t("Buscar fotos ausentes nos sites dos cartões")} disabled={!!progress}
    onMouseDown={e => e.preventDefault()} onClick={load}>
    <Images size={16} />{progress || (!compact && t("Buscar fotos"))}
  </button>;
}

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
  const href = url.href;
  const domain = url.host.replace(/^www\./, "");
  const image = useThumbnail(vault, photo ? null : href);
  const [broken, setBroken] = useState(null);
  const showImage = image && broken !== image;
  const card = <a className="link-card" data-inline={inline || undefined} href={href} title={href} onClick={e => {
    e.preventDefault();
    window.solaris.external(vault, href).catch(error => notify(error.message));
  }}>
    <span className="link-card-art" aria-hidden="true">
      {photo || (showImage ? <img src={image} alt="" onError={() => setBroken(image)} /> : <Globe size={28} strokeWidth={1.5} />)}
    </span>
    <span className="link-card-copy">
      <strong dir="auto">{children}</strong>
      <span dir="ltr">{domain}</span>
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
