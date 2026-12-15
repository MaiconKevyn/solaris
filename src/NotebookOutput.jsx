import React, { memo } from "react";
import { Copy, Pin } from "lucide-react";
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

export const NotebookOutput = memo(function NotebookOutput({ output, vault, boards, pin, notify }) {
  const data = output.data || {};
  for (const mime of ["image/png", "image/jpeg"]) {
    const bytes = sourceText(data[mime]).replace(/\s/g, "");
    if (!bytes || !/^[A-Za-z0-9+/]+=*$/.test(bytes)) continue;
    const plot = "data:" + mime + ";base64," + bytes;
    return (
      <div className="nb-plot">
        <img src={plot} alt={t("Gráfico do notebook")} />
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
  const table = safeTable(sourceText(data["text/html"]));
  if (table) return <div className="nb-table" dangerouslySetInnerHTML={{ __html: table }} />;
  const error = output.output_type === "error";
  let text = error
    ? (Array.isArray(output.traceback) ? output.traceback.map(sourceText).join("\n") : "") ||
      [output.ename, output.evalue].map(sourceText).join(": ")
    : sourceText(output.text) || sourceText(data["text/plain"]);
  text = text.replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, "");
  return (
    <pre className={error || output.name === "stderr" ? "nb-error" : ""}>
      {text || t("Saída preservada. Abra no Jupyter para visualizar.")}
    </pre>
  );
});
