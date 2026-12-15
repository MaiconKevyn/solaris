import { parseNotebook, sourceText } from "../desktop/notebook.mjs";
import React, { useState, useEffect } from "react";
import { t, getLanguage } from "../desktop/i18n.mjs";

function compare(a, b) {
  const left = a.split("\n"),
    right = b.split("\n");
  let start = 0,
    end = 0;
  while (start < left.length && left[start] === right[start]) start++;
  while (
    end < Math.min(left.length, right.length) - start &&
    left.at(-1 - end) === right.at(-1 - end)
  )
    end++;
  return [left, right].map((lines) => [
    lines.slice(Math.max(start - 2, 0), start).join("\n"),
    lines.slice(start, lines.length - end).join("\n"),
    lines.slice(lines.length - end, lines.length - end + 2).join("\n"),
  ]);
}

export default function VersionHistory({
  name,
  current,
  initial,
  vault,
  restore,
  close,
  Modal,
  busy,
}) {
  const readable = text => /\.ipynb$/i.test(name)
    ? parseNotebook(text)?.cells.map(c => [
        c.cell_type, sourceText(c.source),
        ...(c.outputs || []).map(o => sourceText(o.text) || sourceText(o.data?.["text/plain"]) || o.output_type),
      ].join("\n")).join("\n\n") ?? text
    : text;
  const [data, setData] = useState(initial),
    [id, select] = useState(initial.versions[0]?.id);
  const [old, setOld] = useState(null),
    [error, warn] = useState("");
  useEffect(() => {
    let active = true;
    setOld(null);
    if (id)
      window.solaris
        .historyRead(vault, name, id)
        .then((content) => {
          if (active) setOld(content);
        })
        .catch((e) => {
          if (active) warn(e.message);
        });
    return () => {
      active = false;
    };
  }, [id, name, vault]);
  async function apply(event) {
    event.preventDefault();
    try {
      const options = Object.fromEntries(new FormData(event.target));
      const next = await window.solaris.historyList(vault, name, options);
      setData(next);
      select(next.versions[0]?.id);
      warn("");
    } catch (e) {
      warn(e.message);
    }
  }
  return (
    <Modal heading={t("Histórico local")} close={close} wide>
      <div className="fields history-panel">
        <strong>{name}</strong>
        {data.versions.length ? (
          <>
            <select
              aria-label={t("Versões salvas")}
              value={id}
              onChange={(e) => select(e.target.value)}
            >
              {data.versions.map((v, i) => (
                <option key={v.id} value={v.id}>
                  {new Date(v.time).toLocaleString(getLanguage())} · {v.bytes} B
                  · #{data.versions.length - i}
                </option>
              ))}
            </select>
            {old !== null &&
              (current === old ? (
                <p>{t("Versões idênticas")}</p>
              ) : (
                <div className="history-compare">
                  {compare(readable(old), readable(current)).map(([before, delta, after], i) => (
                    <section key={i}>
                      <strong>{i ? t("Atual") : t("Anterior")}</strong>
                      <pre>
                        {before}
                        {"\n"}
                        <mark>{delta}</mark>
                        {"\n"}
                        {after}
                      </pre>
                    </section>
                  ))}
                </div>
              ))}
            <button
              className="primary"
              disabled={busy || old === null}
              onClick={() => restore(id).catch((e) => warn(e.message))}
            >
              {t("Restaurar como cópia")}
            </button>
          </>
        ) : (
          <p>{t("Nenhuma versão anterior disponível.")}</p>
        )}
        <details>
          <summary>
            {t(
              "Retenção neste cofre · {0} dias · {1} de {2} MB",
              data.options.days,
              (data.used / 1048576).toFixed(2),
              data.options.mb,
            )}
          </summary>
          <form onSubmit={apply}>
            <label>
              {t("Dias")}
              <input
                type="number"
                name="days"
                min="1"
                max="3650"
                required
                defaultValue={data.options.days}
              />
            </label>
            <label>
              MB
              <input
                type="number"
                name="mb"
                min="1"
                max="4096"
                required
                defaultValue={data.options.mb}
              />
            </label>
            <p>
              {t(
                "Ao reduzir os limites, as versões excedentes serão excluídas. Mantenha um backup independente.",
              )}
            </p>
            <button className="secondary-btn">{t("Aplicar limites")}</button>
          </form>
        </details>
        {error && <p role="alert">{error}</p>}
      </div>
    </Modal>
  );
}
