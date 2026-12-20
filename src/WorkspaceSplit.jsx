import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Columns2 } from "lucide-react";
import { t } from "../desktop/i18n.mjs";
import { getViewState, patchViewState } from "./viewState";
import "./workspaceSplit.css";

export const opposite = side => side === "left" ? "right" : "left";
export const splitLabel = side => t(side === "left" ? "Dividir à esquerda" : "Dividir à direita");

// Pointer capture keeps the gesture alive over PDF, HTML and other embedded viewers.
// A click still selects the tab. Only a drag into the document area moves it.
export function useTabDrag(deck, drop) {
  const pending = useRef(null);
  const [preview, setPreview] = useState(null);
  function cancel() {
    pending.current = null;
    setPreview(null);
  }
  useEffect(() => {
    const escape = e => { if (e.key === "Escape") cancel(); };
    window.addEventListener("keydown", escape, true);
    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("keydown", escape, true);
      window.removeEventListener("blur", cancel);
    };
  }, []);
  function destination(event) {
    const { left, right, top, bottom, width } = deck.current.getBoundingClientRect();
    const { clientX: x, clientY: y } = event;
    if (x < left || x > right || y < top || y > bottom) return null;
    return x < left + width / 2 ? "left" : "right";
  }
  return {
    preview,
    handlers: {
      onPointerDown(event) {
        if (!event.isPrimary || event.button !== 0 || event.target.closest("input,button.tab-close")) return;
        const trigger = event.target.closest(".tab-trigger");
        if (!trigger) return;
        pending.current = { name: trigger.title, x: event.clientX, y: event.clientY };
        trigger.setPointerCapture(event.pointerId);
      },
      onPointerMove(event) {
        const drag = pending.current;
        if (!drag || !event.isPrimary) return;
        if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 7) return;
        if (!drag.moved) {
          drag.moved = true;
          // Capture on the title bar so release does not also click the trigger.
          event.currentTarget.setPointerCapture(event.pointerId);
        }
        const side = destination(event);
        if (drag.side !== side) {
          drag.side = side;
          setPreview({ name: drag.name, side });
        }
      },
      onPointerUp(event) {
        const drag = pending.current;
        cancel();
        const side = drag?.moved && destination(event);
        if (side) drop(drag.name, side);
      },
      onPointerCancel: cancel,
      onLostPointerCapture(event) {
        if (event.target === event.currentTarget) cancel();
      },
    },
  };
}

export function DropPreview({ preview }) {
  if (!preview?.side) return null;
  return <div className="split-preview" data-side={preview.side}>
    <span><Columns2 size={17} />{splitLabel(preview.side)}</span>
  </div>;
}

export function PaneDivider({ dividerRef, ratio, resize, min = 25, label = t("Redimensionar painéis") }) {
  const update = value => resize(Math.min(100 - min, Math.max(min, value)));
  return <div ref={dividerRef} className="pane-divider" role="separator" aria-orientation="vertical"
    aria-label={label} title={label} tabIndex={0}
    aria-valuemin={min} aria-valuemax={100 - min} aria-valuenow={Math.round(ratio)}
    onPointerDown={e => {
      if (e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      e.currentTarget.dataset.resizing = "true";
    }}
    onLostPointerCapture={e => delete e.currentTarget.dataset.resizing}
    onPointerMove={e => {
      if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
      const { left, width } = e.currentTarget.parentElement.getBoundingClientRect();
      update(100 * (e.clientX - left) / width);
    }}
    onDoubleClick={() => update(50)}
    onKeyDown={e => {
      if (e.key === "ArrowLeft") update(ratio - 5);
      else if (e.key === "ArrowRight") update(ratio + 5);
      else if (e.key === "Enter") update(50);
      else return;
      e.preventDefault();
    }}
  />;
}

// Only the divider re-renders while dragging. Leave the editor, selection
// and preview mounted, and keep the preferred ratio when space is tight.
export function EditorDivider({ storageKey, file, field, initial, label }) {
  const divider = useRef(null);
  const [ratio, setRatio] = useState(() => {
    const saved = getViewState(storageKey, file)?.[field];
    return Number.isFinite(saved) ? saved : initial;
  });
  const [min, setMin] = useState(10);
  const visible = Math.max(min, Math.min(100 - min, ratio));
  useLayoutEffect(() => {
    const root = divider.current.parentElement;
    const minPaneWidth = 130;
    const observer = new ResizeObserver(([entry]) => {
      setMin(Math.min(42, Math.max(10, Math.ceil(100 * minPaneWidth / entry.contentRect.width))));
    });
    observer.observe(root);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--editor-split");
    };
  }, []);
  useLayoutEffect(() => {
    divider.current.parentElement.style.setProperty("--editor-split", visible + "%");
  }, [visible]);
  function resize(value) {
    setRatio(value);
    patchViewState(storageKey, file, { [field]: value });
  }
  return <PaneDivider dividerRef={divider} ratio={visible} resize={resize} min={min} label={label} />;
}

// Reuse the packaged editor in its own document. Its keyboard handlers, selections,
// CSS, canvas gestures and viewer portals cannot intercept the other pane's events.
export function EditorFrame({ pane }) {
  const frame = useRef(null);
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => {
    if (ready) frame.current.contentWindow.renderPane(pane);
  }, [ready, pane]);
  useEffect(() => {
    if (!ready) return;
    // Clicking inside a preview can skip the enclosing editor entirely.
    // The window losing focus can still see which frame now owns it.
    const editor = frame.current;
    const other = editor.contentWindow;
    function focusPreview() {
      if (!document.hasFocus()) return;
      const target = document.activeElement;
      if (target === editor) pane.activate();
      else if (target?.matches("main iframe")) pane.focusMain();
    }
    window.addEventListener("blur", focusPreview);
    other.addEventListener("blur", focusPreview);
    return () => {
      window.removeEventListener("blur", focusPreview);
      other.removeEventListener("blur", focusPreview);
    };
  }, [ready, pane.activate, pane.focusMain]);
  return <iframe className="editor-frame" title={t("Segundo painel")}
    src="solaris://app/index.html" allow="fullscreen"
    onLoad={() => setReady(true)} ref={frame} />;
}
