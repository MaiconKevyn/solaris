import { noteWebLinks } from "./noteLinks.mjs";
import LinkCard, { CreateCard } from "./LinkCard";
import { cardMarkdown, webUrl } from "./linkFormat.mjs";
import { relativeUrl } from "../desktop/links.mjs";
import React, { useRef, useState, useLayoutEffect } from "react";
import {
  Check,
  X,
  Bold,
  Italic,
  Strikethrough,
  Code,
  List,
  ListOrdered,
  ListChecks,
  Quote,
  Link2,
  ImagePlus,
  PanelsTopLeft,
  Table2,
  Columns2,
  Columns3,
  Highlighter,
} from "lucide-react";
import { t } from "../desktop/i18n.mjs";
import { youtubeVideo } from "../desktop/youtube.mjs";

function label(text) {
  return text.replace(/\s+/g, " ").replace(/[\\[\]*_`~]/g, "\\$&");
}

function selection(el) {
  return { start: el.selectionStart, end: el.selectionEnd, source: el.value };
}

// Use the native editing transaction so undo/redo includes toolbar and paste edits.
export function replace(el, range, text, from = text.length, to = from) {
  if (!el?.isConnected || el.readOnly || el.value !== range.source)
    return false;
  el.focus();
  el.setSelectionRange(range.start, range.end);
  if (!document.execCommand(text ? "insertText" : "delete", false, text))
    return false;
  el.setSelectionRange(range.start + from, range.start + to);
  return true;
}

function markdownLink(url, title, embed) {
  const name = label(
    title.trim() || (youtubeVideo(url.href) ? "YouTube" : url.hostname),
  );
  return `[${name}](<${url.href}>${embed ? ' "embed"' : ""})`;
}

export default function NoteEditor({
  editorRef,
  vault,
  file,
  draggedEntry,
  notify,
  onImages,
  onColumns,
  onFinish,
  children,
  extras,
  busy,
}) {
  const picker = useRef();
  const dialog = useRef();
  const range = useRef();
  const linkIndex = useRef();
  const [cardPrompt, setCardPrompt] = useState(null);
  const [opened, setOpened] = useState(false);
  const [kind, setKind] = useState("link");
  const [address, setAddress] = useState("");
  const [caption, setCaption] = useState("");
  const [width, setWidth] = useState("");
  const [saving, setSaving] = useState(false);
  const url = webUrl(address);
  const valid =
    url &&
    (kind === "link" ||
      (url.protocol === "https:" && !url.port) ||
      youtubeVideo(url.href));

  function format(marker, block = false) {
    const el = editorRef.current;
    const r = selection(el);
    const { source } = r;
    if (block) {
      r.start = source.slice(0, r.start).lastIndexOf("\n") + 1;
      const end = source.indexOf(
        "\n",
        r.end > r.start && source[r.end - 1] === "\n" ? r.end - 1 : r.end,
      );
      r.end = end < 0 ? source.length : end;
      const lines = source.slice(r.start, r.end).split("\n");
      const prefix = (i) => (marker === "1. " ? i + 1 + ". " : marker);
      const remove = lines.every((line, i) => line.startsWith(prefix(i)));
      const text = lines
        .map((line, i) =>
          remove
            ? line.slice(prefix(i).length)
            : prefix(i) +
              line.replace(/^(?:#{1,6}|- \[[ xX]\]|[-*+>]|\d+\.) /, ""),
        )
        .join("\n");
      replace(el, r, text, lines.length > 1 ? 0 : text.length, text.length);
      return;
    }
    // Leave surrounding spaces outside emphasis delimiters.
    const raw = source.slice(r.start, r.end);
    if (raw.trim()) {
      r.start += raw.length - raw.trimStart().length;
      r.end -= raw.length - raw.trimEnd().length;
    }
    const selected = source.slice(r.start, r.end);
    const n = marker.length;
    if (
      source.slice(0, r.start).endsWith(marker) &&
      source.slice(r.end).startsWith(marker)
    ) {
      replace(
        el,
        { ...r, start: r.start - n, end: r.end + n },
        selected,
        0,
        selected.length,
      );
    } else {
      replace(el, r, marker + selected + marker, n, n + selected.length);
    }
  }

  function linkAtCursor(event) {
    if (event.target !== editorRef.current) return;
    const { source, start, end } = selection(event.target);
    if (linkIndex.current?.source !== source) {
      const lineStart = source.lastIndexOf("\n", start - 1) + 1;
      const lineEnd = source.indexOf("\n", end);
      const line = source.slice(lineStart, lineEnd < 0 ? undefined : lineEnd);
      if (!/https?:\/\/|www\.|[\[\]]/i.test(line)) return setCardPrompt(null);
      linkIndex.current = { source, links: noteWebLinks(source) };
    }
    const match = linkIndex.current.links.find(({ range }) => start >= range.start && end <= range.end);
    setCardPrompt(match ? { ...match, existing: true } : null);
  }

  function open(type) {
    setCardPrompt(null);
    const r = (range.current = selection(editorRef.current));
    const text = r.source.slice(r.start, r.end);
    setKind(type);
    setAddress(webUrl(text) ? text : "");
    setCaption(webUrl(text) ? "" : text);
    setOpened(true);
  }

  useLayoutEffect(() => {
    if (!opened) return;
    dialog.current.showModal();
    dialog.current.querySelector("input").focus();
  }, [opened]);

  function submit(event) {
    event.preventDefault();
    if (!valid) return;
    const embed = kind === "embed";
    const link = markdownLink(url, caption, embed);
    dialog.current.close();
    insertLink(range.current, link, embed);
  }

  function insertLink(r, link, block) {
    const before = r.source.slice(0, r.start),
      after = r.source.slice(r.end);
    const pad = (s) =>
      !s || s.endsWith("\n\n") ? "" : s.endsWith("\n") ? "\n" : "\n\n";
    const text = block
      ? pad(before) +
        link +
        (after.startsWith("\n\n") ? "" : after.startsWith("\n") ? "\n" : "\n\n")
      : link;
    return replace(editorRef.current, r, text);
  }

  function insertCard(r, url, title, block = true) {
    if (insertLink(r, cardMarkdown(url, title), block))
      setCardPrompt({ url, title });
  }

  async function saveImages(files, r) {
    if (busy || saving || !files.length) return;
    const el = editorRef.current;
    const folder = file.split("/").slice(0, -1).join("/");
    const saved = [];
    setSaving(true);
    try {
      for (const image of files) {
        if (image.size > 24 * 1024 * 1024)
          throw Error(t("Imagem grande demais para salvar (> 24 MB)."));
        const { name } = await window.solaris.savePastedImage(vault, folder, {
          name: image.name,
          mime: image.type,
          bytes: new Uint8Array(await image.arrayBuffer()),
        });
        saved.push(name);
      }
    } catch (error) {
      notify(error.message);
    } finally {
      setSaving(false);
      if (saved.length) {
        onImages(saved);
        if (!replace(el, r, saved.map(imageLink).join("\n")))
          notify(t("Imagens salvas na pasta. A nota mudou antes da inserção."));
      }
    }
  }

  function imageLink(name) {
    const leaf = name.split("/").pop();
    const size = width ? ' "width=' + width + '%"' : "";
    return `![${label(leaf.replace(/\.[^.]+$/, ""))}](<${relativeUrl(name, file)}>${size})`;
  }

  function transfer(event) {
    if (event.target !== editorRef.current) return;
    setCardPrompt(null);
    const data = event.clipboardData || event.dataTransfer;
    if (
      event.dataTransfer &&
      draggedEntry &&
      data.types.includes("application/x-solaris-entry")
    ) {
      event.preventDefault();
      const { name, kind } = draggedEntry;
      if (kind === "folder") return;
      const link = /\.(png|jpe?g|gif|webp|avif|svg)$/i.test(name)
        ? imageLink(name)
        : `[${label(name.split("/").pop())}](<${relativeUrl(name, file)}>)`;
      replace(event.target, selection(event.target), link);
      return;
    }
    const files = Array.from(data.files);
    if (files.length) {
      event.preventDefault();
      const images = files.filter((f) =>
        /^image\/(png|jpe?g|webp|gif|avif|svg\+xml)$/i.test(f.type),
      );
      if (images.length !== files.length)
        notify(t("Formato de imagem não suportado."));
      saveImages(images, selection(event.target));
      return;
    }
    const r = selection(event.target);
    const link = webUrl(data.getData("text/plain"));
    if (
      link &&
      r.start !== r.end &&
      event.clipboardData &&
      !webUrl(r.source.slice(r.start, r.end))
    ) {
      event.preventDefault();
      replace(
        event.target,
        r,
        markdownLink(link, r.source.slice(r.start, r.end), false),
      );
    } else if (link && event.clipboardData && !event.target.readOnly) {
      const raw = data.getData("text/plain");
      event.preventDefault();
      if (replace(event.target, r, raw)) {
        setCardPrompt({ url: link, range: { start: r.start, end: event.target.selectionEnd, source: event.target.value } });
      }
    }
  }

  const tool = (Icon, name, action) => (
    <button
      type="button"
      title={name}
      aria-label={name}
      disabled={busy || saving}
      onMouseDown={(e) => e.preventDefault()}
      onClick={action}
    >
      <Icon size={16} />
    </button>
  );
  function dragOver(e) {
    if (draggedEntry || e.dataTransfer.types.includes("Files")) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
    }
  }
  function shortcuts(e) {
    if (e.nativeEvent.isComposing) return;
    if (onFinish && (e.key === "Escape" || (e.key === "Enter" && (e.metaKey || e.ctrlKey)))) {
      e.preventDefault();
      e.stopPropagation();
      onFinish(true);
      return;
    }
    if (e.key === "Escape") setCardPrompt(null);
    if (e.target !== editorRef.current || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
    const marker = { b: "**", i: "*" }[e.key.toLowerCase()];
    if (marker) {
      e.preventDefault();
      format(marker);
    }
  }
  const events = { onPaste: transfer, onDrop: transfer, onDragOver: dragOver, onKeyDown: shortcuts };
  if (onFinish) return (
    <div className="note-column-editor" {...events}
      onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) onFinish(false); }}>
      <div className="note-column-bar" role="toolbar" aria-label={t("Formatação")}>
        {tool(Bold, t("Negrito") + " (⌘B)", () => format("**"))}
        {tool(Italic, t("Itálico") + " (⌘I)", () => format("*"))}
        <button type="button" title={t("Concluir edição") + " (⌘↵)"} aria-label={t("Concluir edição")}
          onMouseDown={e => e.preventDefault()} onClick={() => onFinish(true)}>
          <Check size={15} /><span>{t("Concluir")}</span>
        </button>
      </div>
      {children}
    </div>
  );
  return (
    <div
      className="editor-pane"
      {...events}
      onInput={() => setCardPrompt(null)}
      onClick={linkAtCursor}
      onKeyUp={e => {
        if (/^(Arrow(Left|Right|Up|Down)|Home|End)$/.test(e.key)) linkAtCursor(e);
      }}
    >
      <div className="md-quickbar" role="toolbar" aria-label={t("Formatação")}>
        <div className="note-tools">
          {tool(Columns2, t("Inserir 2 colunas"), () => onColumns(2))}
          {tool(Columns3, t("Inserir 3 colunas"), () => onColumns(3))}
          <i />
          {tool(ImagePlus, t("Inserir imagem"), () => {
            range.current = selection(editorRef.current);
            picker.current.click();
          })}
          {tool(Link2, t("Inserir link"), () => open("link"))}
          {tool(PanelsTopLeft, t("Incorporar vídeo ou site"), () =>
            open("embed"),
          )}
          <select
            title={t("Largura das novas imagens")}
            aria-label={t("Largura das novas imagens")}
            value={width}
            onChange={(e) => setWidth(e.target.value)}
          >
            <option value="">{t("Original")}</option>
            {[25, 50, 75, 100].map((n) => (
              <option key={n} value={n}>
                {n}%
              </option>
            ))}
          </select>
          <i />
          <select
            aria-label={t("Título")}
            value=""
            onChange={(e) => format(e.target.value, true)}
          >
            <option disabled value="">
              H
            </option>
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={"#".repeat(n) + " "}>
                H{n}
              </option>
            ))}
          </select>
          {tool(Bold, t("Negrito") + " (⌘B)", () => format("**"))}
          {tool(Italic, t("Itálico") + " (⌘I)", () => format("*"))}
          {tool(Strikethrough, t("Tachado"), () => format("~~"))}
          {tool(Highlighter, t("Destacar"), () => format("=="))}
          {tool(Code, t("Código"), () => format("`"))}
          <i />
          {tool(List, t("Lista"), () => format("- ", true))}
          {tool(ListOrdered, t("Lista numerada"), () => format("1. ", true))}
          {tool(ListChecks, "Checklist", () => format("- [ ] ", true))}
          {tool(Quote, t("Citação"), () => format("> ", true))}
          {tool(Table2, t("Tabela Markdown"), () => {
            const el = editorRef.current;
            replace(
              el,
              selection(el),
              "\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n",
            );
          })}
        </div>
        {extras}
      </div>
      {cardPrompt?.range && <div className="link-card-prompt">
        <span>{cardPrompt.url.hostname}</span>
        <CreateCard key={cardPrompt.range.start + cardPrompt.url.href} vault={vault} url={cardPrompt.url} notify={notify} disabled={busy}
          insert={title => insertCard(cardPrompt.range, cardPrompt.url, cardPrompt.caption || title, !cardPrompt.existing)} />
        <button className="icon" type="button" title={t("Manter link")} aria-label={t("Manter link")}
          onMouseDown={e => e.preventDefault()} onClick={() => setCardPrompt(null)}><X size={14} /></button>
      </div>}
      {cardPrompt?.title && <LinkCard vault={vault} url={cardPrompt.url} notify={notify}>{cardPrompt.title}</LinkCard>}
      <input
        hidden
        type="file"
        ref={picker}
        multiple
        accept="image/png,image/jpeg,image/webp,image/gif,image/avif,image/svg+xml"
        onChange={(e) => {
          saveImages(Array.from(e.target.files), range.current);
          e.target.value = "";
        }}
      />
      {opened && (
        <dialog
          onClose={() => setOpened(false)}
          className="note-link"
          ref={dialog}
          aria-label={t("Inserir link")}
        >
          <form onSubmit={submit}>
            <div>
              {["link", "embed"].map((k) => (
                <button
                  type="button"
                  key={k}
                  aria-pressed={kind === k}
                  onClick={() => setKind(k)}
                >
                  {k === "link" ? "Link" : t("Vídeo ou site")}
                </button>
              ))}
            </div>
            <label>
              URL
              <input
                value={address}
                placeholder="https://…"
                onChange={(e) => setAddress(e.target.value)}
              />
            </label>
            <label>
              {t("Texto do link")}
              <input
                value={caption}
                placeholder={url?.hostname}
                onChange={(e) => setCaption(e.target.value)}
              />
            </label>
            {kind === "embed" && (
              <small>
                {t("YouTube ou site HTTPS. Alguns sites bloqueiam a prévia.")}
              </small>
            )}
            {address && !valid && (
              <small role="alert">{t("Verifique o endereço.")}</small>
            )}
            <footer>
              <button type="button" onClick={() => dialog.current.close()}>
                {t("Cancelar")}
              </button>
              {kind === "link" && url && <CreateCard key={url.href + " " + caption} vault={vault} url={url}
                notify={notify} insert={title => {
                  dialog.current.close();
                  insertCard(range.current, url, caption.trim() || title);
                }} />}
              <button className="primary" disabled={!valid}>
                {t("Inserir")}
              </button>
            </footer>
          </form>
        </dialog>
      )}
      {children}
    </div>
  );
}
