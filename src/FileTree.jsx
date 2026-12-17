import React, { memo, useLayoutEffect, useRef, useState } from "react";
import {
  ChevronRight,
  ChevronDown,
  MoreHorizontal,
  Paperclip,
  Film,
  Folder,
  LayoutGrid,
  PenTool,
  FileText,
  FileCode2,
  FileSpreadsheet,
  NotebookPen,
  Sigma,
} from "lucide-react";
import { t } from "../desktop/i18n.mjs";
import {
  findAncestorProjectGuide,
  hexToRgba,
  resolveFolderHighlight,
} from "./sidebarPreferences";

export const leaf = (path) => path?.split("/").pop() || "";
export const title = (path) =>
  leaf(path).replace(/\.(?:md|markdown|excalidraw|ipynb|sboard|canvas)$/i, "");
export const fileIcons = {
  folder: Folder,
  board: LayoutGrid,
  notebook: NotebookPen,
  drawing: PenTool,
  note: FileText,
  html: FileCode2,
  latex: Sigma,
  pdf: FileSpreadsheet,
  word: FileText,
  video: Film,
  attachment: Paperclip,
};

const ROW = 31;
const BUFFER = 8;
const Entry = memo(function Entry({
  entry,
  index,
  query,
  selected,
  active,
  dragOver,
  collapsed,
  busy,
  dark,
  folderColors,
  folderHighlights,
  accent,
  actions,
  setDraggedEntry,
  setDragOverTarget,
  setSelectedFolder,
  collapse,
}) {
  const Icon = fileIcons[entry.kind] || Paperclip,
    dir = entry.kind === "folder";
  const displayLabel = query
    ? entry.name
    : dir ||
        /\.canvas$/i.test(entry.name) ||
        ["attachment", "pdf", "html"].includes(entry.kind)
      ? leaf(entry.name)
      : title(entry.name);
  const isFolderSelected = dir && selected;
  const folderHl = dir
    ? resolveFolderHighlight(entry.name, folderColors, folderHighlights, accent)
    : null;
  const projectGuide = !query
    ? findAncestorProjectGuide(
        entry.name,
        folderColors,
        folderHighlights,
        accent,
      )
    : null;
  const rowStyle = folderHl
    ? folderHl.style === "solid"
      ? {
          "--folder-hl-color": folderHl.color,
          "--folder-hl-bg": folderHl.color,
          "--folder-hl-fg": folderHl.foreground,
        }
      : {
          "--folder-hl-color": folderHl.color,
          "--folder-hl-bg": folderHl.style === "grouped"
            ? hexToRgba(folderHl.color, dark ? 0.22 : 0.14)
            : undefined,
        }
    : undefined;
  const iconStyle = dir
    ? folderHl?.style === "solid"
      ? { color: folderHl.foreground }
      : Object.hasOwn(folderColors, entry.name)
        ? { color: folderColors[entry.name] }
        : undefined
    : undefined;
  return (
    <div
      key={entry.name}
      draggable={!busy}
      onDragStart={(e) => {
        setDraggedEntry(entry);
        e.dataTransfer.effectAllowed = "copyMove";
        e.dataTransfer.setData("text/plain", entry.name);
        e.dataTransfer.setData(
          "application/x-solaris-entry",
          JSON.stringify({ name: entry.name, kind: entry.kind }),
        );
      }}
      onDragEnd={() => {
        setDraggedEntry(null);
        setDragOverTarget(null);
      }}
      data-folder={dir ? entry.name : undefined}
      data-drop={dragOver}
      data-folder-highlight={folderHl ? folderHl.style : undefined}
      data-project-guide={projectGuide ? "true" : undefined}
      style={
        index == null
          ? rowStyle
          : {
              ...rowStyle,
              position: "absolute",
              top: index * ROW,
              width: "100%",
            }
      }
      data-path={entry.name}
      className={
        "entry-row" +
        (active ? " active" : "") +
        (isFolderSelected ? " folder-selected" : "") +
        (folderHl ? " folder-hl-" + folderHl.style : "") +
        (dragOver === "inside" ? " drag-over" : "")
      }
      onContextMenu={(e) => actions.current.openEntryContextMenu(e, entry)}
    >
      {projectGuide && (
        <span
          className="entry-project-guide"
          aria-hidden="true"
          style={{
            left: 14 + Math.min(8, projectGuide.depth) * 12,
            backgroundColor: hexToRgba(projectGuide.color, dark ? 0.62 : 0.5),
          }}
        />
      )}
      <button
        aria-disabled={busy}
        title={entry.name}
        className={"entry kind-" + entry.kind + (active ? " active" : "")}
        style={{
          paddingLeft:
            10 +
            (query ? 0 : Math.min(8, entry.name.split("/").length - 1)) * 12,
        }}
        onClick={() => {
          if (busy) return;
          if (dir) {
            setSelectedFolder(entry.name);
            collapse((old) => {
              const next = new Set(old);
              if (!next.delete(entry.name)) next.add(entry.name);
              return next;
            });
          } else {
            actions.current.navigate(entry.name);
          }
        }}
      >
        {dir &&
          (collapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />)}
        <Icon className="sidebar-file-icon" size={15} style={iconStyle} />
        <span>{displayLabel}</span>
      </button>
      <button
        type="button"
        className="entry-more"
        title={t("Ações de ") + leaf(entry.name)}
        aria-label={t("Ações de ") + entry.name}
        onClick={(e) => actions.current.openEntryContextMenu(e, entry)}
      >
        <MoreHorizontal size={14} />
      </button>
    </div>
  );
});

export default function FileTree({
  visible,
  active,
  selectedFolder,
  draggedPath,
  dragOverTarget,
  collapsed,
  query,
  navigate,
  openEntryContextMenu,
  ...common
}) {
  const list = useRef(null),
    actions = useRef();
  actions.current = { navigate, openEntryContextMenu };
  const [range, setRange] = useState([0, 40]);
  const [focused, setFocused] = useState(null);
  const large = visible.length > 100;
  useLayoutEffect(() => {
    const nav = list.current.parentElement;
    nav.scrollTop = 0;
  }, [query]);
  useLayoutEffect(() => {
    if (!large) return;
    const nav = list.current.parentElement;
    function update() {
      const start = Math.max(0, Math.floor(nav.scrollTop / ROW) - BUFFER);
      const end = Math.ceil((nav.scrollTop + nav.clientHeight) / ROW) + BUFFER;
      setRange((old) =>
        old[0] === start && old[1] === end ? old : [start, end],
      );
    }
    const observer = new ResizeObserver(update);
    observer.observe(nav);
    nav.addEventListener("scroll", update);
    update();
    return () => {
      nav.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, [large, visible]);
  const start = large ? range[0] : 0;
  const indices = (large ? visible.slice(...range) : visible).map(
    (_, i) => start + i,
  );
  if (large) {
    for (const keep of [focused, draggedPath]) {
      if (!keep) continue;
      const i = visible.findIndex((entry) => entry.name === keep);
      if (i >= 0 && !indices.includes(i)) indices.push(i);
    }
    indices.sort((a, b) => a - b);
  }
  return (
    <div
      ref={list}
      style={
        large
          ? { position: "relative", height: visible.length * ROW }
          : undefined
      }
      onFocus={(e) => setFocused(e.target.closest("[data-path]")?.dataset.path)}
      onBlur={() => setFocused(null)}
    >
      {indices.map((i) => {
        const entry = visible[i],
          name = entry.name;
        return (
          <Entry
            key={name}
            entry={entry}
            index={large ? i : null}
            active={active === name}
            selected={selectedFolder === name}
            dragOver={dragOverTarget?.name === name ? dragOverTarget.position : undefined}
            actions={actions}
            collapsed={collapsed.has(name)}
            query={query}
            {...common}
          />
        );
      })}
    </div>
  );
}
