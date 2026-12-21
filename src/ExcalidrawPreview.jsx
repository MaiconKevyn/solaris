import { restoreConnectors } from "./drawingGeometry.mjs";
import { useLanguage } from "./useLanguage";
import { t } from "../desktop/i18n.mjs";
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
      group.setAttribute("aria-label", t("Editar elemento: ") + (el.originalText || el.text || t("forma")));
      group.append(...anchor.childNodes);
      anchor.replaceWith(group);
    }
  }
  return { elements: marked, tag };
}

// SVG lines may contain soft wraps that aren't in the editable source. Walk
// them in order so double-clicking a repeated word selects the right occurrence.
function wordAtPoint(target, original, x, y) {
  let from = 0;
  for (const line of target.querySelectorAll("text")) {
    const start = original.indexOf(line.textContent, from);
    if (start < 0) continue;
    from = start + line.textContent.length;
    const point = new DOMPoint(x, y).matrixTransform(line.getScreenCTM().inverse());
    const char = line.getCharNumAtPosition(point);
    if (char < 0) continue;
    const word = new Intl.Segmenter(undefined, { granularity: "word" })
      .segment(original).containing(start + char);
    if (word) return [word.index, word.index + word.segment.length];
  }
  return [original.length, original.length];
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
  return `inline:${dark ? "d" : "l"}:${scene.appState?.viewBackgroundColor}:${sig}`;
}

const ExcalidrawPreview = memo(function ExcalidrawPreview({
  scene,
  vault,
  file,
  dark,
  onSceneChange,
  allowQuickEdit = true,
}) {
  const language = useLanguage();
  const hostRef = useRef(null);
  const [editing, setEditing] = useState(null);
  const pointer = useRef(null);
  const interactive = Boolean(scene && onSceneChange);
  const [status, setStatus] = useState("loading");

  useEffect(() => {
    let active = true;
    function showSvg(markup) {
      const host = hostRef.current;
      if (!host) return;
      host.innerHTML = markup;
      // Keep the paper stationary when the drawing is panned.
      host.style.backgroundColor = host.firstElementChild?.style.backgroundColor || "";
      setStatus("ready");
    }
    setEditing(null);
    (async () => {
      let data = scene;
      let cacheKey = sceneKey(scene, dark);
      if (interactive) cacheKey = "editable:" + language + ":" + cacheKey;

      if (!data && vault && file) {
        const res = await window.solaris.read(vault, file);
        if (!active) return;
        cacheKey = `file:${vault}:${file}:${res?.revision || ""}:${dark ? "d" : "l"}`;
        const cachedFileSvg = excalidrawSvgCache.get(cacheKey);
        if (cachedFileSvg) {
          showSvg(cachedFileSvg);
          return;
        }
        data = res?.content ? JSON.parse(res.content) : null;
      } else if (cacheKey) {
        const cachedInlineSvg = excalidrawSvgCache.get(cacheKey);
        if (cachedInlineSvg) {
          showSvg(cachedInlineSvg);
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
      const { exportToSvg, displayElement } = await import("./drawingEngine");
      if (!active) return;
      // A collapsed connector at the origin can dwarf a distant drawing.
      // Restore bindings first and retain horizontal and vertical segments.
      const visible = restoreConnectors(data.elements).filter(el =>
        !el.isDeleted && el.opacity !== 0 &&
        !((el.type === "arrow" || el.type === "line") && !el.width && !el.height &&
          el.points?.every(([x, y]) => !x && !y)));
      if (!visible.length) {
        hostRef.current?.replaceChildren();
        setStatus("empty");
        return;
      }
      const marked = interactive ? interactiveExport(visible) : null;
      const svg = await exportToSvg({
        elements: (marked?.elements || visible).map(displayElement),
        appState: {
          ...(data.appState || {}),
          exportWithDarkMode: false,
          exportBackground: false,
        },
        files: data.files || {},
        exportPadding: 6,
      });
      if (!active) return;
      marked?.tag(svg);
      // Use the whole viewport, including letterboxing outside the SVG viewBox.
      svg.style.backgroundColor = data.appState?.viewBackgroundColor || "#ffffff";
      svg.style.width = "100%";
      svg.style.height = "100%";
      svg.style.maxWidth = "100%";
      svg.style.maxHeight = "100%";
      const clean = DOMPurify.sanitize(svg.outerHTML, {
        USE_PROFILES: { svg: true, svgFilters: true },
        ADD_ATTR: ["role"],
      });
      if (cacheKey) excalidrawSvgCache.set(cacheKey, clean);
      showSvg(clean);
    })().catch(() => {
      if (active) setStatus("error");
    });
    return () => {
      active = false;
    };
  }, [scene, vault, file, dark, interactive, language]);

  function edit(event, gesture) {
    const keyboard = event.type === "keydown";
    if (!interactive || !allowQuickEdit || event.shiftKey || event.metaKey || (event.ctrlKey && gesture !== "colors")) return;
    const target = event.target.closest("[data-scene-element]");
    if (!target || !hostRef.current?.contains(target)) return;
    const textTarget = target.dataset.sceneType === "text";
    if (gesture === "inline" && !textTarget) return;
    if (gesture === "click" && textTarget) {
      if (pointer.current?.focused !== target) {
        target.focus({ preventScroll: true });
        return;
      }
      gesture = "inline";
    }
    if (!keyboard && gesture !== "colors" && pointer.current) {
      const start = pointer.current;
      if (!start.allowed || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 4) return;
    }
    const element = scene.elements.find(el => el.id === target.dataset.sceneElement);
    if (!element || element.isDeleted || element.locked ||
        (element.containerId && scene.elements.some(el => el.id === element.containerId && el.locked))) return;
    event.preventDefault();
    event.stopPropagation();
    if (gesture === "inline" || (gesture === "activate" && textTarget)) {
      const original = element.originalText ?? element.text;
      const selection = keyboard ? [0, original.length] : wordAtPoint(target, original, event.clientX, event.clientY);
      const textGroup = target.querySelector("text")?.parentElement;
      if (textGroup) setEditing({ scene, element, textGroup, selection });
      return;
    }
    const rect = target.getBoundingClientRect();
    const point = keyboard ? { x: rect.left, y: rect.bottom } : { x: event.clientX, y: event.clientY };
    setEditing({ scene, element, point });
  }

  return (
    <div className="excalidraw-preview-wrap" data-embed-loading={status === "loading" || undefined}>
      <div
        ref={hostRef}
        title={interactive && allowQuickEdit ? t("Dois cliques no texto para corrigir. Clique na forma ou use o botão direito para mudar as cores.") : undefined}
        data-quick-edit={interactive && allowQuickEdit || undefined}
        onPointerDown={e => {
          pointer.current = { x: e.clientX, y: e.clientY, allowed: allowQuickEdit, focused: document.activeElement };
        }}
        onClick={e => edit(e, "click")}
        onDoubleClick={e => edit(e, "inline")}
        onContextMenu={e => edit(e, "colors")}
        onKeyDown={e => {
          if (e.key === "Enter") edit(e, "activate");
          if (e.key === " ") edit(e, "colors");
        }}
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
          <span>{t("Desenho vazio — clique em Editar para desenhar")}</span>
        </div>
      )}
      {status === "loading" && (
        <div className="box-placeholder">
          <span>{t("Carregando cena Excalidraw…")}</span>
        </div>
      )}
      {status === "error" && (
        <div className="box-placeholder">
          <span>{t("Não foi possível renderizar esta cena Excalidraw.")}</span>
        </div>
      )}
    </div>
  );
});

export default ExcalidrawPreview;
