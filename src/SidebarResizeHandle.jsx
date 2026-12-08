import React, { useEffect, useRef, useState } from "react";
import { t } from "../desktop/i18n.mjs";
import { MAX_SIDEBAR_WIDTH, MIN_SIDEBAR_WIDTH, readSidebarWidth, saveSidebarWidth } from "./sidebarPreferences";

export function useSidebarWidth() {
  const [savedWidth, setWidth] = useState(readSidebarWidth);
  const [windowWidth, setWindowWidth] = useState(() => window.innerWidth);
  const max = Math.max(MIN_SIDEBAR_WIDTH, Math.min(MAX_SIDEBAR_WIDTH, windowWidth - 400));

  useEffect(() => {
    const updateWindowWidth = () => setWindowWidth(window.innerWidth);
    window.addEventListener("resize", updateWindowWidth);
    return () => window.removeEventListener("resize", updateWindowWidth);
  }, []);

  return { width: Math.min(savedWidth, max), max, setWidth };
}

export default function SidebarResizeHandle({ width, max, setWidth }) {
  const drag = useRef(null);
  const [resizing, setResizing] = useState(false);
  const clamp = value => Math.max(MIN_SIDEBAR_WIDTH, Math.min(max, value));

  function stopResize(event) {
    if (drag.current?.pointer !== event.pointerId) return;
    saveSidebarWidth(drag.current.width);
    drag.current = null;
    setResizing(false);
  }

  return (
    <div
      className="sidebar-resize-handle"
      data-resizing={resizing || undefined}
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={t("Redimensionar barra lateral")}
      title={t("Redimensionar barra lateral")}
      aria-controls="vault-sidebar"
      aria-valuenow={width}
      aria-valuemin={MIN_SIDEBAR_WIDTH}
      aria-valuemax={max}
      onPointerDown={event => {
        if (event.button !== 0 || !event.isPrimary) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { pointer: event.pointerId, x: event.clientX, startWidth: width, width };
        setResizing(true);
      }}
      onPointerMove={event => {
        const start = drag.current;
        if (start?.pointer !== event.pointerId) return;
        start.width = clamp(start.startWidth + event.clientX - start.x);
        setWidth(start.width);
      }}
      onPointerUp={stopResize}
      onLostPointerCapture={stopResize}
      onKeyDown={event => {
        const next = {
          ArrowLeft: width - 16,
          ArrowRight: width + 16,
          Home: MIN_SIDEBAR_WIDTH,
          End: max,
        }[event.key];
        if (typeof next !== "number") return;
        event.preventDefault();
        const updated = clamp(next);
        setWidth(updated);
        saveSidebarWidth(updated);
      }}
    />
  );
}
