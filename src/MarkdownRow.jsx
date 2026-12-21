import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { t } from "../desktop/i18n.mjs";
import { columnTracks, markdownColumns, minColumnWidth, moveMarkdownCard, shiftColumnDivider } from "./boardMarkdown.mjs";

function position(card) {
  const { cardStart, cardEnd } = card.dataset;
  return { column: Number(card.closest(".markdown-cell").dataset.column),
    start: Number(cardStart), end: Number(cardEnd) };
}

function destination(row, x, y) {
  const cell = document.elementFromPoint(x, y)?.closest(".markdown-cell");
  if (cell?.parentElement !== row || !cell.querySelector(".box-md-preview")) return null;
  const cards = [...cell.querySelectorAll("[data-card-start]")];
  const rect = cell.getBoundingClientRect();
  if (!cards.length) {
    const content = cell.querySelector(".prose").getBoundingClientRect();
    return { column: Number(cell.dataset.column), x: rect.left, y: content.bottom, width: rect.width };
  }
  // Use screen coordinates for both hit testing and feedback under board zoom.
  let nearest, bounds, distance = Infinity;
  for (const card of cards) {
    const box = card.getBoundingClientRect();
    const d = Math.max(0, box.top - y, y - box.bottom);
    if (d < distance) {
      nearest = card;
      bounds = box;
      distance = d;
    }
  }
  const after = y > bounds.top + bounds.height / 2;
  return { ...position(nearest), after, x: bounds.left, y: after ? bounds.bottom : bounds.top, width: bounds.width };
}

export default function MarkdownRow({ node, move, resize, children }) {
  const drag = useRef(null);
  const [feedback, setFeedback] = useState(null);
  const count = children.length;
  const saved = node.markdownWidths?.[count];
  const baseline = saved ?? Array(count).fill(100 / count);
  const widths = feedback?.widths ?? baseline;
  function saveWidths(next) {
    if (next.some((width, i) => Math.abs(width - baseline[i]) > 0.001))
      resize?.(next);
  }
  function cancel() {
    drag.current = null;
    setFeedback(null);
  }
  const dragging = feedback !== null;
  useEffect(() => {
    if (!dragging) return;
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
  }, [dragging]);
  function commit(from, to) {
    if (!to) return;
    const patch = moveMarkdownCard(markdownColumns(node), from, to);
    if (patch) move(patch, to.column);
  }
  function start(e) {
    if (!e.isPrimary || e.button !== 0 || drag.current) return;
    const divider = e.target.closest(".markdown-divider");
    if (divider && resize) {
      e.preventDefault();
      e.stopPropagation();
      divider.focus({ preventScroll: true });
      divider.setPointerCapture(e.pointerId);
      const index = Number(divider.dataset.divider);
      const width = e.currentTarget.getBoundingClientRect().width;
      drag.current = { pointer: e.pointerId, index, widths, saved, width, x: e.clientX };
      setFeedback({ widths, index });
      return;
    }
    if (!e.target.closest(".move-card")) return;
    e.preventDefault();
    e.stopPropagation();
    const card = e.target.closest("[data-card-start]");
    e.currentTarget.setPointerCapture(e.pointerId);
    setFeedback({});
    drag.current = { pointer: e.pointerId, from: position(card), source: node.text,
      label: card.querySelector("strong").textContent || t("Mover cartão"), x: e.clientX, y: e.clientY };
  }
  function track(e) {
    const active = drag.current;
    if (!active || active.pointer !== e.pointerId) return;
    if (active.widths) {
      if (!resize || active.saved !== saved || active.widths.length !== count || !active.width) return cancel();
      // Only the row previews the gesture. The board gets one undoable edit on release.
      const delta = (e.clientX - active.x) * 100 / active.width;
      const next = shiftColumnDivider(active.widths, active.index, delta);
      if (e.type === "pointerup") {
        cancel();
        saveWidths(next);
      } else setFeedback({ widths: next, index: active.index });
      return;
    }
    if (active.source !== node.text) return cancel();
    if (!active.moved && Math.hypot(active.x - e.clientX, active.y - e.clientY) < 4) return;
    active.moved = true;
    const to = destination(e.currentTarget, e.clientX, e.clientY);
    if (e.type === "pointerup") {
      cancel();
      commit(active.from, to);
    } else setFeedback({ to, x: e.clientX, y: e.clientY, label: active.label });
  }
  function keyboard(e) {
    if (!e.target.closest(".move-card") || !e.key.startsWith("Arrow")) return;
    e.preventDefault();
    e.stopPropagation();
    const card = e.target.closest("[data-card-start]");
    const from = position(card);
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      commit(from, { column: from.column + (e.key === "ArrowLeft" ? -1 : 1) });
    } else {
      const cards = [...card.closest(".markdown-cell").querySelectorAll("[data-card-start]")];
      const after = e.key === "ArrowDown";
      const other = cards[cards.indexOf(card) + (after ? 1 : -1)];
      if (other) commit(from, { ...position(other), after });
    }
  }
  function reset() {
    if (saved) resize?.(undefined);
  }
  function adjust(e, index) {
    if (e.key === "Enter") reset();
    else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      const step = e.shiftKey ? 5 : 1;
      saveWidths(shiftColumnDivider(widths, index, e.key === "ArrowLeft" ? -step : step));
    } else return;
    e.preventDefault();
    e.stopPropagation();
  }
  return <div className="markdown-row" style={{ gridTemplateColumns: columnTracks(count, feedback?.widths ?? saved) }}
    onPointerDown={start} onPointerMove={track}
    onPointerUp={track} onLostPointerCapture={cancel} onPointerCancel={cancel} onKeyDown={keyboard}>
    {children}
    {widths.slice(0, -1).map((width, index) => {
      const offset = index === 0 ? width : 100 - widths[2];
      return <div key={index} className="markdown-divider" data-divider={index}
        style={{ left: offset + "%" }} data-resizing={feedback?.index === index || undefined}
        role="separator" aria-orientation="vertical" aria-disabled={!resize}
        aria-label={t("Ajustar largura entre as colunas {0} e {1}", index + 1, index + 2)}
        aria-valuenow={Math.round(offset)} aria-valuemin={Math.round(offset - width + minColumnWidth)}
        aria-valuemax={Math.round(offset + widths[index + 1] - minColumnWidth)}
        tabIndex={resize ? 0 : -1} title={t("Arraste para ajustar. Clique duas vezes para igualar as colunas.")}
        onDoubleClick={reset} onKeyDown={e => adjust(e, index)} />;
    })}
    {feedback?.label && createPortal(<>
      <div className="card-drag-label" aria-hidden="true" style={{ left: feedback.x + 12, top: feedback.y + 12 }}>
        {feedback.label}
      </div>
      {feedback.to && <div className="card-drop-line" aria-hidden="true"
        style={{ left: feedback.to.x, top: feedback.to.y, width: feedback.to.width }} />}
    </>, document.body)}
  </div>;
}
