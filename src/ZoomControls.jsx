import React from "react";
import { ZoomIn, ZoomOut } from "lucide-react";
import { t } from "../desktop/i18n.mjs";

const MIN_DOCUMENT_ZOOM = 0.6;
const MAX_DOCUMENT_ZOOM = 2;

export function clampDocumentZoom(zoom, min = MIN_DOCUMENT_ZOOM, max = MAX_DOCUMENT_ZOOM) {
  return Number.isFinite(zoom)
    ? Math.max(min, Math.min(max, +zoom.toFixed(2)))
    : 1;
}

export default function ZoomControls({
  zoom,
  onStep,
  onReset,
  step = 0.15,
  min = MIN_DOCUMENT_ZOOM,
  max = MAX_DOCUMENT_ZOOM,
  outLabel = t("Diminuir zoom"),
  inLabel = t("Aumentar zoom"),
  outTitle = outLabel,
  inTitle = inLabel,
  resetLabel = t("Redefinir zoom"),
  resetTitle = t("Redefinir zoom para 100%"),
  title,
  children,
}) {
  const percentage = Math.round(zoom * 100) + "%";
  return (
    <div className="zoom-group" role="group" aria-label={t("Zoom")} title={title}>
      <button
        type="button"
        className="icon" data-command="zoom-out" aria-keyshortcuts="Meta+-"
        aria-label={outLabel}
        title={outTitle}
        disabled={zoom <= min}
        onClick={() => onStep(-step)}
      >
        <ZoomOut size={14} />
      </button>
      {onReset ? (
        <button
          type="button"
          className="zoom-readout-btn" data-command="reset" aria-keyshortcuts="Meta+0"
          aria-label={resetLabel}
          title={resetTitle}
          onClick={onReset}
        >
          {percentage}
        </button>
      ) : (
        <span>{percentage}</span>
      )}
      <button
        type="button"
        className="icon" data-command="zoom-in" aria-keyshortcuts="Meta+="
        aria-label={inLabel}
        title={inTitle}
        disabled={zoom >= max}
        onClick={() => onStep(step)}
      >
        <ZoomIn size={14} />
      </button>
      {children}
    </div>
  );
}
