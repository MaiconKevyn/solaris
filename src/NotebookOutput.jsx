import React, { memo } from "react";
import { plotSource } from "./notebookStudio.mjs";
import { Expand, Copy, Pin, Terminal } from "lucide-react";
import DOMPurify from "dompurify";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { sourceText } from "../desktop/notebook.mjs";
import { t } from "../desktop/i18n.mjs";

const webLink = /^https?:\/\//i;
const markdownComponents = {
  img: ({ alt }) => alt || null,
  a: ({ href, children, title }) =>
    webLink.test(href) ? <a href={href} title={title}>{children}</a> : children,
};

// Only copy static formatting from the detached document. In particular, never
// forward CSS URLs, custom properties, positioning or unbounded dimensions.
function filterStyle(element) {
  const style = element.style;
  const safe = document.createElement("span").style;
  for (const key of ["color", "backgroundColor", "textAlign", "fontWeight", "fontStyle"]) {
    const value = style[key];
    if (/^([a-z]+|\d{1,4}|rgba?\([\d., %]+\))$/i.test(value)) safe[key] = value;
  }
  const spacing = /^(?:\d{1,2}px ?){1,4}$/;
  for (const key of ["padding", "margin", "borderRadius"]) {
    if (spacing.test(style[key])) safe[key] = style[key];
  }
  if (/^\dpx solid (?:[a-z]+|rgba?\([\d., %]+\))$/i.test(style.borderLeft))
    safe.borderLeft = style.borderLeft;
  element.removeAttribute("style");
  if (safe.cssText) style.cssText = safe.cssText;
}

function safeHtml(html) {
  if (!html.trim()) return null;
  const body = DOMPurify.sanitize(html, {
    RETURN_DOM: true,
    ALLOWED_TAGS: [
      "div", "span", "p", "br", "hr", "a", "b", "strong", "i", "em", "u", "s", "del",
      "small", "sub", "sup", "mark", "pre", "code", "kbd", "samp", "blockquote",
      "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "dl", "dt", "dd",
      "table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption",
    ],
    ALLOWED_ATTR: ["colspan", "rowspan", "style", "href", "title"],
    ALLOWED_URI_REGEXP: webLink,
    ADD_URI_SAFE_ATTR: ["colspan", "rowspan"],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
  });
  if (!body?.textContent.trim()) return null;
  for (const element of body.querySelectorAll("[style]")) filterStyle(element);
  return body;
}

// Keep the caption outside the scrollable, selectable output and its highlight anchors.
export function OutputPanel({ scrollRef, vault, notify, children }) {
  function openLink(event) {
    const link = event.target.closest("a[href]");
    if (!link) return;
    event.preventDefault();
    if (webLink.test(link.href))
      window.solaris.external(vault, link.href).catch((error) => notify(error.message));
  }
  return (
    <div className="nb-result" role="group" aria-label={t("Saída")}>
      <div className="nb-kind" aria-hidden="true">
        <Terminal size={17} />
        {t("Saída")}
      </div>
      <div ref={scrollRef} className="nb-output" onClick={openLink}>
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
  const html = safeHtml(sourceText(data["text/html"]));
  if (html)
    return (
      <div
        data-nb-text={index}
        className={html.querySelector("table") ? "nb-rich nb-table" : "nb-rich"}
        dangerouslySetInnerHTML={{ __html: html.innerHTML }}
      />
    );
  const markdown = sourceText(data["text/markdown"]);
  if (markdown.trim())
    return (
      <div data-nb-text={index} className="nb-rich nb-rich-markdown">
        <Markdown remarkPlugins={[remarkGfm]} skipHtml components={markdownComponents}>
          {markdown}
        </Markdown>
      </div>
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
