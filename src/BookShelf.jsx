import { ColorField } from "./StyleControls";
import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { BookMarked, BookPlus, Check, File, Folder, MoreHorizontal, Trash2 } from "lucide-react";
import { t } from "../desktop/i18n.mjs";
import { ownerOf } from "./books.mjs";
import { isLightHexColor } from "./sidebarPreferences";
import { colors } from "./FolderColorControls";
import "./books.css";

export function BookShelf({ library, disabled, dragged, select, edit, create, move }) {
  const list = useRef();
  const [over, setOver] = useState(null);
  useLayoutEffect(() => {
    list.current.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest" });
  }, [library.active]);
  return <div className="book-shelf" role="group" aria-label="Books">
    <div className="book-list" ref={list}>
      {library.books.map(({ id, name, color }, i) => {
        const selected = library.active === id;
        return <button key={id} className="book-tab" style={{ "--book": color }}
          aria-pressed={selected} title={name + (i < 9 ? "  ⌘" + (i + 1) : "")}
          disabled={disabled} onClick={() => select(id)}
          onContextMenu={e => { e.preventDefault(); edit(id); }}
          data-over={dragged && over === id || undefined}
          onDragOver={e => {
            if (!dragged || selected || disabled) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            setOver(id);
          }}
          onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(null); }}
          onDrop={e => {
            e.preventDefault();
            setOver(null);
            if (dragged && !selected && !disabled) move(dragged.name, id);
          }}>
          <BookMarked size={15} /><span>{name}</span>
        </button>;
      })}
    </div>
    <button className="icon" title={t("Novo Book")} aria-label={t("Novo Book")} disabled={disabled} onClick={create}>
      <BookPlus />
    </button>
    <button className="icon" title={t("Editar Book")} aria-label={t("Editar Book")} disabled={disabled}
      onClick={() => edit(library.active)}><MoreHorizontal /></button>
  </div>;
}

export function BookDialog({ library, editing, entries, busy, error, save, remove, close, Modal }) {
  const book = library.books.find(b => b.id === editing);
  const destination = library.books.find(b => b.id !== editing);
  const [name, setName] = useState(book?.name || "");
  const [color, setColor] = useState(() => book?.color ||
    (colors.find(([, value]) => !library.books.some(b => b.color === value)) || colors[library.books.length % colors.length])[1]);
  const [confirm, setConfirm] = useState(false);
  const [filter, setFilter] = useState("");
  const [limit, setLimit] = useState(60);
  const [picked, setPicked] = useState(new Set());
  const options = useMemo(() => {
    const names = new Map(library.books.map(b => [b.id, b.name]));
    return entries.filter(e => !e.name.includes("/") && ownerOf(library, e.name) !== editing)
      .map(e => ({ ...e, source: names.get(ownerOf(library, e.name)) }));
  }, [entries, library, editing]);
  const matches = useMemo(() => {
    const needle = filter.trim().toLocaleLowerCase();
    return needle ? options.filter(e => e.name.toLocaleLowerCase().includes(needle)) : options;
  }, [options, filter]);
  const duplicate = library.books.some(b => b.id !== editing &&
    b.name.toLocaleLowerCase() === name.trim().toLocaleLowerCase());

  if (confirm) return <Modal heading={t("Remover Book")} close={close}>
    <div className="fields">
      <p>{t("Os itens de “{0}” irão para “{1}”. Nenhum arquivo será apagado.", book.name, destination.name)}</p>
      <button className="primary" disabled={busy} onClick={() => remove(editing)}>{t("Remover Book")}</button>
      <button onClick={() => setConfirm(false)}>{t("Cancelar")}</button>
      {error && <span role="alert">{error}</span>}
    </div>
  </Modal>;

  return <Modal heading={book ? t("Editar Book") : t("Novo Book")} close={close}>
    <form className="fields book-form" onSubmit={e => {
      e.preventDefault();
      if (!duplicate && name.trim()) save({ id: editing || crypto.randomUUID(), name: name.trim(), color }, picked);
    }}>
      <label className="stack">{t("Nome do Book")}
        <input required autoFocus maxLength={60} value={name} onChange={e => setName(e.target.value)} />
      </label>
      {duplicate && <span role="alert">{t("Já existe um Book com esse nome.")}</span>}
      <div className="book-colors" role="group" aria-label={t("Cor do Book")}>
        {colors.map(([label, value]) =>
          <button key={value} type="button" aria-label={t(label)} title={t(label)}
            style={{ background: value, color: isLightHexColor(value) ? "#222" : "white" }}
            aria-pressed={color === value} onClick={() => setColor(value)}>
            {color === value && <Check size={15} />}
          </button>)}
        <ColorField aria-label={t("Cor personalizada")} value={color} onChange={e => setColor(e.target.value)} />
      </div>
      {!!options.length && <section className="book-picker">
        <strong>{t("Mover para este Book")} {picked.size > 0 && "· " + picked.size}</strong>
        <small>{t("Pastas incluem todo o conteúdo. Os caminhos no Finder permanecem iguais.")}</small>
        {options.length > 5 && <input type="search" value={filter} placeholder={t("Filtrar pastas e arquivos")}
          aria-label={t("Filtrar pastas e arquivos")} onChange={e => { setFilter(e.target.value); setLimit(60); }} />}
        <div className="book-options">
          {matches.slice(0, limit).map(item => {
            const Icon = item.kind === "folder" ? Folder : File;
            return <label key={item.name} title={item.name}>
              <input type="checkbox" aria-label={item.name} checked={picked.has(item.name)}
                onChange={() => {
                  const next = new Set(picked);
                  if (!next.delete(item.name)) next.add(item.name);
                  setPicked(next);
                }}/>
              <Icon size={15}/><span>{item.name}</span><small>{item.source}</small>
            </label>;
          })}
          {!matches.length && <small>{t("Nenhum arquivo encontrado.")}</small>}
          {matches.length > limit && <button type="button" onClick={() => setLimit(limit + 60)}>{t("Carregar mais")}</button>}
        </div>
      </section>}
      {error && <span role="alert">{error}</span>}
      <div className="book-actions">
        {book && destination && <button type="button" disabled={busy} onClick={() => setConfirm(true)}>
          <Trash2 size={14}/>{t("Remover Book")}
        </button>}
        <button className="primary" disabled={busy || duplicate || !name.trim()}>{book ? t("Salvar") : t("Criar Book")}</button>
      </div>
    </form>
  </Modal>;
}
