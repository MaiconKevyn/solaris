import { classify, isTextPreview } from "../desktop/documentFormats.mjs";
// Lightweight metadata only. Never import viewers or their engines here.
export const layouts = [
  ["centered", "Centralizado", 6],
  ["wide", "Amplo", 10],
  ["full", "Largura total", 14],
];
export const tools = [
  { id: "laser", label: "Laser", hint: "L" },
  { id: "zoom-out", label: "Diminuir zoom", hint: "⌘−" },
  { id: "reset", label: "Redefinir zoom", hint: "⌘0" },
  { id: "zoom-in", label: "Aumentar zoom", hint: "⌘+" },
  { id: "fullscreen", label: "Tela cheia" },
];
const formats = {
  note: { history:true, flow: true, export: true, simpleZoom: true },
  notebook: { history:true, flow: true, export: true, ownLaser: true },
  board: { history:true, export: true },
  drawing: { export: true },
  html: { export: true },
  pdf: { export: true, activeExportOnly: true },
  latex: { history:true, compile: true },
  word: {},
  video: { video: true },
};
const fallback = { simpleZoom: true };
export function describe(kind, name) {
  if (/\.canvas$/i.test(name)) return { ...fallback, legacy: true };
  if (Object.hasOwn(formats, kind)) return formats[kind];
  return {
    ...fallback,
    image: /\.(png|jpe?g|webp|gif|avif|svg)$/i.test(name),
    preview: isTextPreview(name),
  };
}
export function resolveLayout(value, descriptor) {
  return layouts.some(([id]) => value === id) ? value : descriptor.flow ? "centered" : "full";
}
export function typing(target) {
  return target.isContentEditable || target.closest?.("input,textarea,select,[role=textbox],[role=searchbox],dialog:not(.nb-stage),[role=dialog],[role=menu]");
}

export function inferKind(kinds, name) {
  return kinds.get(name) || (name ? classify(name) : "note");
}
