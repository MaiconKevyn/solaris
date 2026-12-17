import { useLayoutEffect, useRef, useState } from "react";
import { patchViewState } from "./viewState";

// One lightweight shell per cell keeps stable document order, deep links
// and a scrollable extent even when the contents are not mounted.
function lowerBound(rows, y) {
  let lo = 0,
    hi = rows.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (rows[mid].getBoundingClientRect().bottom <= y) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function windowFor(sheet, pane) {
  const rows = sheet.children;
  const { top, height } = pane.getBoundingClientRect();
  const start = lowerBound(rows, top - height);
  const end = Math.min(rows.length, lowerBound(rows, top + 2 * height) + 1);
  // Keep the selected span mounted without also rendering the gap from
  // the selection to the current viewport when the user scrolls away.
  let from = Infinity,
    to = -1;
  const selection = window.getSelection();
  if (selection.rangeCount && !selection.isCollapsed) {
    const range = selection.getRangeAt(0);
    if (sheet.contains(range.commonAncestorContainer)) {
      for (const node of [range.startContainer, range.endContainer]) {
        const cell = (node.nodeType === 1 ? node : node.parentElement)?.closest("[data-cell-id]");
        if (!cell) continue;
        const i = Array.prototype.indexOf.call(rows, cell);
        from = Math.min(from, i);
        to = Math.max(to, i);
      }
    }
  }
  return { start, end, from, to };
}

function anchorAt(sheet, pane) {
  const { top, bottom } = pane.getBoundingClientRect();
  // A search hit gets focus before nearby placeholders acquire their real
  // heights. Keep it in place while visible, even if a table above it grows.
  const focused = document.activeElement;
  const rect = focused?.parentElement === sheet && focused.getBoundingClientRect();
  const cell = rect && rect.top < bottom && rect.bottom > top
    ? focused
    : sheet.children[lowerBound(sheet.children, top)];
  return (
    cell?.dataset.cellId && {
      id: cell.dataset.cellId,
      offset: cell.getBoundingClientRect().top - top,
      bottom: pane.scrollTop > 0 && pane.scrollHeight - pane.clientHeight - pane.scrollTop < 2,
    }
  );
}

function restore(pane, anchor) {
  if (!anchor) return;
  if (anchor.bottom) {
    pane.scrollTop = pane.scrollHeight;
    return;
  }
  const el = document.getElementById("cell-" + anchor.id);
  if (el && pane.contains(el))
    pane.scrollTop +=
      el.getBoundingClientRect().top - pane.getBoundingClientRect().top - anchor.offset;
}

export default function useNotebookViewport({
  cells,
  scroll,
  file,
  storageKey,
  initial,
  selected,
  editing,
  sessions,
  reader,
  layout,
  zoom,
}) {
  const virtual = cells?.length > 16;
  const heights = useRef(new Map());
  const [range, setRange] = useState(() => {
    const first = Math.max(0, cells?.findIndex((cell) => cell.id === initial?.id) ?? 0);
    return { start: Math.max(0, first - 2), end: first + 6, from: Infinity, to: -1 };
  });
  const last = useRef(initial);
  const current = useRef();
  useLayoutEffect(() => { current.current = { selected, file }; }, [selected, file]);

  useLayoutEffect(() => {
    const pane = scroll.current;
    if (!pane) return;
    const sheet = pane.querySelector(".nb-sheet");
    let frame;
    function update() {
      const anchor = anchorAt(sheet, pane);
      if (!anchor) return;
      last.current = anchor;
      if (!virtual) return;
      const next = windowFor(sheet, pane);
      setRange((prev) =>
        prev.start === next.start &&
        prev.end === next.end &&
        prev.from === next.from &&
        prev.to === next.to
          ? prev
          : next,
      );
    }
    function save() {
      frame = null;
      const { selected, file } = current.current;
      const anchor = anchorAt(sheet, pane) || last.current;
      if (!anchor) return;
      patchViewState(storageKey, file, {
        notebookPosition: { ...anchor, selected, selection: sessions.get(selected)?.selection },
      });
    }
    function onScroll() {
      update();
      if (!frame) frame = requestAnimationFrame(save);
    }
    restore(pane, last.current);
    update();
    const size = new ResizeObserver(update);
    size.observe(pane);
    size.observe(sheet);
    pane.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      pane.removeEventListener("scroll", onScroll);
      size.disconnect();
      if (frame) cancelAnimationFrame(frame);
      save();
    };
  }, [virtual, storageKey, scroll, sessions]);

  // Changing the visible window or the zoom may resize content before the
  // first visible cell. Use the position recorded before React replaced it.
  useLayoutEffect(() => {
    const pane = scroll.current;
    if (!pane) return;
    if (pane.scrollTop > 0) restore(pane, last.current);
  }, [range, reader, layout, zoom, scroll]);

  useLayoutEffect(() => {
    const pane = scroll.current;
    if (!virtual || !pane) return;
    const measured = heights.current;
    const size = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const el = entry.target;
        if (el.classList.contains("nb-cell"))
          measured.set(el.dataset.cellId, entry.borderBoxSize[0].blockSize);
      }
    });
    for (const el of pane.querySelectorAll(".nb-cell")) size.observe(el);
    return () => size.disconnect();
  }, [virtual, range, selected, editing, reader, layout, zoom, scroll, cells?.length]);

  function placeholder(cell, i, folded) {
    if (
      !virtual ||
      (i >= range.start && i < range.end) ||
      (i >= range.from && i <= range.to) ||
      cell.id === selected ||
      cell.id === editing
    )
      return null;
    const estimate =
      cell.cell_type !== "code" ? 110 : (folded ? 26 : 130) + (cell.outputs?.length ? 220 : 0);
    return heights.current.get(cell.id) || estimate;
  }
  return { range, placeholder };
}
