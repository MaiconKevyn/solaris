import { getViewState, patchViewState } from "./viewState";
import { DocumentZoom } from "./DocumentShell";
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

export default function Drawing({ documentKey, name, initial, change, dark, fitOnOpen = false }) {
  const camera = useRef(documentKey && getViewState(documentKey, name)?.camera);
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
          ...(camera.current && {
            zoom: {value:camera.current.zoom}, scrollX:camera.current.x, scrollY:camera.current.y,
          }),
          objectsSnapModeEnabled:
            !scene.appState?.gridModeEnabled && localStorage.getItem(guidesKey) !== "off",
        },
        scrollToContent: !fitOnOpen && !camera.current,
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
  const [scale, setScale] = useState(camera.current?.zoom ?? 1);
  const saveTimer = useRef(null);
  function saveCamera() {
    if (!saveTimer.current) return;
    clearTimeout(saveTimer.current);
    saveTimer.current = null;
    patchViewState(documentKey, name, { camera: camera.current });
  }
  useEffect(() => {
    window.addEventListener("pagehide",saveCamera,true);
    return () => {
      window.removeEventListener("pagehide",saveCamera,true);
      saveCamera();
    };
  }, [documentKey,name]);
  function zoomTo(value) {
    if (!api) return;
    const { width, height, scrollX, scrollY, zoom } = api.getAppState();
    const next = Math.min(30, Math.max(0.1, value));
    const delta = (1/next - 1/zoom.value)/2;
    api.updateScene({ appState: {
      zoom: { value: next }, scrollX: scrollX + width*delta, scrollY: scrollY + height*delta,
    } });
  }

  if (!data) return <div className="empty">
    {documentKey && <DocumentZoom zoom={scale} onStep={d => setScale(z => Math.max(0.6,Math.min(2,z+d)))} onReset={()=>setScale(1)}/>}
    <span style={{zoom:scale}}>{t("O arquivo não contém uma cena Excalidraw válida.")}</span>
  </div>;
  return (
    <div className="drawing-workspace">
      {documentKey && <DocumentZoom zoom={scale} min={0.1} max={30}
        onStep={d => zoomTo(scale+d)} onReset={() => zoomTo(1)}/>}
      <div className="drawing-stage" ref={stage}>
        <Excalidraw
          excalidrawAPI={attach}
          langCode={getLanguage() === "en-US" ? "en" : "pt-BR"}
          theme={dark ? "dark" : "light"}
          initialData={data}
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
            if (documentKey && state.width && state.height) {
              const {value:zoom} = state.zoom;
              const last = camera.current;
              if (zoom !== scale) setScale(zoom);
              if (zoom !== last?.zoom || last.x !== state.scrollX || last.y !== state.scrollY) {
                camera.current = { zoom, x:state.scrollX, y:state.scrollY };
                if (!saveTimer.current) saveTimer.current = setTimeout(saveCamera,250);
              }
            }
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
