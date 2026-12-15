import {
  CaptureUpdateAction,
  ROUNDNESS,
  convertToExcalidrawElements,
  mutateElement,
  newElementWith,
} from "./drawingEngine";
import { connectorPatch, isBox, isSimpleArrow } from "./drawingGeometry.mjs";

function bounds(box) {
  return [box.x, box.y, box.width, box.height, box.angle].join("/");
}

// Native bindings recompute ends independently from the previous line slope.
// Rebuild both from the boxes together, only when their geometry changes.
export function syncConnectors(elements, previous) {
  const boxes = new Map();
  for (const box of elements) if (isBox(box)) boxes.set(box.id, box);
  const next = new Map();
  for (const arrow of elements) {
    const connector = arrow.customData?.solarisConnector;
    if (!Array.isArray(connector?.sides) || !isSimpleArrow(arrow)) continue;
    const from = boxes.get(arrow.startBinding.elementId),
      to = boxes.get(arrow.endBinding.elementId);
    if (!from || !to || from === to) continue;
    const key = bounds(from) + "|" + bounds(to);
    next.set(arrow.id, key);
    if (!previous.has(arrow.id) || previous.get(arrow.id) === key) continue;
    const patch = connectorPatch(from, to, connector);
    if (!patch) continue;
    if (
      patch.x === arrow.x &&
      patch.y === arrow.y &&
      patch.points[1][0] === arrow.points[1][0] &&
      patch.points[1][1] === arrow.points[1][1] &&
      arrow.startBinding.focus === 0 &&
      arrow.endBinding.focus === 0
    )
      continue;
    mutateElement(arrow, patch);
  }
  return next;
}

export function connectBoxes(api, from, to, connector, existing) {
  if (!isBox(from) || !isBox(to) || from.id === to.id || from.locked || to.locked) return;
  const patch = connectorPatch(from, to, connector);
  if (!patch) return;
  const scene = api.getSceneElementsIncludingDeleted();
  if (existing && !isSimpleArrow(existing)) return;
  if (
    scene.some(
      (e) =>
        e.type === "arrow" &&
        !e.isDeleted &&
        e.id !== existing?.id &&
        e.startBinding?.elementId === from.id &&
        e.endBinding?.elementId === to.id &&
        e.customData?.solarisConnector &&
        isSimpleArrow(e) &&
        e.x === patch.x &&
        e.y === patch.y &&
        e.points[1][0] === patch.points[1][0] &&
        e.points[1][1] === patch.points[1][1],
    )
  )
    return;
  // Use the converter for Excalidraw's defaults and IDs only. Its binding
  // helper shifts both points and persists an angle-dependent focus.
  const base =
    existing ??
    convertToExcalidrawElements([
      {
        type: "arrow",
        x: patch.x,
        y: patch.y,
        points: patch.points,
        strokeColor: "#505764",
        strokeWidth: 2,
        roughness: 0,
        roundness: { type: ROUNDNESS.PROPORTIONAL_RADIUS },
        endArrowhead: "arrow",
      },
    ])[0];
  const changes = {
    ...patch,
    customData: { ...base.customData, solarisConnector: connector },
    frameId: from.frameId === to.frameId ? from.frameId : null,
  };
  const arrow = existing ? newElementWith(existing, changes) : { ...base, ...changes, index: null };
  const elements = scene.map((e) => {
    if (e.id === arrow.id) return arrow;
    if (!isBox(e)) return e;
    const linked = e.boundElements?.some((b) => b.id === arrow.id);
    const needed = e.id === from.id || e.id === to.id;
    if (!!linked === needed) return e;
    return newElementWith(e, {
      boundElements: needed
        ? [...(e.boundElements || []), { id: arrow.id, type: "arrow" }]
        : e.boundElements.filter((b) => b.id !== arrow.id),
    });
  });
  if (!existing) elements.push(arrow);
  api.updateScene({
    elements,
    appState: { selectedElementIds: { [existing ? arrow.id : to.id]: true }, selectedGroupIds: {} },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
}
