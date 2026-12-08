import React, { memo, useEffect, useRef, useState } from "react";
import DOMPurify from "dompurify";
import { excalidrawSvgCache } from "./renderCache";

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
}) {
  const hostRef = useRef(null);
  const [status, setStatus] = useState("loading");

  useEffect(() => {
    let active = true;
    (async () => {
      let data = scene;
      let cacheKey = sceneKey(scene, dark);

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
      const svg = await exportToSvg({
        elements: data.elements,
        appState: {
          ...(data.appState || {}),
          exportWithDarkMode: dark,
          exportBackground: false,
        },
        files: data.files || {},
        exportPadding: 14,
      });
      if (!active) return;
      svg.style.width = "100%";
      svg.style.height = "100%";
      svg.style.maxWidth = "100%";
      svg.style.maxHeight = "100%";
      const clean = DOMPurify.sanitize(svg.outerHTML, {
        USE_PROFILES: { svg: true, svgFilters: true },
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
  }, [scene, vault, file, dark]);

  return (
    <div className="excalidraw-preview-wrap">
      <div
        ref={hostRef}
        className="excalidraw-svg-host"
        style={{ display: status === "ready" ? "flex" : "none" }}
      />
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
