import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  Code2,
  ExternalLink,
  FileCode2,
  FileText,
  GitFork,
  Grid2x2,
  Image as ImageIcon,
  LayoutGrid,
  Link2,
  Maximize2,
  Minimize2,
  Palette,
  Pencil,
  PenTool,
  Trash2,
  ZoomIn,
  ZoomOut,
  FileSpreadsheet,
  X,
} from "lucide-react";
import { freePosition, hasOverlap, limitGesture, separateBoxes } from "./boardLayout.mjs";
import Preview, { Diagram, LocalImage } from "./Preview";
import ExcalidrawPreview, { emptyExcalidrawScene } from "./ExcalidrawPreview";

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
  return {
    id: raw.id || "node-" + index + "-" + Math.random().toString(36).slice(2, 7),
    type,
    title: raw.title || (raw.file ? raw.file.split("/").pop() : BOX_META[type].label),
    x: Number.isFinite(raw.x) ? raw.x : 40 + (index % 3) * 340,
    y: Number.isFinite(raw.y) ? raw.y : 40 + Math.floor(index / 3) * 280,
    width: Number.isFinite(raw.width) ? raw.width : type === "excalidraw" ? 420 : 320,
    height: Number.isFinite(raw.height) ? raw.height : type === "excalidraw" ? 300 : 240,
    text: typeof raw.text === "string" ? raw.text : "",
    file: typeof raw.file === "string" ? raw.file : "",
    scene: raw.scene || null,
    caption: typeof raw.caption === "string" ? raw.caption : "",
    allowScripts: Boolean(raw.allowScripts),
  };
}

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

function isDarkHex(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex || "")) return null;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b < 135;
}

export function buildBoardBgStyle(bg, fallbackPattern, systemDark) {
  const pattern = bg?.pattern || fallbackPattern || "dots";
  const color = bg?.color || "";
  const spacing = Math.max(12, Math.min(48, Number(bg?.spacing) || 22));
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
  entries,
  dark,
  boardBg = "dots",
  change,
  navigate,
  notify,
}) {
  const parsedInitial = useMemo(() => parseBoard(initial), [initial]);
  const [board, setBoard] = useState(parsedInitial);
  const [selectedId, setSelectedId] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [expandedExcalidrawId, setExpandedExcalidrawId] = useState(null);
  const [connectMode, setConnectMode] = useState(false);
  const [connectFrom, setConnectFrom] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [bgMenuOpen, setBgMenuOpen] = useState(false);

  const viewportRef = useRef(null);
  const newBoxRef = useRef(null);
  const needsSeparation = useMemo(() => hasOverlap(board?.nodes || []), [board?.nodes]);
  const canvasWidth = () => (viewportRef.current?.clientWidth || 1100) / zoom;
  useEffect(() => {
    if (!newBoxRef.current) return;
    viewportRef.current?.querySelector(".board-box.selected")?.scrollIntoView({
      block: "nearest", inline: "nearest",
    });
    newBoxRef.current = null;
  }, [selectedId]);
  const interactionRef = useRef(null);
  const bgMenuRef = useRef(null);
  const boardRef = useRef(board);
  boardRef.current = board;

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

  const commit = (updater) => {
    setBoard((prev) => {
      if (!prev) return prev;
      const next = typeof updater === "function" ? updater(prev) : updater;
      change(JSON.stringify(next, null, 2));
      return next;
    });
  };

  useEffect(() => {
    const onMove = (e) => {
      const act = interactionRef.current;
      if (!act) return;
      const dx = (e.clientX - act.startX) / act.zoom;
      const dy = (e.clientY - act.startY) / act.zoom;
      setBoard((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          nodes: prev.nodes.map((n) => {
            if (n.id !== act.id) return n;
            const resizing = act.kind === "resize";
            const wanted = resizing ? {
              width: Math.max(220, Math.round(act.origW + dx)),
              height: Math.max(150, Math.round(act.origH + dy)),
            } : {
              x: Math.max(12, Math.round(act.origX + dx)),
              y: Math.max(12, Math.round(act.origY + dy)),
            };
            return limitGesture(n, prev.nodes, wanted, resizing);
          }),
        };
      });
    };
    const onUp = () => {
      if (!interactionRef.current) return;
      interactionRef.current = null;
      if (boardRef.current) {
        change(JSON.stringify(boardRef.current, null, 2));
      }
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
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

  const addNode = (type) => {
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
    commit((prev) => ({
      ...prev,
      nodes: [...prev.nodes, { ...node, ...freePosition(prev.nodes, node, width) }],
    }));
    newBoxRef.current = id;
    setSelectedId(id);
    if (type === "markdown" || type === "mermaid") setEditingId(id);
  };

  const updateNode = (id, patch) => {
    commit((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
    }));
  };

  const removeNode = (id) => {
    commit((prev) => ({
      ...prev,
      nodes: prev.nodes.filter((n) => n.id !== id),
      edges: prev.edges.filter((e) => e.fromNode !== id && e.toNode !== id),
    }));
    if (selectedId === id) setSelectedId(null);
    if (editingId === id) setEditingId(null);
    if (expandedExcalidrawId === id) setExpandedExcalidrawId(null);
  };

  const handleNodeClick = (nodeId) => {
    setSelectedId(nodeId);
    if (!connectMode) return;
    if (!connectFrom) {
      setConnectFrom(nodeId);
      return;
    }
    if (connectFrom !== nodeId) {
      const exists = board.edges.some(
        (e) => e.fromNode === connectFrom && e.toNode === nodeId,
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
                  <div className="bg-color-row">
                    {BG_COLORS.map((c) => {
                      const activeColor =
                        (board.background?.color || "") === c.value;
                      return (
                        <button
                          key={c.label}
                          type="button"
                          className={
                            "bg-color-swatch" +
                            (activeColor ? " active" : "") +
                            (!c.value ? " auto" : "")
                          }
                          style={c.value ? { background: c.value } : undefined}
                          title={c.label}
                          aria-label={c.label}
                          onClick={() =>
                            commit((prev) => ({
                              ...prev,
                              background: {
                                ...prev.background,
                                color: c.value,
                              },
                            }))
                          }
                        >
                          {!c.value && "A"}
                        </button>
                      );
                    })}
                    <label
                      className="bg-color-custom"
                      title="Escolher cor personalizada"
                    >
                      <input
                        type="color"
                        aria-label="Cor personalizada do fundo"
                        value={
                          board.background?.color ||
                          (dark ? "#222420" : "#fdfcf9")
                        }
                        onChange={(e) =>
                          commit((prev) => ({
                            ...prev,
                            background: {
                              ...prev.background,
                              color: e.target.value,
                            },
                          }))
                        }
                      />
                    </label>
                  </div>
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
              {needsSeparation && (
                <button type="button" className="chip-btn" onClick={() =>
                  commit((prev) => ({ ...prev, nodes: separateBoxes(prev.nodes, canvasWidth()) }))
                }>
                  Separar blocos
                </button>
              )}
              <div className="zoom-group">
                <button
                  type="button"
                  className="icon"
                  title="Diminuir zoom"
                  aria-label="Diminuir zoom"
                  onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.1).toFixed(2)))}
                >
                  <ZoomOut size={14} />
                </button>
                <span>{Math.round(zoom * 100)}%</span>
                <button
                  type="button"
                  className="icon"
                  title="Aumentar zoom"
                  aria-label="Aumentar zoom"
                  onClick={() => setZoom((z) => Math.min(1.5, +(z + 0.1).toFixed(2)))}
                >
                  <ZoomIn size={14} />
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      <div
        ref={viewportRef}
        className="board-viewport"
        style={buildBoardBgStyle(board.background, boardBg, dark)}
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
          <div className="board-bento">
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
            </div>
          </div>
        )}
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
    const isSelected = selectedId === node.id;
    const isEditing = editingId === node.id;
    const isConnectSource = connectFrom === node.id;

    return (
      <section
        key={node.id}
        className={
          "board-box" +
          (isSelected ? " selected" : "") +
          (isConnectSource ? " connect-source" : "")
        }
        style={
          isGrid
            ? { minHeight: Math.max(220, Math.min(node.height, 360)) }
            : {
                position: "absolute",
                left: node.x,
                top: node.y,
                width: node.width,
                height: node.height,
              }
        }
        onMouseDown={() => handleNodeClick(node.id)}
      >
        <header
          className={"board-box-head" + (isGrid ? "" : " draggable")}
          onMouseDown={(e) => {
            if (isGrid || connectMode) return;
            if (e.target.closest("button, input, select")) return;
            e.preventDefault();
            setSelectedId(node.id);
            interactionRef.current = {
              kind: "drag",
              id: node.id,
              startX: e.clientX,
              startY: e.clientY,
              origX: node.x,
              origY: node.y,
              zoom,
            };
          }}
        >
          <span className="box-dot" style={{ background: meta.color }} />
          <Icon size={13} style={{ color: meta.color, flexShrink: 0 }} />
          <input
            className="box-title-input"
            aria-label="Título do box"
            value={node.title}
            onChange={(e) => updateNode(node.id, { title: e.target.value })}
          />
          <div className="box-head-actions">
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
                <Maximize2 size={13} />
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
                  onChange={(e) => {
                    const chosen = e.target.value;
                    updateNode(node.id, {
                      file: chosen,
                      title: chosen ? chosen.split("/").pop() : node.title,
                    });
                  }}
                >
                  <option value="">Cena embutida neste quadro</option>
                  {drawingEntries.map((d) => (
                    <option key={d.name} value={d.name}>
                      Vincular: {d.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="mini-action-btn"
                  onClick={() =>
                    node.file
                      ? navigate(node.file)
                      : setExpandedExcalidrawId(node.id)
                  }
                >
                  <PenTool size={12} /> Desenhar
                </button>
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
                  dark={dark}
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
                  dark={dark}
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
                  onChange={(e) =>
                    updateNode(node.id, {
                      file: e.target.value,
                      title: e.target.value
                        ? e.target.value.split("/").pop()
                        : "Imagem",
                    })
                  }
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
                  onChange={(e) =>
                    updateNode(node.id, {
                      file: e.target.value,
                      title: e.target.value
                        ? e.target.value.split("/").pop()
                        : "Documento PDF",
                    })
                  }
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
                  onChange={(e) =>
                    updateNode(node.id, {
                      file: e.target.value,
                      title: e.target.value
                        ? e.target.value.split("/").pop()
                        : node.title,
                    })
                  }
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
              <div
                className="box-md-preview"
                onDoubleClick={() => setEditingId(node.id)}
              >
                <Diagram source={node.text} dark={dark} />
              </div>
            ))}
        </div>

        {!isGrid && (
          <div
            className="box-resize-handle"
            title="Arraste para redimensionar"
            onMouseDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              interactionRef.current = {
                kind: "resize",
                id: node.id,
                startX: e.clientX,
                startY: e.clientY,
                origW: node.width,
                origH: node.height,
                zoom,
              };
            }}
          />
        )}
      </section>
    );
  }
}
