import { useLanguage } from "./useLanguage";
import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Maximize, Minimize } from "lucide-react";
import { t } from "../desktop/i18n.mjs";
import { layouts } from "./documentTools.mjs";
import { typing } from "../desktop/keyboard.mjs";
import { useDocumentLaser } from "./DocumentLaser";
import { useDocumentWheelZoom } from "./documentWheelZoom";
import ZoomControls from "./ZoomControls";
import "./documentShell.css";

const Slots = createContext(null);
export function useDocumentFullscreen() {
  return useContext(Slots).full;
}
export function ToolSlot({ name, children }) {
  const target = useContext(Slots)?.[name];
  return target ? createPortal(children, target) : null;
}

export const DocumentZoom = React.memo(function DocumentZoom(props) {
  useLanguage();
  return <ToolSlot name="zoom"><ZoomControls {...props} /></ToolSlot>;
});

const SurfaceLaser = React.memo(function SurfaceLaser({ root, drawing }) {
  useLanguage();
  const laser = useDocumentLaser({ root, drawing, surface: true });
  return <>
    <ToolSlot name="laser">{laser.tools}</ToolSlot>
    {laser.layer}
  </>;
});

export function DocumentSurface({ descriptor, kind, layout, children, step, identity }) {
  const root = useRef(null);
  const full = useDocumentFullscreen();
  useDocumentWheelZoom(root, step, !!descriptor.simpleZoom && kind !== "note");
  return <div ref={root} className="workspace-main" data-kind={kind}
    data-width={descriptor.flow ? "flow" : kind === "html" && full ? "full" : layout}>
    {children}
    {!descriptor.ownLaser && <SurfaceLaser key={identity} root={root} drawing={kind === "drawing"} />}
  </div>;
}

export function runTool(id) {
  document.querySelector('.universal-tools [data-command="' + id + '"]')?.click();
}

export function DocumentShell({ children, vault, identity, notify }) {
  const [zoom, setZoom] = useState(null);
  const [laser, setLaser] = useState(null);
  const [full, setFull] = useState(false);
  const focus = useRef(null);
  const immersed = useRef(false);
  const slots = React.useMemo(() => ({ zoom, laser, setZoom, setLaser, full,
    toggle: async () => {
      try {
        if (!full) focus.current = document.activeElement;
        immersed.current = !full;
        await window.solaris.notebookFullscreen(vault, !full, "document");
        if (immersed.current !== !full) return;
        setFull(!full);
        if (full) focus.current?.focus?.({ preventScroll:true });
      } catch (error) { immersed.current = full; notify(error.message); }
    },
  }), [zoom, laser, full, vault, notify]);

  useEffect(() => () => {
    if (!immersed.current) return;
    immersed.current = false;
    window.solaris.notebookFullscreen(vault, false, "document").catch(() => {});
    setFull(false);
  }, [vault, identity]);
  useEffect(() => {
    function key(event) {
      if (event.key !== "Escape" && !event.metaKey && !event.ctrlKey) return;
      if (event.defaultPrevented || event.isComposing || event.altKey ||
          document.querySelector("dialog[open],[role=dialog],[role=menu],:popover-open,.nb-stage")) return;
      if (event.key === "Escape" && document.fullscreenElement) {
        if (document.fullscreenElement.matches(".html-iframe")) document.exitFullscreen();
        return;
      }
      if (full && event.key === "Escape" && !laser?.querySelector('[aria-pressed=true]')) {
        event.preventDefault();
        slots.toggle();
        return;
      }
      if (!(event.metaKey || event.ctrlKey) || typing(event.target) ||
          event.target.closest?.(".board-box,.companion")) return;
      const action = { "=":"zoom-in", "+":"zoom-in", "-":"zoom-out", "0":"reset" }[event.key];
      if (!action) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      runTool(action);
    }
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [slots, full, laser]);
  return <Slots.Provider value={slots}>{children}</Slots.Provider>;
}

export function ToolButton({ label, children, ...props }) {
  return <button type="button" title={label} aria-label={label} {...props}>{children}</button>;
}

export function WidthOptions({ layout, change }) {
  return <div className="segment notebook-width" role="group" aria-label={t("Largura da página")}>
    {layouts.map(([id, label, width]) =>
      <ToolButton key={id} label={t(label)} aria-pressed={layout === id} onClick={() => change(id)}>
        <svg width="18" height="14" viewBox="0 0 18 14" fill="currentColor" aria-hidden="true">
          <rect x=".5" y=".5" width="17" height="13" rx="2" fill="none" stroke="currentColor" />
          <rect x={(18-width)/2} y="3" width={width} height="8" rx="1" />
        </svg>
      </ToolButton>)}
  </div>;
}

export const UniversalToolbar = React.memo(function UniversalToolbar({ layout, change, board }) {
  useLanguage();
  const { setZoom, setLaser, full, toggle } = useContext(Slots);
  return <div className="universal-tools" role="group" aria-label={t("Visualização")} data-full={full}>
    <div className="laser-slot" ref={setLaser} />
    <div ref={setZoom} className="scale-slot" data-board={board} />
    <WidthOptions layout={layout} change={change} />
    <ToolButton label={t(full ? "Sair da tela cheia" : "Tela cheia")} aria-pressed={full}
      data-command="fullscreen" onClick={toggle}>
      {full ? <Minimize size={16}/> : <Maximize size={16}/>}
    </ToolButton>
  </div>;
});
