import React, {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AlignStartHorizontal,
  AlignStartVertical,
  Code2,
  Columns3,
  Copy,
  ExternalLink,
  FileCode2,
  FileText,
  GitFork,
  Grid2x2,
  Hand,
  Image as ImageIcon,
  LayoutGrid,
  Link2,
  Magnet,
  Maximize,
  Minimize2,
  MousePointer2,
  Palette,
  Pencil,
  PenTool,
  Redo2,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
  FileSpreadsheet,
  X,
} from "lucide-react";
import {
  alignNodes,
  freePosition,
  hasOverlap,
  limitMove,
  resizeBox,
  moveGroup,
  nodesInRect,
  separateBoxes,
} from "./boardLayout.mjs";
import { detectPastedBoardContent } from "./boardPaste.mjs";
import BoxTitleSettings, { normalizeTitleStyle, titleFontFamily } from "./BoxTitleSettings";
import Preview, { Diagram, LocalImage } from "./Preview";
import ExcalidrawPreview, { emptyExcalidrawScene } from "./ExcalidrawPreview";
import { getViewState, patchViewState } from "./viewState";

const Drawing = lazy(() => import("./Drawing"));

export function vaultFileUrl(vaultId, filePath) {
  return (
    "solaris://vault/" +
    encodeURIComponent(vaultId) +
    "/" +
    filePath
      .split("/")
      .map(encodeURIComponent)
      .join("/")
  );
}

const BOX_META = {
  excalidraw: { label: "Excalidraw", color: "#7c3aed", Icon: PenTool },
  markdown: { label: "Markdown", color: "#2563eb", Icon: FileText },
  image: { label: "Imagem", color: "#0d9488", Icon: ImageIcon },
  pdf: { label: "PDF", color: "#dc2626", Icon: FileSpreadsheet },
  html: { label: "HTML", color: "#059669", Icon: FileCode2 },
  mermaid: { label: "Mermaid", color: "#d97706", Icon: GitFork },
};

function normalizeNode(raw, index) {
  let type = raw.type;
  if (type === "text") type = "markdown";
  if (type === "file") {
    const f = (raw.file || "").toLowerCase();
    if (f.endsWith(".excalidraw")) type = "excalidraw";
    else if (f.endsWith(".pdf")) type = "pdf";
    else if (f.endsWith(".html") || f.endsWith(".htm")) type = "html";
    else if (/\.(png|jpe?g|webp|gif|avif|svg)$/.test(f)) type = "image";
    else type = "markdown";
  }
  if (!BOX_META[type]) type = "markdown";
  const customTitle = raw.customTitle === true;
  const fallbackTitle = raw.file ? raw.file.split("/").pop() : BOX_META[type].label;
  return {
    id: raw.id || "node-" + index + "-" + Math.random().toString(36).slice(2, 7),
    type,
    titleStyle: normalizeTitleStyle(raw.titleStyle),
    customTitle,
    title: typeof raw.title === "string" && (raw.title || customTitle) ? raw.title : fallbackTitle,
    x: Number.isFinite(raw.x) ? raw.x : 40 + (index % 3) * 340,
    y: Number.isFinite(raw.y) ? raw.y : 40 + Math.floor(index / 3) * 280,
    width: Number.isFinite(raw.width) ? raw.width : type === "excalidraw" ? 420 : 320,
    height: Number.isFinite(raw.height) ? raw.height : type === "excalidraw" ? 300 : 240,
    text: typeof raw.text === "string" ? raw.text : "",
    file: typeof raw.file === "string" ? raw.file : "",
    scene: raw.scene || null,
    backgroundColor: /^#[0-9a-f]{6}$/i.test(raw.backgroundColor) ? raw.backgroundColor : "",
    caption: typeof raw.caption === "string" ? raw.caption : "",
    allowScripts: Boolean(raw.allowScripts),
    diagramZoom: Number.isFinite(raw.diagramZoom)
      ? Math.max(0.4, Math.min(3, raw.diagramZoom))
      : 1,
  };
}

const RESIZE_DIRECTIONS = ["n", "e", "s", "w", "ne", "se", "sw", "nw"];

const BG_PATTERNS = [
  { id: "dots", label: "Pontilhado" },
  { id: "grid", label: "Quadriculado" },
  { id: "lined", label: "Pautado" },
  { id: "stripes", label: "Listrado" },
  { id: "diagonal", label: "Diagonal" },
  { id: "plain", label: "Sem nada" },
];

const BG_COLORS = [
  { label: "Tema (Automático)", value: "" },
  { label: "Papel Creme", value: "#fdfbf5" },
  { label: "Branco Puro", value: "#ffffff" },
  { label: "Sépia", value: "#f6eedf" },
  { label: "Menta", value: "#eef6f1" },
  { label: "Azul Blueprint", value: "#eef4fb" },
  { label: "Lavanda", value: "#f4f1fa" },
  { label: "Grafite", value: "#1e2024" },
  { label: "Quadro-negro", value: "#1b2620" },
  { label: "Azul Marinho", value: "#142238" },
];

function ColorSwatches({ value, dark, onChange }) {
  return (
    <div className="bg-color-row">
      {BG_COLORS.map((color) => (
        <button
          key={color.label}
          type="button"
          className={`bg-color-swatch${(value || "") === color.value ? " active" : ""}${color.value ? "" : " auto"}`}
          style={color.value ? { background: color.value } : undefined}
          title={color.label}
          aria-label={color.label}
          aria-pressed={(value || "") === color.value}
          onClick={() => onChange(color.value)}
        >
          {!color.value && "A"}
        </button>
      ))}
      <label className="bg-color-custom" title="Escolher cor personalizada">
        <input
          type="color"
          aria-label="Cor personalizada do fundo"
          value={value || (dark ? "#222420" : "#fdfcf9")}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
    </div>
  );
}

function BoxColorPicker({ color, dark, onChange }) {
  const id = useId();
  const popover = useRef(null);
  return (
    <>
      <button type="button" className="icon" popovertarget={id}
        aria-label="Cor de fundo do box" title="Cor de fundo do box">
        <Palette size={14} />
      </button>
      <div id={id} ref={popover} popover="auto" className="box-popover"
        role="group" aria-label="Escolher cor do box" onMouseDown={(e) => e.stopPropagation()}>
        <ColorSwatches value={color} dark={dark} onChange={(value) => {
          if (value !== color) onChange(value);
          popover.current?.hidePopover();
        }} />
      </div>
    </>
  );
}

function isDarkHex(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex || "")) return null;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b < 135;
}

export function buildBoardBgStyle(bg, fallbackPattern, systemDark, scale = 1) {
  const pattern = bg?.pattern || fallbackPattern || "dots";
  const color = bg?.color || "";
  const baseSpacing = Math.max(12, Math.min(48, Number(bg?.spacing) || 22));
  const spacing = Math.max(8, +(baseSpacing * scale).toFixed(2));
  const opacity = Math.max(0.05, Math.min(0.35, Number(bg?.opacity) || 0.14));

  const darkSurface = color ? isDarkHex(color) : systemDark;
  const ink = darkSurface
    ? `rgba(255, 255, 255, ${opacity})`
    : `rgba(32, 34, 30, ${opacity})`;
  const stripeInk = darkSurface
    ? `rgba(255, 255, 255, ${(opacity * 0.45).toFixed(3)})`
    : `rgba(32, 34, 30, ${(opacity * 0.4).toFixed(3)})`;

  const style = {};
  if (color) style.backgroundColor = color;

  if (pattern === "plain") {
    style.backgroundImage = "none";
  } else if (pattern === "dots") {
    style.backgroundImage = `radial-gradient(circle, ${ink} 1.4px, transparent 1.4px)`;
    style.backgroundSize = `${spacing}px ${spacing}px`;
  } else if (pattern === "grid") {
    style.backgroundImage = `linear-gradient(to right, ${ink} 1px, transparent 1px), linear-gradient(to bottom, ${ink} 1px, transparent 1px)`;
    style.backgroundSize = `${spacing}px ${spacing}px`;
  } else if (pattern === "lined") {
    style.backgroundImage = `linear-gradient(to bottom, transparent calc(100% - 1px), ${ink} 100%)`;
    style.backgroundSize = `100% ${spacing}px`;
  } else if (pattern === "stripes") {
    style.backgroundImage = `repeating-linear-gradient(90deg, transparent 0px, transparent ${spacing}px, ${stripeInk} ${spacing}px, ${stripeInk} ${spacing * 2}px)`;
  } else if (pattern === "diagonal") {
    style.backgroundImage = `repeating-linear-gradient(-45deg, transparent 0px, transparent ${spacing - 1}px, ${ink} ${spacing - 1}px, ${ink} ${spacing}px)`;
  }
  return style;
}

export function parseBoard(rawContent) {
  try {
    const parsed = JSON.parse(rawContent || "{}");
    const nodes = Array.isArray(parsed.nodes)
      ? parsed.nodes.map((n, i) => normalizeNode(n, i))
      : [];
    const edges = Array.isArray(parsed.edges)
      ? parsed.edges
          .filter((e) => e && e.fromNode && e.toNode)
          .map((e, i) => ({
            id: e.id || "edge-" + i,
            fromNode: e.fromNode,
            toNode: e.toNode,
            label: e.label || "",
          }))
      : [];
    const rawBg = parsed.background && typeof parsed.background === "object"
      ? parsed.background
      : {};
    return {
      version: parsed.version || 1,
      type: "solaris-board",
      title: parsed.title || "Quadro",
      layout: parsed.layout === "grid" ? "grid" : "canvas",
      background: {
        pattern: BG_PATTERNS.some((p) => p.id === rawBg.pattern)
          ? rawBg.pattern
          : "",
        color: typeof rawBg.color === "string" ? rawBg.color : "",
        spacing: Number.isFinite(rawBg.spacing) ? rawBg.spacing : 22,
        opacity: Number.isFinite(rawBg.opacity) ? rawBg.opacity : 0.14,
      },
      nodes,
      edges,
    };
  } catch {
    return null;
  }
}

function LinkedHtmlBox({ vault, file, inlineHtml, allowScripts }) {
  const [content, setContent] = useState(inlineHtml || "");
  useEffect(() => {
    let active = true;
    if (!file) {
      setContent(inlineHtml || "");
      return;
    }
    window.solaris
      .read(vault, file)
      .then((res) => {
        if (active && typeof res?.content === "string") setContent(res.content);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [vault, file, inlineHtml]);

  if (!content.trim()) {
    return (
      <div className="box-placeholder">
        <span>HTML vazio — edite o código ou vincule um arquivo .html</span>
      </div>
    );
  }
  return (
    <iframe
      title={file || "Box HTML"}
      className="board-iframe"
      sandbox={allowScripts ? "allow-scripts" : ""}
      srcDoc={content}
    />
  );
}

export default function Board({
  initial,
  file,
  vault,
  vaultName,
  entries,
  dark,
  boardBg = "dots",
  change,
  navigate,
  notify,
}) {
  const parsedInitial = useMemo(() => parseBoard(initial), [initial]);
  const savedBoardView = useRef(getViewState(vaultName, file));
  const [board, setBoard] = useState(parsedInitial);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [editingId, setEditingId] = useState(null);
  const [expandedExcalidrawId, setExpandedExcalidrawId] = useState(null);
  const [connectMode, setConnectMode] = useState(false);
  const [connectFrom, setConnectFrom] = useState(null);
  const [pointerTool, setPointerTool] = useState("select"); // "select" | "pan"
  const [snapToGrid, setSnapToGrid] = useState(false);
  const [marquee, setMarquee] = useState(null); // { x1, y1, x2, y2 }
  const [undoStack, setUndoStack] = useState([]);
  const [redoStack, setRedoStack] = useState([]);
  const [zoom, setZoom] = useState(
    Number.isFinite(savedBoardView.current?.zoom)
      ? Math.max(0.25, Math.min(3, savedBoardView.current.zoom))
      : 1,
  );
  const [panning, setPanning] = useState(false);
  const [spaceDown, setSpaceDown] = useState(false);
  const [bgMenuOpen, setBgMenuOpen] = useState(false);

  const viewportRef = useRef(null);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const selectedIdsRef = useRef(selectedIds);
  selectedIdsRef.current = selectedIds;
  const snapRef = useRef(snapToGrid);
  snapRef.current = snapToGrid;
  const pendingZoomAnchorRef = useRef(null);
  const panRef = useRef(null);
  const marqueeRef = useRef(null);
  const lastPointerRef = useRef(null);
  const pasteNodeRef = useRef(null);

  const clampZoom = (z) => Math.max(0.25, Math.min(3, +z.toFixed(3)));

  const zoomAt = useCallback((nextZoomRaw, clientX, clientY) => {
    const vp = viewportRef.current;
    const prevZoom = zoomRef.current;
    const nextZoom = clampZoom(nextZoomRaw);
    if (Math.abs(nextZoom - prevZoom) < 0.001) return;
    if (vp) {
      const rect = vp.getBoundingClientRect();
      const offsetX =
        typeof clientX === "number" ? clientX - rect.left : rect.width / 2;
      const offsetY =
        typeof clientY === "number" ? clientY - rect.top : rect.height / 2;
      pendingZoomAnchorRef.current = {
        worldX: (vp.scrollLeft + offsetX) / prevZoom,
        worldY: (vp.scrollTop + offsetY) / prevZoom,
        offsetX,
        offsetY,
        nextZoom,
      };
    }
    setZoom(nextZoom);
  }, []);

  const stepZoom = useCallback(
    (delta) => {
      const target = Math.round((zoomRef.current + delta) * 10) / 10;
      zoomAt(target);
    },
    [zoomAt],
  );

  const fitToView = useCallback(() => {
    const vp = viewportRef.current;
    const nodes = boardRef.current?.nodes || [];
    if (!vp) return;
    if (!nodes.length || boardRef.current?.layout === "grid") {
      zoomAt(1);
      return;
    }
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const n of nodes) {
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + n.width);
      maxY = Math.max(maxY, n.y + n.height);
    }
    const pad = 48;
    const contentW = Math.max(200, maxX - minX + pad * 2);
    const contentH = Math.max(200, maxY - minY + pad * 2);
    const fitZoom = clampZoom(
      Math.min(vp.clientWidth / contentW, (vp.clientHeight - 64) / contentH, 1.25),
    );
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    pendingZoomAnchorRef.current = {
      worldX: centerX,
      worldY: centerY,
      offsetX: vp.clientWidth / 2,
      offsetY: (vp.clientHeight - 40) / 2,
      nextZoom: fitZoom,
    };
    setZoom(fitZoom);
  }, [zoomAt]);

  useLayoutEffect(() => {
    const anchor = pendingZoomAnchorRef.current;
    const vp = viewportRef.current;
    if (!anchor || !vp) return;
    pendingZoomAnchorRef.current = null;
    vp.scrollLeft = Math.max(0, Math.round(anchor.worldX * zoom - anchor.offsetX));
    vp.scrollTop = Math.max(0, Math.round(anchor.worldY * zoom - anchor.offsetY));
    patchViewState(vaultName, file, {
      zoom,
      scrollLeft: vp.scrollLeft,
      scrollTop: vp.scrollTop,
    });
  }, [zoom, vaultName, file]);

  // Pinch-to-zoom (Mac trackpad ctrlKey wheel) + Cmd/Ctrl+Scroll zoom from ANYWHERE on the board
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const onWheel = (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      // Smooth exponential zoom anchored directly under the cursor
      const factor = Math.exp(-e.deltaY * 0.008);
      zoomAt(zoomRef.current * factor, e.clientX, e.clientY);
    };
    vp.addEventListener("wheel", onWheel, { passive: false });
    return () => vp.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  // Keyboard shortcuts: zoom, undo/redo, select-all, duplicate, delete, arrow nudge, V/H tools, Space pan
  useEffect(() => {
    const isTyping = (target) =>
      target &&
      (target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        target.isContentEditable);

    const onKeyDown = (e) => {
      if (expandedExcalidrawId) return;
      const typing = isTyping(e.target);

      if (e.code === "Space" && !typing) {
        setSpaceDown(true);
      }

      if (e.metaKey || e.ctrlKey) {
        const k = e.key.toLowerCase();
        if (e.key === "=" || e.key === "+") {
          e.preventDefault();
          stepZoom(0.15);
          return;
        }
        if (e.key === "-") {
          e.preventDefault();
          stepZoom(-0.15);
          return;
        }
        if (e.key === "0") {
          e.preventDefault();
          zoomAt(1);
          return;
        }
        if (!typing && k === "a") {
          e.preventDefault();
          setSelectedIds(new Set((boardRef.current?.nodes || []).map((n) => n.id)));
          return;
        }
        if (!typing && k === "d" && selectedIdsRef.current.size > 0) {
          e.preventDefault();
          duplicateSelectionRef.current?.();
          return;
        }
        if (!typing && k === "z") {
          e.preventDefault();
          if (e.shiftKey) redoRef.current?.();
          else undoRef.current?.();
          return;
        }
      }

      if (typing) return;

      if (e.shiftKey && e.key === "!") {
        e.preventDefault();
        fitToView();
      } else if (e.key === "Escape") {
        setSelectedIds(new Set());
        setConnectMode(false);
        setConnectFrom(null);
      } else if (e.key.toLowerCase() === "v" && !e.metaKey && !e.ctrlKey) {
        setPointerTool("select");
      } else if (e.key.toLowerCase() === "h" && !e.metaKey && !e.ctrlKey) {
        setPointerTool("pan");
      } else if (
        (e.key === "Backspace" || e.key === "Delete") &&
        selectedIdsRef.current.size > 0
      ) {
        e.preventDefault();
        removeSelectionRef.current?.();
      } else if (
        ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key) &&
        selectedIdsRef.current.size > 0
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 40 : 10;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        nudgeSelectionRef.current?.(dx, dy);
      }
    };
    const onKeyUp = (e) => {
      if (e.code === "Space") setSpaceDown(false);
    };
    const onBlur = () => setSpaceDown(false);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    const onPaste = (e) => {
      if (expandedExcalidrawId || isTyping(e.target)) return;
      const raw = e.clipboardData?.getData("text/plain");
      if (!raw || !raw.trim()) return;
      const detected = detectPastedBoardContent(raw);
      if (!detected) return;
      e.preventDefault();
      pasteNodeRef.current?.(detected);
    };
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("paste", onPaste);
    };
  }, [expandedExcalidrawId, stepZoom, zoomAt, fitToView]);

  // Pan & Marquee selection drag handlers
  useEffect(() => {
    const onMove = (e) => {
      const vp = viewportRef.current;
      if (!vp) return;
      const p = panRef.current;
      if (p) {
        vp.scrollLeft = Math.max(0, p.scrollLeft - (e.clientX - p.startX));
        vp.scrollTop = Math.max(0, p.scrollTop - (e.clientY - p.startY));
        return;
      }
      const m = marqueeRef.current;
      if (m) {
        const rect = vp.getBoundingClientRect();
        const wx = (vp.scrollLeft + (e.clientX - rect.left)) / zoomRef.current;
        const wy = (vp.scrollTop + (e.clientY - rect.top)) / zoomRef.current;
        const nextRect = { x1: m.x1, y1: m.y1, x2: wx, y2: wy };
        m.moved = m.moved || Math.abs(wx - m.x1) > 4 || Math.abs(wy - m.y1) > 4;
        setMarquee(nextRect);
        const hits = nodesInRect(boardRef.current?.nodes || [], nextRect);
        const nextSel = m.additive ? new Set([...m.baseSelection, ...hits]) : new Set(hits);
        setSelectedIds(nextSel);
      }
    };
    const onUp = () => {
      if (panRef.current) {
        panRef.current = null;
        setPanning(false);
      }
      if (marqueeRef.current) {
        const m = marqueeRef.current;
        marqueeRef.current = null;
        setMarquee(null);
        if (!m.moved && !m.additive) {
          setSelectedIds(new Set());
        }
      }
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, []);
  useEffect(() => {
    const vp = viewportRef.current;
    const s = savedBoardView.current;
    if (vp && s) {
      if (Number.isFinite(s.scrollLeft)) vp.scrollLeft = s.scrollLeft;
      if (Number.isFinite(s.scrollTop)) vp.scrollTop = s.scrollTop;
    }
    return () => {
      if (viewportRef.current) {
        patchViewState(vaultName, file, {
          scrollLeft: Math.round(viewportRef.current.scrollLeft),
          scrollTop: Math.round(viewportRef.current.scrollTop),
        });
      }
    };
  }, [vaultName, file]);

  useEffect(() => {
    patchViewState(vaultName, file, { zoom });
  }, [vaultName, file, zoom]);
  const newBoxRef = useRef(null);
  const needsSeparation = useMemo(() => hasOverlap(board?.nodes || []), [board?.nodes]);
  const canvasWidth = () => (viewportRef.current?.clientWidth || 1100) / zoom;
  useEffect(() => {
    if (!newBoxRef.current) return;
    viewportRef.current?.querySelector(".board-box.selected")?.scrollIntoView({
      block: "nearest", inline: "nearest",
    });
    newBoxRef.current = null;
  }, [selectedIds]);
  const interactionRef = useRef(null);
  const bgMenuRef = useRef(null);
  const boardRef = useRef(board);
  boardRef.current = board;
  const undoRef = useRef(null);
  const redoRef = useRef(null);
  const duplicateSelectionRef = useRef(null);
  const removeSelectionRef = useRef(null);
  const nudgeSelectionRef = useRef(null);

  useEffect(() => {
    if (!bgMenuOpen) return;
    const closeOutside = (e) => {
      if (bgMenuRef.current && !bgMenuRef.current.contains(e.target)) {
        setBgMenuOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === "Escape") setBgMenuOpen(false);
    };
    window.addEventListener("mousedown", closeOutside, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", closeOutside, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [bgMenuOpen]);

  const commit = (updater, recordUndo = true) => {
    setBoard((prev) => {
      if (!prev) return prev;
      if (recordUndo) {
        setUndoStack((u) => [...u.slice(-39), prev]);
        setRedoStack([]);
      }
      const next = typeof updater === "function" ? updater(prev) : updater;
      change(JSON.stringify(next, null, 2));
      return next;
    });
  };

  const handleUndo = () => {
    if (!undoStack.length) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((u) => u.slice(0, -1));
    setRedoStack((r) => [...r, boardRef.current]);
    setBoard(prev);
    change(JSON.stringify(prev, null, 2));
  };

  const handleRedo = () => {
    if (!redoStack.length) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, boardRef.current]);
    setBoard(next);
    change(JSON.stringify(next, null, 2));
  };
  undoRef.current = handleUndo;
  redoRef.current = handleRedo;

  useEffect(() => {
    const onMove = (e) => {
      const act = interactionRef.current;
      if (!act || !e.isPrimary) return;
      const dx = (e.clientX - act.startX) / act.zoom;
      const dy = (e.clientY - act.startY) / act.zoom;
      act.moved = act.moved || Math.abs(dx) > 1 || Math.abs(dy) > 1;
      const snap = snapRef.current ? 20 : 0;

      if (act.kind === "group-drag") {
        setBoard((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            nodes: moveGroup(act.origNodes, act.selectedSet, dx, dy, snap),
          };
        });
        return;
      }

      setBoard((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          nodes: prev.nodes.map((n) => {
            if (n.id !== act.id) return n;
            if (act.kind === "resize") {
              const bounds = resizeBox(act.original, prev.nodes, act.direction, dx, dy);
              return { ...n, ...bounds };
            }
            let nextX = Math.max(12, Math.round(act.origX + dx));
            let nextY = Math.max(12, Math.round(act.origY + dy));
            if (snap) {
              nextX = Math.max(12, Math.round(nextX / snap) * snap);
              nextY = Math.max(12, Math.round(nextY / snap) * snap);
            }
            return limitMove(n, prev.nodes, { x: nextX, y: nextY });
          }),
        };
      });
    };
    const onUp = (e) => {
      const act = interactionRef.current;
      if (!act || !e.isPrimary) return;
      interactionRef.current = null;
      if (act.moved && act.snapshot) {
        setUndoStack((u) => [...u.slice(-39), act.snapshot]);
        setRedoStack([]);
      }
      if (boardRef.current) {
        change(JSON.stringify(boardRef.current, null, 2));
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [change]);

  if (!board) {
    return (
      <div className="empty">
        O arquivo não contém um quadro Solaris (.sboard/.canvas) válido.
      </div>
    );
  }

  const imageEntries = entries.filter(
    (e) => e.kind === "attachment" && /\.(png|jpe?g|webp|gif|avif|svg)$/i.test(e.name),
  );
  const pdfEntries = entries.filter((e) => e.kind === "pdf");
  const htmlEntries = entries.filter((e) => e.kind === "html");
  const drawingEntries = entries.filter((e) => e.kind === "drawing");

  const addNode = (type, atPoint = null) => {
    const count = board.nodes.length;
    const defaults = {
      excalidraw: {
        title: `Desenho ${count + 1}`,
        width: 440,
        height: 310,
        scene: emptyExcalidrawScene(),
        file: "",
      },
      markdown: {
        title: `Nota ${count + 1}`,
        width: 320,
        height: 240,
        text: "### Novo bloco\n\n- [ ] Escreva suas ideias\n- [ ] Conecte com outras notas usando `[[Nota]]`",
      },
      image: {
        title: imageEntries[0]?.name.split("/").pop() || "Imagem",
        width: 300,
        height: 260,
        file: imageEntries[0]?.name || "",
        caption: "",
      },
      pdf: {
        title: pdfEntries[0]?.name.split("/").pop() || "Documento PDF",
        width: 380,
        height: 340,
        file: pdfEntries[0]?.name || "",
      },
      html: {
        title: `Bloco HTML ${count + 1}`,
        width: 360,
        height: 260,
        file: "",
        text: `<div style="font-family:-apple-system,sans-serif;padding:12px;">\n  <h3 style="margin:0 0 8px;">Widget HTML</h3>\n  <p style="margin:0;opacity:0.8;">Conteúdo HTML embutido neste box do quadro.</p>\n</div>`,
      },
      mermaid: {
        title: `Diagrama ${count + 1}`,
        width: 360,
        height: 250,
        text: "flowchart LR\n  A[Ideia] --> B[Quadro]\n  B --> C[PDF / HTML]",
      },
    };
    const id = "box-" + crypto.randomUUID().slice(0, 8);
    const node = normalizeNode(
      {
        id,
        type,
        ...defaults[type],
      },
      count,
    );
    const width = canvasWidth();
    commit((prev) => {
      let placed;
      if (atPoint) {
        const candidate = {
          ...node,
          x: Math.max(12, Math.round(atPoint.x - node.width / 2)),
          y: Math.max(12, Math.round(atPoint.y - 40)),
        };
        placed = hasOverlap([...prev.nodes, candidate])
          ? { ...node, ...freePosition(prev.nodes, node, width) }
          : candidate;
      } else {
        placed = { ...node, ...freePosition(prev.nodes, node, width) };
      }
      return {
        ...prev,
        nodes: [...prev.nodes, placed],
      };
    });
    if (!atPoint) newBoxRef.current = id;
    setSelectedIds(new Set([id]));
    if (type === "markdown" || type === "mermaid") setEditingId(id);
  };

  const updateNode = (id, patch, recordUndo = false) => {
    commit((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
    }), recordUndo);
  };

  const removeNodes = (idsSet) => {
    if (!idsSet.size) return;
    commit((prev) => ({
      ...prev,
      nodes: prev.nodes.filter((n) => !idsSet.has(n.id)),
      edges: prev.edges.filter(
        (e) => !idsSet.has(e.fromNode) && !idsSet.has(e.toNode),
      ),
    }));
    setSelectedIds((prev) => new Set([...prev].filter((id) => !idsSet.has(id))));
    if (idsSet.has(editingId)) setEditingId(null);
    if (idsSet.has(expandedExcalidrawId)) setExpandedExcalidrawId(null);
  };

  const removeNode = (id) => removeNodes(new Set([id]));

  const duplicateNodes = (idsSet) => {
    if (!idsSet.size) return;
    const width = canvasWidth();
    const idMap = new Map();
    const newIds = [];
    commit((prev) => {
      const existing = [...prev.nodes];
      const added = [];
      for (const node of prev.nodes) {
        if (!idsSet.has(node.id)) continue;
        const newId = "box-" + crypto.randomUUID().slice(0, 8);
        idMap.set(node.id, newId);
        newIds.push(newId);
        const clone = {
          ...node,
          id: newId,
          title: node.title + " (cópia)",
          scene: node.scene ? structuredClone(node.scene) : null,
        };
        const pos = freePosition(existing, clone, width);
        const placed = { ...clone, ...pos };
        existing.push(placed);
        added.push(placed);
      }
      const addedEdges = prev.edges
        .filter((e) => idMap.has(e.fromNode) && idMap.has(e.toNode))
        .map((e) => ({
          ...e,
          id: "edge-" + crypto.randomUUID().slice(0, 8),
          fromNode: idMap.get(e.fromNode),
          toNode: idMap.get(e.toNode),
        }));
      return {
        ...prev,
        nodes: [...prev.nodes, ...added],
        edges: [...prev.edges, ...addedEdges],
      };
    });
    if (newIds.length) setSelectedIds(new Set(newIds));
  };

  const alignSelection = (mode) => {
    if (selectedIds.size < 2) return;
    commit((prev) => ({
      ...prev,
      nodes: alignNodes(prev.nodes, selectedIds, mode),
    }));
  };

  duplicateSelectionRef.current = () => duplicateNodes(selectedIdsRef.current);
  removeSelectionRef.current = () => removeNodes(selectedIdsRef.current);
  nudgeSelectionRef.current = (dx, dy) => {
    const sel = selectedIdsRef.current;
    if (!sel.size) return;
    commit((prev) => ({
      ...prev,
      nodes: moveGroup(prev.nodes, sel, dx, dy),
    }));
  };
  pasteNodeRef.current = async (detected) => {
    const pt = lastPointerRef.current;
    let content = detected;
    if (detected.type === "mermaid") {
      try {
        const [{ parseMermaidToExcalidraw }, { convertToExcalidrawElements }] = await Promise.all([
          import("@excalidraw/mermaid-to-excalidraw"),
          import("@excalidraw/excalidraw"),
        ]);
        const { elements, files } = await parseMermaidToExcalidraw(detected.text);
        if (!elements.length) throw new Error("O diagrama está vazio.");
        content = {
          ...detected,
          type: "excalidraw",
          scene: {
            ...emptyExcalidrawScene(),
            elements: convertToExcalidrawElements(elements, { regenerateIds: true }),
            files: files || {},
          },
        };
      } catch (error) {
        if (viewportRef.current) notify?.(`Não foi possível importar o Mermaid: ${error.message}`);
        return;
      }
      if (!viewportRef.current) return;
    }
    const id = "box-" + crypto.randomUUID().slice(0, 8);
    const node = normalizeNode(
      {
        id,
        ...content,
      },
      boardRef.current?.nodes?.length || 0,
    );
    const width = canvasWidth();
    commit((prev) => {
      let placed;
      if (pt && prev.layout === "canvas") {
        const candidate = {
          ...node,
          x: Math.max(12, Math.round(pt.x - node.width / 2)),
          y: Math.max(12, Math.round(pt.y - 40)),
        };
        placed = hasOverlap([...prev.nodes, candidate])
          ? { ...node, ...freePosition(prev.nodes, node, width) }
          : candidate;
      } else {
        placed = { ...node, ...freePosition(prev.nodes, node, width) };
      }
      return {
        ...prev,
        nodes: [...prev.nodes, placed],
      };
    });
    newBoxRef.current = id;
    setSelectedIds(new Set([id]));
    setEditingId(null);
    const labelMap = {
      excalidraw: "Desenho Excalidraw colado no quadro!",
      html: "Bloco HTML colado no quadro!",
      markdown: "Nota colada no quadro!",
    };
    notify?.(labelMap[content.type] || "Bloco colado no quadro!");
  };

  const handleNodeMouseDown = (e, nodeId) => {
    if (connectMode) {
      e.stopPropagation();
      setSelectedIds(new Set([nodeId]));
      if (!connectFrom) {
        setConnectFrom(nodeId);
        return;
      }
      if (connectFrom !== nodeId) {
        const exists = board.edges.some(
          (edge) => edge.fromNode === connectFrom && edge.toNode === nodeId,
        );
        if (!exists) {
          commit((prev) => ({
            ...prev,
            edges: [
              ...prev.edges,
              {
                id: "edge-" + crypto.randomUUID().slice(0, 8),
                fromNode: connectFrom,
                toNode: nodeId,
                label: "",
              },
            ],
          }));
        }
      }
      setConnectFrom(null);
      setConnectMode(false);
      return;
    }

    if (e.shiftKey) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (!next.delete(nodeId)) next.add(nodeId);
        return next;
      });
      return;
    }

    if (!selectedIds.has(nodeId)) {
      setSelectedIds(new Set([nodeId]));
    }
  };

  const startBoxDrag = (e, node, forceGroup = false) => {
    if (connectMode || pointerTool === "pan" || spaceDown) return;
    if (e.button !== 0) return;
    if (e.target.closest("button, input, select, textarea, .box-resize-handle")) return;
    e.preventDefault();
    e.stopPropagation();
    const curSel = selectedIdsRef.current;
    const isGroup = (forceGroup || curSel.size > 1) && curSel.has(node.id);
    if (!isGroup) {
      setSelectedIds(new Set([node.id]));
      interactionRef.current = {
        kind: "drag",
        id: node.id,
        startX: e.clientX,
        startY: e.clientY,
        origX: node.x,
        origY: node.y,
        zoom: zoomRef.current,
        snapshot: boardRef.current,
        moved: false,
      };
    } else {
      interactionRef.current = {
        kind: "group-drag",
        startX: e.clientX,
        startY: e.clientY,
        zoom: zoomRef.current,
        origNodes: boardRef.current.nodes.map((n) => ({ ...n })),
        selectedSet: new Set(curSel),
        snapshot: boardRef.current,
        moved: false,
      };
    }
  };

  const removeEdge = (edgeId) => {
    commit((prev) => ({
      ...prev,
      edges: prev.edges.filter((e) => e.id !== edgeId),
    }));
  };

  const canvasBounds = board.nodes.reduce(
    (acc, n) => ({
      w: Math.max(acc.w, n.x + n.width + 160),
      h: Math.max(acc.h, n.y + n.height + 160),
    }),
    { w: 1100, h: 720 },
  );

  const expandedNode = expandedExcalidrawId
    ? board.nodes.find((n) => n.id === expandedExcalidrawId)
    : null;

  return (
    <div className="board-root">
      <div className="board-subbar">
        <div className="segment">
          <button
            type="button"
            aria-pressed={board.layout === "canvas"}
            onClick={() => commit((prev) => ({ ...prev, layout: "canvas" }))}
          >
            <Grid2x2 size={14} />
            Canvas Livre
          </button>
          <button
            type="button"
            aria-pressed={board.layout === "grid"}
            onClick={() => commit((prev) => ({ ...prev, layout: "grid" }))}
          >
            <LayoutGrid size={14} />
            Grade Bento
          </button>
        </div>

        <div className="board-controls">
          {board.layout === "canvas" && (
            <div className="segment" role="group" aria-label="Ferramenta do cursor">
              <button
                type="button"
                aria-pressed={pointerTool === "select"}
                title="Selecionar área e mover boxes (V)"
                onClick={() => setPointerTool("select")}
              >
                <MousePointer2 size={13} />
                Selecionar
              </button>
              <button
                type="button"
                aria-pressed={pointerTool === "pan"}
                title="Arrastar tela / Pan (H ou segure Espaço)"
                onClick={() => setPointerTool("pan")}
              >
                <Hand size={13} />
                Mão
              </button>
            </div>
          )}

          <div className="zoom-group">
            <button
              type="button"
              className="icon"
              title="Desfazer (⌘Z)"
              aria-label="Desfazer no board"
              disabled={!undoStack.length}
              onClick={handleUndo}
            >
              <Undo2 size={14} />
            </button>
            <button
              type="button"
              className="icon"
              title="Refazer (⌘⇧Z)"
              aria-label="Refazer no board"
              disabled={!redoStack.length}
              onClick={handleRedo}
            >
              <Redo2 size={14} />
            </button>
          </div>

          <div className="bg-picker-wrap" ref={bgMenuRef}>
            <button
              type="button"
              className={"chip-btn" + (bgMenuOpen ? " active" : "")}
              aria-expanded={bgMenuOpen}
              aria-label="Personalizar fundo do quadro"
              onClick={() => setBgMenuOpen((v) => !v)}
            >
              <Palette size={14} />
              <span>Fundo</span>
              <span
                className="bg-dot-preview"
                style={{
                  background: board.background?.color || "var(--bg)",
                }}
              />
            </button>

            {bgMenuOpen && (
              <div
                className="bg-popover"
                role="dialog"
                aria-label="Opções de fundo do quadro"
              >
                <div className="bg-popover-section">
                  <div className="bg-popover-title">Estilo do padrão</div>
                  <div className="bg-pattern-grid">
                    {BG_PATTERNS.map((p) => {
                      const activePattern =
                        (board.background?.pattern || boardBg) === p.id;
                      const previewStyle = buildBoardBgStyle(
                        {
                          pattern: p.id,
                          color: board.background?.color || "",
                          spacing: 12,
                          opacity: 0.24,
                        },
                        p.id,
                        dark,
                      );
                      return (
                        <button
                          key={p.id}
                          type="button"
                          className={
                            "bg-pattern-tile" + (activePattern ? " active" : "")
                          }
                          aria-pressed={activePattern}
                          onClick={() =>
                            commit((prev) => ({
                              ...prev,
                              background: {
                                ...prev.background,
                                pattern: p.id,
                              },
                            }))
                          }
                        >
                          <span
                            className="bg-pattern-thumb"
                            style={previewStyle}
                          />
                          <span>{p.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="bg-popover-section">
                  <div className="bg-popover-title">Cor de fundo</div>
                  <ColorSwatches
                    value={board.background?.color}
                    dark={dark}
                    onChange={(color) => commit((prev) => ({
                      ...prev, background: { ...prev.background, color },
                    }))}
                  />
                </div>

                {(board.background?.pattern || boardBg) !== "plain" && (
                  <div className="bg-popover-section bg-sliders">
                    <label>
                      <span>
                        Espaçamento · {board.background?.spacing || 22} px
                      </span>
                      <input
                        type="range"
                        aria-label="Espaçamento do padrão"
                        min="14"
                        max="44"
                        value={board.background?.spacing || 22}
                        onChange={(e) =>
                          commit((prev) => ({
                            ...prev,
                            background: {
                              ...prev.background,
                              spacing: +e.target.value,
                            },
                          }))
                        }
                      />
                    </label>
                    <label>
                      <span>
                        Intensidade ·{" "}
                        {Math.round((board.background?.opacity || 0.14) * 100)}%
                      </span>
                      <input
                        type="range"
                        aria-label="Intensidade do padrão"
                        min="0.06"
                        max="0.32"
                        step="0.02"
                        value={board.background?.opacity || 0.14}
                        onChange={(e) =>
                          commit((prev) => ({
                            ...prev,
                            background: {
                              ...prev.background,
                              opacity: +e.target.value,
                            },
                          }))
                        }
                      />
                    </label>
                  </div>
                )}

                <button
                  type="button"
                  className="bg-reset-btn"
                  onClick={() =>
                    commit((prev) => ({
                      ...prev,
                      background: {
                        pattern: "",
                        color: "",
                        spacing: 22,
                        opacity: 0.14,
                      },
                    }))
                  }
                >
                  Restaurar fundo padrão
                </button>
              </div>
            )}
          </div>

          {board.layout === "canvas" && (
            <>
              <button
                type="button"
                className={"chip-btn" + (connectMode ? " active" : "")}
                onClick={() => {
                  setConnectMode((v) => !v);
                  setConnectFrom(null);
                }}
              >
                <Link2 size={14} />
                {connectMode
                  ? connectFrom
                    ? "Clique no box de destino…"
                    : "Clique no box de origem…"
                  : "Conectar boxes"}
              </button>
              <button
                type="button"
                className={"chip-btn" + (snapToGrid ? " active" : "")}
                aria-pressed={snapToGrid}
                title="Alinhar automaticamente à grade (20px) ao mover boxes"
                onClick={() => setSnapToGrid((v) => !v)}
              >
                <Magnet size={13} />
                Grade
              </button>
              {needsSeparation && (
                <button type="button" className="chip-btn" onClick={() =>
                  commit((prev) => ({ ...prev, nodes: separateBoxes(prev.nodes, canvasWidth()) }))
                }>
                  Separar blocos
                </button>
              )}
            </>
          )}
          <div className="zoom-group" title="Use pinça no trackpad ou ⌘ + Scroll em qualquer parte do board">
            <button
              type="button"
              className="icon"
              title="Diminuir zoom (⌘-)"
              aria-label="Diminuir zoom"
              onClick={() => stepZoom(-0.15)}
            >
              <ZoomOut size={14} />
            </button>
            <button
              type="button"
              className="zoom-readout-btn"
              title="Redefinir zoom para 100% (⌘0)"
              aria-label="Redefinir zoom"
              onClick={() => zoomAt(1)}
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              className="icon"
              title="Aumentar zoom (⌘+)"
              aria-label="Aumentar zoom"
              onClick={() => stepZoom(0.15)}
            >
              <ZoomIn size={14} />
            </button>
            <button
              type="button"
              className="icon"
              title="Ajustar todos os boxes na tela (Shift+1)"
              aria-label="Ajustar zoom à tela"
              onClick={fitToView}
            >
              <Maximize size={13} />
            </button>
          </div>
        </div>
      </div>

      <div
        ref={viewportRef}
        className={
          "board-viewport" +
          (spaceDown || pointerTool === "pan" ? " pan-ready" : "") +
          (panning ? " panning" : "")
        }
        style={buildBoardBgStyle(
          board.background,
          boardBg,
          dark,
          board.layout === "canvas" ? zoom : 1,
        )}
        onMouseMove={(e) => {
          const vp = viewportRef.current;
          if (!vp) return;
          const rect = vp.getBoundingClientRect();
          lastPointerRef.current = {
            x: (vp.scrollLeft + (e.clientX - rect.left)) / zoomRef.current,
            y: (vp.scrollTop + (e.clientY - rect.top)) / zoomRef.current,
          };
        }}
        onDoubleClick={(e) => {
          if (board.layout !== "canvas") return;
          if (e.target.closest(".board-box, .board-empty, button, input, select, textarea"))
            return;
          const vp = viewportRef.current;
          if (!vp) return;
          const rect = vp.getBoundingClientRect();
          const wx = (vp.scrollLeft + (e.clientX - rect.left)) / zoomRef.current;
          const wy = (vp.scrollTop + (e.clientY - rect.top)) / zoomRef.current;
          addNode("markdown", { x: wx, y: wy });
        }}
        onMouseDown={(e) => {
          const vp = viewportRef.current;
          if (!vp) return;
          const isMiddle = e.button === 1;
          const isEmptyCanvas =
            e.button === 0 &&
            !e.target.closest(".board-box, .board-empty, button, input, select, textarea");
          if (isMiddle || ((spaceDown || pointerTool === "pan") && e.button === 0 && !e.target.closest("button, input, select, textarea"))) {
            e.preventDefault();
            panRef.current = {
              startX: e.clientX,
              startY: e.clientY,
              scrollLeft: vp.scrollLeft,
              scrollTop: vp.scrollTop,
            };
            setPanning(true);
            return;
          }
          if (isEmptyCanvas && board.layout === "canvas") {
            e.preventDefault();
            const rect = vp.getBoundingClientRect();
            const wx = (vp.scrollLeft + (e.clientX - rect.left)) / zoomRef.current;
            const wy = (vp.scrollTop + (e.clientY - rect.top)) / zoomRef.current;
            marqueeRef.current = {
              x1: wx,
              y1: wy,
              moved: false,
              additive: e.shiftKey,
              baseSelection: new Set(selectedIdsRef.current),
            };
            setMarquee({ x1: wx, y1: wy, x2: wx, y2: wy });
          }
        }}
        onScroll={(e) =>
          patchViewState(vaultName, file, {
            scrollLeft: Math.round(e.currentTarget.scrollLeft),
            scrollTop: Math.round(e.currentTarget.scrollTop),
          })
        }
      >
        {board.nodes.length === 0 ? (
          <div className="board-empty">
            <h2>Quadro vazio</h2>
            <p>
              Adicione boxes independentes de <strong>Excalidraw</strong>,{" "}
              <strong>Markdown</strong>, <strong>Imagem</strong>,{" "}
              <strong>PDF</strong>, <strong>HTML</strong> ou{" "}
              <strong>Mermaid</strong> neste mesmo arquivo.
            </p>
            <div className="board-empty-actions">
              <button type="button" className="primary" onClick={() => addNode("excalidraw")}>
                <PenTool size={15} /> + Box Excalidraw
              </button>
              <button type="button" className="secondary-btn" onClick={() => addNode("markdown")}>
                <FileText size={15} /> + Box Markdown
              </button>
              <button type="button" className="secondary-btn" onClick={() => addNode("image")}>
                <ImageIcon size={15} /> + Box Imagem
              </button>
              <button type="button" className="secondary-btn" onClick={() => addNode("pdf")}>
                <FileSpreadsheet size={15} /> + Box PDF
              </button>
              <button type="button" className="secondary-btn" onClick={() => addNode("html")}>
                <FileCode2 size={15} /> + Box HTML
              </button>
            </div>
          </div>
        ) : board.layout === "grid" ? (
          <div
            className="board-bento"
            style={
              zoom !== 1
                ? {
                    transform: `scale(${zoom})`,
                    transformOrigin: "0 0",
                    width: `${(100 / zoom).toFixed(2)}%`,
                  }
                : undefined
            }
          >
            {board.nodes.map((node) => renderBox(node, true))}
          </div>
        ) : (
          <div
            className="board-canvas-stage"
            style={{
              width: canvasBounds.w * zoom,
              height: canvasBounds.h * zoom,
            }}
          >
            <div
              className="board-canvas-inner"
              style={{
                width: canvasBounds.w,
                height: canvasBounds.h,
                transform: `scale(${zoom})`,
                transformOrigin: "0 0",
              }}
            >
              <svg
                className="board-edges"
                width={canvasBounds.w}
                height={canvasBounds.h}
              >
                <defs>
                  <marker
                    id="solaris-arrow"
                    markerWidth="9"
                    markerHeight="9"
                    refX="7"
                    refY="3.5"
                    orient="auto"
                  >
                    <polygon points="0 0, 8 3.5, 0 7" fill="var(--accent)" />
                  </marker>
                </defs>
                {board.edges.map((edge) => {
                  const a = board.nodes.find((n) => n.id === edge.fromNode);
                  const b = board.nodes.find((n) => n.id === edge.toNode);
                  if (!a || !b) return null;
                  const ax = a.x + a.width / 2;
                  const ay = a.y + a.height / 2;
                  const bx = b.x + b.width / 2;
                  const by = b.y + b.height / 2;
                  const mx = (ax + bx) / 2;
                  const d = `M ${ax} ${ay} C ${mx} ${ay}, ${mx} ${by}, ${bx} ${by}`;
                  return (
                    <g key={edge.id} className="board-edge-group">
                      <path
                        d={d}
                        className="board-edge-hit"
                        onClick={() => removeEdge(edge.id)}
                      >
                        <title>Clique para remover esta conexão</title>
                      </path>
                      <path
                        d={d}
                        className="board-edge-line"
                        markerEnd="url(#solaris-arrow)"
                      />
                    </g>
                  );
                })}
              </svg>
              {board.nodes.map((node) => renderBox(node, false))}
              {marquee && (
                <div
                  className="board-marquee"
                  style={{
                    left: Math.min(marquee.x1, marquee.x2),
                    top: Math.min(marquee.y1, marquee.y2),
                    width: Math.abs(marquee.x2 - marquee.x1),
                    height: Math.abs(marquee.y2 - marquee.y1),
                  }}
                />
              )}
            </div>
          </div>
        )}
      </div>

      {/* Contextual Floating Multi-Selection Bar */}
      {selectedIds.size >= 2 && board.layout === "canvas" && (
        <div
          className="board-selection-bar"
          role="toolbar"
          aria-label="Ações para boxes selecionados"
        >
          <span className="sel-count">{selectedIds.size} selecionados</span>
          <div className="markup-sep" />
          <button
            type="button"
            className="sel-btn"
            title="Alinhar à esquerda"
            onClick={() => alignSelection("left")}
          >
            <AlignStartVertical size={13} /> Esquerda
          </button>
          <button
            type="button"
            className="sel-btn"
            title="Alinhar ao topo"
            onClick={() => alignSelection("top")}
          >
            <AlignStartHorizontal size={13} /> Topo
          </button>
          <button
            type="button"
            className="sel-btn"
            title="Alinhar em linha horizontal"
            onClick={() => alignSelection("row")}
          >
            <Columns3 size={13} /> Em linha
          </button>
          <button
            type="button"
            className="sel-btn"
            title="Organizar em grade"
            onClick={() => alignSelection("grid")}
          >
            <LayoutGrid size={13} /> Grade
          </button>
          <div className="markup-sep" />
          <button
            type="button"
            className="sel-btn"
            title="Duplicar seleção (⌘D)"
            onClick={() => duplicateNodes(selectedIds)}
          >
            <Copy size={13} /> Duplicar
          </button>
          <button
            type="button"
            className="sel-btn danger"
            title="Excluir selecionados (Delete)"
            onClick={() => removeNodes(selectedIds)}
          >
            <Trash2 size={13} /> Excluir
          </button>
        </div>
      )}

      {/* Floating Bottom-Right Zoom HUD */}
      <div
        className="board-zoom-hud"
        role="group"
        aria-label="Controles flutuantes de zoom"
        title="Pinça no trackpad ou ⌘ + Scroll em qualquer parte do board"
      >
        <button
          type="button"
          className="icon"
          aria-label="Zoom menos"
          title="Diminuir zoom (⌘-)"
          onClick={() => stepZoom(-0.15)}
        >
          <ZoomOut size={14} />
        </button>
        <button
          type="button"
          className="zoom-readout-btn"
          title="Voltar para 100% (⌘0)"
          onClick={() => zoomAt(1)}
        >
          {Math.round(zoom * 100)}%
        </button>
        <button
          type="button"
          className="icon"
          aria-label="Zoom mais"
          title="Aumentar zoom (⌘+)"
          onClick={() => stepZoom(0.15)}
        >
          <ZoomIn size={14} />
        </button>
        <button
          type="button"
          className="icon"
          aria-label="Enquadrar tudo"
          title="Ajustar todos os boxes na tela"
          onClick={fitToView}
        >
          <Maximize size={13} />
        </button>
      </div>

      {/* Floating Bottom Dock */}
      <div className="board-dock" role="toolbar" aria-label="Adicionar box ao quadro">
        <span className="dock-label">Inserir box:</span>
        {Object.entries(BOX_META).map(([type, meta]) => {
          const Icon = meta.Icon;
          return (
            <button
              key={type}
              type="button"
              className="dock-btn"
              onClick={() => addNode(type)}
            >
              <Icon size={14} style={{ color: meta.color }} />
              {meta.label}
            </button>
          );
        })}
      </div>

      {/* Expanded Full-Screen Excalidraw Box Editor Modal */}
      {expandedNode && (
        <div className="board-overlay" role="dialog" aria-label="Editor Excalidraw do Box">
          <div className="board-overlay-head">
            <div className="board-overlay-title">
              <PenTool size={15} />
              <strong>{expandedNode.title}</strong>
              <span className="badge-pill">
                {expandedNode.file ? `Vinculado: ${expandedNode.file}` : "Cena embutida no quadro"}
              </span>
            </div>
            <button
              type="button"
              className="primary"
              onClick={() => setExpandedExcalidrawId(null)}
            >
              <Minimize2 size={14} /> Concluir edição
            </button>
          </div>
          <div className="board-overlay-body">
            <Suspense fallback={<p className="hint">Abrindo Excalidraw…</p>}>
              <Drawing
                key={expandedNode.id + "-expanded"}
                initial={JSON.stringify(
                  expandedNode.scene || emptyExcalidrawScene(),
                )}
                dark={dark}
                change={(serialized) => {
                  try {
                    const parsed = JSON.parse(serialized);
                    updateNode(expandedNode.id, { scene: parsed, file: "" });
                  } catch {
                    // ignore partial serialization
                  }
                }}
              />
            </Suspense>
          </div>
        </div>
      )}
    </div>
  );

  function renderBox(node, isGrid) {
    const meta = BOX_META[node.type] || BOX_META.markdown;
    const Icon = meta.Icon;
    const { titleStyle } = node;
    const rename = title => updateNode(node.id, { title, customTitle: true });
    const linkFile = (file, fallback = node.title) => {
      const patch = { file };
      if (!node.customTitle) patch.title = file ? file.split("/").pop() : fallback;
      updateNode(node.id, patch);
    };
    const isSelected = selectedIds.has(node.id);
    const isMultiSelected = selectedIds.size > 1 && isSelected;
    const isEditing = editingId === node.id;
    const isConnectSource = connectFrom === node.id;
    const boxDark = node.backgroundColor ? isDarkHex(node.backgroundColor) : dark;
    const easyGrabBody = !isGrid && (isMultiSelected || zoom < 0.75);

    return (
      <section
        key={node.id}
        className={
          "board-box" +
          (isSelected ? " selected" : "") +
          (isMultiSelected ? " multi-selected" : "") +
          (easyGrabBody ? " overview-grab" : "") +
          (isConnectSource ? " connect-source" : "")
        }
        data-colored={node.backgroundColor ? (boxDark ? "dark" : "light") : undefined}
        style={{
          "--box-bg": node.backgroundColor || undefined,
          ...(isGrid
            ? { minHeight: Math.max(220, Math.min(node.height, 360)) }
            : { position: "absolute", left: node.x, top: node.y, width: node.width, height: node.height }),
        }}
        onMouseDown={(e) => {
          handleNodeMouseDown(e, node.id);
          if (easyGrabBody) startBoxDrag(e, node, isMultiSelected);
        }}
      >
        <header
          className={"board-box-head" + (isGrid ? "" : " draggable")}
          data-full-title={titleStyle.align !== "left" || titleStyle.size > 16 || undefined}
          onMouseDown={(e) => {
            if (isGrid) return;
            if (!e.shiftKey) startBoxDrag(e, node);
          }}
        >
          <span className="box-dot" style={{ background: meta.color }} />
          <Icon size={13} style={{ color: meta.color, flexShrink: 0 }} />
          <input
            className="box-title-input"
            aria-label="Título do box"
            value={node.title}
            style={{ fontFamily: titleFontFamily(titleStyle.font), fontSize: titleStyle.size, textAlign: titleStyle.align }}
            onChange={e => rename(e.target.value)}
          />
          <div className="box-head-actions">
            <BoxColorPicker color={node.backgroundColor} dark={dark}
              onChange={(color) => updateNode(node.id, { backgroundColor: color }, true)} />
            <BoxTitleSettings title={node.title} style={titleStyle} rename={rename}
              changeStyle={style => updateNode(node.id, { titleStyle: style }, true)} />
            {node.type === "excalidraw" && (
              <button
                type="button"
                className="icon"
                title={node.file ? "Abrir arquivo Excalidraw" : "Editar desenho Excalidraw"}
                aria-label="Editar desenho Excalidraw"
                onClick={(e) => {
                  e.stopPropagation();
                  if (node.file) navigate(node.file);
                  else setExpandedExcalidrawId(node.id);
                }}
              >
                <Pencil size={13} />
              </button>
            )}
            {(node.type === "markdown" ||
              node.type === "html" ||
              node.type === "mermaid") && (
              <button
                type="button"
                className={"icon" + (isEditing ? " active-icon" : "")}
                title={isEditing ? "Visualizar box" : "Editar box"}
                aria-label={isEditing ? "Visualizar box" : "Editar box"}
                onClick={(e) => {
                  e.stopPropagation();
                  setEditingId(isEditing ? null : node.id);
                }}
              >
                {node.type === "html" ? <Code2 size={13} /> : <Pencil size={13} />}
              </button>
            )}
            {node.file && (
              <button
                type="button"
                className="icon"
                title="Abrir arquivo em aba"
                aria-label="Abrir arquivo em aba"
                onClick={(e) => {
                  e.stopPropagation();
                  navigate(node.file);
                }}
              >
                <ExternalLink size={13} />
              </button>
            )}
            <button
              type="button"
              className="icon"
              title="Duplicar box (⌘D)"
              aria-label="Duplicar box"
              onClick={(e) => {
                e.stopPropagation();
                duplicateNodes(new Set([node.id]));
              }}
            >
              <Copy size={13} />
            </button>
            <button
              type="button"
              className="icon danger-icon"
              title="Remover box"
              aria-label="Remover box"
              onClick={(e) => {
                e.stopPropagation();
                removeNode(node.id);
              }}
            >
              <Trash2 size={13} />
            </button>
          </div>
        </header>

        <div className="board-box-body">
          {node.type === "excalidraw" && (
            <div className="box-excalidraw-wrap">
              <div className="box-mini-bar">
                <select
                  aria-label="Fonte do Excalidraw"
                  value={node.file}
                  onChange={e => linkFile(e.target.value)}
                >
                  <option value="">Cena embutida neste quadro</option>
                  {drawingEntries.map((d) => (
                    <option key={d.name} value={d.name}>
                      Vincular: {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div
                className="box-excalidraw-stage"
                onDoubleClick={() =>
                  node.file
                    ? navigate(node.file)
                    : setExpandedExcalidrawId(node.id)
                }
              >
                <ExcalidrawPreview
                  scene={node.file ? null : node.scene}
                  vault={vault}
                  file={node.file || null}
                  dark={boxDark}
                />
              </div>
            </div>
          )}

          {node.type === "markdown" &&
            (isEditing ? (
              <textarea
                className="box-textarea"
                aria-label="Conteúdo Markdown do box"
                spellCheck={false}
                value={node.text}
                onChange={(e) => updateNode(node.id, { text: e.target.value })}
              />
            ) : (
              <div
                className="box-md-preview"
                onDoubleClick={() => setEditingId(node.id)}
              >
                <Preview
                  text={node.text || "*Clique no lápis para editar este box.*"}
                  file={file}
                  vault={vault}
                  entries={entries}
                  dark={boxDark}
                  navigate={navigate}
                  notify={notify}
                  compact
                />
              </div>
            ))}

          {node.type === "image" && (
            <div className="box-media-wrap">
              <div className="box-mini-bar">
                <select
                  aria-label="Selecionar imagem do cofre"
                  value={node.file}
                  onChange={e => linkFile(e.target.value, "Imagem")}
                >
                  <option value="">Selecione uma imagem do cofre…</option>
                  {imageEntries.map((img) => (
                    <option key={img.name} value={img.name}>
                      {img.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="box-image-stage">
                {node.file ? (
                  <LocalImage vault={vault} name={node.file} alt={node.title} />
                ) : (
                  <div className="box-placeholder">
                    <span>Importe uma imagem no cofre e selecione acima</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {node.type === "pdf" && (
            <div className="box-media-wrap">
              <div className="box-mini-bar">
                <select
                  aria-label="Selecionar PDF do cofre"
                  value={node.file}
                  onChange={e => linkFile(e.target.value, "Documento PDF")}
                >
                  <option value="">Selecione um PDF do cofre…</option>
                  {pdfEntries.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              {node.file ? (
                <iframe
                  title={node.title}
                  className="board-iframe"
                  src={vaultFileUrl(vault, node.file)}
                />
              ) : (
                <div className="box-placeholder">
                  <span>Importe ou exporte um .pdf no cofre para exibir aqui</span>
                </div>
              )}
            </div>
          )}

          {node.type === "html" && (
            <div className="box-media-wrap">
              <div className="box-mini-bar">
                <select
                  aria-label="Fonte HTML do box"
                  value={node.file}
                  onChange={e => linkFile(e.target.value)}
                >
                  <option value="">HTML embutido neste box</option>
                  {htmlEntries.map((h) => (
                    <option key={h.name} value={h.name}>
                      Vincular: {h.name}
                    </option>
                  ))}
                </select>
                <label className="mini-check">
                  <input
                    type="checkbox"
                    checked={node.allowScripts}
                    onChange={(e) =>
                      updateNode(node.id, { allowScripts: e.target.checked })
                    }
                  />
                  JS local
                </label>
              </div>
              {isEditing && !node.file ? (
                <textarea
                  className="box-textarea"
                  aria-label="Código HTML do box"
                  spellCheck={false}
                  value={node.text}
                  onChange={(e) => updateNode(node.id, { text: e.target.value })}
                />
              ) : (
                <LinkedHtmlBox
                  vault={vault}
                  file={node.file}
                  inlineHtml={node.text}
                  allowScripts={node.allowScripts}
                />
              )}
            </div>
          )}

          {node.type === "mermaid" &&
            (isEditing ? (
              <textarea
                className="box-textarea"
                aria-label="Código Mermaid do box"
                spellCheck={false}
                value={node.text}
                onChange={(e) => updateNode(node.id, { text: e.target.value })}
              />
            ) : (
              <div className="box-media-wrap">
                <div className="box-mini-bar box-diagram-bar">
                  <span className="box-diagram-label">Zoom do diagrama</span>
                  <div className="box-diagram-zoom">
                    <button
                      type="button"
                      className="icon"
                      aria-label="Diminuir zoom do diagrama"
                      title="Diminuir zoom dentro deste box"
                      onClick={(e) => {
                        e.stopPropagation();
                        const next = Math.max(
                          0.4,
                          +((node.diagramZoom || 1) - 0.2).toFixed(2),
                        );
                        updateNode(node.id, { diagramZoom: next });
                      }}
                    >
                      <ZoomOut size={13} />
                    </button>
                    <button
                      type="button"
                      className="box-diagram-pct"
                      aria-label="Redefinir zoom do diagrama"
                      title="Voltar para 100%"
                      onClick={(e) => {
                        e.stopPropagation();
                        updateNode(node.id, { diagramZoom: 1 });
                      }}
                    >
                      {Math.round((node.diagramZoom || 1) * 100)}%
                    </button>
                    <button
                      type="button"
                      className="icon"
                      aria-label="Aumentar zoom do diagrama"
                      title="Aumentar zoom dentro deste box"
                      onClick={(e) => {
                        e.stopPropagation();
                        const next = Math.min(
                          3,
                          +((node.diagramZoom || 1) + 0.2).toFixed(2),
                        );
                        updateNode(node.id, { diagramZoom: next });
                      }}
                    >
                      <ZoomIn size={13} />
                    </button>
                  </div>
                </div>
                <div
                  className="box-diagram-scroll"
                  onDoubleClick={() => setEditingId(node.id)}
                >
                  <div
                    className="box-diagram-stage"
                    style={{ zoom: node.diagramZoom || 1 }}
                  >
                    <Diagram source={node.text} dark={boxDark} />
                  </div>
                </div>
              </div>
            ))}
        </div>

        {!isGrid && RESIZE_DIRECTIONS.map((direction) => (
          <div
            key={direction}
            className="box-resize-handle"
            data-direction={direction}
            title="Arraste para redimensionar"
            onPointerDown={(e) => {
              if (!e.isPrimary || e.button !== 0 || spaceDown || pointerTool === "pan") return;
              e.preventDefault();
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              setSelectedIds(new Set([node.id]));
              interactionRef.current = {
                kind: "resize",
                direction,
                id: node.id,
                startX: e.clientX,
                startY: e.clientY,
                original: node,
                zoom: zoomRef.current,
                snapshot: boardRef.current,
                moved: false,
              };
            }}
          />
        ))}
      </section>
    );
  }
}
