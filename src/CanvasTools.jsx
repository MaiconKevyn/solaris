import { markdownColumns } from "./boardMarkdown.mjs";
import React, { useLayoutEffect, useRef } from "react";
import {
  AArrowDown,
  AArrowUp,
  Bold,
  CheckSquare,
  Code,
  Eraser,
  Hand,
  Italic,
  Link2,
  List,
  MousePointer2,
  Pencil,
  Spline,
  Strikethrough,
  Type,
} from "lucide-react";
import { t } from "../desktop/i18n.mjs";

export function CanvasTools({ active, choose, connecting }) {
  const tools = [
    ["select", MousePointer2, "Selecionar", "Selecionar área e mover boxes (V)"],
    ["pan", Hand, "Mão", "Arrastar tela / Pan (H, segure Espaço ou arraste com botão direito)"],
    [
      "connect",
      Spline,
      "Conectar boxes",
      connecting ? "Clique no box de destino…" : "Clique no box de origem…",
    ],
    ["annotate", Pencil, "Anotar", "Lápis"],
    ["eraser", Eraser, "Apagar anotações", "Borracha"],
  ];
  return (
    <div
      className="canvas-rail"
      role="group"
      aria-label={t("Ferramentas do canvas")}
    >
      {tools.map(([key, Icon, label, hint]) => (
        <button
          key={key}
          type="button"
          aria-label={t(label)}
          title={t(key === "connect" && active !== "connect" ? label : hint)}
          aria-pressed={active === key}
          onClick={() => choose(active === key ? "select" : key)}
        >
          <Icon size={20} strokeWidth={1.8} />
        </button>
      ))}
    </div>
  );
}

const formats = [
  [Type, "Título", "## "],
  [Bold, "Negrito", "**", "**"],
  [Italic, "Itálico", "_", "_"],
  [Strikethrough, "Tachado", "~~", "~~"],
  [Code, "Código", "`", "`"],
  [List, "Lista", "- "],
  [CheckSquare, "Tarefa", "- [ ] "],
  [Link2, "Link", "[", "](https://)"],
];

const textSizes = Array.from({ length: 29 }, (_, i) => 60 + i * 5);

export function BoxTextSize({ zoom, change, autoZoom }) {
  const code = autoZoom != null;
  const percent = Math.round((zoom ?? autoZoom) * 100);
  const label = code ? t("Tamanho do código") : t("Tamanho do texto do box Markdown");
  return (
    <div className={code ? "code-size" : "markdown-size"} role="group" aria-label={label}
      onMouseDown={e => e.stopPropagation()}>
      <button type="button" disabled={percent <= 60} title={code ? t("Diminuir fonte do código") : t("Diminuir texto do box Markdown")}
        onMouseDown={e => e.preventDefault()} onClick={() => change((percent - 5) / 100)}>
        <AArrowDown size={17} />
      </button>
      <select aria-label={label} title={label} value={zoom == null ? "auto" : percent}
        onChange={e => change(e.target.value === "auto" ? null : Number(e.target.value) / 100)}>
        {code && <option value="auto">Auto</option>}
        {!textSizes.includes(percent) && <option value={percent}>{percent}%</option>}
        {textSizes.map(size => <option key={size} value={size}>{size}%</option>)}
      </select>
      <button type="button" disabled={percent >= 200} title={code ? t("Aumentar fonte do código") : t("Aumentar texto do box Markdown")}
        onMouseDown={e => e.preventDefault()} onClick={() => change((percent + 5) / 100)}>
        <AArrowUp size={17} />
      </button>
    </div>
  );
}

// This toolbar stays at screen scale even when the board is zoomed out.
export function useFloatingToolbar(node, viewport, zoom) {
  const bar = useRef(null);
  useLayoutEffect(() => {
    const panel = bar.current,
      vp = viewport.current;
    const place = () => {
      const bounds = vp.getBoundingClientRect();
      const box = vp.querySelector(".board-box.selected")?.getBoundingClientRect();
      if (!box) return;
      panel.hidden =
        box.bottom < bounds.top ||
        box.top > bounds.bottom ||
        box.left > bounds.right ||
        box.right < bounds.left;
      const x = box.left - bounds.left + (box.width - panel.offsetWidth) / 2;
      const y = box.top - bounds.top - panel.offsetHeight - 7;
      panel.style.left = Math.max(6, Math.min(x, bounds.width - panel.offsetWidth - 6)) + "px";
      panel.style.top =
        (y >= 0
          ? y
          : Math.max(4, Math.min(box.bottom - bounds.top + 10, bounds.height - panel.offsetHeight - 70))) +
        "px";
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(vp);
    vp.addEventListener("scroll", place);
    return () => {
      observer.disconnect();
      vp.removeEventListener("scroll", place);
    };
  }, [viewport, node, zoom]);

  return bar;
}

export function CanvasFormat({ node, viewport, zoom, column, change, children }) {
  const bar = useFloatingToolbar(node, viewport, zoom);
  function apply(before, after) {
    const editor = viewport.current.querySelector(".board-box.selected .box-textarea");
    const text = editor?.value ?? markdownColumns(node)[column];
    let start = editor?.selectionStart ?? text.length,
      end = editor?.selectionEnd ?? text.length;
    if (!editor) {
      const selection = window.getSelection();
      const preview = viewport.current.querySelector(`.board-box.selected [data-column="${column}"] .box-md-preview`);
      const fragment = selection?.toString();
      if (fragment && preview?.contains(selection.anchorNode) && preview.contains(selection.focusNode)) {
        const index = text.indexOf(fragment);
        if (index >= 0 && index === text.lastIndexOf(fragment)) {
          start = index;
          end = index + fragment.length;
        }
      }
    }
    let insert, offset, length;
    if (!after) {
      if (!editor && start === text.length) {
        const prefix = (text && !text.endsWith("\n") ? "\n" : "") + before;
        insert = prefix + t("Texto");
        offset = prefix.length;
        length = t("Texto").length;
      } else {
        start = start === 0 ? 0 : text.lastIndexOf("\n", start - 1) + 1;
        end = text.indexOf("\n", end);
        if (end < 0) end = text.length;
        const lines = text.slice(start, end).split("\n");
        const remove = lines.every((line) => line.startsWith(before));
        insert = lines.map((line) => (remove ? line.slice(before.length) : before + line)).join("\n");
        offset = insert.length;
        length = 0;
      }
    } else {
      if (!editor && start === text.length && text && !text.endsWith("\n")) before = "\n" + before;
      const selected = text.slice(start, end) || t("Texto");
      insert = before + selected + after;
      offset = before.length;
      length = selected.length;
      if (before === "[" && start !== end) {
        offset += length + 2;
        length = 8;
      }
    }
    change(text.slice(0, start) + insert + text.slice(end));
    requestAnimationFrame(() => {
      const field = viewport.current?.querySelector(".board-box.selected .box-textarea");
      field?.focus({ preventScroll: true });
      field?.setSelectionRange(start + offset, start + offset + length);
    });
  }
  return (
    <div
      ref={bar}
      className="canvas-format"
      role="toolbar"
      aria-label={t("Formatar nota")}
      onMouseDown={(e) => e.preventDefault()}
    >
      {children}
      {formats.map(([Icon, label, before, after]) => (
        <button
          key={label}
          type="button"
          title={t(label)}
          aria-label={t(label)}
          onClick={() => apply(before, after)}
        >
          <Icon size={16} />
        </button>
      ))}
    </div>
  );
}
