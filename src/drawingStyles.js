import {
  arialFaces,
  CaptureUpdateAction,
  convertToExcalidrawElements,
  FONT_FAMILY,
  newElementWith,
  ROUNDNESS,
  restoreElements,
} from "./drawingEngine";
import { isBox } from "./drawingGeometry.mjs";
import { borders, inks } from "./drawingColors.mjs";

export const baseStyle = {
  strokeColor: borders[0],
  backgroundColor: "transparent",
  fillStyle: "solid",
  strokeWidth: 2,
  strokeStyle: "solid",
  roughness: 0,
  opacity: 100,
  rounded: true,
  fontSize: 20,
  fontFamily: FONT_FAMILY.Helvetica,
  textAlign: "center",
  verticalAlign: "middle",
  ink: inks[0],
};
export const guidesKey = "solaris.drawing.guides";
const storageKey = "solaris.drawing.defaults.v1";
export function defaults() {
  try {
    return { ...baseStyle, ...JSON.parse(localStorage.getItem(storageKey)) };
  } catch {
    return baseStyle;
  }
}
export function saveDefaults(style) {
  localStorage.setItem(storageKey, JSON.stringify(style));
}
const shapeKeys = [
  "strokeColor",
  "backgroundColor",
  "fillStyle",
  "strokeWidth",
  "strokeStyle",
  "roughness",
  "opacity",
];
const textKeys = ["fontFamily", "fontSize", "textAlign"];
const take = (object, keys) =>
  Object.fromEntries(keys.filter((key) => object[key] != null).map((key) => [key, object[key]]));
const stateKey = (k) => "currentItem" + k[0].toUpperCase() + k.slice(1);
export function currentItems(style) {
  const patch = {};
  for (const k of [...shapeKeys, ...textKeys]) if (style[k] != null) patch[stateKey(k)] = style[k];
  if (style.rounded != null) patch.currentItemRoundness = style.rounded ? "round" : "sharp";
  return patch;
}

export function selection(elements, state) {
  const selected = elements.filter((e) => state.selectedElementIds[e.id] && !e.isDeleted);
  const ids = new Set(selected.map((e) => e.containerId || e.id));
  const boxes = elements.filter((e) => ids.has(e.id) && isBox(e) && !e.locked);
  return { boxes, onlyBoxes: boxes.length > 0 && ids.size === boxes.length };
}

export function readStyle(elements, state, box, ink, verticalAlign) {
  const style = { ...baseStyle, ink, verticalAlign };
  for (const k of [...shapeKeys, ...textKeys]) style[k] = state[stateKey(k)] ?? style[k];
  style.rounded = state.currentItemRoundness === "round";
  if (!box) return style;
  const label = elements.find((e) => e.type === "text" && e.containerId === box.id && !e.isDeleted);
  return {
    ...style,
    ...take(box, shapeKeys),
    rounded: !!box.roundness,
    ...labelStyle(box.customData?.solarisLabel || {}),
    ...(label && {
      ...take(label, textKeys),
      ink: label.strokeColor,
      verticalAlign: label.verticalAlign,
      lineHeight: label.lineHeight,
    }),
  };
}

export function labelStyle(style) {
  return take(style, [...textKeys, "ink", "verticalAlign", "lineHeight"]);
}

function updateLabel(box, label, changes) {
  const patch = take(changes, [...textKeys, "verticalAlign", "lineHeight", "opacity"]);
  if (changes.ink) patch.strokeColor = changes.ink;
  if (changes.fontFamily && !changes.lineHeight) {
    patch.lineHeight = arialFaces.includes(changes.fontFamily) ? 1.15 : 1.25;
  }
  if (!textKeys.some((k) => patch[k] != null) && !patch.verticalAlign)
    return { text: newElementWith(label, patch) };
  const [container, measured] = convertToExcalidrawElements(
    [
      {
        ...box,
        boundElements: [],
        label: { ...label, ...patch, text: label.originalText ?? label.text },
      },
    ],
    { regenerateIds: false },
  );
  return {
    container,
    text: newElementWith(label, { ...patch, ...take(measured, ["x", "y", "width", "height", "text"]) }),
  };
}

export function applyStyle(api, boxes, changes, options = {}) {
  const elements = api.getSceneElementsIncludingDeleted();
  const labels = new Map(
    elements
      .filter((e) => !e.isDeleted && e.type === "text" && e.containerId)
      .map((e) => [e.containerId, e]),
  );
  const updates = new Map();
  for (const box of boxes) {
    if (box.locked || box.isDeleted) continue;
    const patch = take(changes, shapeKeys);
    if (changes.rounded != null && box.type !== "ellipse")
      patch.roundness = changes.rounded
        ? { type: box.type === "rectangle" ? ROUNDNESS.ADAPTIVE_RADIUS : ROUNDNESS.PROPORTIONAL_RADIUS }
        : null;
    const label = labels.get(box.id);
    if (label && !label.locked) {
      const result = updateLabel(box, label, changes);
      if (result.container) {
        patch.width = result.container.width;
        patch.height = result.container.height;
      }
      updates.set(label.id, result.text);
    } else if (!label && Object.keys(labelStyle(changes)).length) {
      patch.customData = {
        ...box.customData,
        solarisLabel: { ...labelStyle(box.customData?.solarisLabel || {}), ...labelStyle(changes) },
      };
    }
    updates.set(box.id, newElementWith(box, patch));
  }
  api.updateScene({
    elements: elements.map((e) => updates.get(e.id) || e),
    appState: options.select
      ? { selectedElementIds: { [boxes[0].id]: true }, selectedGroupIds: {} }
      : currentItems(changes),
    // The slider commits its entire drag as one native changeOpacity action.
    captureUpdate: options.preview ? CaptureUpdateAction.EVENTUALLY : CaptureUpdateAction.IMMEDIATELY,
  });
}

export function connectBoxes(api, from, to, start, end) {
  if (
    !from ||
    !to ||
    from.id === to.id ||
    from.locked ||
    to.locked ||
    Math.hypot(start.x - end.x, start.y - end.y) < 1
  )
    return;
  // Let the native engine calculate focus/gap for both ends on disposable copies.
  const parts = convertToExcalidrawElements(
    [
      from,
      to,
      {
        type: "arrow",
        x: start.x,
        y: start.y,
        points: [
          [0, 0],
          [end.x - start.x, end.y - start.y],
        ],
        start: { id: from.id },
        end: { id: to.id },
        strokeColor: "#505764",
        strokeWidth: 2,
        roughness: 0,
        roundness: { type: ROUNDNESS.PROPORTIONAL_RADIUS },
        endArrowhead: "arrow",
        frameId: from.frameId === to.frameId ? from.frameId : null,
      },
    ],
    { regenerateIds: false },
  );
  const arrow = parts.find((e) => e.type === "arrow");
  if (!arrow?.startBinding || !arrow.endBinding) return;
  const elements = api.getSceneElementsIncludingDeleted().map((e) =>
    e.id === from.id || e.id === to.id
      ? newElementWith(e, {
          boundElements: [...(e.boundElements || []), { id: arrow.id, type: "arrow" }],
        })
      : e,
  );
  // Binding can shift the first local point away from [0, 0]. Normalize
  // before the first midpoint drag, just as Excalidraw does on file open.
  const [normalized] = restoreElements([arrow], null);
  elements.push({ ...normalized, index: null });
  api.updateScene({
    elements,
    appState: { selectedElementIds: { [to.id]: true }, selectedGroupIds: {} },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
}
