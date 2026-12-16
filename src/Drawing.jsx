import { getLanguage, t } from "../desktop/i18n.mjs";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { displayElement, portableElement, Excalidraw, serializeAsJSON, MainMenu } from "./drawingEngine";
import "@excalidraw/excalidraw/index.css";

import { restoreConnectors } from "./drawingGeometry.mjs";
import { syncConnectors } from "./drawingConnectors";
import DrawingTools from "./DrawingTools";
import DrawingBackground from "./DrawingBackground";
import { currentItems, defaults, guidesKey } from "./drawingStyles";

// Excalidraw emits onChange for cursor movement, pan, selection and tool
// changes too. Compare the portable fields, keeping version values by value
// because Excalidraw mutates elements in place.
function sameScene(snapshot, elements, state, files) {
  if (!snapshot || snapshot.elements.length !== elements.length ||
      snapshot.gridSize !== state.gridSize || snapshot.gridStep !== state.gridStep ||
      snapshot.gridModeEnabled !== state.gridModeEnabled ||
      snapshot.background !== state.viewBackgroundColor) return false;
  for (let i = 0; i < elements.length; i++) {
    const element = elements[i], last = snapshot.elements[i];
    if (last.id !== element.id || last.version !== element.version ||
        last.nonce !== element.versionNonce || last.deleted !== element.isDeleted ||
        last.file !== files?.[element.fileId]) return false;
  }
  return true;
}

function sceneSnapshot(elements, state, files) {
  return {
    elements: elements.map(e => ({
      id: e.id, version: e.version, nonce: e.versionNonce,
      deleted: e.isDeleted, file: files?.[e.fileId],
    })),
    gridSize: state.gridSize,
    gridStep: state.gridStep,
    gridModeEnabled: state.gridModeEnabled,
    background: state.viewBackgroundColor,
  };
}

function LaserGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="17" cy="7" r="3.5" fill="currentColor" />
      <path d="M4 20L14.5 9.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      <path
        d="M17 1.5V3M22.5 7H21M20.8 3.2L19.7 4.3"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default function Drawing({ initial, change, dark, fitOnOpen = false }) {
  const data = useMemo(() => {
    try {
      const scene = JSON.parse(initial);
      if (scene.type !== "excalidraw" || !Array.isArray(scene.elements)) return null;
      return {
        ...scene,
        elements: restoreConnectors(scene.elements.map(displayElement)),
        appState: {
          ...scene.appState,
          ...currentItems(defaults()),
          objectsSnapModeEnabled:
            !scene.appState?.gridModeEnabled && localStorage.getItem(guidesKey) !== "off",
        },
        scrollToContent: !fitOnOpen,
      };
    } catch {
      return null;
    }
  }, [initial, fitOnOpen]);
  const previous = useRef(null);
  const snapshot = useRef(null);
  const connectorBounds = useRef(new Map());
  const apiRef = useRef(null);
  const stage = useRef(null);
  const [api, setApi] = useState(null);
  const attach = useCallback((instance) => {
    apiRef.current = instance;
    setApi(instance);
  }, []);
  const fitted = useRef(false);
  const [laserActive, setLaserActive] = useState(false);

  const toggleLaser = useCallback(() => {
    const api = apiRef.current;
    if (!api) return;
    const next = !laserActive;
    api.setActiveTool({ type: next ? "laser" : "selection" });
    setLaserActive(next);
  }, [laserActive]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key.toLowerCase() === "l") {
        e.preventDefault();
        toggleLaser();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggleLaser]);

  if (!data) return <div className="empty">{t("O arquivo não contém uma cena Excalidraw válida.")}</div>;
  return (
    <div className="drawing-workspace">
      <div className="drawing-stage" ref={stage}>
        <Excalidraw
          excalidrawAPI={attach}
          langCode={getLanguage() === "en-US" ? "en" : "pt-BR"}
          theme={dark ? "dark" : "light"}
          initialData={data}
          renderTopRightUI={() => (
            <button
              type="button"
              className={"solaris-excalidraw-laser" + (laserActive ? " active" : "")}
              aria-pressed={laserActive}
              title={t("Laser pointer para apresentações (L ou K)")}
              onClick={toggleLaser}
            >
              <LaserGlyph />
              <span>{t("Laser")}</span>
            </button>
          )}
          onChange={(elements, state, files) => {
            if (state.isLoading) return;
            if (fitOnOpen && !fitted.current && state.width > 0 && state.height > 0 && apiRef.current) {
              fitted.current = true;
              apiRef.current.scrollToContent(undefined, {
                fitToViewport: true,
                viewportZoomFactor: 0.85,
                maxZoom: 1,
              });
            }
            const isLaser = state.activeTool?.type === "laser";
            setLaserActive((prev) => (prev === isLaser ? prev : isLaser));
            if (sameScene(snapshot.current, elements, state, files)) return;
            connectorBounds.current = syncConnectors(elements, connectorBounds.current);
            snapshot.current = sceneSnapshot(elements, state, files);
            const content = serializeAsJSON(elements.map(portableElement), state, files, "local");
            if (previous.current !== null && previous.current !== content) change(content);
            previous.current = content;
          }}
        >
          <MainMenu>
            <MainMenu.DefaultItems.Export />
            <MainMenu.DefaultItems.SaveAsImage />
            {api && <DrawingBackground api={api} />}
          </MainMenu>
        </Excalidraw>
      </div>
      <DrawingTools api={api} stage={stage} />
    </div>
  );
}
