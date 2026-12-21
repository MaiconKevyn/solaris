import { useRef } from "react";

// Keep native text selection and external image drops separate from reordering.
// Only the cell grip and a standalone image can start an internal move.
const cellType = "application/x-solaris-cell";

// Gaps are natural drop targets. Include virtualized cells without measuring
// the entire notebook on every dragover.
function dropCell(e, count) {
  const cell = e.target.closest(".nb-sheet > [data-cell-id]");
  if (cell) return cell;
  const sheet = e.target.closest(".nb-sheet");
  if (!sheet || !count) return null;
  let low = 0, high = count - 1;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (sheet.children[mid].getBoundingClientRect().bottom < e.clientY) low = mid + 1;
    else high = mid;
  }
  return sheet.children[low];
}

export function useCellDrag() {
  const drag = useRef(null);

  function clear() {
    drag.current?.target?.removeAttribute("data-insert");
    drag.current = null;
  }

  function start(e) {
    const handle = e.target.closest(".nb-grip, .nb-image[draggable=true]");
    if (!handle) return;
    clear();
    const id = handle.closest(".nb-cell").dataset.cellId;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData(cellType, id);
    drag.current = { id };
  }

  function handle(e, cells, move) {
    const gesture = drag.current;
    if (!gesture || !e.dataTransfer.types.includes(cellType)) return false;
    e.preventDefault();
    e.stopPropagation();
    gesture.target?.removeAttribute("data-insert");
    const target = dropCell(e, cells.length);
    const from = cells.findIndex(c => c.id === gesture.id);
    const to = cells.findIndex(c => c.id === target?.dataset.cellId);
    if (!move || from < 0 || to < 0) {
      e.dataTransfer.dropEffect = "none";
      if (e.type === "drop") clear();
      return true;
    }
    const r = target.getBoundingClientRect();
    const after = e.clientY >= r.top + r.height / 2;
    const offset = to - from + Number(after) - Number(to > from);
    if (e.type === "drop") {
      clear();
      if (from !== to && offset) move(from, offset);
    } else {
      e.dataTransfer.dropEffect = "move";
      gesture.target = target;
      if (from !== to && offset) target.dataset.insert = after ? "after" : "before";
    }
    return true;
  }

  return { start, handle, clear };
}
