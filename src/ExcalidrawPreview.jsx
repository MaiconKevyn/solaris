import React, { useEffect, useRef, useState } from "react";
import DOMPurify from "dompurify";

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

export default function ExcalidrawPreview({ scene, vault, file, dark }) {
  const hostRef = useRef(null);
  const [status, setStatus] = useState("loading");

  useEffect(() => {
    let active = true;
    setStatus("loading");
    (async () => {
      let data = scene;
      if (!data && vault && file) {
        const res = await window.solaris.read(vault, file);
        if (!active) return;
        data = res?.content ? JSON.parse(res.content) : null;
      }
      if (!active) return;
      if (!data || !Array.isArray(data.elements) || data.elements.length === 0) {
        setStatus("empty");
        if (hostRef.current) hostRef.current.replaceChildren();
        return;
      }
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
}
