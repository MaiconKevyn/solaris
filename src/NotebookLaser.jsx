import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Focus } from "lucide-react";
import LaserOverlay, { LaserToolIcon } from "./LaserOverlay";
import { t } from "../desktop/i18n.mjs";

export function useNotebookLaser({ root, paused = false, page, onActivate }) {
  const [active, enable] = useState(false);
  const [spot, focus] = useState(false);
  const light = useRef(null);

  function toggle(next) {
    if (next) onActivate?.();
    enable(next);
    focus(false);
  }

  useLayoutEffect(() => {
    if (!active || paused) return;
    const el = root.current;
    // Native scrollbars take space from the drawable area, especially on zoomed charts.
    const sync = () => el.style.setProperty("--nb-viewport", el.clientHeight + "px");
    const observer = new ResizeObserver(sync);
    sync();
    observer.observe(el);
    return () => {
      observer.disconnect();
      el.style.removeProperty("--nb-viewport");
    };
  }, [active, paused, root]);

  useEffect(() => {
    function key(e) {
      if (
        paused ||
        e.defaultPrevented ||
        e.repeat ||
        e.isComposing ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.shiftKey ||
        e.target.isContentEditable ||
        e.target.closest?.("input,textarea,select,dialog:not(.nb-stage),[role=dialog]")
      )
        return;
      if (e.key.toLowerCase() === "l") toggle(!active);
      else if (active && e.key.toLowerCase() === "s") focus(!spot);
      else if (active && e.key === "Escape") toggle(false);
      else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  function move(e) {
    if (!light.current) return;
    const r = root.current.getBoundingClientRect();
    light.current.style.background =
      "radial-gradient(circle at " +
      (e.clientX - r.left) +
      "px " +
      (e.clientY - r.top) +
      "px,transparent 78px, #020b1bc4 152px)";
  }
  const tools = (
    <>
      <button
        className="laser-tool-btn"
        title={t("Laser temporário · Arraste para apontar (L) · Esc para sair")}
        aria-label={t("Laser")}
        aria-keyshortcuts="L"
        aria-pressed={active}
        onClick={() => toggle(!active)}
      >
        <LaserToolIcon size={16} />
        <span>{t("Laser")}</span>
      </button>
      {active && (
        <button
          title={t("Holofote (S)")}
          aria-label={t("Holofote (S)")}
          aria-pressed={spot}
          onClick={() => focus(!spot)}
        >
          <Focus size={16} />
        </button>
      )}
    </>
  );
  const layer = active && !paused && (
    <div key={page} className="nb-laser" onPointerMoveCapture={move}>
      {spot && <div className="nb-spot" ref={light} />}
      <LaserOverlay active hideTipOnRelease label={t("Ponteiro laser do notebook")} />
    </div>
  );
  return { tools, layer, active, stop: () => toggle(false) };
}
