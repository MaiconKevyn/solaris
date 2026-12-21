import { t } from "../desktop/i18n.mjs";
import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Command, Search } from "lucide-react";

export default function CommandPalette({ commands, files, onOpenFile, onClose }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const listId = useId();
  const previousFocus = useRef(document.activeElement);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const items = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    const matchedCmds = commands
      .filter(
        (c) =>
          !q ||
          c.label.toLocaleLowerCase().includes(q) ||
          (c.keywords || "").toLocaleLowerCase().includes(q),
      )
      .map((c) => ({ ...c, group: t("Comando") }));
    const matchedFiles = files
      .filter((f) => f.kind !== "folder" && (!q || f.name.toLocaleLowerCase().includes(q)))
      .slice(0, 12)
      .map((f) => ({
        id: "file:" + f.name,
        label: f.name,
        icon: f.icon,
        hint: f.kindLabel,
        group: t("Arquivo"),
        run: () => onOpenFile(f.name),
      }));
    return q ? [...matchedCmds, ...matchedFiles] : matchedCmds;
  }, [query, commands, files, onOpenFile]);

  useLayoutEffect(() => {
    listRef.current?.children[selected]?.scrollIntoView({ block: "nearest", container: "nearest" });
  }, [selected, query]);

  function dismiss() {
    onClose();
    previousFocus.current?.focus({ preventScroll: true });
  }

  function handleKey(event) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape") {
      event.preventDefault();
      dismiss();
    } else if (event.key === "Tab") {
      event.preventDefault();
      const option = listRef.current?.querySelector('[aria-selected=true]');
      (event.target === inputRef.current && option ? option : inputRef.current).focus();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      inputRef.current.focus();
      const n = items.length;
      setSelected(i => n ? (i + (event.key === "ArrowDown" ? 1 : -1) + n) % n : 0);
    } else if (event.key === "Enter" && event.target === inputRef.current) {
      event.preventDefault();
      execute(items[selected]);
    }
  }

  const execute = (item) => {
    if (!item) return;
    onClose();
    item.run();
  };

  return (
    <div
      className="palette-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) dismiss();
      }}
    >
      <div
        className="palette-dialog"
        role="dialog"
        aria-modal="true"
        onKeyDown={handleKey}
        aria-label={t("Paleta de comandos")}
      >
        <div className="palette-input-row">
          <Search size={16} />
          <input
            ref={inputRef}
            aria-label={t("Pesquisar comandos ou arquivos")}
            placeholder={t("Digite um comando ou nome de arquivo…")}
            value={query}
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={items[selected] ? listId + "-" + selected : undefined}
            onChange={e => { setQuery(e.target.value); setSelected(0); }}
          />
          <kbd>ESC</kbd>
        </div>

        <div className="palette-list" ref={listRef} id={listId} role="listbox">
          {items.map((item, idx) => {
            const Icon = item.icon || Command;
            return (
              <button
                key={item.id}
                type="button"
                role="option"
                id={listId + "-" + idx}
                tabIndex={idx === selected ? 0 : -1}
                aria-selected={idx === selected}
                className={"palette-item" + (idx === selected ? " active" : "")}
                onMouseMove={() => { if (idx !== selected && document.activeElement === inputRef.current) setSelected(idx); }}
                onClick={() => execute(item)}
              >
                <Icon size={15} />
                <span className="palette-label">{item.label}</span>
                <span className="palette-meta">
                  {item.hint || item.group}
                </span>
              </button>
            );
          })}
          {items.length === 0 && (
            <p className="hint" style={{ padding: "14px 12px", margin: 0 }}>
              {t("Nenhum comando ou arquivo encontrado.")}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
