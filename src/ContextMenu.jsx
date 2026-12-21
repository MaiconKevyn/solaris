import { t } from "../desktop/i18n.mjs";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";

export default function ContextMenu({ x, y, items, onClose, trigger }) {
  const ref = useRef(null);
  const previousFocus = useRef(trigger || document.activeElement);
  const [pos, setPos] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 8;
    const top = Math.min(y, Math.max(pad, window.innerHeight - rect.height - pad));
    // Open beside the sidebar if fitting below the button would cover it.
    const origin = trigger ? (top < y ? x + pad : x - rect.width) : x;
    const left = Math.max(pad, Math.min(origin, window.innerWidth - rect.width - pad));
    if (!el.contains(document.activeElement)) el.querySelector("button:enabled")?.focus({ preventScroll: true });
    setPos({ left, top });
  }, [x, y, items, trigger]);

  useEffect(() => {
    const handlePointer = (e) => {
      if (ref.current && !ref.current.contains(e.target) && !trigger?.contains(e.target)) onClose();
    };
    const handleKey = (e) => {
      if (e.key === "Escape") {
        onClose();
        previousFocus.current?.focus({ preventScroll: true });
      }
    };
    window.addEventListener("mousedown", handlePointer, true);
    window.addEventListener("keydown", handleKey);
    window.addEventListener("blur", onClose);
    return () => {
      window.removeEventListener("mousedown", handlePointer, true);
      window.removeEventListener("keydown", handleKey);
      window.removeEventListener("blur", onClose);
    };
  }, [onClose, trigger]);

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={trigger ? t("Criar ou importar") : t("Menu de contexto")}
      onKeyDown={e => {
        if (e.key === "Tab") {
          previousFocus.current?.focus({ preventScroll: true });
          return onClose();
        }
        if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
        e.preventDefault();
        e.stopPropagation();
        const buttons = [...e.currentTarget.querySelectorAll("button:enabled")];
        if (!buttons.length) return;
        const next = e.key === "Home" ? 0 : e.key === "End" ? buttons.length - 1
          : buttons.indexOf(e.target) + (e.key === "ArrowDown" ? 1 : -1);
        buttons[(next + buttons.length) % buttons.length].focus();
      }}
      className="ctx-menu"
      style={{ left: pos.left, top: pos.top }}
    >
      {items.map((item, idx) => {
        if (item.type === "separator") {
          return <div key={"sep-" + idx} className="ctx-sep" role="separator" />;
        }
        if (item.type === "header") {
          return (
            <div key={"hdr-" + idx} className="ctx-header">
              {item.label}
            </div>
          );
        }
        const Icon = item.icon;
        return (
          <button
            key={item.label + "-" + idx}
            type="button"
            role="menuitem"
            className={"ctx-item" + (item.danger ? " danger" : "")}
            disabled={item.disabled}
            onClick={() => {
              onClose();
              item.onClick?.();
            }}
          >
            {Icon && <Icon size={14} />}
            <span className="ctx-label">{item.label}</span>
            {item.hint && <span className="ctx-hint">{item.hint}</span>}
          </button>
        );
      })}
    </div>
  );
}
