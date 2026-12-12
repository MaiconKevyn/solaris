import React, { useMemo } from "react";
import { t } from "../desktop/i18n.mjs";
import { canvasPreview } from "../desktop/canvas.mjs";

export default function CanvasReader({ content, convert, busy }) {
  const preview = useMemo(() => {
    try {
      return canvasPreview(content);
    } catch {
      return null;
    }
  }, [content]);
  if (!preview) return <p role="alert">{t("Arquivo Canvas inválido.")}</p>;
  const { board, warnings } = preview;
  const nodes = new Map(board.nodes.map((node) => [node.id, node]));
  const minX = Math.min(0, ...board.nodes.map((n) => n.x || 0));
  const minY = Math.min(0, ...board.nodes.map((n) => n.y || 0));
  return (
    <div className="canvas-reader">
      <div className="canvas-summary">
        <div>
          <b>{t("Canvas somente leitura")}</b>
          <p>
            {t("O original será preservado.")} {warnings.join(" · ")}
          </p>
        </div>
        <button
          type="button"
          className="primary"
          onClick={() => convert(warnings)}
          disabled={busy}
        >
          {t("Criar cópia .sboard")}
        </button>
      </div>
      <div className="canvas-sheet board-bg-dots">
        <svg
          style={{ position: "absolute", overflow: "visible" }}
          width="1"
          height="1"
        >
          {board.edges.map((edge, i) => {
            const a = nodes.get(edge.fromNode),
              b = nodes.get(edge.toNode);
            if (!a || !b) return null;
            return (
              <line
                key={i}
                x1={a.x - minX + a.width / 2 + 16}
                y1={a.y - minY + a.height / 2 + 16}
                x2={b.x - minX + b.width / 2 + 16}
                y2={b.y - minY + b.height / 2 + 16}
                stroke="var(--accent)"
                strokeWidth="2"
              />
            );
          })}
        </svg>
        {board.nodes.map((node) => (
          <div
            key={node.id}
            className="canvas-card"
            style={{
              left: (node.x || 0) - minX + 16,
              top: (node.y || 0) - minY + 16,
              width: node.width || 240,
              height: node.height || 140,
            }}
          >
            {node.file || node.text}
          </div>
        ))}
      </div>
    </div>
  );
}
