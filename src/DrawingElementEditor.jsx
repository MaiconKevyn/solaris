import { ColorField } from "./StyleControls";
import { t } from "../desktop/i18n.mjs";
import React, { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { displayElement, FONT_FAMILY, convertToExcalidrawElements, newElementWith, restoreElements } from "./drawingEngine";

function updateLabel(label, shape, text, ink, labelPatch, shapePatch) {
  if (!text.trim()) {
    if (!label) return null;
    labelPatch.isDeleted = true;
    if (shape) shapePatch.boundElements = shape.boundElements?.filter(b => b.id !== label.id);
    return null;
  }
  if (!shape) {
    const [measured] = restoreElements([{ ...displayElement(label), text, originalText: text }], null,
      { repairBindings: true, refreshDimensions: true });
    Object.assign(labelPatch, { text: measured.text, originalText: text, width: measured.width, height: measured.height });
    return null;
  }
  // Ask the native engine to wrap and position the label. Keep the original
  // elements, IDs and bindings; copy back just the computed layout.
  const [container, measured] = convertToExcalidrawElements([{
    ...shape, boundElements: [], label: { fontFamily: FONT_FAMILY.Helvetica, ...(label && displayElement(label)), text, originalText: text, strokeColor: ink },
  }], { regenerateIds: false });
  if (shape.type !== "arrow") {
    shapePatch.width = container.width;
    shapePatch.height = container.height;
  }
  if (!label) {
    shapePatch.boundElements = [...(shape.boundElements || []), { id: measured.id, type: "text" }];
    return measured;
  }
  const { width, height, x, y } = measured;
  Object.assign(labelPatch, { text: measured.text, originalText: text, width, height, x, y });
  return null;
}

function DrawingColorField({ label, value, onChange }) {
  return (
    <label className="drawing-color-field">
      <ColorField aria-label={label} value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"}
        style={{ opacity: value === "transparent" ? 0.4 : 1 }}
        onChange={e => onChange(e.target.value)} />
      {label}
    </label>
  );
}

export default function DrawingElementEditor({ scene, element, point, textGroup, selection, onSave, close }) {
  const find = id => scene.elements.find(e => e.id === id && !e.isDeleted);
  const shape = element.type === "text" ? find(element.containerId) : element;
  const label = element.type === "text" ? element : find(shape.boundElements?.find(b => b.type === "text")?.id);
  const fillable = ["rectangle", "ellipse", "diamond"].includes(shape?.type);
  const editableLabel = label ? !label.locked : fillable || shape?.type === "arrow";
  const original = label?.originalText ?? label?.text ?? "";
  const [text, setText] = useState(original);
  const [fill, setFill] = useState(shape?.backgroundColor);
  const [stroke, setStroke] = useState(shape?.strokeColor);
  const [ink, setInk] = useState(label?.strokeColor ?? shape?.strokeColor);
  const [error, setError] = useState("");
  const form = useRef(null);
  const input = useRef(null);

  useLayoutEffect(() => {
    if (textGroup) {
      textGroup.classList.add("editing-drawing-label");
      input.current.focus({ preventScroll: true });
      input.current.setSelectionRange(...selection);
      return () => textGroup.classList.remove("editing-drawing-label");
    }
    const el = form.current;
    el.showPopover();
    const rect = el.getBoundingClientRect();
    el.style.left = Math.max(4, Math.min(point.x + 6, window.innerWidth - rect.width - 6)) + "px";
    el.style.top = Math.max(4, Math.min(point.y + 6, window.innerHeight - rect.height - 6)) + "px";
    if (input.current) {
      input.current.focus({ preventScroll: true });
      input.current.select();
    }
    const dismissed = event => { if (event.newState === "closed") close(); };
    el.addEventListener("toggle", dismissed);
    return () => el.removeEventListener("toggle", dismissed);
  }, [textGroup]);

  // Measure in SVG user units so wrapped edits stay visible at any board zoom.
  useLayoutEffect(() => {
    if (!textGroup) return;
    const field = input.current;
    const frame = field.parentElement;
    const lineHeight = element.fontSize * element.lineHeight;
    const baseHeight = Math.max(element.height, lineHeight) + 2;
    frame.setAttribute("height", baseHeight);
    const height = Math.min(Math.max(baseHeight, field.scrollHeight + 1), baseHeight + 4 * lineHeight);
    frame.setAttribute("height", height);
    if (element.verticalAlign === "middle") frame.setAttribute("y", (baseHeight - height) / 2);
  }, [text, textGroup, element]);

  const save = event => {
    event.preventDefault();
    const shapePatch = {};
    const labelPatch = {};
    if (fillable && fill !== shape.backgroundColor) shapePatch.backgroundColor = fill;
    if (shape && stroke !== shape.strokeColor) shapePatch.strokeColor = stroke;
    if (editableLabel && label && ink !== label.strokeColor) labelPatch.strokeColor = ink;
    try {
      const added = editableLabel && text !== original
        ? updateLabel(label, shape, text, ink, labelPatch, shapePatch)
        : null;
      if (Object.keys(shapePatch).length || Object.keys(labelPatch).length) {
        const elements = scene.elements.map(e => {
          if (e.id === shape?.id) return newElementWith(e, shapePatch);
          if (e.id === label?.id) return newElementWith(e, labelPatch);
          return e;
        });
        if (added) elements.push({ ...added, index: null });
        onSave({ ...scene, elements });
      }
      close();
    } catch {
      setError(t("Não foi possível aplicar a alteração ao desenho."));
    }
  };

  if (textGroup) {
    const line = textGroup.querySelector("text");
    const width = Math.max(element.width + 2, element.fontSize * 2);
    const x = (element.width - width) * ({ center: 0.5, right: 1 }[element.textAlign] || 0);
    const lineHeight = element.fontSize * element.lineHeight;
    return createPortal(
      <foreignObject x={x} y={0} width={width} height={Math.max(element.height, lineHeight) + 2}
        onMouseDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}
        onDoubleClick={e => e.stopPropagation()} onPaste={e => e.stopPropagation()}>
        <textarea ref={input} className="drawing-inline-label" aria-label={t("Editar rótulo no desenho")}
          value={text} dir={line.getAttribute("direction") || "auto"}
          style={{ fontFamily: line.getAttribute("font-family"), fontSize: element.fontSize,
            textAlign: element.textAlign, lineHeight: element.lineHeight }}
          onChange={e => setText(e.target.value)} onBlur={close}
          onKeyDown={e => {
            e.stopPropagation();
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Enter" && !e.shiftKey) save(e);
            if (e.key === "Escape") { e.preventDefault(); close(); }
          }} />
        {error && <span role="alert">{error}</span>}
      </foreignObject>, textGroup
    );
  }

  return (
    <form ref={form} popover="auto" className="drawing-element-editor" role="dialog" aria-label={t("Edição rápida do elemento")}
      onSubmit={save} onMouseDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}
      onPaste={e => e.stopPropagation()} onKeyDown={e => {
        e.stopPropagation();
        if (e.key === "Escape") { e.preventDefault(); close(); }
        if (e.target === input.current && e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
          e.preventDefault();
          form.current.requestSubmit();
        }
      }}>
      {editableLabel && !label && <label>{t("Texto")}
        <textarea ref={input} aria-label={t("Texto")} rows={2} value={text} onChange={e => setText(e.target.value)} />
      </label>}
      <div className="drawing-element-colors">
        {fillable && <DrawingColorField label={t("Fundo")} value={fill} onChange={setFill} />}
        {shape && <DrawingColorField label={t("Traço")} value={stroke} onChange={setStroke} />}
        {editableLabel && <DrawingColorField label={t("Cor do texto")} value={ink} onChange={setInk} />}
      </div>
      {error && <span role="alert">{error}</span>}
      <div className="drawing-element-actions">
        <button type="button" onClick={close}>{t("Cancelar")}</button>
        <button type="submit" className="primary">{t("Aplicar")}</button>
      </div>
    </form>
  );
}
