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
import SidebarFolderIcon from "./SidebarFolderIcon";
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

export function FileIcon({ kind, size = 15, className }) {
  const Icon = fileIcons[kind] || Paperclip;
  return <Icon data-file-kind={kind} className={className} size={size} />;
}

const ROW = 24;
const INDENT = 19;
const BUFFER = 8;
const Entry = memo(function Entry({
  entry,
  index,
  query,
  selected,
  active,
  dragOver,
  collapsed,
  hasChildren,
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
  const dir = entry.kind === "folder";
  const displayLabel = query
    ? entry.name
    : dir ||
        /\.canvas$/i.test(entry.name) ||
        ["attachment", "pdf", "html"].includes(entry.kind)
      ? leaf(entry.name)
      : title(entry.name);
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
  const iconColor = folderHl?.style === "solid"
    ? folderHl.foreground
    : Object.hasOwn(folderColors, entry.name) ? folderColors[entry.name] : undefined;
  const depth = query ? 0 : entry.name.split("/").length - 1;
  const Chevron = collapsed ? ChevronRight : ChevronDown;
  return (
    <div
      key={entry.name}
      draggable={!busy}
      onDragStart={(e) => {
        if (!selected) actions.current.selection.only(entry.name);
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
      style={{
        ...rowStyle,
        "--entry-indent": depth * INDENT + "px",
        ...(index == null ? {} : { gridRow: 1, marginTop: index * ROW }),
      }}
      data-path={entry.name}
      data-selected={selected || undefined}
      className={
        "entry-row" +
        (active ? " active" : "") +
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
            left: 7 + projectGuide.depth * INDENT,
            backgroundColor: hexToRgba(projectGuide.color, dark ? 0.62 : 0.5),
          }}
        />
      )}
      <button
        aria-disabled={busy}
        aria-pressed={selected}
        title={entry.name}
        className={"entry kind-" + entry.kind + (active ? " active" : "")}
        aria-expanded={hasChildren ? !collapsed : undefined}
        onClick={(event) => {
          if (busy || !actions.current.selection.click(event, entry.name)) return;
          if (dir) {
            setSelectedFolder(entry.name);
            if (!hasChildren) return;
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
        <span className="entry-content">
          {hasChildren && (
            <Chevron className="entry-chevron" size={16} strokeWidth={1.6} />
          )}
          {dir ? (
            <SidebarFolderIcon color={iconColor} />
          ) : (
            <FileIcon kind={entry.kind} className="sidebar-file-icon" size={16} />
          )}
          <span>{displayLabel}</span>
        </span>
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
  expandableFolders,
  visible,
  active,
  selection,
  trash,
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
  actions.current = { navigate, openEntryContextMenu, selection };
  const [range, setRange] = useState([0, 40]);
  const [focused, setFocused] = useState(null);
  const large = visible.length > 100;
  useLayoutEffect(() => {
    const nav = list.current.parentElement;
    nav.scrollTo(0, 0);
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
      className={query ? "file-results" : "file-tree"}
      style={{
        "--entry-height": ROW + "px",
        "--tree-step": INDENT + "px",
        ...(large ? { height: visible.length * ROW } : {}),
      }}
      onFocus={(e) => setFocused(e.target.closest("[data-path]")?.dataset.path)}
      onBlur={() => setFocused(null)}
      onKeyDown={event => selection.keyDown(event, trash)}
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
            selected={selection.paths.has(name)}
            dragOver={dragOverTarget?.name === name ? dragOverTarget.position : undefined}
            actions={actions}
            collapsed={collapsed.has(name)}
            hasChildren={expandableFolders.has(name)}
            query={query}
            {...common}
          />
        );
      })}
    </div>
  );
}
