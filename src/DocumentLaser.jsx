import { typing } from "./documentTools.mjs";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Focus } from "lucide-react";
import LaserOverlay, { LaserToolIcon } from "./LaserOverlay";
import { t } from "../desktop/i18n.mjs";

export function useDocumentLaser({ root, paused = false, page, onActivate, surface, drawing }) {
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
      if (!["l","s","k","Escape"].includes(e.key)) return;
      if (
        paused ||
        e.defaultPrevented ||
        e.repeat ||
        e.isComposing ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.shiftKey ||
        typing(e.target) || document.querySelector("dialog[open]:not(.nb-stage), [role=dialog]:not(.nb-stage), [role=menu],:popover-open")
      )
        return;
      if (e.key === "l" || (drawing && e.key === "k")) {
        // Editor-only views can lose focus to their toolbar while the user is writing.
        if (!active && root.current?.querySelector(".note-split.mode-edit, .html-workspace.mode-code")) return;
        toggle(!active);
      } else if (active && e.key === "s") focus(!spot);
      else if (active && e.key === "Escape") toggle(false);
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  });

  useEffect(() => {
    if (!active) return;
    const stop = () => enable(false);
    window.addEventListener("blur", stop);
    return () => window.removeEventListener("blur", stop);
  }, [active]);

  useLayoutEffect(() => {
    if (!active || !surface || paused) return;
    const host = root.current;
    const overlay = host.querySelector(".surface-laser");
    const wheel = (event) => {
      if (event.defaultPrevented) return;
      const targets = document.elementsFromPoint(event.clientX,event.clientY);
      const viewport = targets.find(el => host.contains(el) && el.matches(
        ".board-viewport,.pdf-canvas-viewer,.paper,.editor,.tex-pages,.text-preview,.attachment-surface,.html-code-editor,.html-preview-pane"));
      if (!viewport) return;
      event.preventDefault();
      const forwarded = new WheelEvent("wheel", {
        bubbles:true,cancelable:true,clientX:event.clientX,clientY:event.clientY,
        deltaX:event.deltaX,deltaY:event.deltaY,deltaMode:event.deltaMode,
        metaKey:event.metaKey,ctrlKey:event.ctrlKey,shiftKey:event.shiftKey,
      });
      if (viewport.dispatchEvent(forwarded) && !(event.metaKey || event.ctrlKey))
        viewport.scrollBy(event.deltaX,event.deltaY);
    };
    overlay.addEventListener("wheel",wheel,{passive:false});
    return () => overlay.removeEventListener("wheel",wheel);
  },[surface,active,paused,root]);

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
        className="laser-tool-btn" data-command="laser"
        title={t("Laser temporário · L para ligar ou desligar fora da edição · Esc para sair")}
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
    <div key={page} className={surface ? "surface-laser" : "nb-laser"} onPointerMoveCapture={move}>
      {spot && <div className="nb-spot" ref={light} />}
      <LaserOverlay active label={t("Laser")} />
    </div>
  );
  return { tools, layer, active, stop: () => toggle(false) };
}
