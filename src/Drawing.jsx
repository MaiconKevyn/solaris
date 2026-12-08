import { getLanguage, t } from "../desktop/i18n.mjs";
import React, { useMemo, useRef } from "react";
import { Excalidraw, serializeAsJSON, MainMenu } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";

export default function Drawing({ initial, change, dark }) {
  const data = useMemo(() => {
    try {
      const scene = JSON.parse(initial);
      if (scene.type !== "excalidraw" || !Array.isArray(scene.elements))
        return null;
      return { ...scene, scrollToContent: true };
    } catch {
      return null;
    }
  }, [initial]);
  const previous = useRef(null);
  if (!data)
    return (
      <div className="empty">
        {t("O arquivo não contém uma cena Excalidraw válida.")}
      </div>
    );
  return (
    <Excalidraw
      langCode={getLanguage() === "en-US" ? "en" : "pt-BR"}
      theme={dark ? "dark" : "light"}
      initialData={data}
      onChange={(elements, state, files) => {
        if (state.isLoading) return;
        const content = serializeAsJSON(elements, state, files, "local");
        if (previous.current !== null && previous.current !== content)
          change(content);
        previous.current = content;
      }}
    >
      <MainMenu>
        <MainMenu.DefaultItems.Export />
        <MainMenu.DefaultItems.SaveAsImage />
        <MainMenu.DefaultItems.ChangeCanvasBackground />
      </MainMenu>
    </Excalidraw>
  );
}
