import React, { useLayoutEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Code2,
  Maximize,
  Minimize,
  Minus,
  Plus,
  NotebookPen,
  X,
} from "lucide-react";
import { t } from "../desktop/i18n.mjs";
import { NotebookOutput } from "./NotebookOutput";
import Preview from "./Preview";
import PythonEditor from "./PythonEditor";
import { Marks, useNotebookLaser } from "./NotebookLaser";

export default function NotebookStage({
  steps,
  name,
  start = 0,
  close,
  theme,
  preview,
  saved,
  save,
}) {
  const dialog = useRef(null),
    root = useRef(null),
    drag = useRef(null);
  const [index, select] = useState(start),
    [notes, toggleNotes] = useState(false);
  const [code, reveal] = useState(steps[start].showCode),
    [scale, zoom] = useState(1),
    [full, fullscreen] = useState(false);
  const [focused, focus] = useState(null);
  const item = steps[index],
    { cell } = item;
  const image =
    focused || item.image || (!code && cell.outputs?.length === 1 ? item.images[0] : null);
  const single = !!image && !code;
  const themeKey = theme === "auto" ? "stage" : theme;
  const dark = ["night", "stage"].includes(themeKey);
  const { vault, file } = preview;
  const laser = useNotebookLaser({
    root,
    vault,
    saved,
    save,
    page: index + "-" + single + "-" + code,
  });
  const id = image ? cell.id + "-" + image.position : cell.id;
  useLayoutEffect(() => {
    const el = dialog.current;
    el.showModal();
    el.focus();
    return () => {
      el.close();
      window.solaris.notebookFullscreen(vault, false).catch(() => {});
    };
  }, [vault]);
  useLayoutEffect(() => {
    root.current.scrollTo(0, 0);
    zoom(1);
    drag.current = null;
  }, [index, single, code]);
  function go(n) {
    if (n < 0 || n >= steps.length || n === index) return;
    select(n);
    focus(null);
    reveal(steps[n].showCode);
    toggleNotes(false);
  }
  function back() {
    if (focused) {
      focus(null);
      reveal(item.showCode);
    } else close();
  }
  function resize(value, x, y) {
    const el = root.current;
    const next = Math.min(5, Math.max(1, value));
    if (next === scale) return;
    const fx = x ?? el.clientWidth / 2,
      fy = y ?? el.clientHeight / 2;
    const left = ((fx + el.scrollLeft) * next) / scale - fx,
      top = ((fy + el.scrollTop) * next) / scale - fy;
    zoom(next);
    requestAnimationFrame(() => el.scrollTo(left, top));
  }
  function keys(e) {
    if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
    const key = e.key.toLowerCase();
    if (key === "arrowright" || key === " " || key === "pagedown") go(index + 1);
    else if (key === "arrowleft" || key === "pageup") go(index - 1);
    else if (key === "home") go(0);
    else if (key === "end") go(steps.length - 1);
    else if (key === "c" && item.code && cell.outputs.length) reveal(!code);
    else if (key === "n" && item.notes) toggleNotes(!notes);
    else if (single && ["=", "+", "-", "0"].includes(key))
      resize(key === "0" ? 1 : scale + (key === "-" ? -0.25 : 0.25));
    else return;
    e.preventDefault();
  }
  const headingText = item.customTitle || (item.code ? item.heading : "");
  return (
    <dialog
      ref={dialog}
      className="nb-stage"
      data-theme-nb={themeKey}
      aria-label={t("Apresentação")}
      onKeyDown={keys}
      onCancel={(e) => {
        e.preventDefault();
        back();
      }}
    >
      <header>
        <span>
          {file
            .split("/")
            .pop()
            .replace(/\.ipynb$/i, "")}
        </span>
        <i /> <strong>{name}</strong>
        <div className="nb-space" />
        <button
          aria-label={t("Alternar tela cheia")}
          title={t("Alternar tela cheia")}
          onClick={async () => fullscreen(await window.solaris.notebookFullscreen(vault, !full))}
        >
          {full ? <Minimize size={17} /> : <Maximize size={17} />}
        </button>
        <button
          title={t("Sair da apresentação")}
          aria-label={t("Sair da apresentação")}
          onClick={back}
        >
          <X size={21} />
        </button>
      </header>
      {headingText && <h2>{headingText}</h2>}
      <div
        ref={root}
        className={"nb-scene" + (single ? " nb-single" : "")}
        onWheel={(e) => {
          if (single && !laser.active && e.deltaY) {
            const r = root.current.getBoundingClientRect();
            resize(scale * Math.exp(-e.deltaY * 0.003), e.clientX - r.left, e.clientY - r.top);
          }
        }}
      >
        {laser.layer}
        {single ? (
          <div
            key={id}
            className="nb-projection"
            style={{
              width: scale * 100 + "%",
              height: scale * 100 + "%",
              cursor: scale > 1 ? "grab" : "zoom-in",
            }}
            onDoubleClick={() => resize(scale === 1 ? 2 : 1)}
            onPointerDown={(e) => {
              if (scale <= 1) return;
              const el = root.current;
              drag.current = { x: e.clientX + el.scrollLeft, y: e.clientY + el.scrollTop };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (drag.current)
                root.current.scrollTo(drag.current.x - e.clientX, drag.current.y - e.clientY);
            }}
            onLostPointerCapture={() => (drag.current = null)}
          >
            <div data-ink={id} className="nb-stage-image">
              <img
                onLoad={(e) => {
                  const img = e.currentTarget;
                  img.style.width =
                    "min(96cqw, " + (99 * img.naturalWidth) / img.naturalHeight + "cqh)";
                }}
                draggable={false}
                alt={t("Gráfico do notebook")}
                src={image.url}
              />
              <Marks marks={laser.marks} id={id} />
            </div>
          </div>
        ) : (
          <div key={index} className="nb-scene-inner">
            <article data-ink={cell.id} className={item.cover ? "nb-cover" : ""}>
              {item.code ? (
                <>
                  {(code || !cell.outputs.length) && (
                    <PythonEditor disabled source={item.source} dark={dark} />
                  )}
                  <div className="nb-output">
                    {cell.outputs.map((output, j) => {
                      if (item.image && item.image.position !== j) return null;
                      const inkId = cell.id + "-" + j;
                      return (
                        <NotebookOutput
                          key={j}
                          output={output}
                          inkId={inkId}
                          onExpand={() => {
                            focus(item.images.find((img) => img.position === j));
                            reveal(false);
                          }}
                        >
                          <Marks marks={laser.marks} id={inkId} />
                        </NotebookOutput>
                      );
                    })}
                  </div>
                </>
              ) : cell.cell_type === "raw" ? (
                <pre>{item.source}</pre>
              ) : (
                <Preview {...preview} dark={dark} text={item.source} />
              )}
              <Marks marks={laser.marks} id={cell.id} />
            </article>
          </div>
        )}
      </div>
      {notes && item.notes && <div className="nb-notes">{item.notes}</div>}
      <footer>
        <div className="nb-progress-track">
          <div style={{ width: (100 * (index + 1)) / steps.length + "%" }} />
        </div>
        <button aria-label={t("Etapa anterior")} disabled={!index} onClick={() => go(index - 1)}>
          <ChevronLeft size={19} />
        </button>
        <output aria-live="polite">
          {String(index + 1).padStart(2, "0")}{" "}
          <span>/ {String(steps.length).padStart(2, "0")}</span>
        </output>
        <button
          aria-label={t("Próxima etapa")}
          disabled={index === steps.length - 1}
          onClick={() => go(index + 1)}
        >
          <ChevronRight size={19} />
        </button>
        <div className="nb-space" />
        {single && (
          <>
            <button
              title={t("Diminuir gráfico")}
              aria-label={t("Diminuir gráfico")}
              disabled={scale <= 1}
              onClick={() => resize(scale - 0.25)}
            >
              <Minus size={16} />
            </button>
            <button
              title={t("Ajustar gráfico")}
              aria-label={t("Ajustar gráfico")}
              onClick={() => resize(1)}
            >
              {Math.round(scale * 100)}%
            </button>
            <button
              title={t("Aumentar gráfico")}
              aria-label={t("Aumentar gráfico")}
              disabled={scale >= 5}
              onClick={() => resize(scale + 0.25)}
            >
              <Plus size={16} />
            </button>
            <i />
          </>
        )}
        {item.code && !!cell.outputs.length && (
          <button
            title={t("Código (C)")}
            aria-label={t("Código (C)")}
            aria-pressed={code}
            onClick={() => reveal(!code)}
          >
            <Code2 size={17} />
            <span>{t("Código")}</span>
          </button>
        )}
        {!!item.notes && (
          <button
            title={t("Notas na tela (N)")}
            aria-label={t("Notas na tela (N)")}
            aria-pressed={notes}
            onClick={() => toggleNotes(!notes)}
          >
            <NotebookPen size={17} />
            <span>{t("Notas")}</span>
          </button>
        )}
        {laser.tools}
      </footer>
    </dialog>
  );
}
