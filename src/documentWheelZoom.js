import { useEffect, useRef } from "react";

export function documentWheelStep(deltaY, deltaMode, frameScale = 1) {
  if (!Number.isFinite(deltaY) || deltaY === 0) return 0;
  const pixels = deltaY * (deltaMode === 1 ? 40 : deltaMode === 2 ? 100 : frameScale);
  return -Math.sign(pixels) * Math.min(0.15, Math.max(0.01, Math.abs(pixels) * 0.0015));
}

export function listenForDocumentZoom(target, onStep, frame) {
  const onWheel = (event) => {
    if (!(event.metaKey || event.ctrlKey) || !event.cancelable || event.defaultPrevented) return;
    const step = documentWheelStep(event.deltaY, event.deltaMode, Number(frame?.style.zoom) || 1);
    if (!step) return;
    event.preventDefault();
    onStep(step, event);
  };
  target.addEventListener("wheel", onWheel, { capture: true, passive: false });
  return () => target.removeEventListener("wheel", onWheel, true);
}

export function useDocumentWheelZoom(ref, onStep, enabled = true) {
  const step = useRef(onStep);
  step.current = onStep;
  useEffect(() => {
    if (!enabled || !ref.current) return;
    return listenForDocumentZoom(ref.current, (delta, event) => step.current(delta, event));
  }, [ref, enabled]);
}
