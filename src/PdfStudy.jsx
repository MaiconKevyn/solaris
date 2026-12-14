import React, { useEffect, useRef, useState } from "react";
import { TextLayer } from "pdfjs-dist";
import { ArrowRight, Copy, Plus, Trash2, X, Highlighter, Undo2, Redo2 } from "lucide-react";
import { t } from "../desktop/i18n.mjs";

// Keep exactly one selectable layer per rendered page, including bitmap-cache hits.
export function PageText({ doc, number, width }) {
  const host = useRef(null);
  useEffect(() => {
    const container = host.current;
    let active = true,
      layer;
    doc
      .getPage(number)
      .then((page) => {
        if (!active) return;
        const scale = width / page.getViewport({ scale: 1 }).width;
        const viewport = page.getViewport({ scale });
        container.style.setProperty("--total-scale-factor", String(scale * page.userUnit));
        layer = new TextLayer({ container, viewport, textContentSource: page.streamTextContent() });
        return layer.render();
      })
      .catch(() => {
        if (active) container.replaceChildren();
      });
    return () => {
      active = false;
      layer?.cancel();
      container.replaceChildren();
    };
  }, [doc, number, width]);
  return <div ref={host} className="page-text" />;
}

export function PdfSelection({ reader, pin, highlight, notify }) {
  const [clip, setClip] = useState(null);
  useEffect(() => {
    const el = reader.current;
    function update() {
      const selection = window.getSelection();
      const range = selection.rangeCount && selection.getRangeAt(0);
      const text = selection.toString().trim();
      const shell = range && range.startContainer.parentElement?.closest(".pdf-page-shell");
      if (!shell || !el.contains(shell) || !shell.contains(range.endContainer) || !text) {
        setClip(null);
        return;
      }
      const box = shell.getBoundingClientRect();
      const rects = Array.from(range.getClientRects()).filter((r) => r.width > 1 && r.height > 1);
      if (!rects.length) return setClip(null);
      const last = rects.at(-1),
        frame = el.getBoundingClientRect();
      const unit = (v) => Math.max(0, Math.min(1, v));
      setClip({
        quote: text,
        sourcePage: Number(shell.dataset.page),
        sourceRects: rects.map((r) => [
          unit((r.left - box.left) / box.width),
          unit((r.top - box.top) / box.height),
          unit(r.width / box.width),
          unit(r.height / box.height),
        ]),
        x: Math.max(4, Math.min(frame.width - 222, last.left - frame.left)),
        y:
          last.bottom + 54 < frame.bottom
            ? last.bottom - frame.top + 7
            : Math.max(0, rects[0].top - frame.top - 48),
      });
    }
    const dismiss = () => setClip(null);
    const escape = (e) => {
      if (e.key === "Escape") dismiss();
    };
    document.addEventListener("keydown", escape);
    document.addEventListener("selectionchange", update);
    el.addEventListener("scroll", dismiss);
    return () => {
      document.removeEventListener("keydown", escape);
      document.removeEventListener("selectionchange", update);
      el.removeEventListener("scroll", dismiss);
    };
  }, [reader]);
  if (!clip) return null;
  const { x, y, ...source } = clip;
  function done() {
    window.getSelection().removeAllRanges();
    setClip(null);
  }
  return (
    <div
      role="toolbar"
      className="clip-tools"
      style={{ left: x, top: y }}
      onMouseDown={(e) => e.preventDefault()}
    >
      {highlight && (
        <button
          className="icon"
          title={t("Grifar no PDF original")}
          aria-label={t("Grifar trecho")}
          onClick={() => {
            highlight(source);
            done();
          }}
        >
          <Highlighter size={16} />
        </button>
      )}
      <button
        className="icon"
        aria-label={t("Copiar trecho")}
        title={t("Copiar trecho")}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(clip.quote);
            done();
          } catch (e) {
            notify(e.message);
          }
        }}
      >
        <Copy size={15} />
      </button>
      <button
        className="primary"
        onClick={() => {
          pin(source);
          done();
        }}
      >
        <ArrowRight size={15} />
        {t("Fixar trecho")}
      </button>
    </div>
  );
}

export function SideNotes({ pages, current, jump, change, writable, close, metrics, pin, undo, redo }) {
  const [query, setQuery] = useState("");
  const [focus, setFocus] = useState("");
  const notes = Object.entries(pages).flatMap(([p, marks]) =>
    marks
      .filter((m) => m.kind === "text" || (m.kind === "highlighter" && m.quote))
      .map((mark) => ({ page: Number(p), mark })),
  );
  function add() {
    const existing = pages[current] || [];
    const metric = metrics[current - 1];
    const maxY = (1000 * metric.height) / metric.width - 94;
    const occupied = existing.filter((m) => m.kind === "text");
    let x = 790,
      y = 26;
    while (occupied.some((n) => Math.abs(n.x - x) < 190 && Math.abs(n.y - y) < 90)) {
      y += 98;
      if (y > maxY) {
        x -= 196;
        y = 26;
      }
      if (x < 0) break;
    }
    const id = crypto.randomUUID();
    setQuery("");
    setFocus(id);
    change(current, [
      ...existing,
      { kind: "text", text: "", id, x: Math.max(10, x), y, color: "#312914" },
    ]);
  }
  return (
    <section className="side-notes">
      <div className="canvas-nav-title">
        <span style={{ marginRight: "auto" }}>{t("Anotações")}</span>
        <button className="icon" title={t("Desfazer")} disabled={!undo} onClick={undo}>
          <Undo2 size={15} />
        </button>
        <button className="icon" title={t("Refazer")} disabled={!redo} onClick={redo}>
          <Redo2 size={15} />
        </button>
        <button className="icon" aria-label={t("Fechar anotações")} onClick={close}>
          <X size={16} />
        </button>
      </div>
      <input
        type="search"
        aria-label={t("Buscar anotações")}
        placeholder={t("Buscar anotações")}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <button className="secondary-btn" disabled={!writable || !metrics[current - 1]} onClick={add}>
        <Plus size={14} />
        {t("Nota na página {0}", current)}
      </button>
      <small>{writable ? t("As notas são salvas no PDF original.") : t("Apenas leitura")}</small>
      <div className="side-note-list">
        {notes
          .filter(({ mark }) =>
            (mark.text || mark.quote || "").toLowerCase().includes(query.toLowerCase()),
          )
          .map(({ page, mark }) => (
            <div className="side-note" key={mark.id}>
              <div>
                <button onClick={() => jump(page)}>{t("Página {0}", page)}</button>
                <button
                  title={t("Fixar trecho")}
                  aria-label={t("Fixar trecho")}
                  disabled={!mark.text && !mark.quote}
                  onClick={() =>
                    pin({
                      sourcePage: page,
                      quote: mark.quote || mark.text,
                      sourceRects: mark.sourceRects || [],
                    })
                  }
                >
                  <ArrowRight size={14} />
                </button>
                {writable && (
                  <button
                    aria-label={t("Remover nota")}
                    title={t("Remover nota")}
                    onClick={() =>
                      change(
                        page,
                        pages[page].filter((m) => m.id !== mark.id && m.clipId !== mark.id),
                      )
                    }
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
              {mark.kind === "text" ? (
                <textarea
                  aria-label={t("Nota lateral")}
                  autoFocus={focus === mark.id}
                  onFocus={(e) => e.target.scrollIntoView({ block: "nearest" })}
                  readOnly={!writable}
                  value={mark.text}
                  placeholder={t("Digite uma anotação…")}
                  onChange={(e) => {
                    const text = e.target.value;
                    change(
                      page,
                      pages[page].map((m) => (m.id === mark.id ? { ...m, text } : m)),
                      false,
                    );
                  }}
                />
              ) : (
                <button className="note-quote" onClick={() => jump(page)}>
                  <mark>{mark.quote}</mark>
                </button>
              )}
            </div>
          ))}
      </div>
    </section>
  );
}

export function StudyDivider({ setWidth }) {
  function resize(e) {
    const rect = e.currentTarget.parentElement.getBoundingClientRect();
    setWidth((100 * (e.clientX - rect.left)) / rect.width);
  }
  return (
    <div
      className="study-divider"
      role="separator"
      aria-orientation="vertical"
      tabIndex={0}
      aria-label={t("Redimensionar painéis")}
      onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) resize(e);
      }}
      onDoubleClick={() => setWidth(50)}
      onKeyDown={(e) => {
        if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
          e.preventDefault();
          setWidth((old) => old + (e.key === "ArrowLeft" ? -3 : 3));
        }
      }}
    />
  );
}
