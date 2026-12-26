import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Columns2, Columns3, Square, Pencil, UnfoldHorizontal } from "lucide-react";
import { t } from "../desktop/i18n.mjs";
import { columnTracks, minColumnWidth, shiftColumnDivider } from "./boardMarkdown.mjs";
import { changeColumnCount, defaultHeight, equalWidths, heightLimits, replaceColumnText, resizeNoteBlock, widthLimits } from "./noteColumns.mjs";
import NoteEditor from "./NoteEditor";
import { previewCaret } from "./previewCaret";
import { revealEditorPosition } from "./noteNavigation";
import { getViewState, patchViewState } from "./viewState";
import "./noteColumns.css";

export const ColumnEditing = React.createContext(null);

function ColumnEditor({ block, index, editing, preview }) {
  const editorRef = useRef(null);
  const previous = useRef(block.source);
  const { active, finish, input, ...props } = editing;
  useLayoutEffect(() => {
    const el = editorRef.current;
    el.focus({ preventScroll: true });
    el.setSelectionRange(active.caret, active.caret);
    revealEditorPosition(el, active.caret);
  }, [active]);

  function close(restoreFocus) {
    finish(active);
    if (restoreFocus) requestAnimationFrame(() => preview.current?.focus({ preventScroll: true }));
  }
  return <NoteEditor {...props} editorRef={editorRef} onFinish={close}>
    <textarea ref={editorRef} aria-label={t("Markdown da coluna {0}", index + 1)}
      defaultValue={block.cells[index].text} readOnly={props.busy}
      onChange={e => {
        const next = replaceColumnText(block, index, e.target.value);
        if (input(previous.current, next)) previous.current = next;
        else close(false);
      }} />
  </NoteEditor>;
}

function Column({ children, block, index, options }) {
  const ref = useRef(null);
  const editing = React.useContext(ColumnEditing);
  const active = editing?.active?.key === block.key && editing.active.index === index;
  const { storageKey, file, controls, write } = options;
  const id = block.key + ":" + index;
  const cell = block.cells[index];
  const empty = !cell.text.trim();

  // Restore this viewport independently, including when images finish loading late.
  useLayoutEffect(() => {
    const el = ref.current;
    const top = getViewState(storageKey, file)?.columnOffsets?.[id];
    let restoring = Number.isFinite(top) && top > 0;
    const observer = new ResizeObserver(measure);
    function measure() {
      // Let the page scroll through short cells. For long cells, keep the
      // wheel inside the column even when it reaches either end.
      el.style.overscrollBehaviorY = el.scrollHeight > el.clientHeight ? "contain" : "auto";
      if (!restoring) return;
      el.scrollTop = top;
      if (Math.abs(el.scrollTop - top) < 1) stop();
    }
    function stop() { restoring = false; }
    observer.observe(el);
    observer.observe(el.firstElementChild);
    measure();
    const events = ["wheel", "pointerdown", "keydown", "touchstart"];
    if (restoring) events.forEach(name => el.addEventListener(name, stop, { passive: true }));
    return () => {
      observer.disconnect();
      events.forEach(name => el.removeEventListener(name, stop));
    };
  }, [file, storageKey, id]);

  function remember(event) {
    const offsets = getViewState(storageKey, file)?.columnOffsets || {};
    patchViewState(storageKey, file, {
      columnOffsets: { ...offsets, [id]: Math.round(event.currentTarget.scrollTop) },
    });
  }
  function start(event) {
    const el = ref.current;
    let caret = 0;
    if (event.type === "dblclick") {
      if (event.target.closest("a,button,input,textarea,select,img,video,iframe,[role=button]")) return;
      const pos = previewCaret(el, "markdown", block.source, event.clientX, event.clientY);
      caret = pos - block.source.slice(0, cell.start).replace(/\r\n?/g, "\n").length;
      window.getSelection()?.removeAllRanges();
    } else if (el.scrollTop > 0) {
      caret = Math.round(cell.text.length * el.scrollTop / (el.scrollHeight - el.clientHeight));
    }
    write(block, index, Math.max(0, Math.min(caret, cell.text.length)));
  }
  const label = t("Editar coluna {0}", index + 1);
  return <div className="note-column-cell">
    <div className="note-column-scroll" ref={ref} inert={active ? "" : undefined} tabIndex={0} role="region"
      onDoubleClick={start} onKeyDown={e => {
        if (e.key === "Enter" && e.target === e.currentTarget) {
          e.preventDefault();
          start(e);
        }
      }}
      aria-label={t("Coluna {0}", index + 1)} onScroll={remember}>
      {empty ? <div>{controls && <button type="button" className="note-column-empty"
        onClick={start}>{t("Escrever nesta coluna")}</button>}</div> : children}
    </div>
    {active ? <ColumnEditor block={block} index={index} editing={editing} preview={ref} /> :
      controls && !empty && <button type="button" title={label} aria-label={label}
        className="note-column-edit" onClick={start}><Pencil size={13} /></button>}
  </div>;
}

function clamp(value, [min, max]) {
  return Math.max(min, Math.min(max, Math.round(value)));
}

function adjusted(size, handle, delta) {
  if (handle === "height") return { ...size, height: clamp(size.height + delta, heightLimits) };
  if (handle === "width") return { ...size, width: clamp(size.width + delta, widthLimits) };
  return { ...size, widths: shiftColumnDivider(size.widths, handle, Math.round(delta)) };
}

function Block({ block, options, children }) {
  const frame = useRef(null);
  const drag = useRef(null);
  const [feedback, setFeedback] = useState(null);
  const { controls, change } = options;
  const size = feedback || block.size;
  const { widths, height, width } = size;
  const count = widths.length;
  function commit(next) {
    const patch = resizeNoteBlock(block, next);
    if (block.source.slice(patch.start, patch.end) !== patch.text) change(patch);
  }
  function reset(handle) {
    if (handle === "width") commit({ ...size, width: 100 });
    else if (handle === "height") commit({ ...size, height: defaultHeight });
    else commit({ ...size, widths: equalWidths(count) });
  }
  function cancel() {
    drag.current = null;
    setFeedback(null);
  }
  const dragging = !!feedback;
  useEffect(() => {
    if (!dragging) return;
    if (!controls || drag.current?.source !== block.source) return cancel();
    function escape(e) {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      cancel();
    }
    window.addEventListener("keydown", escape, true);
    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("keydown", escape, true);
      window.removeEventListener("blur", cancel);
    };
  }, [dragging, controls, block.source]);

  function start(e, handle) {
    if (!e.isPrimary || e.button !== 0 || drag.current) return;
    e.preventDefault();
    e.currentTarget.focus({ preventScroll: true });
    e.currentTarget.setPointerCapture(e.pointerId);
    const element = frame.current;
    const rect = element.getBoundingClientRect();
    const scale = handle === "height" ? element.offsetWidth / rect.width :
      handle === "width" ? 100 / element.parentElement.getBoundingClientRect().width : 100 / rect.width;
    drag.current = { handle, pointer: e.pointerId, source: block.source, x: e.clientX, y: e.clientY, scale };
    setFeedback(size);
  }
  function track(e) {
    const active = drag.current;
    if (!active || active.pointer !== e.pointerId) return;
    if (active.source !== block.source) return cancel();
    const distance = active.handle === "height" ? e.clientY - active.y : e.clientX - active.x;
    const next = adjusted(block.size, active.handle, distance * active.scale);
    if (e.type === "pointerup") {
      cancel();
      commit(next);
    } else setFeedback(next);
  }
  function handleProps(handle, label, value, [min, max]) {
    const vertical = handle !== "height";
    return {
      tabIndex: 0, role: "separator", "aria-label": label,
      title: typeof handle === "number" ? t("Arraste para ajustar. Clique duas vezes para igualar as colunas.") :
        t("Arraste para ajustar. Clique duas vezes para restaurar."),
      "aria-orientation": vertical ? "vertical" : "horizontal",
      "aria-valuenow": value, "aria-valuemin": min, "aria-valuemax": max,
      "aria-valuetext": vertical ? value + "%" : value + " px",
      "data-active": drag.current?.handle === handle || undefined,
      onPointerDown: e => start(e, handle), onPointerMove: track, onPointerUp: track,
      onPointerCancel: cancel, onLostPointerCapture: cancel, onDoubleClick: () => reset(handle),
      onKeyDown(e) {
        const less = vertical ? "ArrowLeft" : "ArrowUp";
        const more = vertical ? "ArrowRight" : "ArrowDown";
        if (e.key === "Enter") reset(handle);
        else if (e.key === less || e.key === more) {
          const step = (vertical ? 1 : 10) * (e.shiftKey ? 5 : 1);
          commit(adjusted(size, handle, e.key === less ? -step : step));
        } else return;
        e.preventDefault();
        e.stopPropagation();
      },
    };
  }

  return <section className="note-columns" data-column-id={size.id} aria-label={t("Colunas de Markdown")}>
    {controls && <div className="note-column-tools">
      <span>{t("Colunas")}</span>
      <div className="segment" role="group" aria-label={t("Colunas de Markdown")}>
        {[Square, Columns2, Columns3].map((Icon, index) => {
          const n = index + 1;
          const label = [t("1 coluna"), t("2 colunas"), t("3 colunas")][index];
          return <button type="button" key={n} aria-label={label} title={label} aria-pressed={n === count}
            onClick={() => n !== count && change(changeColumnCount(block, n))}><Icon size={15} />{n}</button>;
        })}
      </div>
      <span className="column-ratios">{widths.join(" / ")}</span>
      <button type="button" className="column-equal" onClick={() => reset(0)} title={t("Igualar larguras")}>
        <UnfoldHorizontal size={14} />{t("Igualar")}
      </button>
      <span className="column-measure">{width}% × {height} px</span>
    </div>}
    <div className="note-column-frame" ref={frame} data-count={count} style={{ width: width + "%" }}>
      <div className="note-column-grid" style={{ gridTemplateColumns: columnTracks(count, widths), "--row-height": height + "px" }}>
        {React.Children.map(children, (child, i) =>
          <Column block={block} options={options} index={i}>{child}</Column>)}
        {controls && widths.slice(0, -1).map((w, i) => {
          const left = i ? 100 - widths[2] : w;
          return <div key={i} className="note-column-rule" style={{ left: left + "%" }}
            {...handleProps(i, t("Ajustar largura entre as colunas {0} e {1}", i + 1, i + 2), left,
              [left - w + minColumnWidth, left + widths[i + 1] - minColumnWidth])} />;
        })}
      </div>
      {controls && <>
        <div className="note-column-width" {...handleProps("width", t("Largura do bloco"), width, widthLimits)} />
        <div className="note-column-height" {...handleProps("height", t("Altura do bloco"), height, heightLimits)} />
      </>}
    </div>
  </section>;
}

export default function NoteColumns({ node, children }) {
  const { block, options } = node.data;
  if (options.exporting) return <div className="export-note-columns"
    style={{ gridTemplateColumns: columnTracks(block.cells.length, block.size.widths) }}>{children}</div>;
  return <Block key={block.key} block={block} options={options}>{children}</Block>;
}
