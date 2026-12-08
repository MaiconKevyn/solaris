import { t } from "../desktop/i18n.mjs";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";

export default function ContextMenu({ x, y, items, onClose }) {
  const ref = useRef(null);
  const [pos, setPos] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 8;
    const left = Math.min(x, Math.max(pad, window.innerWidth - rect.width - pad));
    const top = Math.min(y, Math.max(pad, window.innerHeight - rect.height - pad));
    setPos({ left, top });
  }, [x, y, items]);

  useEffect(() => {
    const handlePointer = (e) => {
      if (ref.current && !ref.current.contains(e.target)) onClose();
    };
    const handleKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("mousedown", handlePointer, true);
    window.addEventListener("keydown", handleKey);
    window.addEventListener("blur", onClose);
    return () => {
      window.removeEventListener("mousedown", handlePointer, true);
      window.removeEventListener("keydown", handleKey);
      window.removeEventListener("blur", onClose);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={t("Menu de contexto")}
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
