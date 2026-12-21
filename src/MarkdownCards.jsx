import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Columns2, ImagePlus, Images, PanelsTopLeft } from "lucide-react";
import { fetchPhoto, useThumbnail } from "./LinkCard";
import { t } from "../desktop/i18n.mjs";
import { relativeUrl } from "../desktop/links.mjs";
import { cardMarkdown, webUrl } from "./linkFormat.mjs";
import { noteWebLinks } from "./noteLinks.mjs";
import { resolveLink, vaultMediaUrl } from "./Preview";
import { extractPastedImage } from "./boardPaste.mjs";

export function ColumnControl({ count, change }) {
  return <label className="markdown-columns" title={t("Colunas de Markdown")}>
    <Columns2 size={16} />
    <select aria-label={t("Colunas de Markdown")} value={count}
      onMouseDown={e => e.stopPropagation()} onChange={e => change(Number(e.target.value))}>
      <option value="1">{t("1 coluna")}</option>
      <option value="2">{t("2 colunas")}</option>
      <option value="3">{t("3 colunas")}</option>
    </select>
  </label>;
}

export function CreateCards({ source, vault, notify, apply, editing }) {
  const links = useMemo(() => {
    if (!/https?:\/\//i.test(source)) return [];
    // Preserve a standalone pasted URL verbatim, including trailing punctuation.
    const url = webUrl(source);
    if (!url) return noteWebLinks(source);
    const start = source.indexOf(source.trim());
    return [{ url, range: { start, end: start + source.trim().length } }];
  }, [source]);
  const [progress, setProgress] = useState(null);
  if (!links.length || (!editing && links.length === 1 && !webUrl(source))) return null;
  async function create(event) {
    const button = event.currentTarget;
    const titles = new Map();
    const queue = [...new Set(links.map(link => link.url.href))];
    const total = queue.length;
    setProgress([0, total]);
    try {
      // Bound concurrent downloads and only commit once, in document order.
      async function worker() {
        while (queue.length && button.isConnected) {
          const href = queue.shift();
          const { title } = await window.solaris.createLinkPreview(vault, href);
          titles.set(href, title);
          setProgress([titles.size, total]);
        }
      }
      await Promise.all(Array.from({ length: Math.min(3, total) }, worker));
      if (!button.isConnected) return;
      let text = "", offset = 0;
      for (const { url, caption, range } of links) {
        text += source.slice(offset, range.start) + cardMarkdown(url, caption || titles.get(url.href));
        offset = range.end;
      }
      apply(text + source.slice(offset));
    } catch (error) {
      notify(error.message);
    } finally {
      setProgress(null);
    }
  }
  return <button type="button" className="create-card" disabled={progress !== null}
    title={t("Buscar título e miniatura no site")} onMouseDown={e => e.preventDefault()} onClick={create}>
    <PanelsTopLeft size={15} />
    {progress ? t("Buscando prévias… {0}/{1}", ...progress)
      : links.length === 1 ? t("Criar cartão") : t("Criar {0} cartões", links.length)}
  </button>;
}

export function EditCard({ card, vault, file, entries, refresh, close }) {
  const dialog = useRef(null);
  const picker = useRef(null);
  const [url, setUrl] = useState(card.url.href);
  const [label, setLabel] = useState(card.label);
  const [photo, setPhoto] = useState(card.photo);
  const href = webUrl(url)?.href;
  const siteImage = useThumbnail(vault, href);
  const [preview, setPreview] = useState("");
  useLayoutEffect(() => {
    if (photo instanceof File) {
      const url = URL.createObjectURL(photo);
      setPreview(url);
      return () => URL.revokeObjectURL(url);
    }
    const name = photo && resolveLink(photo, file, entries);
    setPreview(name ? vaultMediaUrl(vault, name) : "");
  }, [photo, file, entries, vault]);
  const [cover, setCover] = useState(card.cover);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useLayoutEffect(() => {
    dialog.current.showModal();
  }, []);
  function choose(image) {
    if (!image) return;
    if (image.size > 24 * 1024 * 1024) return setError(t("Imagem grande demais para salvar (> 24 MB)."));
    setError("");
    setPhoto(image);
  }
  async function sitePhoto() {
    setBusy(true);
    setError("");
    try {
      if (await fetchPhoto(vault, href, true)) setPhoto("");
      else setError(t("O site não forneceu uma foto. Escolha ou cole uma imagem."));
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }
  async function save(event) {
    event.preventDefault();
    const target = webUrl(url);
    if (!target || busy) return;
    setBusy(true);
    try {
      let path = photo;
      if (photo instanceof File) {
        const folder = file.split("/").slice(0, -1).join("/");
        const { name } = await window.solaris.savePastedImage(vault, folder, {
          name: photo.name, mime: photo.type, bytes: new Uint8Array(await photo.arrayBuffer()),
        });
        path = relativeUrl(name, file);
        await refresh?.([name]);
      }
      card.apply(cardMarkdown(target, label, path), cover);
      close();
    } catch (error) {
      setError(error.message);
      setBusy(false);
    }
  }
  return <dialog ref={dialog} className="note-link card-dialog" aria-label={t("Editar cartão")}
    onCancel={e => { e.preventDefault(); if (!busy) close(); }}
    onPaste={e => {
      const image = extractPastedImage(e.clipboardData);
      if (image?.file) {
        e.preventDefault();
        if (!busy) choose(image.file);
      }
    }}>
    <form onSubmit={save}>
      <h2>{t("Editar cartão")}</h2>
      <label>{t("Título")}<input value={label} disabled={busy} onChange={e => setLabel(e.target.value)} /></label>
      <label>URL<input value={url} disabled={busy} onChange={e => setUrl(e.target.value)} /></label>
      <div className="card-photo">
        {(preview || (!photo && siteImage)) && <img alt="" src={preview || siteImage} />}
        <input hidden type="file" ref={picker} accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
          onChange={e => { choose(e.target.files[0]); e.target.value = ""; }} />
        <button type="button" disabled={busy} onClick={() => picker.current.click()}>
          <ImagePlus size={16} />{photo ? t("Trocar foto") : t("Escolher foto")}
        </button>
        <button type="button" disabled={busy || !href} onClick={sitePhoto}>
          <Images size={16} />{t("Buscar foto do site")}
        </button>
        {photo && <button type="button" disabled={busy} onClick={() => setPhoto("")}>{t("Remover foto")}</button>}
        <small>{photo?.name || (photo ? t("Foto do Book") : siteImage ? t("Foto do site") : t("Ou cole uma foto com ⌘V"))}</small>
      </div>
      {card.solo && <label className="card-cover"><input type="checkbox" checked={cover} disabled={busy}
        onChange={e => setCover(e.target.checked)} />{t("Ocupar a box inteira")}</label>}
      {error && <span role="alert">{error}</span>}
      <footer>
        <button type="button" disabled={busy} onClick={close}>{t("Cancelar")}</button>
        <button className="primary" disabled={busy || !webUrl(url)}>{t("Salvar")}</button>
      </footer>
    </form>
  </dialog>;
}
