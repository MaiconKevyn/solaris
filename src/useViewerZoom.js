import { useCallback, useState } from "react";
import { getViewState, patchViewState } from "./viewState";
import { clampDocumentZoom } from "./ZoomControls";

// Viewers mount per viewId. Persist only gestures, never hydration or a stale unmount.
export function useViewerZoom(vault, file, min = 0.6, max = 2) {
  const [zoom, setZoom] = useState(() =>
    clampDocumentZoom(getViewState(vault, file)?.documentZoom, min, max));
  const change = useCallback(delta => {
    setZoom(current => {
      const next = delta === null ? 1 : clampDocumentZoom(current + delta, min, max);
      if (current !== next) patchViewState(vault, file, { documentZoom: next });
      return next;
    });
  }, [vault, file, min, max]);
  return { zoom, step: change, reset: () => change(null) };
}
