import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Copy, Eraser, Highlighter } from "lucide-react";
import { t } from "../desktop/i18n.mjs";
import { locateHighlight, withHighlights } from "./notebookPassages.mjs";

const key = "solaris-notebook";

// A passage may span several paragraphs, links and inline formatting nodes.
// Paint native ranges without changing React's DOM or the Markdown source.
function textRange(block, start, end) {
  const nodes = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  const range = new Range();
  let offset = 0;
  for (let node; (node = nodes.nextNode()); ) {
    const next = offset + node.length;
    if (start >= offset && start < next) range.setStart(node, start - offset);
    if (end <= next) {
      range.setEnd(node, end - offset);
      return range;
    }
    offset = next;
  }
}

function outputIndex(block) {
  return block.dataset.nbText === "markdown" ? undefined : Number(block.dataset.nbText);
}

function marksOf(cell) {
  const marks = cell.metadata.solaris_highlights;
  return Array.isArray(marks) ? marks : [];
}

export default function NotebookHighlights({
  root,
  cells,
  editing,
  paused,
  disabled,
  active,
  toggle,
  patch,
  notify,
}) {
  const [clip, setClip] = useState(null);
  const painted = useRef(new Map());
  // Saving re-renders the cell between mouseup and click. Only a fresh click
  // should open the removal menu on the newly painted passage.
  const applied = useRef(false);
  const save = useRef(null);
  save.current = ({ cell, marks }) => {
    patch(cell.id, { metadata: withHighlights(cell.metadata, marks) });
    done();
  };
  useLayoutEffect(() => {
    const layer = new Highlight();
    const blocks = new Map();
    for (const cell of cells) {
      const marks = marksOf(cell);
      if (!marks.length) continue;
      const section = document.getElementById("cell-" + cell.id);
      for (const block of section.querySelectorAll("[data-nb-text]")) {
        const text = block.textContent;
        const entries = [];
        for (const mark of marks) {
          if (mark?.output !== outputIndex(block)) continue;
          const start = locateHighlight(text, mark);
          if (start < 0) continue;
          const end = start + mark.quote.length;
          const range = textRange(block, start, end);
          layer.add(range);
          entries.push({ mark, start, end, range });
        }
        blocks.set(block, entries);
      }
    }
    painted.current = blocks;
    CSS.highlights.set(key, layer);
    return () => CSS.highlights.delete(key);
  }, [cells, editing, paused]);

  useEffect(() => {
    const pane = root.current;
    const dismiss = () => setClip(null);
    dismiss();
    if (paused) return;
    // Wait for the end of a drag so the toolbar never covers the next line.
    let dragging = false;
    function startDrag(e) {
      if (e.button !== 0) return;
      dragging = true;
      applied.current = false;
      dismiss();
    }
    function endDrag() {
      if (!dragging) return;
      dragging = false;
      selectionChanged(active);
    }
    function selectionChanged(apply = false) {
      if (dragging) return;
      const selection = window.getSelection();
      if (selection.isCollapsed || !selection.rangeCount) return dismiss();
      const range = selection.getRangeAt(0);
      const block = range.startContainer.parentElement?.closest("[data-nb-text]");
      if (!block || !pane.contains(block) || !block.contains(range.endContainer)) return dismiss();
      const raw = range.toString();
      const quote = raw.trim();
      const last = Array.from(range.getClientRects())
        .filter((r) => r.width && r.height)
        .at(-1);
      if (!quote || !last) return dismiss();

      const prefix = new Range();
      prefix.selectNodeContents(block);
      prefix.setEnd(range.startContainer, range.startOffset);
      const start = prefix.toString().length + raw.indexOf(quote);
      const end = start + quote.length;
      const entries = painted.current.get(block) || [];
      const matching = entries.filter((entry) => entry.start < end && start < entry.end);
      const remove = matching.some((entry) => entry.start <= start && end <= entry.end);
      const from = Math.min(start, ...matching.map((m) => m.start));
      const to = Math.max(end, ...matching.map((m) => m.end));
      const id = block.closest(".nb-cell").dataset.cellId;
      const cell = cells.find((c) => c.id === id);
      const marks = marksOf(cell).filter((mark) => !matching.some((m) => m.mark === mark));
      if (!remove)
        marks.push({
          start: from,
          quote: block.textContent.slice(from, to),
          output: outputIndex(block),
        });
      if (apply && !remove) {
        applied.current = true;
        save.current({ cell, marks });
        return;
      }
      setClip({
        cell,
        marks,
        remove,
        text: selection.toString(),
        x: Math.max(8, Math.min(innerWidth - 206, last.left)),
        y: last.bottom + 56 < innerHeight ? last.bottom + 6 : Math.max(4, last.top - 52),
      });
    }
    function click(e) {
      if (applied.current || !window.getSelection().isCollapsed || e.target.closest("a,button"))
        return;
      const entries = painted.current.get(e.target.closest("[data-nb-text]"));
      const hit = entries?.find(({ range }) =>
        Array.from(range.getClientRects()).some(
          (r) =>
            e.clientX >= r.left &&
            e.clientX <= r.right &&
            e.clientY >= r.top &&
            e.clientY <= r.bottom,
        ),
      );
      if (hit) {
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(hit.range.cloneRange());
      }
    }
    const preview = () => selectionChanged();
    pane.addEventListener("mousedown", startDrag);
    document.addEventListener("mouseup", endDrag);
    document.addEventListener("selectionchange", preview);
    pane.addEventListener("click", click);
    pane.addEventListener("scroll", dismiss, true);
    window.addEventListener("resize", dismiss);
    return () => {
      pane.removeEventListener("mousedown", startDrag);
      document.removeEventListener("mouseup", endDrag);
      document.removeEventListener("selectionchange", preview);
      pane.removeEventListener("click", click);
      pane.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("resize", dismiss);
    };
  }, [root, cells, editing, paused, active]);

  useEffect(() => {
    if (paused || (!clip && !active)) return;
    function escape(e) {
      if (e.key !== "Escape") return;
      if (clip) done();
      else toggle(false);
    }
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [clip, active, paused, toggle]);

  function done() {
    window.getSelection().removeAllRanges();
    setClip(null);
  }
  return (
    <>
      <button
        type="button"
        className="nb-highlight-tool"
        title={t("Arraste sobre o texto para grifar · Esc para sair")}
        aria-label={t("Grifar")}
        aria-pressed={active}
        disabled={disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          if (clip && !clip.remove && !paused) save.current(clip);
          else toggle(!active);
        }}
      >
        <Highlighter size={16} />
        <span>{t("Grifar")}</span>
      </button>
      {clip &&
        !paused &&
        createPortal(
          <div
            className="clip-tools nb-clip"
            role="toolbar"
            style={{ left: clip.x, top: clip.y }}
            onMouseDown={(e) => e.preventDefault()}
          >
            <button className="primary" onClick={() => save.current(clip)}>
              {clip.remove ? <Eraser size={16} /> : <Highlighter size={16} />}
              {clip.remove ? t("Remover grifo") : t("Grifar trecho")}
            </button>
            <button
              className="icon"
              aria-label={t("Copiar trecho")}
              title={t("Copiar trecho")}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(clip.text);
                  done();
                } catch (e) {
                  notify(e.message);
                }
              }}
            >
              <Copy size={15} />
            </button>
          </div>,
          document.body,
        )}
    </>
  );
}
