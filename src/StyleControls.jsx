import { useLanguage } from "./useLanguage";
import React, { forwardRef, useId, useLayoutEffect, useRef, useState } from "react";
import { RotateCcw, SlidersHorizontal } from "lucide-react";
import { t } from "../desktop/i18n.mjs";

export const ColorField = forwardRef(function ColorField({ value, ...props }, ref) {
  return <input type="color" ref={ref} title={props["aria-label"] || t("Cor personalizada")}
    value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"} {...props}/>;
});

export function SegmentedControl({ label, value, options, change }) {
  return <div className="bg-popover-section">
    <div className="bg-popover-title">{label}</div>
    <div role="group" aria-label={label} className={"format-option-row"+(options.length===4?" four":"")}>
      {options.map(([id, text]) =>
        <button key={id} type="button" aria-pressed={id===value}
          className={"format-option-btn"+(id===value?" active":"")} onClick={() => change(id)}>
          {t(text)}
        </button>)}
    </div>
  </div>;
}

// Use the native top layer so scroll containers cannot clip the panel.
export function Popover({ label, icon, text, children }) {
  const id = useId();
  const button = useRef(null), panel = useRef(null);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    const el = panel.current;
    function position() {
      const r = button.current.getBoundingClientRect();
      el.style.left = Math.max(12, Math.min(innerWidth-el.offsetWidth-12,r.left))+"px";
      const above = r.top-el.offsetHeight-6;
      const below = r.bottom+6;
      el.style.top = (below+el.offsetHeight>innerHeight-12 && above>=12 ? above :
        Math.max(12, Math.min(innerHeight-el.offsetHeight-12,below)))+"px";
    }
    function toggle() {
      const visible = el.matches(":popover-open");
      setOpen(visible);
      if (visible) {
        position();
        window.addEventListener("resize",position);
        el.querySelector("button[aria-pressed=true],button")?.focus({preventScroll:true});
      } else window.removeEventListener("resize",position);
    }
    el.addEventListener("toggle",toggle);
    return () => {
      el.removeEventListener("toggle",toggle);
      window.removeEventListener("resize",position);
    };
  },[]);
  return <div className="format-picker-wrap">
    <button type="button" ref={button} className={"chip-btn"+(open?" active":"")}
      aria-label={label} aria-expanded={open} title={label} popovertarget={id}>
      {icon}<span>{text}</span>
    </button>
    <div id={id} ref={panel} popover="auto" role="group" aria-label={label} className="style-panel"
      onKeyDown={event => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        panel.current.hidePopover();
        button.current.focus();
      }}>
      {children}
    </div>
  </div>;
}

const align = [["left","Esquerda"],["center","Centro"],["justify","Justificado"]];
const fonts = [["","Padrão"],["serif","Serif"],["sans-serif","Sans"],["monospace","Mono"]];
const spacing = [["compact","Compacto"],["normal","Padrão"],["relaxed","Arejado"]];

export const NoteStyle = React.memo(function NoteStyle({ mdAlign, mdFont, mdSpacing, change }) {
  useLanguage();
  return <Popover label={t("Formato da página")} icon={<SlidersHorizontal size={14}/>} text={t("Formato")}>
    <strong>{t("Estilo desta nota")}</strong>
    <SegmentedControl label={t("Alinhamento do texto")} value={mdAlign} options={align}
      change={mdAlign => change({mdAlign})}/>
    <SegmentedControl label={t("Tipografia desta nota")} value={mdFont} options={fonts}
      change={mdFont => change({mdFont})}/>
    <SegmentedControl label={t("Entrelinha")} value={mdSpacing} options={spacing}
      change={mdSpacing => change({mdSpacing})}/>
    <button type="button" className="chip-btn" onClick={() => change({mdAlign:"left",mdFont:"",mdSpacing:"normal"})}>
      <RotateCcw size={14}/>{t("Restaurar padrão")}
    </button>
  </Popover>;
});

const compact = window.matchMedia("(max-height: 650px) and (max-width: 1100px)");
function subscribe(change) {
  compact.addEventListener("change",change);
  return () => compact.removeEventListener("change",change);
}

export function CompactGroup({ label, icon, children, enabled = true }) {
  const small = React.useSyncExternalStore(subscribe, () => compact.matches);
  if (!small || !enabled) return children;
  return <Popover label={label} icon={icon}>{children}</Popover>;
}
