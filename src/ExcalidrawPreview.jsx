import React, { lazy, memo, Suspense, useEffect, useRef, useState } from "react";
import DOMPurify from "dompurify";
import { excalidrawSvgCache } from "./renderCache";

const DrawingElementEditor = lazy(() => import("./DrawingElementEditor"));
const editableTypes = new Set(["text", "rectangle", "diamond", "ellipse", "arrow", "line", "freedraw"]);

// The SVG exporter has no public element-ID option. Tag a render-only copy via
// its link wrappers and replace those wrappers before displaying/caching the SVG.
function interactiveExport(elements) {
  const prefix = "#solaris-" + crypto.randomUUID() + "-";
  const marked = elements.map((el, i) =>
    editableTypes.has(el.type) && !el.locked && !el.link
      ? { ...el, link: prefix + i }
      : el);
  function tag(svg) {
    for (const anchor of svg.querySelectorAll(`a[href^="${prefix}"]`)) {
      const el = elements[Number(anchor.getAttribute("href").slice(prefix.length))];
      const group = document.createElementNS(svg.namespaceURI, "g");
      group.dataset.sceneElement = el.id;
      group.dataset.sceneType = el.type;
      group.setAttribute("tabindex", "0");
      group.setAttribute("role", "button");
      group.setAttribute("aria-label", "Editar elemento: " + (el.originalText || el.text || "forma"));
      group.append(...anchor.childNodes);
      anchor.replaceWith(group);
    }
  }
  return { elements: marked, tag };
}

export function emptyExcalidrawScene() {
  return {
    type: "excalidraw",
    version: 2,
    source: "Solaris",
    elements: [],
    appState: { viewBackgroundColor: "transparent" },
    files: {},
  };
}

function sceneKey(scene, dark) {
  if (!scene || !Array.isArray(scene.elements)) return null;
  const sig = scene.elements
    .map((e) => `${e.id}:${e.version}:${e.versionNonce}:${e.isDeleted ? 1 : 0}`)
    .join(",");
  return `inline:${dark ? "d" : "l"}:${sig}`;
}

const ExcalidrawPreview = memo(function ExcalidrawPreview({
  scene,
  vault,
  file,
  dark,
  onSceneChange,
  allowQuickEdit = true,
}) {
  const hostRef = useRef(null);
  const [editing, setEditing] = useState(null);
  const pointer = useRef(null);
  const interactive = Boolean(scene && onSceneChange);
  const [status, setStatus] = useState("loading");

  useEffect(() => {
    let active = true;
    (async () => {
      let data = scene;
      let cacheKey = sceneKey(scene, dark);
      if (interactive) cacheKey = "editable:" + cacheKey;

      if (!data && vault && file) {
        const res = await window.solaris.read(vault, file);
        if (!active) return;
        cacheKey = `file:${vault}:${file}:${res?.revision || ""}:${dark ? "d" : "l"}`;
        const cachedFileSvg = excalidrawSvgCache.get(cacheKey);
        if (cachedFileSvg) {
          if (hostRef.current) hostRef.current.innerHTML = cachedFileSvg;
          setStatus("ready");
          return;
        }
        data = res?.content ? JSON.parse(res.content) : null;
      } else if (cacheKey) {
        const cachedInlineSvg = excalidrawSvgCache.get(cacheKey);
        if (cachedInlineSvg) {
          if (hostRef.current) hostRef.current.innerHTML = cachedInlineSvg;
          setStatus("ready");
          return;
        }
      }

      if (!active) return;
      if (!data || !Array.isArray(data.elements) || data.elements.length === 0) {
        setStatus("empty");
        if (hostRef.current) hostRef.current.replaceChildren();
        return;
      }

      setStatus("loading");
      const { exportToSvg } = await import("@excalidraw/excalidraw");
      if (!active) return;
      const marked = interactive ? interactiveExport(data.elements) : null;
      const svg = await exportToSvg({
        elements: marked?.elements || data.elements,
        appState: {
          ...(data.appState || {}),
          exportWithDarkMode: dark,
          exportBackground: false,
        },
        files: data.files || {},
        exportPadding: 14,
      });
      if (!active) return;
      marked?.tag(svg);
      svg.style.width = "100%";
      svg.style.height = "100%";
      svg.style.maxWidth = "100%";
      svg.style.maxHeight = "100%";
      const clean = DOMPurify.sanitize(svg.outerHTML, {
        USE_PROFILES: { svg: true, svgFilters: true },
        ADD_ATTR: ["role"],
      });
      if (cacheKey) excalidrawSvgCache.set(cacheKey, clean);
      if (hostRef.current) {
        hostRef.current.innerHTML = clean;
      }
      setStatus("ready");
    })().catch(() => {
      if (active) setStatus("error");
    });
    return () => {
      active = false;
    };
  }, [scene, vault, file, dark, interactive]);

  function edit(event, keyboard = false) {
    if (!interactive || !allowQuickEdit || event.shiftKey || event.metaKey || event.ctrlKey) return;
    const target = event.target.closest("[data-scene-element]");
    if (!target || !hostRef.current?.contains(target)) return;
    if (!keyboard && pointer.current) {
      const start = pointer.current;
      if (!start.allowed || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 4) return;
    }
    const element = scene.elements.find(el => el.id === target.dataset.sceneElement);
    if (!element || element.isDeleted || element.locked ||
        (element.containerId && scene.elements.some(el => el.id === element.containerId && el.locked))) return;
    event.preventDefault();
    event.stopPropagation();
    const rect = target.getBoundingClientRect();
    const point = keyboard ? { x: rect.left, y: rect.bottom } : { x: event.clientX, y: event.clientY };
    setEditing({ scene, element, point });
  }

  return (
    <div className="excalidraw-preview-wrap">
      <div
        ref={hostRef}
        title={interactive && allowQuickEdit ? "Clique em um elemento para editar texto e cores" : undefined}
        data-quick-edit={interactive && allowQuickEdit || undefined}
        onPointerDown={e => { pointer.current = { x: e.clientX, y: e.clientY, allowed: allowQuickEdit }; }}
        onClick={e => edit(e)}
        onKeyDown={e => { if (e.key === "Enter" || e.key === " ") edit(e, true); }}
        className="excalidraw-svg-host"
        style={{ display: status === "ready" ? "flex" : "none" }}
      />
      {editing && editing.scene === scene && allowQuickEdit && (
        <Suspense fallback={null}>
          <DrawingElementEditor key={editing.element.id} {...editing}
            onSave={onSceneChange} close={() => setEditing(null)} />
        </Suspense>
      )}
      {status === "empty" && (
        <div className="box-placeholder">
          <span>Desenho vazio — clique em Editar para desenhar</span>
        </div>
      )}
      {status === "loading" && (
        <div className="box-placeholder">
          <span>Carregando cena Excalidraw…</span>
        </div>
      )}
      {status === "error" && (
        <div className="box-placeholder">
          <span>Não foi possível renderizar esta cena Excalidraw.</span>
        </div>
      )}
    </div>
  );
});

export default ExcalidrawPreview;
