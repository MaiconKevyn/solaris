import { previewCaret, markPreviewSource } from "./previewCaret";
import { StickyPaper, StickyToolbar, stickyStyle } from "./StickyNote";
import { ColorField } from "./StyleControls";
import { DocumentZoom } from "./DocumentShell";
import { BoardText, TextToolbar, boardTextStyle, resizeBoardText, textBounds } from "./BoardText";
import { compactTextBox, fitText } from "./boardTextFit";
import { ShapeFace, ShapeLayer, ShapeMenu, ShapeToolbar, isShapeTool, shapeDefaults, shapeStyle } from "./BoardShapes";
import { toggleTask } from "./noteNavigation";
import { createPortal } from "react-dom";
import { CanvasTools, CanvasFormat, BoxTextSize } from "./CanvasTools";
import { newEdge, normalizeEdge } from "./connections.mjs";
import { ConnectionLayer, ConnectionPorts, ConnectionPopup } from "./BoardConnections";
import { CanvasNavigation, CanvasMap, AreaFrames, canvasAreas, bounds } from "./CanvasNavigation";
import LatexBox, { clampLatexZoom } from "./LatexBox";
import { Type as TextIcon, Shapes, StickyNote, PanelLeft, Map as MapIcon } from "lucide-react";
import MarkdownRow from "./MarkdownRow";
import { EditorDivider } from "./WorkspaceSplit";
import { ColumnControl, CreateCards, EditCard } from "./MarkdownCards";
import { columnPatch, markdownColumns, resizeColumns, savedColumnWidths } from "./boardMarkdown.mjs";
import { replace as replaceNoteRange } from "./NoteEditor";
import { CardPhotos, CreateCard } from "./LinkCard";
import { cardMarkdown, webUrl } from "./linkFormat.mjs";
import YouTubeBox from "./YouTubeBox";
import { youtubeVideo } from "../desktop/youtube.mjs";
import AnnotationToolbar, { useAnnotationTools } from "./AnnotationToolbar";
import { annotationExtent, validAnnotation } from "./annotationGeometry";
import AnnotationLayer from "./AnnotationLayer";
import { t } from "../desktop/i18n.mjs";
import ZoomControls, { clampDocumentZoom } from "./ZoomControls";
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
  Sigma,
  Columns2,
  Columns3,
  Copy,
  ExternalLink,
  FileCode2,
  Files,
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
  Plus,
  Redo2,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
  Video,
  FileSpreadsheet,
  X,
} from "lucide-react";
import {
  PAGE_GAP,
  PAGE_HEIGHT,
  PAGE_PAD,
  PAGE_STRIDE,
  PAGE_WIDTH,
  activePageIndex,
  alignNodes,
  boxScales,
  clampNodeToPageWidth,
  computeInfiniteCanvasBounds,
  computePageCount,
  fitNodesIntoPages,
  freePosition,
  hasOverlap,
  limitMove,
  resizeBox,
  moveGroup,
  nodesInRect,
  separateBoxes,
} from "./boardLayout.mjs";
import {
  computePastedImageBoxSize,
  detectPastedBoardContent,
  extractDraggedHtmlEntry,
  extractDroppedHtmlFiles,
  extractPastedImage,
  isHtmlVaultEntry,
} from "./boardPaste.mjs";
import BoxTitleSettings, { normalizeTitleStyle, titleFontFamily } from "./BoxTitleSettings";
import Preview, { CodeBox, CodeContent, Diagram, LocalImage } from "./Preview";
import DrawingViewport, { drawingView } from "./DrawingViewport";
import { emptyExcalidrawScene } from "./ExcalidrawPreview";

import { getViewState, patchViewState } from "./viewState";

const Drawing = lazy(() => import("./Drawing"));

// Keep only the latest pointer sample between frames. Never leave the final
// coordinates waiting on a frame after release or let them reach a new drag.
function gestureFrame(apply) {
  let frame = null, pending = null;
  function cancel() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = pending = null;
  }
  function flush(event = pending) {
    cancel();
    if (event) apply(event);
  }
  return {
    move(event) {
      pending = event;
      if (frame === null) frame = requestAnimationFrame(() => flush());
    },
    flush, cancel,
  };
}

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
  latex: { label: "LaTeX", color: "#4f69ae", Icon: Sigma },
  code: { label: "Código", color: "#0284c7", Icon: Code2 },
  image: { label: "Imagem", color: "#0d9488", Icon: ImageIcon },
  pdf: { label: "PDF", color: "#dc2626", Icon: FileSpreadsheet },
  html: { label: "HTML", color: "#059669", Icon: FileCode2 },
  youtube: { label: "YouTube", color: "#dc2626", Icon: Video },
  mermaid: { label: "Mermaid", color: "#d97706", Icon: GitFork },
  freeText: { label: "Texto", color: "#3169b0", Icon: TextIcon },
  shape: { label: "Forma", color: "#3169b0", Icon: Shapes },
  sticky: { label: "Post-it", color: "#cf992a", Icon: StickyNote },
};

function normalizeNode(raw, index) {
  let type = raw.type;
  if (type === "text") type = "markdown";
  if (type === "file") {
    const f = (raw.file || "").toLowerCase();
    if (f.endsWith(".excalidraw")) type = "excalidraw";
    else if (f.endsWith(".tex")) type = "latex";
    else if (f.endsWith(".pdf")) type = "pdf";
    else if (f.endsWith(".html") || f.endsWith(".htm")) type = "html";
    else if (/\.(png|jpe?g|webp|gif|avif|svg)$/.test(f)) type = "image";
    else type = "markdown";
  }
  if (!BOX_META[type]) type = "markdown";
  const customTitle = raw.customTitle === true || raw.title === "";
  const fallbackTitle = raw.file ? raw.file.split("/").pop() : t(BOX_META[type].label);
  return {
    id: raw.id || "node-" + index + "-" + Math.random().toString(36).slice(2, 7),
    type,
    ...(typeof raw.area === "string" && raw.area && { area: raw.area }),
    ...(Number.isInteger(raw.sourcePage) && raw.sourcePage > 0 && {
      sourcePage: raw.sourcePage,
      sourceRects: Array.isArray(raw.sourceRects) ? raw.sourceRects.filter(r =>
        Array.isArray(r) && r.length === 4 && r.every(v=>Number.isFinite(v) && v>=0 && v<=1)) : [],
      quote: typeof raw.quote === "string" ? raw.quote : "",
    }),
    ...(type === "shape" ? shapeStyle(raw) : { titleStyle: normalizeTitleStyle(raw.titleStyle) }),
    ...(type === "freeText" && boardTextStyle(raw)),
    ...(type === "sticky" && stickyStyle(raw)),
    ...(Array.isArray(raw.annotations) && { annotations: raw.annotations.filter(validAnnotation) }),
    customTitle,
    title: typeof raw.title === "string" && (raw.title || customTitle) ? raw.title : fallbackTitle,
    x: Number.isFinite(raw.x) ? raw.x : 40 + (index % 3) * 340,
    y: Number.isFinite(raw.y) ? raw.y : 40 + Math.floor(index / 3) * 280,
    width: Number.isFinite(raw.width) ? Math.max(1, raw.width) : type === "excalidraw" ? 420 : 320,
    height: Number.isFinite(raw.height) ? Math.max(1, raw.height) : type === "excalidraw" ? 300 : 240,
    text: typeof raw.text === "string" ? raw.text : "",
    ...(type === "code" && {
      language: typeof raw.language === "string" ? raw.language : "",
      codeZoom: Number.isFinite(raw.codeZoom) ? clampDocumentZoom(raw.codeZoom) : null,
    }),
    ...(type === "youtube" && { videoUrl: youtubeVideo(raw.videoUrl)?.link || "" }),
    file: typeof raw.file === "string" ? raw.file : "",
    scene: raw.scene || null,
    ...(type === "excalidraw" && raw.drawingView && { drawingView: drawingView(raw.drawingView) }),
    backgroundColor: (type === "shape" && raw.backgroundColor === "transparent") ||
      /^#[0-9a-f]{6}$/i.test(raw.backgroundColor) ? raw.backgroundColor : "",
    caption: typeof raw.caption === "string" ? raw.caption : "",
    allowScripts: Boolean(raw.allowScripts),
    diagramZoom: Number.isFinite(raw.diagramZoom)
      ? Math.max(0.4, Math.min(3, raw.diagramZoom))
      : 1,
    ...(type === "latex" && { latexZoom: clampLatexZoom(raw.latexZoom) }),
    ...(type === "markdown" && {
      markdownZoom: clampDocumentZoom(raw.markdownZoom),
      ...(raw.cardCover === true && { cardCover: true }),
      ...(raw.markdownBreaks && { markdownBreaks: raw.markdownBreaks }),
      markdownWidths: savedColumnWidths(raw.markdownWidths),
    }),
  };
}

const CORNERS = ["ne", "se", "sw", "nw"];
const RESIZE_DIRECTIONS = ["n", "e", "s", "w", ...CORNERS];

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
          title={t(color.label)}
          aria-label={t(color.label)}
          aria-pressed={(value || "") === color.value}
          onClick={() => onChange(color.value)}
        >
          {!color.value && "A"}
        </button>
      ))}
      <label className="bg-color-custom" title={t("Escolher cor personalizada")}>
        <ColorField aria-label={t("Cor personalizada do fundo")}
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
        aria-label={t("Cor de fundo do box")} title={t("Cor de fundo do box")}>
        <Palette size={14} />
      </button>
      <div id={id} ref={popover} popover="auto" className="box-popover"
        role="group" aria-label={t("Escolher cor do box")} onMouseDown={(e) => e.stopPropagation()}>
        <ColorSwatches value={color} dark={dark} onChange={(value) => {
          if (value !== color) onChange(value);
          popover.current?.hidePopover();
        }} />
      </div>
    </>
  );
}

export function isDarkHex(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex || "")) return null;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b < 135;
}

export function buildBoardBgStyle(bg, fallbackPattern, systemDark, scale = 1, dotSize = 1.4) {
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
    style.backgroundImage = `radial-gradient(circle, ${ink} ${dotSize}px, transparent ${dotSize}px)`;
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
          .map(normalizeEdge)
      : [];
    const rawBg = parsed.background && typeof parsed.background === "object"
      ? parsed.background
      : {};
    const validLayout =
      parsed.layout === "grid" || parsed.layout === "pages" ? parsed.layout : "canvas";
    const pageCount =
      Number.isFinite(parsed.pageCount) && parsed.pageCount >= 1
        ? Math.floor(parsed.pageCount)
        : undefined;
    return {
      version: parsed.version || 1,
      type: "solaris-board",
      title: parsed.title || t("Quadro"),
      layout: validLayout,
      ...(Array.isArray(parsed.annotations) && { annotations: parsed.annotations.filter(validAnnotation) }),
      ...(Array.isArray(parsed.gridAnnotations) && { gridAnnotations: parsed.gridAnnotations.filter(validAnnotation) }),
      ...(pageCount ? { pageCount } : {}),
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

function fitsFrame(el) {
  return el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth;
}

// Only the text surface scales. The toolbar, editor selection and saved zoom stay intact.
function FittedBoxText({ text, zoom, editing, scrollable, children }) {
  const frame = useRef(null);
  useLayoutEffect(() => {
    if (scrollable) return;
    const viewport = frame.current;
    const surface = viewport.firstElementChild;
    const content = surface.firstElementChild;
    const fit = () => {
      if (!viewport.clientWidth || !viewport.clientHeight) return;
      const nested = [...content.querySelectorAll("pre, .diagram, .code-box")];
      fitText(1, value => surface.style.setProperty("--text-fit", value),
        () => fitsFrame(content) && nested.every(fitsFrame));
      // Typing at the end can scroll a textarea before layout has caught up.
      content.scrollTop = content.scrollLeft = 0;
    };
    const observer = new ResizeObserver(fit);
    observer.observe(viewport);
    // Markdown images and diagrams can arrive after the initial render.
    const changes = new MutationObserver(fit);
    if (content.matches(".box-md-preview")) {
      changes.observe(content, { childList: true, subtree: true, characterData: true });
    }
    content.addEventListener("load", fit, true);
    document.fonts.addEventListener("loadingdone", fit);
    return () => {
      observer.disconnect();
      changes.disconnect();
      content.removeEventListener("load", fit, true);
      document.fonts.removeEventListener("loadingdone", fit);
    };
  }, [text, zoom, editing, scrollable]);
  // Split is a reading surface. Keep the chosen zoom and native scroll position
  // even when the source changes or card thumbnails finish loading.
  if (scrollable) return children;
  return (
    <div className="box-text-frame" ref={frame}>
      <div className="box-text-surface">{children}</div>
    </div>
  );
}

const BoxMarkdown = React.memo(function BoxMarkdown({
  node, index, text, placeholder, interactive, change, edit, select, ...props
}) {
  const replace = ({ start, end }, value, cover) =>
    change(node, index, text.slice(0, start) + value + text.slice(end), true, cover);
  return <Preview {...props} compact decorate={markPreviewSource}
    text={text || t(placeholder ? "*Clique aqui para editar.*" : "*Clique para selecionar e novamente para editar.*")}
    onTask={interactive ? line => {
      select(new Set([node.id]));
      change(node, index, toggleTask(text, line), true);
    } : undefined}
    onConvertLink={interactive && !webUrl(text) ? (range, url, title) =>
      replace(range, cardMarkdown(url, title)) : undefined}
    onEditCard={interactive ? (range, card) => edit({
      ...card, cover: !!node.cardCover, solo: !node.markdownBreaks?.length &&
        !text.slice(0, range.start).trim() && !text.slice(range.end).trim(),
      apply: (value, cover) => replace(range, value, cover),
    }) : undefined}
  />;
});

function pasteLinks(event) {
  const raw = event.clipboardData.getData("text/plain").trim();
  const lines = raw.split(/\s+/);
  if (!raw || !lines.every(line => webUrl(line))) return;
  const field = event.currentTarget;
  const { selectionStart: start, selectionEnd: end, value: source } = field;
  const previous = source.slice(0, start).split("\n").at(-1);
  // Pasting consecutive addresses at the end of a list must not join two URLs.
  const prefix = start === end && end === source.length &&
    (webUrl(previous) || previous.endsWith('"solaris-card")')) ? "\n\n" : "";
  if (replaceNoteRange(field, { start, end, source }, prefix + lines.join("\n\n")))
    event.preventDefault();
}

function BoardCode({ node, update, editing, previewEvents, editorRef, isGrid }) {
  const container = useRef(null);
  const [autoZoom, setAutoZoom] = useState(1);
  useLayoutEffect(() => {
    if (node.codeZoom != null) return;
    // Auto sets the preferred size. FittedBoxText also accounts for the actual lines.
    const observer = new ResizeObserver(([{ contentRect: { width, height } }]) => {
      const ratio = Math.min(width / 418, height / 232);
      setAutoZoom(isGrid ? clampDocumentZoom(Math.round(ratio * 20) / 20, 0.8, 1.5) : ratio);
    });
    observer.observe(container.current);
    return () => observer.disconnect();
  }, [node.codeZoom, isGrid]);

  return (
    <div ref={container} className="board-code prose compact"
      style={{ "--code-scale": node.codeZoom ?? autoZoom }} {...(editing ? {} : previewEvents)}>
      <CodeBox code={node.text} language={node.language}
        sizeControl={<BoxTextSize zoom={node.codeZoom} autoZoom={clampDocumentZoom(autoZoom)}
          change={codeZoom => update(node.id, { codeZoom }, true)} />}
        onLanguage={editing ? language => update(node.id, { language }, true) : undefined}>
        <FittedBoxText text={node.text} editing={editing} zoom={node.codeZoom ?? autoZoom}>
          {editing ? (
            <textarea ref={editorRef} className="box-textarea" autoFocus wrap="off"
              aria-label={t("Conteúdo do bloco de código")} spellCheck={false}
              autoCapitalize="off" autoCorrect="off"
              placeholder={t("Cole o código, comando ou texto pronto para copiar…")}
              value={node.text} onChange={e => update(node.id, { text: e.target.value })} />
          ) : <CodeContent code={node.text} language={node.language.toLowerCase()} />}
        </FittedBoxText>
      </CodeBox>
    </div>
  );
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
        <span>{t("HTML vazio — edite o código ou vincule um arquivo .html")}</span>
      </div>
    );
  }
  return (
    <iframe
      title={file || t("Box HTML")}
      className="board-iframe"
      sandbox={allowScripts ? "allow-scripts" : ""}
      srcDoc={content}
    />
  );
}

function measureBlobDimensions(blob) {
  return new Promise((resolve) => {
    if (!blob || typeof URL === "undefined" || typeof Image === "undefined") {
      resolve({ width: 0, height: 0 });
      return;
    }
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const result = { width: img.naturalWidth || 0, height: img.naturalHeight || 0 };
      URL.revokeObjectURL(url);
      resolve(result);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({ width: 0, height: 0 });
    };
    img.src = url;
  });
}

export default function Board({
  initial,
  file,
  vault,
  vaultName,
  entries,
  draggedEntry = null,
  dark,
  boardBg = "dots",
  change,
  navigate,
  notify,
  onMissing,
  onVaultChange,
  onSource,
  setWorkspace,
  canvasHeader,
  canvasOptions,
  setFreeCanvas,
  companion = false,
  insertRef,
}) {
  const parsedInitial = useMemo(() => parseBoard(initial), [initial]);
  const [board, setBoard] = useState(parsedInitial);
  // The smaller PDF pane has its own scale and position.
  const viewKey = companion ? file + "\u0000study" : file;
  const savedBoardView = useRef(getViewState(vaultName, viewKey));
  const rootRef = useRef(null);
  const areas = useMemo(()=>canvasAreas(board?.nodes || []),[board?.nodes]);
  const [navigation,setNavigation] = useState(()=>!companion && (savedBoardView.current?.navigation ?? !!areas.length));
  const [areaDraft,setAreaDraft] = useState(null);
  const [mapOpen,setMapOpen] = useState(()=>!companion && (savedBoardView.current?.mapOpen ?? navigation));
  const freeCanvas = !companion && board?.layout === "canvas";
  const dockMenuId = useId();
  useLayoutEffect(() => {
    if (!freeCanvas) return;
    setFreeCanvas?.(true);
    return () => setFreeCanvas?.(false);
  }, [freeCanvas, setFreeCanvas]);
  const inMap = !companion && navigation && board?.layout === "canvas";
  useLayoutEffect(()=>{
    if (!inMap) return;
    setWorkspace("map");
    return ()=>setWorkspace("");
  },[inMap,setWorkspace]);
  const [stickySession, setStickySession] = useState(null);
  const [stickyRevision, setStickyRevision] = useState(0);
  const [shapeSession, setShapeSession] = useState(null);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [editingId, setEditingId] = useState(null);
  const [splitBoxes, setSplitBoxes] = useState(() => new Set(
    Array.isArray(savedBoardView.current?.mdSplitBoxes) ? savedBoardView.current.mdSplitBoxes : []));
  function toggleSplit(id) {
    const next = new Set(splitBoxes);
    const opening = !next.has(id);
    if (opening) next.add(id);
    else next.delete(id);
    setSplitBoxes(next);
    patchViewState(vaultName, viewKey, { mdSplitBoxes: [...next] });
    setSelectedIds(new Set([id]));
    setEditingId(opening ? id : null);
    if (!opening) rootRef.current.focus({ preventScroll: true });
  }
  const [markdownFocus, setMarkdownFocus] = useState(null);
  const [editCard, setEditCard] = useState(null);
  useEffect(() => {
    if (!editingId && markdownFocus?.append) setMarkdownFocus(null);
  }, [editingId, markdownFocus]);
  const textEditor = useRef(null);
  const previewPress = useRef(null);
  const suppressClick = useRef(false);
  const pointerStart = useRef(null);
  const pendingCaret = useRef(null);
  useLayoutEffect(() => {
    const pending = pendingCaret.current;
    if (!pending || pending.id !== editingId) return;
    if (pending.point && shapeSession?.id !== editingId) return;
    pendingCaret.current = null;
    if (pending.point) shapeSession.focusAt(...pending.point);
    else {
      textEditor.current?.focus({ preventScroll: true });
      textEditor.current?.setSelectionRange(pending.offset, pending.offset);
    }
  }, [editingId, shapeSession, markdownFocus]);
  useEffect(() => {
    if (!editingId || !textEditor.current || textEditor.current.matches(".board-text-editor")) return;
    // Capture clicks even when the canvas or another box consumes the gesture.
    const leaveTextBox = (event) => {
      const box = textEditor.current?.closest(".board-box");
      if (!box || box.contains(event.target)) return;
      const toolbar = event.target.closest(".canvas-format, .shape-toolbar");
      if (toolbar && rootRef.current?.contains(toolbar) && box.matches(".selected")) return;
      setEditingId(null);
    };
    document.addEventListener("pointerdown", leaveTextBox, true);
    return () => document.removeEventListener("pointerdown", leaveTextBox, true);
  }, [editingId]);
  const [framingId, setFramingId] = useState(null);
  const [expandedExcalidrawId, setExpandedExcalidrawId] = useState(null);
  const [linkDrag, setLinkDrag] = useState(null);
  const [connectionPopup, setConnectionPopup] = useState(null);
  const closeConnection = useCallback(() => setConnectionPopup(null), []);
  const editConnection = useCallback((id, e) => {
    setSelectedIds(new Set());
    const style = getComputedStyle(e.currentTarget);
    setConnectionPopup({
      id, x: e.clientX, y: e.clientY,
      accent: style.getPropertyValue("--connector-color").trim() || style.getPropertyValue("--accent").trim(),
    });
  }, []);
  const [connectMode, setConnectMode] = useState(false);
  const [connectFrom, setConnectFrom] = useState(null);
  const [pointerTool, setPointerTool] = useState("select");
  const annotationTools = useAnnotationTools();
  const annotating = pointerTool === "annotate";
  function chooseTool(tool) {
    setConnectMode(tool === "connect");
    setConnectFrom(null);
    setLinkDrag(null);
    closeConnection();
    if (tool !== "select") setEditingId(null);
    if (tool === "annotate" || tool === "eraser") {
      annotationTools.update("tool", tool === "eraser" ? "eraser" : "pen");
      setPointerTool("annotate");
    } else setPointerTool(tool === "connect" ? "select" : tool);
  }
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
  const [dropActive, setDropActive] = useState(false);
  const [canvasExtent, setCanvasExtent] = useState(() =>
    computeInfiniteCanvasBounds(parsedInitial?.nodes || [], { w: 2400, h: 1800 }),
  );
  const [renderedPages, setRenderedPages] = useState(() =>
    computePageCount(parsedInitial?.nodes || [], parsedInitial?.pageCount || 2),
  );
  const [currentPage, setCurrentPage] = useState(1);

  const viewportRef = useRef(null);
  const [nearby,setNearby] = useState(null);
  const mediaSeen = useRef(new Set());
  const virtual = board?.nodes.length > 20;
  // Keep the frames in the layout. Only instantiate expensive viewers near the viewport.
  useLayoutEffect(()=>{
    const root=viewportRef.current;
    if(!virtual || !root) { setNearby(null); return; }
    const elements=[...root.querySelectorAll(".board-box[data-node-id]")];
    const visible=new Set();
    function mark(el,near) {
      const id=el.dataset.nodeId;
      if(near) {
        visible.add(id);
        if(el.dataset.type==="youtube" || el.dataset.type==="html") mediaSeen.current.add(id);
      } else visible.delete(id);
    }
    const rect=root.getBoundingClientRect();
    for(const el of elements) {
      const box=el.getBoundingClientRect();
      mark(el,box.left<rect.right+90 && box.right>rect.left-90 && box.top<rect.bottom+90 && box.bottom>rect.top-90);
    }
    setNearby(new Set(visible));
    const observer=new IntersectionObserver(entries=>{
      for(const e of entries) mark(e.target,e.isIntersecting);
      setNearby(old => old?.size===visible.size && [...visible].every(id=>old.has(id)) ? old : new Set(visible));
    },{root,rootMargin:"90px"});
    elements.forEach(el=>observer.observe(el));
    return ()=>observer.disconnect();
  },[virtual,board?.nodes.length,board?.layout]);
  const stageRef = useRef(null);
  const innerRef = useRef(null);
  const canvasExtentRef = useRef(canvasExtent);
  canvasExtentRef.current = canvasExtent;
  const renderedPagesRef = useRef(renderedPages);
  renderedPagesRef.current = renderedPages;
  const rightDragSuppressedRef = useRef(false);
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

  const clientToWorld = useCallback((clientX, clientY) => {
    const stage = stageRef.current;
    const vp = viewportRef.current;
    const z = zoomRef.current;
    if (stage) {
      const r = stage.getBoundingClientRect();
      return {
        x: (clientX - r.left) / z,
        y: (clientY - r.top) / z,
      };
    }
    if (vp) {
      const r = vp.getBoundingClientRect();
      return {
        x: (vp.scrollLeft + (clientX - r.left)) / z,
        y: (vp.scrollTop + (clientY - r.top)) / z,
      };
    }
    return { x: 40, y: 40 };
  }, []);

  const ensureInfiniteExtent = useCallback((targetScrollLeft, targetScrollTop) => {
    const vp = viewportRef.current;
    const b = boardRef.current;
    if (!vp || !b) return;
    const z = zoomRef.current;
    const sl = typeof targetScrollLeft === "number" ? targetScrollLeft : vp.scrollLeft;
    const st = typeof targetScrollTop === "number" ? targetScrollTop : vp.scrollTop;

    if (b.layout === "canvas") {
      const next = computeInfiniteCanvasBounds(b.nodes, canvasExtentRef.current, {
        zoom: z,
        clientWidth: vp.clientWidth,
        clientHeight: vp.clientHeight,
        scrollLeft: sl,
        scrollTop: st,
      });
      if (next.w > canvasExtentRef.current.w || next.h > canvasExtentRef.current.h) {
        canvasExtentRef.current = next;
        if (stageRef.current) {
          stageRef.current.style.width = `${next.w * z}px`;
          stageRef.current.style.height = `${next.h * z}px`;
        }
        if (innerRef.current) {
          innerRef.current.style.width = `${next.w}px`;
          innerRef.current.style.height = `${next.h}px`;
        }
        setCanvasExtent(next);
      }
    } else if (b.layout === "pages") {
      const basePages = Math.max(renderedPagesRef.current, b.pageCount || 2);
      const nextCount = computePageCount(b.nodes, basePages, {
        zoom: z,
        clientHeight: vp.clientHeight,
        scrollTop: st,
      });
      if (nextCount > renderedPagesRef.current) {
        renderedPagesRef.current = nextCount;
        const totalH = nextCount * PAGE_STRIDE - PAGE_GAP;
        if (stageRef.current) {
          stageRef.current.style.height = `${totalH * z}px`;
        }
        if (innerRef.current) {
          innerRef.current.style.height = `${totalH}px`;
        }
        setRenderedPages(nextCount);
      }
      const nextActive = activePageIndex(st, vp.clientHeight, z, nextCount) + 1;
      setCurrentPage((prev) => (prev === nextActive ? prev : nextActive));
    }
  }, []);

  const clampZoom = (z) => Math.max(0.25, Math.min(3, +z.toFixed(3)));

  const zoomAt = useCallback((nextZoomRaw, clientX, clientY) => {
    const vp = viewportRef.current;
    const prevZoom = zoomRef.current;
    const nextZoom = clampZoom(nextZoomRaw);
    if (Math.abs(nextZoom - prevZoom) < 0.001) return;
    if (vp) {
      const rect = vp.getBoundingClientRect();
      const offsetX = typeof clientX === "number" ? clientX - rect.left : rect.width / 2;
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

  const stepZoom = useCallback(delta => zoomAt(zoomRef.current + delta), [zoomAt]);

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
    const width = vp.clientWidth;
    const pad = 48;
    const contentW = Math.max(200, maxX - minX + pad * 2);
    const contentH = Math.max(200, maxY - minY + pad * 2);
    const fitZoom = clampZoom(
      Math.min(width / contentW, (vp.clientHeight - 64) / contentH, 1.25),
    );
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    if (fitZoom === zoomRef.current) {
      vp.scrollTo(centerX*fitZoom-width/2, centerY*fitZoom-(vp.clientHeight-40)/2);
      return;
    }
    pendingZoomAnchorRef.current = {
      worldX: centerX,
      worldY: centerY,
      offsetX: width / 2,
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
    patchViewState(vaultName, viewKey, {
      zoom,
      scrollLeft: vp.scrollLeft,
      scrollTop: vp.scrollTop,
    });
  }, [zoom, vaultName, file]);

  // Pinch-to-zoom (Mac trackpad ctrlKey wheel) + Cmd/Ctrl+Scroll zoom + Infinite directional scroll
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const onWheel = (e) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        // Smooth exponential zoom anchored directly under the cursor
        const factor = Math.exp(-e.deltaY * 0.008);
        zoomAt(zoomRef.current * factor, e.clientX, e.clientY);
        return;
      }
      const layout = boardRef.current?.layout;
      if (layout === "grid") return;
      // Ignore wheel inside scrollable box content unless it is at its scroll boundary
      const innerScroll = e.target?.closest?.(".mode-split .box-md-preview, .box-textarea, .box-html-editor, .code-box-pre, .latex-box-preview .tex-pages");
      if (innerScroll && (innerScroll.scrollHeight > innerScroll.clientHeight + 2 ||
          (e.shiftKey && innerScroll.scrollWidth > innerScroll.clientWidth))) return;

      // Support Shift + vertical wheel for horizontal scrolling on standard mice
      if (layout === "canvas" && e.shiftKey && Math.abs(e.deltaX) < 0.5 && e.deltaY !== 0) {
        e.preventDefault();
        const nextLeft = Math.max(0, vp.scrollLeft + e.deltaY);
        ensureInfiniteExtent(nextLeft, vp.scrollTop);
        vp.scrollLeft = nextLeft;
        return;
      }

      if (e.deltaX > 0 || e.deltaY > 0) {
        ensureInfiniteExtent(vp.scrollLeft + Math.max(0, e.deltaX), vp.scrollTop + Math.max(0, e.deltaY));
      }
    };
    vp.addEventListener("wheel", onWheel, { passive: false });
    return () => vp.removeEventListener("wheel", onWheel);
  }, [zoomAt, ensureInfiniteExtent]);

  // Keyboard shortcuts: zoom, undo/redo, select-all, duplicate, delete, arrow nudge, V/H tools, Space pan
  useEffect(() => {
    const isTyping = (target) =>
      target &&
      (target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        target.isContentEditable);

    const onKeyDown = (e) => {
      if (companion && !rootRef.current?.contains(e.target)) return;
      if (expandedExcalidrawId || e.defaultPrevented || e.isComposing ||
          e.target.closest?.("dialog, [role=dialog], [role=menu], [popover]")) return;
      const typing = isTyping(e.target);
      if (interactionRef.current && e.key === "Escape" && !e.isComposing) {
        e.preventDefault();
        const { snapshot } = interactionRef.current;
        interactionRef.current = null;
        suppressClick.current = true;
        replaceBoard(snapshot);
        return;
      }

      const inNavigation = e.target.closest?.("nav, .titlebar");
      if (e.code === "Space" && !typing && (!e.target.closest?.("button, [role=button]") ||
          (inNavigation && viewportRef.current?.matches(":hover")))) {
        e.preventDefault();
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

      if (e.key === "Escape" && !e.isComposing && !e.defaultPrevented) {
        setLinkDrag(null);
        if (
          rootRef.current?.contains(e.target) &&
          e.target.matches(".box-title-input, .sticky-text, .box-textarea")
        ) {
          e.preventDefault();
          const id = e.target.closest(".board-box").dataset.nodeId;
          setSelectedIds(new Set([id]));
          setEditingId(null);
          rootRef.current.focus({ preventScroll: true });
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
        setPointerTool("select");
      } else if (e.key.toLowerCase() === "t" && !e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat) {
        e.preventDefault();
        rootRef.current?.querySelector(".text-trigger")?.click();
      } else if (e.key.toLowerCase() === "v" && !e.metaKey && !e.ctrlKey) {
        chooseTool("select");
      } else if (e.key.toLowerCase() === "h" && !e.metaKey && !e.ctrlKey && boardRef.current?.layout !== "grid") {
        chooseTool("pan");
      } else if (
        (e.key === "Backspace" || e.key === "Delete") &&
        !e.isComposing && !e.defaultPrevented &&
        (e.target === document.body || rootRef.current?.contains(e.target)) &&
        !e.target.closest("dialog, [role=dialog], [popover]") &&
        selectedIdsRef.current.size > 0
      ) {
        e.preventDefault();
        removeSelectionRef.current?.();
      } else if (
        ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key) &&
        !inNavigation && boardRef.current?.layout !== "grid" && selectedIdsRef.current.size > 0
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
      if (companion && !rootRef.current?.contains(e.target)) return;
      if (expandedExcalidrawId || e.defaultPrevented || isTyping(e.target) ||
          e.target.closest?.("dialog, [role=dialog], [role=menu], [popover]")) return;
      const pastedImage = extractPastedImage(e.clipboardData);
      if (pastedImage) {
        e.preventDefault();
        pasteNodeRef.current?.({ type: "clipboard-image", ...pastedImage });
        return;
      }
      const raw = e.clipboardData?.getData("text/plain");
      if (raw && raw.trim()) {
        const detected = detectPastedBoardContent(raw);
        if (!detected) return;
        e.preventDefault();
        pasteNodeRef.current?.(detected);
        return;
      }
      if (window.solaris?.saveClipboardImage) {
        e.preventDefault();
        pasteNodeRef.current?.({ type: "clipboard-image", needsNativeFallback: true });
      }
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
    const frame = gestureFrame((e) => {
      const vp = viewportRef.current;
      if (!vp) return;
      const p = panRef.current;
      if (p) {
        const dx = e.clientX - p.startX;
        const dy = e.clientY - p.startY;
        if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
          p.moved = true;
          if (p.button === 2) rightDragSuppressedRef.current = true;
        }
        const targetLeft = Math.max(0, p.scrollLeft - dx);
        const targetTop = Math.max(0, p.scrollTop - dy);
        ensureInfiniteExtent(targetLeft, targetTop);
        vp.scrollLeft = targetLeft;
        vp.scrollTop = targetTop;
        return;
      }
      const m = marqueeRef.current;
      if (m) {
        const { x: wx, y: wy } = clientToWorld(e.clientX, e.clientY);
        const nextRect = { x1: m.x1, y1: m.y1, x2: wx, y2: wy };
        m.moved = m.moved || Math.abs(wx - m.x1) > 4 || Math.abs(wy - m.y1) > 4;
        setMarquee(nextRect);
        const hits = nodesInRect(boardRef.current?.nodes || [], nextRect);
        const nextSel = m.additive ? new Set([...m.baseSelection, ...hits]) : new Set(hits);
        setSelectedIds(nextSel);
      }
    });
    const onMove = (e) => {
      if (panRef.current || marqueeRef.current) frame.move(e);
    };
    const onUp = (e) => {
      if (!panRef.current && !marqueeRef.current) return;
      frame.flush(e.type === "mouseup" ? e : undefined);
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
    window.addEventListener("blur", onUp);
    return () => {
      frame.cancel();
      window.removeEventListener("blur", onUp);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [clientToWorld, ensureInfiniteExtent]);
  useEffect(() => {
    const vp = viewportRef.current;
    const s = savedBoardView.current;
    if (vp && s) {
      if (Number.isFinite(s.scrollLeft)) vp.scrollLeft = s.scrollLeft;
      if (Number.isFinite(s.scrollTop)) vp.scrollTop = s.scrollTop;
    }
    return () => {
      if (viewportRef.current) {
        patchViewState(vaultName, viewKey, {
          scrollLeft: Math.round(viewportRef.current.scrollLeft),
          scrollTop: Math.round(viewportRef.current.scrollTop),
        });
      }
    };
  }, [vaultName, file]);

  useEffect(() => {
    patchViewState(vaultName, viewKey, { zoom });
  }, [vaultName, file, zoom]);
  const newBoxRef = useRef(null);
  const interactionRef = useRef(null);
  const restingNodes = interactionRef.current?.snapshot.nodes || board?.nodes;
  const needsSeparation = useMemo(() => hasOverlap(restingNodes || []), [restingNodes]);
  const canvasWidth = () => (viewportRef.current?.clientWidth || 1100) / zoom;
  useLayoutEffect(() => {
    if (!newBoxRef.current) return;
    viewportRef.current?.querySelector(".board-box.selected")?.scrollIntoView({
      block: "nearest", inline: "nearest", container: "nearest",
    });
    newBoxRef.current = null;
  }, [selectedIds]);
  const bgMenuRef = useRef(null);
  const boardRef = useRef(board);
  // Pointer-up and a navigation command may arrive before React paints the
  // last frame. Keep one authoritative immutable snapshot for both consumers.
  const replaceBoard = useCallback((next) => {
    boardRef.current = next;
    setBoard(next);
  }, []);
  const changeRef = useRef(change);
  useLayoutEffect(() => { changeRef.current = change; }, [change]);
  const persist = useCallback((snapshot) => {
    changeRef.current(() => JSON.stringify(snapshot, null, 2));
  }, []);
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

  const commit = useCallback((updater, recordUndo = true) => {
    const prev = boardRef.current;
    if (!prev) return;
    const next = typeof updater === "function" ? updater(prev) : updater;
    if (next === prev) return;
    if (recordUndo) {
      setUndoStack((u) => [...u.slice(-39), prev]);
      setRedoStack([]);
    }
    replaceBoard(next);
    persist(next);
  }, [persist, replaceBoard]);

  const updateNode = useCallback((id, patch, recordUndo = false) => {
    commit((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
    }), recordUndo);
  }, [commit]);

  const changeColumn = useCallback((node, index, text, history = false, cover = false) => {
    const current = boardRef.current?.nodes.find(n => n.id === node.id);
    if (!current || current.type !== "markdown" ||
        markdownColumns(current)[index] !== markdownColumns(node)[index]) {
      notify(t("A nota mudou. Tente criar o cartão novamente."));
      return false;
    }
    const columns = markdownColumns(current);
    columns[index] = text;
    updateNode(node.id, {
      ...columnPatch(columns), cardCover: cover || undefined,
      ...(cover && !current.customTitle && { title: "", customTitle: true }),
    }, history);
    return true;
  }, [notify, updateNode]);

  const restoreBoard = snapshot => {
    if (snapshot.layout !== boardRef.current.layout) chooseTool("select");
    const ids = new Set(snapshot.nodes.map(n => n.id));
    setSelectedIds(current => new Set([...current].filter(id => ids.has(id))));
    setEditingId(id => ids.has(id) ? id : null);
    setStickyRevision(r => r + 1);
    replaceBoard(snapshot);
    persist(snapshot);
  };
  const handleUndo = () => {
    if (!undoStack.length) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((u) => u.slice(0, -1));
    const current = boardRef.current;
    setRedoStack((r) => [...r, current]);
    restoreBoard(prev);
  };

  const handleRedo = () => {
    if (!redoStack.length) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    const current = boardRef.current;
    setUndoStack((u) => [...u, current]);
    restoreBoard(next);
  };
  undoRef.current = handleUndo;
  redoRef.current = handleRedo;

  useEffect(() => {
    const frame = gestureFrame((e) => {
      const act = interactionRef.current;
      const prev = boardRef.current;
      if (!act || !prev || (act.x === e.clientX && act.y === e.clientY)) return;
      const dx = (e.clientX - act.startX) / act.zoom;
      const dy = (e.clientY - act.startY) / act.zoom;
      // MouseDown rounds screen coordinates, pointerUp can retain fractions.
      // Use the same click tolerance at every zoom for single and group drags.
      const threshold = act.kind === "resize" ? 1 : 3 / act.zoom;
      if (!act.moved && Math.hypot(dx, dy) < threshold) return;
      act.moved = true;
      act.x = e.clientX;
      act.y = e.clientY;
      const snap = snapRef.current ? 20 : 0;
      const isPages = prev.layout === "pages";
      const maxWidth = isPages ? PAGE_WIDTH - PAGE_PAD : Infinity;
      const leftEdge = isPages ? PAGE_PAD : !companion ? 0 : 12;
      let nodes;
      if (act.kind === "group-drag") {
        nodes = moveGroup(act.snapshot.nodes, act.selectedSet, dx, dy, snap, maxWidth, leftEdge);
      } else {
        nodes = prev.nodes.map((n) => {
          if (n.id !== act.id) return n;
          if (act.kind === "resize") {
            if (n.type === "freeText")
              return resizeBoardText(act.original, act.snapshot.nodes, act.direction, dx, dy,
                maxWidth, leftEdge);
            return { ...n, ...resizeBox(act.original, prev.nodes, act.direction, dx, dy, maxWidth, leftEdge) };
          }
          let nextX = Math.max(leftEdge, Math.round(act.origX + dx));
          let nextY = Math.max(12, Math.round(act.origY + dy));
          if (snap) {
            nextX = Math.max(leftEdge, Math.round(nextX / snap) * snap);
            nextY = Math.max(12, Math.round(nextY / snap) * snap);
          }
          if (isPages) nextX = Math.min(Math.max(PAGE_PAD, maxWidth - n.width), nextX);
          return limitMove(n, prev.nodes, { x: nextX, y: nextY });
        });
      }
      replaceBoard({ ...prev, nodes });
      ensureInfiniteExtent();
    });
    const onMove = (e) => {
      const act = interactionRef.current;
      if (!act || !e.isPrimary) return;
      // A fast out-and-back drag may end before the first animation frame.
      if (Math.hypot(e.clientX - act.startX, e.clientY - act.startY) >= 3) act.traveled = true;
      frame.move(e);
    };
    const onUp = (e) => {
      if (e.isPrimary || e.type === "blur") pointerStart.current = null;
      const act = interactionRef.current;
      if (!act || (e.type !== "blur" && !e.isPrimary)) return;
      if (e.type === "pointercancel") {
        frame.cancel();
        interactionRef.current = null;
        replaceBoard(act.snapshot);
        return;
      }
      frame.flush(e.type === "pointerup" ? e : undefined);
      interactionRef.current = null;
      suppressClick.current ||= act.moved || act.traveled;
      if (!act.moved) {
        if (!act.traveled && e.type === "pointerup") act.editOnClick?.(act.startX, act.startY);
        return;
      }
      setUndoStack((u) => [...u.slice(-39), act.snapshot]);
      setRedoStack([]);
      persist(boardRef.current);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    window.addEventListener("blur", onUp);
    return () => {
      frame.cancel();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      window.removeEventListener("blur", onUp);
    };
  }, [replaceBoard, persist, companion, ensureInfiniteExtent]);

  const { imageEntries, latexEntries, pdfEntries, htmlEntries } = useMemo(() => ({
    imageEntries: entries.filter(
      (e) => e.kind === "attachment" && /\.(png|jpe?g|webp|gif|avif|svg)$/i.test(e.name),
    ),
    latexEntries: entries.filter(e => e.kind === "latex"),
    pdfEntries: entries.filter(e => e.kind === "pdf"),
    htmlEntries: entries.filter(e => e.kind === "html"),
  }), [entries]);

  React.useImperativeHandle(insertRef, () => (spec) => addNode(spec.type, null, spec));
  const isPages = board?.layout === "pages";
  const isSpatial = board?.layout === "canvas" || isPages;

  const canvasBounds = useMemo(() => {
    if (!board) return null;
    const contents = [...board.nodes, annotationExtent(board.annotations)];
    if (isPages) {
      const count = computePageCount(
        contents,
        Math.max(renderedPages, board.pageCount || 2),
      );
      return {
        w: PAGE_WIDTH,
        h: count * PAGE_STRIDE - PAGE_GAP,
        pageCount: count,
      };
    }
    const bounds = computeInfiniteCanvasBounds(contents, canvasExtent, { zoom });
    return { ...bounds, pageCount: 0 };
  }, [board?.nodes, board?.annotations, board?.pageCount, isPages, renderedPages, canvasExtent, zoom]);

  useEffect(() => {
    if (framingId && (!selectedIds.has(framingId) || selectedIds.size !== 1 ||
        connectMode || pointerTool !== "select" || expandedExcalidrawId)) setFramingId(null);
  }, [framingId, selectedIds, connectMode, pointerTool, expandedExcalidrawId]);

  if (!board) {
    return (
      <div className="empty">
        {t("O arquivo não contém um quadro Solaris (.sboard/.canvas) válido.")}
      </div>
    );
  }

  const addNode = (type, atPoint = null, spec = {}, origin = null) => {
    if (freeCanvas || type === "shape" || type === "freeText") chooseTool("select");
    const count = board.nodes.length;
    const defaults = {
      freeText: { title: "", width: 68, height: 29, titleStyle: { size: 20, align: "left" },
        ink: (isDarkHex(board.background?.color) ?? dark) ? "#f5f5f5" : "#222222" },
      shape: shapeDefaults("square"),
      sticky: { title: t("Post-it"), width: 265, height: 205, backgroundColor: "#fff0aa" },
      excalidraw: {
        title: t("Desenho {0}", count + 1),
        width: 440,
        height: 310,
        scene: emptyExcalidrawScene(),
        file: "",
      },
      latex: { title: "LaTeX", width: 380, height: 350 },
      code: { title: "", width: 440, height: 260 },
      markdown: {
        title: t("Nota {0}", count + 1),
        width: 320,
        height: 240,
        text: t("### Novo bloco\n\n- [ ] Escreva suas ideias\n- [ ] Conecte com outras notas usando `[[Nota]]`"),
      },
      image: {
        title: imageEntries[0]?.name.split("/").pop() || t("Imagem"),
        width: 300,
        height: 260,
        file: imageEntries[0]?.name || "",
        caption: "",
      },
      pdf: {
        title: pdfEntries[0]?.name.split("/").pop() || t("Documento PDF"),
        width: 380,
        height: 340,
        file: pdfEntries[0]?.name || "",
      },
      html: {
        title: t("Bloco HTML {0}", count + 1),
        width: 360,
        height: 260,
        file: "",
        text: `<div style="font-family:-apple-system,sans-serif;padding:12px;">\n  <h3 style="margin:0 0 8px;">Widget HTML</h3>\n  <p style="margin:0;opacity:0.8;">${t("Conteúdo HTML embutido neste box do quadro.")}</p>\n</div>`,
      },
      youtube: { title: "YouTube", width: 480, height: 306 },
      mermaid: {
        title: t("Diagrama {0}", count + 1),
        width: 360,
        height: 250,
        text: t("flowchart LR\n  A[Ideia] --> B[Quadro]\n  B --> C[PDF / HTML]"),
      },
    };
    const id = "box-" + crypto.randomUUID().slice(0, 8);
    const node = normalizeNode(
      {
        id,
        type,
        ...defaults[type],
        ...spec,
      },
      count,
    );
    const width = board.layout === "pages" ? PAGE_WIDTH : canvasWidth();
    const vp = viewportRef.current;
    const placementOptions =
      board.layout === "pages"
        ? {
            paginated: true,
            minY: vp && vp.scrollTop > 40 ? Math.round(vp.scrollTop / zoom) : 0,
          }
        : vp && (vp.scrollLeft > 40 || vp.scrollTop > 40)
          ? {
              minX: Math.round(vp.scrollLeft / zoom),
              minY: Math.round(vp.scrollTop / zoom),
            }
          : null;
    commit((prev) => {
      let placed;
      const baseNode = prev.layout === "pages" ? clampNodeToPageWidth(node, PAGE_WIDTH) : node;
      if (atPoint && type === "freeText") {
        const x = Math.round(atPoint.x);
        placed = { ...baseNode,
          x: prev.layout === "pages" ? Math.max(PAGE_PAD, Math.min(width - PAGE_PAD - baseNode.width, x)) : Math.max(0, x),
          y: Math.max(0, Math.round(atPoint.y - baseNode.height / 2)),
        };
      } else if (atPoint) {
        const rawX = Math.max(type === "shape" ? 0 : 12, Math.round(atPoint.x - baseNode.width / 2));
        const clampedX =
          prev.layout === "pages"
            ? Math.max(PAGE_PAD, Math.min(PAGE_WIDTH - PAGE_PAD - baseNode.width, rawX))
            : rawX;
        const candidate = {
          ...baseNode,
          x: clampedX,
          y: Math.max(12, Math.round(atPoint.y - (type === "shape" ? baseNode.height / 2 : 40))),
        };
        placed = hasOverlap([...prev.nodes, candidate])
          ? { ...baseNode, ...freePosition(prev.nodes, baseNode, width, placementOptions) }
          : candidate;
      } else {
        placed = { ...baseNode, ...freePosition(prev.nodes, baseNode, width, placementOptions) };
      }
      return {
        ...prev,
        nodes: [...prev.nodes, placed],
        edges: origin && prev.nodes.some(n => n.id === origin.id)
          ? [...prev.edges, newEdge(origin.id, id, origin.side)]
          : prev.edges,
      };
    });
    if (companion && type === "sticky" && board.layout === "canvas" && vp) {
      const scale = Math.min(1,(vp.clientWidth-40)/node.width,(vp.clientHeight-24)/node.height);
      if (scale < zoom) setZoom(clampZoom(scale));
    }
    if (!atPoint || origin) newBoxRef.current = id;
    setSelectedIds(new Set([id]));
    if (type === "sticky") {
      setPointerTool("select");
      setConnectMode(false);
      requestAnimationFrame(()=>viewportRef.current?.querySelector(".selected .sticky-text")?.focus());
    }
    if (["freeText", "shape", "markdown", "code", "mermaid", "youtube"].includes(type)) setEditingId(id);
  };

  const updateText = (node, patch, recordUndo = false) => {
    const limit = board.layout === "pages" ? PAGE_WIDTH - PAGE_PAD - node.x : 1200;
    const bounds = textBounds({ ...node, ...patch }, limit);
    updateNode(node.id, { ...patch, ...bounds }, recordUndo);
  };

  const removeNodes = (idsSet, recordUndo = true) => {
    if (!idsSet.size) return;
    commit((prev) => ({
      ...prev,
      nodes: prev.nodes.filter((n) => !idsSet.has(n.id)),
      edges: prev.edges.filter(
        (e) => !idsSet.has(e.fromNode) && !idsSet.has(e.toNode),
      ),
    }), recordUndo);
    setSelectedIds((prev) => new Set([...prev].filter((id) => !idsSet.has(id))));
    if (idsSet.has(connectFrom)) setConnectFrom(null);
    if (idsSet.has(editingId)) setEditingId(null);
    if (idsSet.has(expandedExcalidrawId)) setExpandedExcalidrawId(null);
  };

  const removeNode = (id) => removeNodes(new Set([id]));

  const duplicateNodes = (idsSet) => {
    if (!idsSet.size) return;
    const width = isPages ? PAGE_WIDTH : canvasWidth();
    const vp = viewportRef.current;
    const placement = {
      paginated: isPages,
      minX: isPages ? 0 : (vp?.scrollLeft || 0) / zoom,
      minY: (vp?.scrollTop || 0) / zoom,
    };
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
          title: ["shape", "freeText"].includes(node.type) ? node.title : node.title.trim() ? node.title + t(" (cópia)") : "",
          scene: node.scene ? structuredClone(node.scene) : null,
        };
        const pos = freePosition(existing, clone, width, placement);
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
    if (newIds.length) {
      newBoxRef.current = newIds[0];
      setSelectedIds(new Set(newIds));
    }
  };

  const alignSelection = (mode) => {
    if (selectedIds.size < 2) return;
    commit(prev => {
      const nodes = alignNodes(prev.nodes, selectedIds, mode);
      return { ...prev, nodes: isPages ? fitNodesIntoPages(nodes, PAGE_WIDTH) : nodes };
    });
  };

  duplicateSelectionRef.current = () => duplicateNodes(selectedIdsRef.current);
  removeSelectionRef.current = () => removeNodes(selectedIdsRef.current);
  nudgeSelectionRef.current = (dx, dy) => {
    const sel = selectedIdsRef.current;
    if (!sel.size || !isSpatial) return;
    commit(prev => {
      const nodes = moveGroup(prev.nodes, sel, dx, dy, 0,
        isPages ? PAGE_WIDTH - PAGE_PAD : Infinity, isPages ? PAGE_PAD : freeCanvas ? 0 : 12);
      return nodes.some((n, i) => n.x !== prev.nodes[i].x || n.y !== prev.nodes[i].y)
        ? { ...prev, nodes } : prev;
    });
  };
  pasteNodeRef.current = async (detected) => {
    const pt = lastPointerRef.current && clientToWorld(...lastPointerRef.current);
    let content = detected.type === "markdown" && webUrl(detected.text)
      ? { ...detected, cardCover: true } : detected;
    if (detected.type === "clipboard-image") {
      try {
        const boardFolder = file && file.includes("/") ? file.slice(0, file.lastIndexOf("/")) : "";
        let saved = null;
        let natW = 0;
        let natH = 0;
        if (detected.file && !detected.needsNativeFallback) {
          const [buffer, dims] = await Promise.all([
            detected.file.arrayBuffer(),
            measureBlobDimensions(detected.file),
          ]);
          natW = dims.width;
          natH = dims.height;
          saved = await window.solaris.savePastedImage(vault, boardFolder, {
            bytes: new Uint8Array(buffer),
            mime: detected.mime || detected.file.type || "",
            name: detected.name || detected.file.name || "",
          });
        } else if (window.solaris?.saveClipboardImage) {
          saved = await window.solaris.saveClipboardImage(vault, boardFolder);
          if (!saved) return;
          natW = saved.width || 0;
          natH = saved.height || 0;
        }
        if (!saved?.name || !viewportRef.current) return;
        const size = computePastedImageBoxSize(natW, natH);
        content = {
          type: "image",
          title: saved.name.split("/").pop() || t("Imagem"),
          file: saved.name,
          caption: "",
          width: size.width,
          height: size.height,
        };
        onVaultChange?.([saved.name]);
      } catch (error) {
        if (viewportRef.current) notify?.(t("Não foi possível colar a imagem: {0}", error.message));
        return;
      }
      if (!viewportRef.current) return;
    } else if (detected.type === "mermaid") {
      try {
        const [{ parseMermaidToExcalidraw }, { convertToExcalidrawElements, getCommonBounds }] =
          await Promise.all([
            import("@excalidraw/mermaid-to-excalidraw"),
            import("@excalidraw/excalidraw"),
          ]);
        const { elements, files } = await parseMermaidToExcalidraw(detected.text, {
          htmlLabels: false,
        });
        if (!elements.length) throw new Error(t("O diagrama está vazio."));
        const sceneElements = convertToExcalidrawElements(elements, { regenerateIds: true });
        const [left, top, right, bottom] = getCommonBounds(sceneElements);
        // Leave room for SVG padding, the box border, and the title bar.
        const previewScale = 0.65;
        const previewWidth = Math.ceil((right - left) * previewScale + 46);
        const previewHeight = Math.ceil((bottom - top) * previewScale + 78);
        content = {
          ...detected,
          type: "excalidraw",
          width: Math.max(detected.width, Math.min(PAGE_WIDTH - 2 * PAGE_PAD, previewWidth)),
          height: Math.max(detected.height, Math.min(860, previewHeight)),
          scene: {
            ...emptyExcalidrawScene(),
            elements: sceneElements,
            files: files || {},
          },
        };
      } catch (error) {
        if (viewportRef.current) notify?.(t("Não foi possível importar o Mermaid: {0}", error.message));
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
    const width = boardRef.current?.layout === "pages" ? PAGE_WIDTH : canvasWidth();
    const vp = viewportRef.current;
    const pasteOpts =
      boardRef.current?.layout === "pages"
        ? {
            paginated: true,
            minY: vp && vp.scrollTop > 40 ? Math.round(vp.scrollTop / zoomRef.current) : 0,
          }
        : vp && (vp.scrollLeft > 40 || vp.scrollTop > 40)
          ? {
              minX: Math.round(vp.scrollLeft / zoomRef.current),
              minY: Math.round(vp.scrollTop / zoomRef.current),
            }
          : null;
    commit((prev) => {
      let placed;
      const baseNode = prev.layout === "pages" ? clampNodeToPageWidth(node, PAGE_WIDTH) : node;
      if (pt && (prev.layout === "canvas" || prev.layout === "pages")) {
        const rawX = Math.max(12, Math.round(pt.x - baseNode.width / 2));
        const clampedX =
          prev.layout === "pages"
            ? Math.max(PAGE_PAD, Math.min(PAGE_WIDTH - PAGE_PAD - baseNode.width, rawX))
            : rawX;
        const candidate = {
          ...baseNode,
          x: clampedX,
          y: Math.max(12, Math.round(pt.y - 40)),
        };
        placed = hasOverlap([...prev.nodes, candidate])
          ? { ...baseNode, ...freePosition(prev.nodes, baseNode, width, pasteOpts) }
          : candidate;
      } else {
        placed = { ...baseNode, ...freePosition(prev.nodes, baseNode, width, pasteOpts) };
      }
      return {
        ...prev,
        nodes: [...prev.nodes, placed],
      };
    });
    newBoxRef.current = id;
    setSelectedIds(new Set([id]));
    setEditingId(null);
  };

  const connectNodes = (from, to, fromSide, toSide) => {
    setConnectFrom(null);
    setConnectMode(false);
    if (from === to || board.edges.some(edge =>
      (edge.fromNode === from && edge.toNode === to) ||
      (edge.fromNode === to && edge.toNode === from))) return;
    const edge = newEdge(from, to, fromSide, toSide);
    commit(prev => ({ ...prev, edges: [...prev.edges, edge] }));
  };

  const handleNodeMouseDown = (e, nodeId) => {
    if (connectMode) {
      suppressClick.current = true;
      e.preventDefault();
      e.stopPropagation();
      setSelectedIds(new Set([nodeId]));
      if (!connectFrom) {
        setConnectFrom(nodeId);
        return;
      }
      connectNodes(connectFrom, nodeId);
      return;
    }

    if (e.shiftKey) {
      suppressClick.current = true;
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

  const startBoxDrag = (e, node, editBody) => {
    if (connectMode || pointerTool !== "select" || spaceDown) return;
    if (e.button !== 0) return;
    // An unfocused title doubles as a grab area. Keep native text selection while editing.
    const title = e.target.closest(".box-title-input");
    if (title ? title === document.activeElement :
      e.target.closest("button, input, select, textarea, .box-resize-handle")) return;
    e.preventDefault();
    e.stopPropagation();
    // Mouse events truncate fractional pixels. Use the same coordinates as pointermove and pointerup.
    const { x: startX, y: startY } = pointerStart.current ?? { x: e.clientX, y: e.clientY };
    const curSel = selectedIdsRef.current;
    const edit = title ? () => title.focus({ preventScroll: true }) : editBody;
    const isGroup = curSel.size > 1 && curSel.has(node.id);
    if (!isGroup) {
      setSelectedIds(new Set([node.id]));
      interactionRef.current = {
        editOnClick: curSel.has(node.id) && !e.metaKey && !e.ctrlKey && !e.altKey ? edit : undefined,
        kind: "drag",
        id: node.id,
        startX,
        startY,
        origX: node.x,
        origY: node.y,
        zoom: zoomRef.current,
        snapshot: boardRef.current,
        moved: false,
      };
    } else {
      interactionRef.current = {
        kind: "group-drag",
        startX,
        startY,
        zoom: zoomRef.current,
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

  const isCanvas = board.layout === "canvas";
  const showNav = value => {
    setNavigation(value);
    if (!value) setAreaDraft(null);
    if (getViewState(vaultName, file)?.mapOpen === undefined) setMapOpen(value);
    if (!companion) patchViewState(vaultName,file,{navigation:value});
  };
  function focusNodes(nodes) {
    const vp = viewportRef.current;
    const box = bounds(nodes);
    const width = vp.clientWidth;
    const nextZoom = clampZoom(Math.min(1.2, width/(box.width+60), vp.clientHeight/(box.height+110)));
    const worldX = box.x+box.width/2, worldY = box.y+box.height/2;
    const offsetX = width/2, offsetY = vp.clientHeight/2;
    setSelectedIds(new Set(nodes.map(n=>n.id)));
    if (nextZoom === zoom) vp.scrollTo(worldX*zoom-offsetX,worldY*zoom-offsetY);
    else {
      pendingZoomAnchorRef.current = {worldX,worldY,offsetX,offsetY};
      setZoom(nextZoom);
    }
    if (rootRef.current.clientWidth < 780) showNav(false);
  }
  const switchLayout = (nextLayout) => {
    canvasOptions?.closest("[popover]")?.hidePopover();
    if (nextLayout !== "pages" || isShapeTool(pointerTool) || pointerTool === "freeText") chooseTool("select");
    if (nextLayout === board.layout) {
      if (inMap) showNav(false);
      return;
    }
    setConnectMode(false);
    setConnectFrom(null);
    setLinkDrag(null);
    closeConnection();
    if (nextLayout === "pages") {
      commit((prev) => {
        const fitted = fitNodesIntoPages(prev.nodes, PAGE_WIDTH);
        const nextCount = computePageCount(fitted, Math.max(prev.pageCount || 2, 2));
        renderedPagesRef.current = nextCount;
        setRenderedPages(nextCount);
        setCurrentPage(1);
        return {
          ...prev,
          layout: "pages",
          pageCount: nextCount,
          nodes: fitted,
        };
      });
      if (viewportRef.current) viewportRef.current.scrollLeft = 0;
      return;
    }
    commit((prev) => ({ ...prev, layout: nextLayout }));
  };

  const addPage = () => {
    const nextCount = Math.max(canvasBounds.pageCount, renderedPagesRef.current, board.pageCount || 2) + 1;
    renderedPagesRef.current = nextCount;
    setRenderedPages(nextCount);
    commit((prev) => ({
      ...prev,
      layout: "pages",
      pageCount: nextCount,
    }));
    requestAnimationFrame(() => {
      const vp = viewportRef.current;
      if (!vp) return;
      const targetTop = Math.max(0, Math.round((nextCount - 1) * PAGE_STRIDE * zoomRef.current));
      vp.scrollTo({ top: targetTop, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
      setCurrentPage(nextCount);
    });
  };

  const boardBgStyle = buildBoardBgStyle(
    board.background,
    boardBg,
    dark,
    board.layout === "canvas" ? zoom : 1,
    freeCanvas ? 1 : 1.4,
  );
  const pageSheetBgStyle = buildBoardBgStyle(board.background, boardBg, dark, 1);

  const addLinkedHtmlBoxes = async (filePaths, atPoint = null) => {
    const validPaths = filePaths.filter(Boolean);
    if (!validPaths.length) return;
    const width = boardRef.current?.layout === "pages" ? PAGE_WIDTH : canvasWidth();
    const vp = viewportRef.current;
    const placementOpts =
      boardRef.current?.layout === "pages"
        ? {
            paginated: true,
            minY: vp && vp.scrollTop > 40 ? Math.round(vp.scrollTop / zoomRef.current) : 0,
          }
        : vp && (vp.scrollLeft > 40 || vp.scrollTop > 40)
          ? {
              minX: Math.round(vp.scrollLeft / zoomRef.current),
              minY: Math.round(vp.scrollTop / zoomRef.current),
            }
          : null;
    const createdIds = [];
    commit((prev) => {
      const nextNodes = [...prev.nodes];
      validPaths.forEach((relPath, idx) => {
        const id = "box-" + crypto.randomUUID().slice(0, 8);
        createdIds.push(id);
        const rawNode = normalizeNode(
          {
            id,
            type: "html",
            title: relPath.split("/").pop() || t("Box HTML"),
            file: relPath,
            text: "",
            width: 440,
            height: 340,
            allowScripts: false,
          },
          nextNodes.length,
        );
        const baseNode = prev.layout === "pages" ? clampNodeToPageWidth(rawNode, PAGE_WIDTH) : rawNode;
        let placed;
        if (atPoint && idx === 0 && (prev.layout === "canvas" || prev.layout === "pages")) {
          const rawX = Math.max(12, Math.round(atPoint.x - baseNode.width / 2));
          const clampedX =
            prev.layout === "pages"
              ? Math.max(PAGE_PAD, Math.min(PAGE_WIDTH - PAGE_PAD - baseNode.width, rawX))
              : rawX;
          const candidate = {
            ...baseNode,
            x: clampedX,
            y: Math.max(12, Math.round(atPoint.y - 40)),
          };
          placed = hasOverlap([...nextNodes, candidate])
            ? { ...baseNode, ...freePosition(nextNodes, baseNode, width, placementOpts) }
            : candidate;
        } else {
          placed = { ...baseNode, ...freePosition(nextNodes, baseNode, width, placementOpts) };
        }
        nextNodes.push(placed);
      });
      return {
        ...prev,
        nodes: nextNodes,
      };
    });
    if (createdIds.length) {
      newBoxRef.current = createdIds[createdIds.length - 1];
      setSelectedIds(new Set(createdIds));
      setEditingId(null);
      notify?.(t("Arquivo HTML adicionado ao quadro!"), true);
    }
  };

  const handleBoardDragOver = (e) => {
    const types = Array.from(e.dataTransfer?.types || []);
    const isLinkedFile = draggedEntry && (isHtmlVaultEntry(draggedEntry) || draggedEntry.kind === "latex");
    const hasEntryPayload = types.includes("application/x-solaris-entry") && (!draggedEntry || isLinkedFile);
    const hasExternalFiles = types.includes("Files");
    if (!isLinkedFile && !hasEntryPayload && !hasExternalFiles) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    if (!dropActive) setDropActive(true);
  };

  const handleBoardDragLeave = (e) => {
    if (!e.currentTarget.contains(e.relatedTarget)) {
      setDropActive(false);
    }
  };

  const handleBoardDrop = async (e) => {
    setDropActive(false);
    const dropPoint = isSpatial ? clientToWorld(e.clientX, e.clientY) : null;

    if (draggedEntry?.kind === "latex") {
      e.preventDefault();
      e.stopPropagation();
      addNode("latex", dropPoint, { file: draggedEntry.name, title: draggedEntry.name.split("/").pop() });
      return;
    }
    // 1. HTML file dragged from Solaris sidebar tree
    const draggedHtml =
      extractDraggedHtmlEntry(e.dataTransfer, entries) ||
      (draggedEntry && isHtmlVaultEntry(draggedEntry) ? draggedEntry : null);
    if (draggedHtml) {
      e.preventDefault();
      e.stopPropagation();
      await addLinkedHtmlBoxes([draggedHtml.name], dropPoint);
      return;
    }

    // 2. External .html / .htm file(s) dragged from Finder / OS
    const droppedHtmlFiles = extractDroppedHtmlFiles(e.dataTransfer);
    if (!droppedHtmlFiles.length) return;
    e.preventDefault();
    e.stopPropagation();
    const boardFolder = file && file.includes("/") ? file.slice(0, file.lastIndexOf("/")) : "";
    const savedNames = [];
    for (const htmlFile of droppedHtmlFiles) {
      try {
        const content = await htmlFile.text();
        const saved = await window.solaris.saveDroppedHtml(vault, boardFolder, {
          content,
          name: htmlFile.name,
        });
        if (saved?.name) savedNames.push(saved.name);
      } catch (error) {
        if (viewportRef.current) notify?.(t("Não foi possível adicionar o HTML: {0}", error.message));
      }
    }
    if (!savedNames.length || !viewportRef.current) return;
    onVaultChange?.(savedNames);
    await addLinkedHtmlBoxes(savedNames, dropPoint);
  };

  const expandedNode = expandedExcalidrawId
    ? board.nodes.find((n) => n.id === expandedExcalidrawId)
    : null;

  const selectedNode = selectedIds.size === 1 && !connectMode && !linkDrag &&
    pointerTool === "select" && board.nodes.find(n => selectedIds.has(n.id));
  const selectedNote = freeCanvas && selectedNode?.type === "markdown" && selectedNode;
  const selectedSticky = selectedNode?.type === "sticky" && selectedNode;
  const selectedShape = selectedNode?.type === "shape" && selectedNode;
  const fitToText = isSpatial && (selectedShape?.title || selectedSticky?.text || "").trim() ? () => {
    const box = viewportRef.current.querySelector(".board-box.selected");
    const patch = compactTextBox(box, selectedNode, zoom);
    if (patch) updateNode(selectedNode.id, patch, true);
  } : null;
  const activeColumn = node => markdownFocus?.id === node.id
    ? Math.min(markdownFocus.index, markdownColumns(node).length - 1) : 0;
  const textSizeControl = node => <>
    <BoxTextSize zoom={node.markdownZoom}
      change={value => updateNode(node.id, { markdownZoom: clampDocumentZoom(value) }, true)} />
    <button type="button" className="markdown-split-toggle" aria-label={t("Dividido")}
      title={t("Markdown à esquerda e visualização à direita")} aria-pressed={splitBoxes.has(node.id)}
      onClick={() => toggleSplit(node.id)}>
      <Columns2 size={16} />{freeCanvas && t("Dividido")}
    </button>
    <ColumnControl count={markdownColumns(node).length} change={count => {
      setEditingId(null);
      setMarkdownFocus(null);
      updateNode(node.id, { ...resizeColumns(markdownColumns(node), count), cardCover: undefined }, true);
      rootRef.current.focus({ preventScroll: true });
    }} />
    <CardPhotos key={node.id} source={node.text} vault={vault} notify={notify} compact={!freeCanvas} />
  </>;
  const canConnect = pointerTool === "select" && !spaceDown;
  const selectedEdge = board.edges.find(edge => edge.id === connectionPopup?.id);
  const edgeLayer = (board.edges.length > 0 || linkDrag) && (
    <ConnectionLayer board={board} drag={linkDrag} active={selectedEdge?.id}
      edit={editConnection} />
  );
  const annotationKey = isSpatial ? "annotations" : "gridAnnotations";
  const boardInk = board[annotationKey] || [];
  const worldLayer = (annotating || boardInk.length > 0) && <AnnotationLayer className="board-world-ink"
    settings={annotationTools.settings} items={boardInk} editing={annotating && !spaceDown}
    onChange={(items, history) => commit(prev => ({ ...prev, [annotationKey]: items }), history)} />;

  const historyButtons = (
    <div className="zoom-group">
      <button
        type="button"
        className="icon"
        title={t("Desfazer (⌘Z)")}
        aria-label={t("Desfazer no board")}
        disabled={!undoStack.length}
        onClick={handleUndo}
      >
        <Undo2 size={14} />
      </button>
      <button
        type="button"
        className="icon"
        title={t("Refazer (⌘⇧Z)")}
        aria-label={t("Refazer no board")}
        disabled={!redoStack.length}
        onClick={handleRedo}
      >
        <Redo2 size={14} />
      </button>
    </div>
  );
  const subbar = (
      <div className={"board-subbar" + (freeCanvas ? " canvas-subbar" : "")}>
        <div className="segment">
          <button
            type="button"
            aria-pressed={board.layout === "canvas"}
            title={t("Canvas Livre")}
            onClick={() => switchLayout("canvas")}
          >
            <Grid2x2 size={14} />
            {t("Canvas Livre")}
          </button>
          <button
            type="button"
            aria-pressed={board.layout === "pages"}
            title={t("Páginas")}
            onClick={() => switchLayout("pages")}
          >
            <Files size={14} />
            {t("Páginas")}
          </button>
          <button
            type="button"
            aria-pressed={board.layout === "grid"}
            title={t("Grade Bento")}
            onClick={() => switchLayout("grid")}
          >
            <LayoutGrid size={14} />
            {t("Grade Bento")}
          </button>
        </div>

        <div className="board-controls">
          {isCanvas && <>
            <button className="chip-btn" aria-label={t("Navegar")} title={t("Navegar")} aria-pressed={navigation}
              onClick={()=>showNav(!navigation)}><PanelLeft size={14}/>{t("Navegar")}</button>
            <button className="icon" aria-label={t("Minimapa")} title={t("Minimapa")} aria-pressed={mapOpen}
              onClick={()=>{setMapOpen(!mapOpen);if(!companion)patchViewState(vaultName,file,{mapOpen:!mapOpen})}}><MapIcon size={15}/></button>
          </>}
          {!freeCanvas && <button title={t("Anotar")} type="button" className="chip-btn board-annotate" aria-pressed={annotating} onClick={() => {
            setConnectMode(false);
            setEditingId(null);
            setPointerTool(annotating ? "select" : "annotate");
          }}><PenTool size={14} />{t("Anotar")}</button>}
          <div className="segment" role="group" aria-label={t("Ferramenta do cursor")}>
            {!freeCanvas && <><button
              type="button"
              aria-pressed={pointerTool === "select" && !connectMode}
              title={t("Selecionar área e mover boxes (V)")}
              onClick={() => chooseTool("select")}
            >
              <MousePointer2 size={13} />
              {t("Selecionar")}
            </button>
            <button
              type="button"
              disabled={!isSpatial}
              aria-pressed={pointerTool === "pan"}
              title={t("Arrastar tela / Pan (H, segure Espaço ou arraste com botão direito)")}
              onClick={() => chooseTool("pan")}
            >
              <Hand size={13} />
              {t("Mão")}
            </button></>}
          </div>
          <button
            type="button"
            className="chip-btn"
            title={t("Adicionar nova página abaixo")}
            hidden={isCanvas}
            disabled={!isPages}
            onClick={addPage}
          >
            <Plus size={13} />
            {t("Nova página")}
          </button>

          {!freeCanvas && historyButtons}

          <div className="bg-picker-wrap" ref={bgMenuRef}>
            <button
              type="button"
              className={"chip-btn" + (bgMenuOpen ? " active" : "")}
              aria-expanded={bgMenuOpen}
              aria-label={t("Personalizar fundo do quadro")}
              onClick={() => setBgMenuOpen((v) => !v)}
            >
              <Palette size={14} />
              <span>{t("Fundo")}</span>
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
                aria-label={t("Opções de fundo do quadro")}
              >
                <div className="bg-popover-section">
                  <div className="bg-popover-title">{t("Estilo do padrão")}</div>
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
                          <span>{t(p.label)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="bg-popover-section">
                  <div className="bg-popover-title">{t("Cor de fundo")}</div>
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
                        {t("Espaçamento ·")}{" "}{board.background?.spacing || 22} px
                      </span>
                      <input
                        type="range"
                        aria-label={t("Espaçamento do padrão")}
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
                        {t("Intensidade ·")}{" "}
                        {Math.round((board.background?.opacity || 0.14) * 100)}%
                      </span>
                      <input
                        type="range"
                        aria-label={t("Intensidade do padrão")}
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
                  {t("Restaurar fundo padrão")}
                </button>
              </div>
            )}
          </div>

          {!freeCanvas && <button
            type="button"
            aria-pressed={connectMode}
            title={connectMode ? t(connectFrom ? "Clique no box de destino…" : "Clique no box de origem…") : t("Conectar boxes")}
            className={"chip-btn" + (connectMode ? " active" : "")}
            onClick={() => chooseTool(connectMode ? "select" : "connect")}
          >
            <Link2 size={14} />
            {t("Conectar boxes")}
          </button>}
          <button
            type="button"
            disabled={!isSpatial}
            className={"chip-btn" + (snapToGrid ? " active" : "")}
            aria-pressed={snapToGrid}
            title={t("Alinhar automaticamente à grade (20px) ao mover boxes")}
            onClick={() => setSnapToGrid((v) => !v)}
          >
            <Magnet size={13} />
            {t("Grade")}
          </button>
          <button type="button" className="chip-btn separate-boxes" style={{ display: isSpatial && needsSeparation ? undefined : "none" }} onClick={() =>
            commit((prev) => ({
              ...prev,
              nodes: separateBoxes(prev.nodes, isPages ? PAGE_WIDTH : canvasWidth()),
            }))
          }>
            {t("Separar blocos")}
          </button>


        </div>
      </div>
  );

  return (
    <div className={"board-root"+(isCanvas?" canvas-mode":"")+(companion?" companion":"")}
      ref={rootRef} tabIndex={-1}
      onKeyDown={e => {
        if (e.key !== "Enter" || e.target !== rootRef.current || !selectedNode || e.defaultPrevented ||
            e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || e.nativeEvent.isComposing) return;
        if (selectedNode?.type === "markdown" && splitBoxes.has(selectedNode.id))
          viewportRef.current.querySelector(".selected .markdown-source textarea")?.focus();
        else if (selectedSticky) viewportRef.current.querySelector(".selected .sticky-text")?.focus();
        else if (["markdown", "code", "freeText", "shape", "mermaid"].includes(selectedNode.type))
          setEditingId(selectedNode.id);
        else return;
        e.preventDefault();
      }}
      onPointerDownCapture={e => {
        if (!e.isPrimary || e.button !== 0) return;
        suppressClick.current = false;
        pointerStart.current = { x: e.clientX, y: e.clientY };
      }}
      onClickCapture={e => {
        // A link or embedded drawing under a released drag must not activate.
        if (suppressClick.current && e.detail > 0) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
      onMouseDownCapture={(e) => {
        if (e.button !== 0) return;
        const box = e.target.closest(".board-box");
        if (!companion && !e.target.closest(".board-viewport")) return;
        // First click selects the box. A second click places the cursor in the text.
        if (box && !selectedIds.has(box.dataset.nodeId) && e.target.matches(".box-title-input, .sticky-text")) {
          e.preventDefault();
        } else if (e.target.closest("input, textarea, button, select, [contenteditable], [popover]")) {
          return;
        }
        // Dragging the header prevents the browser from moving focus out of the previous editor.
        rootRef.current.focus({ preventScroll: true });
      }}>
      {editCard && <EditCard card={editCard} vault={vault} file={file} entries={entries} refresh={onVaultChange}
        close={() => setEditCard(null)} />}
      {freeCanvas && canvasHeader ? <>
        {createPortal(subbar, canvasOptions || canvasHeader)}
        {createPortal(historyButtons, canvasHeader)}
      </> : subbar}

      {annotating && <AnnotationToolbar label="Ferramentas de anotação do quadro" controls={annotationTools}
        undo={undoStack.length ? handleUndo : null} redo={redoStack.length ? handleRedo : null} />}
      <div className="board-split">
      {isCanvas && navigation && <CanvasNavigation editing={areaDraft} setEditing={setAreaDraft} nodes={board.nodes} areas={areas} selected={selectedIds}
        focus={focusNodes} close={()=>showNav(false)} assign={(members,area)=>{
          const ids = new Set(members.map(n=>n.id));
          commit(prev=>({...prev,nodes:prev.nodes.map(n=>ids.has(n.id)?{...n,area}:n)}));
        }}/>}
      <div className="board-body">
        {selectedNode?.type === "freeText" && selectedNode.title.trim() && <TextToolbar node={selectedNode} viewport={viewportRef} zoom={zoom}
          update={patch => updateText(selectedNode, patch, true)}
          edit={() => setEditingId(selectedNode.id)}
          duplicate={() => duplicateNodes(selectedIds)}
          remove={() => removeNode(selectedNode.id)} />}
        {selectedSticky && <StickyToolbar fit={fitToText} key={selectedSticky.id} node={selectedSticky} viewport={viewportRef}
          zoom={zoom} canvas={freeCanvas} dark={isDarkHex(selectedSticky.backgroundColor) ?? dark}
          session={stickySession?.id === selectedSticky.id ? stickySession : null}
          changePaper={backgroundColor => updateNode(selectedSticky.id, { backgroundColor }, true)} />}
        {selectedShape && <ShapeToolbar fit={fitToText} node={selectedShape} viewport={viewportRef} zoom={zoom}
          session={shapeSession?.id === selectedShape.id ? shapeSession : null}
          update={patch => updateNode(selectedShape.id, patch, true)}
          edit={() => setEditingId(selectedShape.id)}
          duplicate={() => duplicateNodes(selectedIds)}
          remove={() => removeNode(selectedShape.id)} />}
        {selectedNote && <CanvasFormat node={selectedNote} viewport={viewportRef} zoom={zoom}
          column={activeColumn(selectedNote)}
          change={text => {
            setEditingId(selectedNote.id);
            if (markdownFocus?.append) setMarkdownFocus({ id: selectedNote.id, index: activeColumn(selectedNote) });
            changeColumn(selectedNote, activeColumn(selectedNote), text, true);
          }}>
          {textSizeControl(selectedNote)}
        </CanvasFormat>}
        {connectionPopup && (selectedEdge || connectionPopup.origin) && (
          <ConnectionPopup key={connectionPopup.id || "create"} popup={connectionPopup}
            edge={selectedEdge} close={closeConnection} types={BOX_META}
            add={type => {
              addNode(type, connectionPopup.point, {}, connectionPopup.origin);
              closeConnection();
            }}
            update={(patch, history) => commit(prev => ({
              ...prev, edges: prev.edges.map(edge => edge.id === selectedEdge.id ? { ...edge, ...patch } : edge),
            }), history)}
            remove={() => { removeEdge(selectedEdge.id); closeConnection(); }}
          />
        )}
        {isCanvas && mapOpen && board.nodes.length>0 && <CanvasMap viewport={viewportRef} nodes={board.nodes} areas={areas} zoom={zoom} selected={selectedIds}/>}
        <div
          ref={viewportRef}
        className={
          "board-viewport" +
          (canConnect && !linkDrag && !connectMode ? " edges-editable" : "") +
          (connectMode ? " pick-connection" : "") +
          (linkDrag ? " connecting" : "") +
          (isPages ? " layout-pages" : "") +
          (dropActive ? " drop-active" : "") +
          (spaceDown || pointerTool === "pan" ? " pan-ready" : "") +
          (panning ? " panning" : "")
        }
        onDragOver={handleBoardDragOver}
        onDragLeave={handleBoardDragLeave}
        onDrop={handleBoardDrop}
        style={
          board.layout === "grid"
            ? boardBgStyle
            : board.layout === "canvas" && board.background?.color
              ? { backgroundColor: board.background.color }
              : undefined
        }
        onContextMenu={(e) => {
          if (rightDragSuppressedRef.current) {
            e.preventDefault();
            rightDragSuppressedRef.current = false;
          }
        }}
        onMouseMove={(e) => {
          if (!viewportRef.current) return;
          lastPointerRef.current = [e.clientX, e.clientY];
        }}
        onDoubleClick={(e) => {
          if (!isSpatial || spaceDown || pointerTool !== "select" || connectMode) return;
          if (e.target.closest(".board-box, .board-empty, .board-add-page-btn, button, input, select, textarea"))
            return;
          const pt = clientToWorld(e.clientX, e.clientY);
          addNode("markdown", pt);
        }}
        onMouseDown={(e) => {
          const vp = viewportRef.current;
          if (!vp) return;
          const isMiddle = e.button === 1;
          const isRightPan =
            e.button === 2 &&
            isSpatial &&
            !e.target.closest("button, input, select, textarea, .board-empty");
          const isEmptyCanvas =
            e.button === 0 &&
            !e.target.closest(".board-box, .board-empty, .board-add-page-btn, button, input, select, textarea");
          if (
            isMiddle ||
            isRightPan ||
            ((spaceDown || pointerTool === "pan") && e.button === 0 && !e.target.closest("button, input, select, textarea"))
          ) {
            if (!isRightPan) e.preventDefault();
            rightDragSuppressedRef.current = false;
            panRef.current = {
              button: e.button,
              moved: false,
              startX: e.clientX,
              startY: e.clientY,
              scrollLeft: vp.scrollLeft,
              scrollTop: vp.scrollTop,
            };
            setPanning(true);
            return;
          }
          if (isEmptyCanvas && isSpatial) {
            e.preventDefault();
            const { x: wx, y: wy } = clientToWorld(e.clientX, e.clientY);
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
        onScroll={(e) => {
          const sl = e.currentTarget.scrollLeft;
          const st = e.currentTarget.scrollTop;
          ensureInfiniteExtent(sl, st);
          patchViewState(vaultName, viewKey, {
            scrollLeft: Math.round(sl),
            scrollTop: Math.round(st),
          });
        }}
      >
        {board.layout === "grid" && board.nodes.length === 0 && !annotating && !boardInk.length ? (
          <div className="board-empty">
            <h2>{t("Quadro vazio")}</h2>
            <p>
              {t("Adicione boxes independentes de")}{" "}<strong>Excalidraw</strong>,{" "}
              <strong>Markdown</strong>, <strong>{t("Código")}</strong>, <strong>{t("Imagem")}</strong>,{" "}
              <strong>LaTeX</strong>, <strong>PDF</strong>, <strong>HTML</strong>, <strong>YouTube</strong>{" "}{t("ou")}{" "}
              <strong>Mermaid</strong> {t("neste mesmo arquivo.")}
            </p>
            <div className="board-empty-actions">
              <button type="button" className="primary" onClick={() => addNode("excalidraw")}>
                <PenTool size={15} />{" "}{t("+ Box Excalidraw")}
              </button>
              <button type="button" className="secondary-btn" onClick={() => addNode("markdown")}>
                <FileText size={15} />{" "}{t("+ Box Markdown")}
              </button>
              <button type="button" className="secondary-btn" onClick={() => addNode("latex")}>
                <Sigma size={15} />{" "}{t("+ Box LaTeX")}
              </button>
              <button type="button" className="secondary-btn" onClick={() => addNode("code")}>
                <Code2 size={15} />{" "}{t("+ Box Código")}
              </button>
              <button type="button" className="secondary-btn" onClick={() => addNode("image")}>
                <ImageIcon size={15} />{" "}{t("+ Box Imagem")}
              </button>
              <button type="button" className="secondary-btn" onClick={() => addNode("pdf")}>
                <FileSpreadsheet size={15} />{" "}{t("+ Box PDF")}
              </button>
              <button type="button" className="secondary-btn" onClick={() => addNode("html")}>
                <FileCode2 size={15} />{" "}{t("+ Box HTML")}
              </button>
              <button type="button" className="secondary-btn" onClick={() => addNode("youtube")}>
                <Video size={15} />{" "}{t("+ Box YouTube")}
              </button>
            </div>
          </div>
        ) : board.layout === "grid" ? (
          <div
            className={"board-bento" + (board.edges.length ? " has-connections" : "")}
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
            {edgeLayer}
            {worldLayer}
            {board.nodes.map((node) => renderBox(node, true))}
          </div>
        ) : (
          <div className={isPages ? "board-pages-column" : undefined}>
            <div
              ref={stageRef}
              className={"board-canvas-stage" + (isPages ? " board-pages-stage" : "")}
              style={{
                width: canvasBounds.w * zoom,
                height: canvasBounds.h * zoom,
                ...(board.layout === "canvas" ? boardBgStyle : {}),
              }}
            >
              <div
                ref={innerRef}
                className="board-canvas-inner"
                style={{
                  width: canvasBounds.w,
                  height: canvasBounds.h,
                  transform: `scale(${zoom})`,
                  transformOrigin: "0 0",
                }}
              >
                {isCanvas && <AreaFrames areas={areas} selected={selectedIds}/>}
                {isPages &&
                  Array.from({ length: canvasBounds.pageCount }, (_, idx) => (
                    <div
                      key={idx}
                      className="board-page-sheet"
                      data-page={idx + 1}
                      style={{
                        top: idx * PAGE_STRIDE,
                        width: PAGE_WIDTH,
                        height: PAGE_HEIGHT,
                        ...pageSheetBgStyle,
                      }}
                    >
                      <span className="board-page-label">
                        {t("Página {0}", idx + 1)}
                      </span>
                    </div>
                  ))}
                {edgeLayer}
                {worldLayer}
                {board.nodes.length === 0 && pointerTool !== "freeText" && !isShapeTool(pointerTool) && !annotating && !boardInk.length && (
                  <div className={"board-empty board-empty-floating" + (isPages ? " in-pages" : "")}>
                    <h2>{isPages ? t("Quadro paginado") : t("Quadro infinito")}</h2>
                    <p>
                      {isPages
                        ? t("Role infinitamente para baixo para gerar novas páginas ou adicione seus boxes.")
                        : t("Role ou arraste em qualquer direção (baixo e direita) para explorar espaço infinito.")}
                    </p>
                    <div className="board-empty-actions">
                      <button type="button" className="primary" onClick={() => addNode("excalidraw")}>
                        <PenTool size={15} />{" "}{t("+ Box Excalidraw")}
                      </button>
                      <button type="button" className="secondary-btn" onClick={() => addNode("markdown")}>
                        <FileText size={15} />{" "}{t("+ Box Markdown")}
                      </button>
                      <button type="button" className="secondary-btn" onClick={() => addNode("latex")}>
                        <Sigma size={15} />{" "}{t("+ Box LaTeX")}
                      </button>
                      <button type="button" className="secondary-btn" onClick={() => addNode("code")}>
                        <Code2 size={15} />{" "}{t("+ Box Código")}
                      </button>
                      <button type="button" className="secondary-btn" onClick={() => addNode("image")}>
                        <ImageIcon size={15} />{" "}{t("+ Box Imagem")}
                      </button>
                      <button type="button" className="secondary-btn" onClick={() => addNode("pdf")}>
                        <FileSpreadsheet size={15} />{" "}{t("+ Box PDF")}
                      </button>
                      <button type="button" className="secondary-btn" onClick={() => addNode("html")}>
                        <FileCode2 size={15} />{" "}{t("+ Box HTML")}
                      </button>
                      <button type="button" className="secondary-btn" onClick={() => addNode("youtube")}>
                        <Video size={15} />{" "}{t("+ Box YouTube")}
                      </button>
                      {!isPages && (
                        <button type="button" className="secondary-btn" onClick={() => switchLayout("pages")}>
                          <Files size={15} />{" "}{t("Usar modo Páginas")}
                        </button>
                      )}
                    </div>
                  </div>
                )}
                {board.nodes.map((node) => renderBox(node, false))}
                {pointerTool === "freeText" && !spaceDown && (
                  <div className="shape-layer board-text-layer" onClick={e => {
                    e.stopPropagation();
                    addNode("freeText", clientToWorld(e.clientX, e.clientY));
                  }} onMouseDown={e => { if (e.button === 0) e.stopPropagation(); }} />
                )}
                {isShapeTool(pointerTool) && !spaceDown && (
                  <ShapeLayer key={pointerTool} kind={pointerTool} toWorld={clientToWorld}
                    insert={(point, spec) => addNode("shape", point, spec)} />
                )}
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
            {isPages && (
              <div className="board-pages-footer" style={{ width: PAGE_WIDTH * zoom }}>
                <button
                  type="button"
                  className="board-add-page-btn"
                  onClick={addPage}
                >
                  <Plus size={15} />
                  {t("Adicionar página {0}", canvasBounds.pageCount + 1)}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Contextual Floating Multi-Selection Bar */}
      {selectedIds.size >= 2 && isSpatial && !(isCanvas && areaDraft) && (
        <div
          className="board-selection-bar"
          role="toolbar"
          aria-label={t("Ações para boxes selecionados")}
        >
          {isCanvas && <button className="sel-btn" onClick={()=>{
            showNav(true);
            setAreaDraft({name:"",members:board.nodes.filter(n=>selectedIds.has(n.id))});
          }}><Plus size={14}/>{t("Área")}</button>}
          <span className="sel-count">{selectedIds.size}{" "}{t("selecionados")}</span>
          <div className="markup-sep" />
          <button
            type="button"
            className="sel-btn"
            title={t("Alinhar à esquerda")}
            onClick={() => alignSelection("left")}
          >
            <AlignStartVertical size={13} />{" "}{t("Esquerda")}
          </button>
          <button
            type="button"
            className="sel-btn"
            title={t("Alinhar ao topo")}
            onClick={() => alignSelection("top")}
          >
            <AlignStartHorizontal size={13} />{" "}{t("Topo")}
          </button>
          <button
            type="button"
            className="sel-btn"
            title={t("Alinhar em linha horizontal")}
            onClick={() => alignSelection("row")}
          >
            <Columns3 size={13} />{" "}{t("Em linha")}
          </button>
          <button
            type="button"
            className="sel-btn"
            title={t("Organizar em grade")}
            onClick={() => alignSelection("grid")}
          >
            <LayoutGrid size={13} />{" "}{t("Grade")}
          </button>
          <div className="markup-sep" />
          <button
            type="button"
            className="sel-btn"
            title={t("Duplicar seleção (⌘D)")}
            onClick={() => duplicateNodes(selectedIds)}
          >
            <Copy size={13} />{" "}{t("Duplicar")}
          </button>
          <button
            type="button"
            className="sel-btn danger"
            title={t("Excluir selecionados (Delete)")}
            onClick={() => removeNodes(selectedIds)}
          >
            <Trash2 size={13} />{" "}{t("Excluir")}
          </button>
        </div>
      )}

      {!companion && <DocumentZoom
            zoom={zoom}
            onStep={stepZoom}
            onReset={() => zoomAt(1)}
            min={0.25}
            max={3}
            outTitle={t("Diminuir zoom (⌘-)")}
            inTitle={t("Aumentar zoom (⌘+)")}
            resetTitle={t("Redefinir zoom para 100% (⌘0)")}
            title={t("Pinça ou ⌘ + rolagem sobre o fundo do quadro")}
          >
            <button
              type="button"
              className="icon"
              title={t("Ajustar todos os boxes na tela (Shift+1)")}
              aria-label={t("Ajustar zoom à tela")}
              onClick={fitToView}
            >
              <Maximize size={13} />
            </button>
          </DocumentZoom>}
      <div className="board-footer">
        {isPages && <span className="board-page-pill" aria-label={t("Página atual")}>
          {t("Pág. {0} / {1}", currentPage, canvasBounds.pageCount)}
        </span>}
        {companion && <div className="board-zoom-hud">
          <ZoomControls zoom={zoom} onStep={stepZoom} onReset={() => zoomAt(1)} min={0.25} max={3}>
            <button className="icon" aria-label={t("Enquadrar tudo")} onClick={fitToView}><Maximize size={13}/></button>
          </ZoomControls>
        </div>}
      <div className="board-dock" role="toolbar" aria-label={t("Adicionar box ao quadro")}>
        {freeCanvas && <CanvasTools choose={chooseTool} connecting={connectFrom}
          active={connectMode ? "connect" : annotating && annotationTools.settings.tool === "eraser" ? "eraser" : pointerTool} />}
        {companion && isCanvas && <div className="canvas-tools">
          <button className="icon" title={t("Selecionar")} aria-pressed={pointerTool==="select"}
            onClick={() => chooseTool("select")}><MousePointer2 size={16}/></button>
          <button className="icon" title={t("Mão")} aria-pressed={pointerTool==="pan"}
            onClick={() => chooseTool("pan")}><Hand size={16}/></button>
          <button className="icon" title={t("Anotar")} aria-label={t("Anotar")} aria-pressed={annotating}
            onClick={()=>{setConnectMode(false);setEditingId(null);setPointerTool(annotating?"select":"annotate")}}><Pencil size={16}/></button>
        </div>}
        <span className="dock-label">{t("Inserir box:")}</span>
        {(freeCanvas ? ["markdown", "code", "pdf", "image", "mermaid", "youtube", "sticky"] : Object.keys(BOX_META).filter(type => type !== "shape" && type !== "freeText")).map(type => {
          const meta = BOX_META[type];
          const Icon = meta.Icon;
          return (
            <button
              key={type}
              type="button"
              className="dock-btn"
              aria-label={companion && type==="sticky"?t("Post-it livre"):t(meta.label)}
              title={t(meta.label)}
              onClick={() => addNode(type)}
            >
              <Icon size={14} style={{ color: meta.color }} />
              {t(freeCanvas && type === "markdown" ? "Nota" : meta.label)}
            </button>
          );
        })}
        <button type="button" className="dock-btn text-trigger" title={t("Texto") + " (T)"}
          aria-label={t("Texto")} aria-keyshortcuts="T" aria-pressed={pointerTool === "freeText"}
          onClick={() => isSpatial ? chooseTool(pointerTool === "freeText" ? "select" : "freeText") : addNode("freeText")}>
          <TextIcon size={16}/>{t("Texto")}
        </button>
        <ShapeMenu active={pointerTool} choose={kind => {
          if (isSpatial) chooseTool(kind);
          else addNode("shape", null, shapeDefaults(kind));
        }} />
        {freeCanvas && <>
          <button type="button" className="canvas-add-more" popovertarget={dockMenuId}
            title={t("Mais tipos de box")} aria-label={t("Mais tipos de box")}><Plus size={19}/></button>
          <div className="canvas-add-menu" popover="auto" id={dockMenuId}>
            {["excalidraw", "latex", "html"].map(type => {
              const {Icon,label} = BOX_META[type];
              return <button key={type} type="button" title={t(label)} onClick={e=>{
                e.currentTarget.parentElement.hidePopover();
                addNode(type);
              }}><Icon size={16}/>{t(label)}</button>;
            })}
          </div>
        </>}
      </div>
      </div>

      </div>

      </div>
      {/* Expanded Full-Screen Excalidraw Box Editor Modal */}
      {expandedNode && (
        <div className="board-overlay" role="dialog" aria-label={t("Editor Excalidraw do Box")}>
          <div className="board-overlay-head">
            <div className="board-overlay-title">
              <PenTool size={15} />
              <strong>{expandedNode.title}</strong>
              <span className="badge-pill">
                {expandedNode.file ? t("Vinculado: {0}", expandedNode.file) : t("Cena embutida no quadro")}
              </span>
            </div>
            <button
              type="button"
              className="primary"
              onClick={() => setExpandedExcalidrawId(null)}
            >
              <Minimize2 size={14} />{" "}{t("Concluir edição")}
            </button>
          </div>
          <div className="board-overlay-body">
            <Suspense fallback={<p className="hint">{t("Abrindo Excalidraw…")}</p>}>
              <Drawing
                key={expandedNode.id + "-expanded"}
                initial={JSON.stringify(
                  expandedNode.scene || emptyExcalidrawScene(),
                )}
                fitOnOpen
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
    const { titleStyle } = node;
    const isShape = node.type === "shape";
    const isText = node.type === "freeText";
    const rename = title => updateNode(node.id, { title, customTitle: true });
    const linkFile = (file, fallback = node.title) => {
      const patch = { file };
      if (node.type === "latex" && node.file !== file) patch.latexZoom = 1;
      if (!node.customTitle) patch.title = file ? file.split("/").pop() : fallback;
      updateNode(node.id, patch);
    };
    const isSelected = selectedIds.has(node.id);
    const isMultiSelected = selectedIds.size > 1 && isSelected;
    const isEditing = editingId === node.id;
    const columns = node.type === "markdown" ? markdownColumns(node) : null;
    const column = columns && activeColumn(node);
    const split = columns && splitBoxes.has(node.id);
    const draft = columns && (isEditing && markdownFocus?.id === node.id && markdownFocus.append
      ? markdownFocus.append : columns[column]);
    const editor = columns && (split || isEditing) && (
      <textarea className="box-textarea" key={column} ref={isEditing ? textEditor : undefined} autoFocus={isEditing}
        style={{ zoom: node.markdownZoom }}
        aria-label={t("Conteúdo Markdown do box")} spellCheck={false} value={draft}
        onFocus={() => {
          if (!isEditing) setEditingId(node.id);
          if (!isSelected) setSelectedIds(new Set([node.id]));
        }}
        onKeyDown={e => {
          if (split && e.key === "Escape" && !e.nativeEvent.isComposing) {
            e.preventDefault();
            toggleSplit(node.id);
          }
        }}
        onPaste={pasteLinks}
        onChange={e => {
          if (markdownFocus?.append) setMarkdownFocus({ id: node.id, index: column });
          changeColumn(node, column, e.target.value);
        }} />
    );
    const createCards = index => <CreateCards vault={vault} notify={notify} source={columns[index]}
      editing={isEditing || split} apply={value => {
        if (changeColumn(node, index, value, true, node.cardCover))
          setEditingId(id => id === node.id ? null : id);
      }} />;
    const cardUrl = selectedNode === node && node.type === "youtube" && !isEditing && webUrl(node.videoUrl);
    const isConnectSource = (connectMode && connectFrom === node.id) || linkDrag?.target === node.id;
    const boxDark = node.backgroundColor ? isDarkHex(node.backgroundColor) : dark;
    const scales = isGrid ? null : boxScales(node);
    const frameStyle = {
      "--box-bg": node.backgroundColor || undefined,
      ...(isGrid
        ? isShape && node.shape === "square"
          ? { width: "min(100%, 220px)", aspectRatio: 1, placeSelf: "center" }
          : { minHeight: Math.max(220, Math.min(node.height, 360)) }
        : { position: "absolute", left: node.x, top: node.y, width: node.width, height: node.height }),
    };
    if (virtual && !isSelected && !isEditing && !isConnectSource && linkDrag?.id !== node.id &&
        framingId !== node.id && !nearby?.has(node.id) &&
        !mediaSeen.current.has(node.id) && expandedExcalidrawId !== node.id) {
      return <section key={node.id} className="board-box" data-node-id={node.id}
        data-type={node.type} style={frameStyle} data-deferred="" />;
    }
    const deleteButton = (
      <button
        type="button"
        className="icon box-delete"
        title={t("Remover box")}
        aria-label={t("Remover box")}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          removeNode(node.id);
        }}
      >
        <Trash2 size={15} />
      </button>
    );
    const framing = framingId === node.id && !spaceDown;
    // Bento has no free movement. Retain its single-click preview behavior.
    const previewEvents = isGrid ? {
      onPointerDown(e) {
        previewPress.current = canConnect && !connectMode && !isMultiSelected
          ? { x: e.clientX, y: e.clientY } : null;
      },
      onClick(e) {
        const press = previewPress.current;
        if (!press || Math.hypot(e.clientX - press.x, e.clientY - press.y) > 4) return;
        if (e.shiftKey || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented ||
            e.target.closest("a, button, input, select, textarea, video, audio, [role=button]")) return;
        const selection = window.getSelection();
        if (!selection?.isCollapsed && e.currentTarget.contains(selection?.anchorNode)) return;
        setEditingId(node.id);
      },
    } : undefined;
    const movable = !split && !isGrid && canConnect && !connectMode && !framing && !isEditing;
    const editablePreview = ["markdown", "code", "mermaid"].includes(node.type);
    const dragBody = movable && (editablePreview || ["sticky", "image", "excalidraw"].includes(node.type));
    const easyGrabBody = movable && (isMultiSelected || zoom < 0.75);
    const editAt = (box) => (x, y) => {
      if (isShape) pendingCaret.current = { id: node.id, point: [x, y] };
      else if (isText || node.type === "markdown" || node.type === "code") {
        const index = Number(box.dataset.column || 0);
        if (columns) setMarkdownFocus({ id: node.id, index });
        const offset = previewCaret(box, node.type, isText ? node.title : columns?.[index] ?? node.text, x, y);
        pendingCaret.current = { id: node.id, offset };
      }
      setEditingId(node.id);
    };

    return (
      <section
        key={node.id}
        className={
          "board-box" +
          (isSelected ? " selected" : "") +
          (isMultiSelected ? " multi-selected" : "") +
          (dragBody || easyGrabBody ? " overview-grab" : "") +
          (isConnectSource ? " connect-source" : "")
        }
        data-node-id={node.id}
        data-type={node.type}
        data-compact={scales?.chrome < 1 ? "" : undefined}
        data-tiny={!isText && !isGrid && Math.min(node.width, node.height) < 40 ? "" : undefined}
        data-linked={node.file ? "" : undefined}
        data-custom-title={node.customTitle || node.title !== t("Post-it") ? "" : undefined}
        data-colored={node.backgroundColor ? (boxDark ? "dark" : "light") : undefined}
        style={frameStyle}
        onDoubleClick={isGrid && (isShape || isText) && canConnect && !connectMode ? () => setEditingId(node.id) : undefined}
        onMouseDown={(e) => {
          if (e.button !== 0 || spaceDown || pointerTool === "pan") return;
          // Let the preview finish its click before selecting and re-rendering this box.
          if (!connectMode && !e.shiftKey && e.target.closest(".box-md-preview input[type=checkbox]")) return;
          if (e.target.closest("textarea, [contenteditable=true]") && isEditing) return;
          handleNodeMouseDown(e, node.id);
          if (e.shiftKey || !movable) return;
          if (isShape || isText) startBoxDrag(e, node, editAt(e.currentTarget));
          else if (easyGrabBody && !dragBody) startBoxDrag(e, node);
        }}
      >
        {isText ? (
          <BoardText node={node} edit={isEditing} editorRef={textEditor} update={patch => updateText(node, patch)}
            finish={() => {
              if (!node.title.trim()) removeNodes(new Set([node.id]), false);
              else setEditingId(current => current === node.id ? null : current);
            }} />
        ) : isShape ? (
          <ShapeFace node={node} edit={isEditing} editorRef={textEditor} setSession={setShapeSession}
            update={(patch, undo) => updateNode(node.id, patch, undo)}
            finish={() => setEditingId(current => current === node.id ? null : current)} />
        ) : <>
        <header
          className={"board-box-head" + (isGrid ? "" : " draggable")}
          style={{ zoom: scales?.chrome }}
          data-title-align={titleStyle.align}
          data-untitled={!node.title.trim() || (freeCanvas && node.type === "sticky" &&
            !node.customTitle && node.title === t("Post-it")) ? "" : undefined}
          onMouseDown={(e) => {
            if (isGrid) return;
            if (!e.shiftKey) startBoxDrag(e, node);
          }}
        >
          {freeCanvas && node.type === "pdf" && <span className="canvas-pdf-icon"><FileText size={18}/></span>}
          <input
            className="box-title-input"
            aria-label={t("Título do box")}
            title={node.title}
            value={node.title}
            style={{ fontFamily: titleFontFamily(titleStyle.font),
              fontSize: freeCanvas && titleStyle.size === 12.5 && node.type !== "excalidraw"
                ? (node.type === "markdown" ? 21 : 16) : titleStyle.size, textAlign: titleStyle.align }}
            onChange={e => rename(e.target.value)}
          />
          <div className="box-head-actions">
            <BoxColorPicker color={node.backgroundColor} dark={dark}
              onChange={(color) => updateNode(node.id, { backgroundColor: color }, true)} />
            <BoxTitleSettings title={node.title} style={titleStyle} rename={rename}
              changeStyle={style => updateNode(node.id, { titleStyle: style }, true)} />
            {node.type === "excalidraw" && (
              <>
                <button type="button" className={"icon" + (framing ? " active-icon" : "")}
                  aria-pressed={framing} aria-label={t("Enquadrar desenho")} title={t("Enquadrar desenho")}
                  onClick={() => {
                    setSelectedIds(new Set([node.id]));
                    setPointerTool("select");
                    setConnectMode(false);
                    setFramingId(framing ? null : node.id);
                  }}>
                  <Hand size={14} />
                </button>
                <button
                  type="button"
                  className="icon"
                  title={node.file ? t("Abrir arquivo Excalidraw") : t("Editar desenho Excalidraw")}
                  aria-label={t("Editar desenho Excalidraw")}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (node.file) navigate(node.file);
                    else setExpandedExcalidrawId(node.id);
                  }}
                >
                  <Pencil size={13} />
                </button>
              </>
            )}
            {(node.type === "markdown" || node.type === "code" ||
              node.type === "html" || node.type === "youtube" ||
              node.type === "mermaid") && (
              <button
                type="button"
                className={"icon" + (isEditing || split ? " active-icon" : "")}
                title={isEditing || split ? t("Visualizar box") : t("Editar box")}
                aria-label={isEditing || split ? t("Visualizar box") : t("Editar box")}
                onClick={(e) => {
                  e.stopPropagation();
                  if (split) toggleSplit(node.id);
                  else setEditingId(isEditing ? null : node.id);
                }}
              >
                {node.type === "html" ? <Code2 size={13} /> : <Pencil size={13} />}
              </button>
            )}
            {node.file && !node.sourcePage && (
              <button
                type="button"
                className="icon"
                title={t("Abrir arquivo em aba")}
                aria-label={t("Abrir arquivo em aba")}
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
              title={t("Duplicar box (⌘D)")}
              aria-label={t("Duplicar box")}
              onClick={(e) => {
                e.stopPropagation();
                duplicateNodes(new Set([node.id]));
              }}
            >
              <Copy size={13} />
            </button>
            {!freeCanvas && deleteButton}
          </div>
          {freeCanvas && deleteButton}
        </header>

        <div className="board-box-body" style={{ zoom: node.type === "sticky" ? undefined : split ? scales?.chrome : scales?.content }}
          onPointerDownCapture={dragBody && node.type === "markdown" ? e => {
            // Keep the anchor as the click target even over a native thumbnail.
            if (e.isPrimary && e.button === 0) e.target.closest(".link-card")?.setPointerCapture(e.pointerId);
          } : undefined}
          onMouseDownCapture={dragBody ? e => {
            // Intercept before CodeMirror starts selecting text, unless the user is already editing.
            if (e.button !== 0 || e.target.closest(
              ".shape-editor:focus-within, .markdown-divider, button, input, select, textarea, [role=button]:not([data-scene-element]), video, audio, [popover]",
            )) return;
            if (e.shiftKey) {
              e.preventDefault();
              e.stopPropagation();
              handleNodeMouseDown(e, node.id);
              return;
            }
            // A bookmark may fill the entire box. Its title edits the Markdown,
            // while its cover and URL keep their normal link action.
            const cardTitle = e.target.closest(".link-card-copy strong") && !e.metaKey && !e.ctrlKey;
            if (cardTitle) suppressClick.current = true;
            const edit = editablePreview && (cardTitle || !e.target.closest("a"))
              ? editAt(e.target.closest("[data-column]") || e.currentTarget.closest(".board-box"))
              : stickySession?.id === node.id ? stickySession.focusAt : undefined;
            startBoxDrag(e, node, edit);
          } : undefined}>
          {(annotating || node.annotations?.length > 0) && <AnnotationLayer className="board-box-ink"
            settings={annotationTools.settings} items={node.annotations} editing={annotating && !spaceDown}
            onChange={(items, history = true) => updateNode(node.id, { annotations: items }, history)} />}
          {node.type === "sticky" && <StickyPaper node={node} scale={scales?.content}
            canvas={freeCanvas} selected={selectedSticky === node} revision={stickyRevision}
            setSession={setStickySession} onSource={onSource} update={updateNode} />}
          {node.type === "excalidraw" && (
            <DrawingViewport
              active={framing}
              view={node.drawingView}
              save={(drawingView, history) => updateNode(node.id, { drawingView }, history)}
              finish={() => setFramingId(null)}
              openFile={node.file ? () => navigate(node.file) : undefined}
              scene={node.file ? null : node.scene}
              vault={vault}
              file={node.file || null}
              dark={boxDark}
              allowQuickEdit={!connectMode && !spaceDown && pointerTool === "select" && !isMultiSelected}
              onSceneChange={node.file ? undefined : scene => updateNode(node.id, { scene }, true)}
            />
          )}

          {node.type === "latex" && (
            <LatexBox vault={vault} board={file} files={latexEntries} file={node.file}
              link={name => linkFile(name, "LaTeX")} navigate={navigate}
              view={{ vaultName, viewKey, boxId: node.id, file: node.file }}
              zoom={node.latexZoom} changeZoom={latexZoom => updateNode(node.id, { latexZoom })}
              refresh={onVaultChange} notify={notify} interactive={canConnect && !connectMode} />
          )}
          {node.type === "code" && (
            <BoardCode node={node} update={updateNode} editing={isEditing} isGrid={isGrid}
              previewEvents={previewEvents} editorRef={textEditor} />
          )}
          {node.type === "markdown" && (
            <>
              {!freeCanvas && <div className="box-mini-bar">{textSizeControl(node)}</div>}
              <div className={split ? "markdown-panes mode-split" : "markdown-panes"}>
                {split && <>
                  <div className="markdown-source">
                    {columns.length > 1 && <div className="markdown-tabs">
                      {columns.map((_, index) => <button key={index} type="button"
                        aria-pressed={index === column} onClick={() => {
                          setMarkdownFocus({ id: node.id, index });
                          setEditingId(node.id);
                        }}>{t("Coluna {0}", index + 1)}</button>)}
                    </div>}
                    {editor}
                    {selectedNode === node && createCards(column)}
                  </div>
                  <EditorDivider storageKey={vaultName} file={viewKey} field={"mdRatio:" + node.id}
                    initial={50} label={t("Redimensionar editor e visualização")} />
                </>}
                <MarkdownRow node={node}
                  resize={canConnect && !connectMode && !isMultiSelected ? widths => {
                    const markdownWidths = savedColumnWidths({ ...node.markdownWidths, [columns.length]: widths });
                    setSelectedIds(new Set([node.id]));
                    updateNode(node.id, { markdownWidths }, true);
                  } : undefined}
                  move={(patch, index) => {
                    setSelectedIds(new Set([node.id]));
                    setMarkdownFocus({ id: node.id, index });
                    setEditingId(null);
                    rootRef.current.focus({ preventScroll: true });
                    updateNode(node.id, { ...patch, cardCover: undefined }, true);
                  }}>
                  {columns.map((text, index) => {
                    const editing = !split && isEditing && index === column;
                    const interactive = canConnect && !connectMode && !isMultiSelected;
                    const events = isGrid || isEditing || split ? {
                      ...previewEvents,
                      onClick(e) {
                        if (!interactive || e.defaultPrevented || e.target.closest("a,button,input")) return;
                        if (split) {
                          editAt(e.currentTarget.closest(".markdown-cell"))(e.clientX, e.clientY);
                          return;
                        }
                        if (isGrid) previewEvents.onClick(e);
                        else setEditingId(node.id);
                        setMarkdownFocus({ id: node.id, index });
                      },
                    } : undefined;
                    return <div className="markdown-cell" key={index} data-column={index}>
                      <FittedBoxText text={editing ? draft : text} editing={editing} zoom={node.markdownZoom} scrollable={split}>
                        {editing ? editor : (
                          <div className="box-md-preview" style={{ "--note-zoom": node.markdownZoom }}
                            data-cover={node.cardCover && columns.length === 1 || undefined} {...events}>
                            <BoxMarkdown node={node} index={index} text={text} interactive={interactive}
                              placeholder={isGrid || isSelected} change={changeColumn} edit={setEditCard} select={setSelectedIds}
                              file={file} vault={vault} entries={entries} dark={boxDark} navigate={navigate}
                              notify={notify} onMissing={onMissing} />
                            {interactive && !node.cardCover && text.includes('"solaris-card"') &&
                              <button type="button" className="continue-cards" onClick={() => {
                                const next = text + (text.endsWith("\n\n") ? "" : text.endsWith("\n") ? "\n" : "\n\n");
                                pendingCaret.current = { id: node.id, offset: next.length };
                                setMarkdownFocus({ id: node.id, index, append: next });
                                setEditingId(node.id);
                              }}><Plus size={14} />{t("Continuar lista")}</button>}
                          </div>
                        )}
                      </FittedBoxText>
                      {!split && selectedNode === node && (editing || !isEditing) && createCards(index)}
                    </div>;
                  })}
                </MarkdownRow>
              </div>
            </>
          )}

          {node.type === "image" && (
            <div className="box-media-wrap">
              <div className="box-mini-bar">
                <select
                  aria-label={t("Selecionar imagem do Book")}
                  value={node.file}
                  onChange={e => linkFile(e.target.value, t("Imagem"))}
                >
                  <option value="">{t("Selecione uma imagem do Book…")}</option>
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
                    <span>{t("Importe uma imagem no Book e selecione acima")}</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {node.type === "youtube" && <YouTubeBox key={node.videoUrl + ":" + isEditing} link={node.videoUrl}
            title={node.title} editing={isEditing} onSave={videoUrl => {
              updateNode(node.id, { videoUrl }, true);
              setEditingId(null);
            }} />}
          {cardUrl && <CreateCard key={cardUrl.href} vault={vault} url={cardUrl} notify={notify}
            insert={title => {
              const current = boardRef.current.nodes.find(n => n.id === node.id);
              if (!current || current.text !== node.text || current.videoUrl !== node.videoUrl) return;
              updateNode(node.id, {
                type: "markdown", videoUrl: undefined, markdownZoom: clampDocumentZoom(current.markdownZoom),
                text: cardMarkdown(cardUrl, title), cardCover: true,
                ...(!current.customTitle && { title: "", customTitle: true }),
              }, true);
              setEditingId(null);
            }} />}
          {node.type === "pdf" && (
            <div className="box-media-wrap">
              <div className="box-mini-bar">
                <select
                  aria-label={t("Selecionar PDF do Book")}
                  value={node.file}
                  onChange={e => linkFile(e.target.value, t("Documento PDF"))}
                >
                  <option value="">{t("Selecione um PDF do Book…")}</option>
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
                  src={vaultFileUrl(vault, node.file) + (freeCanvas ? "#toolbar=0" : "")}
                />
              ) : (
                <div className="box-placeholder">
                  <span>{t("Importe ou exporte um .pdf no Book para exibir aqui")}</span>
                </div>
              )}
            </div>
          )}

          {node.type === "html" && (
            <div className="box-media-wrap">
              <div className="box-mini-bar">
                <select
                  aria-label={t("Fonte HTML do box")}
                  value={node.file}
                  onChange={e => linkFile(e.target.value)}
                >
                  <option value="">{t("HTML embutido neste box")}</option>
                  {htmlEntries.map((h) => (
                    <option key={h.name} value={h.name}>
                      {t("Vincular:")}{" "}{h.name}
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
                  {t("JS local")}
                </label>
              </div>
              {isEditing && !node.file ? (
                <textarea
                  className="box-textarea"
                  ref={textEditor} autoFocus
                  aria-label={t("Código HTML do box")}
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
                ref={textEditor} autoFocus
                aria-label={t("Código Mermaid do box")}
                spellCheck={false}
                value={node.text}
                onChange={(e) => updateNode(node.id, { text: e.target.value })}
              />
            ) : (
              <div className="box-media-wrap">
                <div className="box-mini-bar box-diagram-bar">
                  <span className="box-diagram-label">{t("Zoom do diagrama")}</span>
                  <div className="box-diagram-zoom">
                    <button
                      type="button"
                      className="icon"
                      aria-label={t("Diminuir zoom do diagrama")}
                      title={t("Diminuir zoom dentro deste box")}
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
                      aria-label={t("Redefinir zoom do diagrama")}
                      title={t("Voltar para 100%")}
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
                      aria-label={t("Aumentar zoom do diagrama")}
                      title={t("Aumentar zoom dentro deste box")}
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
                  onDoubleClick={isGrid ? () => setEditingId(node.id) : undefined}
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
        </>}

        {canConnect && <ConnectionPorts id={node.id} zoom={zoom} drag={linkDrag} setDrag={setLinkDrag}
          drop={({id, side, target, targetSide, point, inside}, e) => {
            if (!inside) return;
            setConnectMode(false);
            setConnectFrom(null);
            if (target) connectNodes(id, target, side, targetSide);
            else setConnectionPopup({
              x: e.clientX, y: e.clientY, origin: {id, side}, point: isGrid ? null : point,
            });
          }}/>}
        {!isGrid && (!isText || (isSelected && !isEditing && canConnect && !connectMode)) &&
          (isText ? CORNERS : RESIZE_DIRECTIONS).map((direction) => (
          <div
            key={direction}
            className="box-resize-handle"
            data-direction={direction}
            title={t("Arraste para redimensionar")}
            onPointerDown={(e) => {
              if (!e.isPrimary || e.button !== 0 || spaceDown || pointerTool === "pan") return;
              e.preventDefault();
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              rootRef.current.focus({ preventScroll: true });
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
