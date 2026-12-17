import React, { memo } from "react";
import { plotSource } from "./notebookStudio.mjs";
import { Expand, Copy, Pin, Terminal } from "lucide-react";
import DOMPurify from "dompurify";
import { sourceText } from "../desktop/notebook.mjs";
import { t } from "../desktop/i18n.mjs";

function safeTable(html) {
  if (!/<table[\s>]/i.test(html)) return "";
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ["table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption", "br"],
    ALLOWED_ATTR: ["colspan", "rowspan"],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
  });
}

// Keep the caption outside the scrollable, selectable output and its highlight anchors.
export function OutputPanel({ scrollRef, children }) {
  return (
    <div className="nb-result" role="group" aria-label={t("Saída")}>
      <div className="nb-kind" aria-hidden="true">
        <Terminal size={17} />
        {t("Saída")}
      </div>
      <div ref={scrollRef} className="nb-output">
        {children}
      </div>
    </div>
  );
}

export const NotebookOutput = memo(function NotebookOutput({
  output,
  index,
  vault,
  boards,
  pin,
  notify,
  onExpand,
}) {
  const plot = plotSource(output);
  if (plot) {
    return (
      <div className="nb-plot">
        <div className="nb-frame">
          <img src={plot} alt={t("Gráfico do notebook")} onDoubleClick={onExpand} />
          {onExpand && (
            <button
              className="nb-expand"
              title={t("Ampliar gráfico")}
              aria-label={t("Ampliar gráfico")}
              onClick={onExpand}
            >
              <Expand size={16} />
            </button>
          )}
        </div>
        {vault && (
          <div className="nb-plot-actions">
            <button
              onClick={() =>
                window.solaris
                  .copyPlot(vault, plot)
                  .then(() => notify(t("Gráfico copiado."), true))
                  .catch((e) => notify(e.message))
              }
            >
              <Copy size={14} />
              {t("Copiar gráfico")}
            </button>
            {!!boards?.length && (
              <label>
                <Pin size={14} />
                <select
                  aria-label={t("Fixar no quadro")}
                  value=""
                  onChange={(e) => {
                    if (e.target.value)
                      pin(e.target.value, { plot, type: "image", title: t("Gráfico do notebook") });
                  }}
                >
                  <option value="">{t("Fixar no quadro")}</option>
                  {boards.map((b) => (
                    <option value={b.name} key={b.name}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        )}
      </div>
    );
  }
  return <TextOutput output={output} index={index} />;
});

// Formatting a table with hundreds of rows should not run again on every
// keystroke, pointer gesture or slide change in the surrounding notebook.
const TextOutput = memo(function TextOutput({ output, index }) {
  const data = output.data || {};
  const table = safeTable(sourceText(data["text/html"]));
  if (table)
    return (
      <div data-nb-text={index} className="nb-table" dangerouslySetInnerHTML={{ __html: table }} />
    );
  const error = output.output_type === "error";
  let text = error
    ? (Array.isArray(output.traceback) ? output.traceback.map(sourceText).join("\n") : "") ||
      [output.ename, output.evalue].map(sourceText).join(": ")
    : sourceText(output.text) || sourceText(data["text/plain"]);
  text = text.replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, "");
  return (
    <pre
      data-nb-text={text ? index : undefined}
      className={error || output.name === "stderr" ? "nb-error" : ""}
    >
      {text || t("Saída preservada. Abra no Jupyter para visualizar.")}
    </pre>
  );
});
