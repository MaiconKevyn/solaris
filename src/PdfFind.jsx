import React, { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Search, X } from "lucide-react";
import { t } from "../desktop/i18n.mjs";

const texts = new WeakMap();
function pageText(doc, number) {
  if (!texts.has(doc)) texts.set(doc, new Map());
  const cache = texts.get(doc);
  if (!cache.has(number))
    cache.set(
      number,
      doc.getPage(number).then(async (page) => {
        const { items } = await page.getTextContent();
        const view = page.getViewport({ scale: 1 });
        let text = "";
        const runs = [];
        for (const item of items) {
          if (!item.str) continue;
          if (text && !/\s$/.test(text) && !/^\s/.test(item.str)) text += " ";
          const start = text.length;
          text += item.str.toLowerCase();
          runs.push({ start, end: text.length, item });
        }
        return { text, runs, view };
      }),
    );
  return cache.get(number);
}

function bounds({ item, start, end }, offset, length, view) {
  const [a, b, , , x, y] = item.transform;
  const angle = Math.atan2(b, a),
    ux = Math.cos(angle),
    uy = Math.sin(angle);
  const from = (item.width * Math.max(0, offset - start)) / (end - start);
  const to =
    (item.width * Math.min(end - start, offset + length - start)) /
    (end - start);
  const h = item.height || Math.hypot(a, b);
  const [x1, y1] = view.convertToViewportPoint(x + from * ux, y + from * uy);
  const [x2, y2] = view.convertToViewportPoint(
    x + to * ux - h * uy,
    y + to * uy + h * ux,
  );
  return {
    left: (100 * Math.min(x1, x2)) / view.width + "%",
    top: (100 * Math.min(y1, y2)) / view.height + "%",
    width: (100 * Math.abs(x2 - x1)) / view.width + "%",
    height: (100 * Math.abs(y2 - y1)) / view.height + "%",
  };
}

export default function PdfFind({ doc, page, onSelect }) {
  const [open, setOpen] = useState(false),
    [query, setQuery] = useState("");
  const [image, setImage] = useState(false),
    [results, setResults] = useState([]);
  const [busy, setBusy] = useState(false),
    [index, setIndex] = useState(0);
  const [failure, setFailure] = useState("");
  const field = useRef(),
    select = useRef();
  select.current = onSelect;
  function show() {
    setOpen(true);
    requestAnimationFrame(() => {
      field.current?.focus();
      field.current?.select();
    });
  }
  function close() {
    setOpen(false);
    setQuery("");
    select.current(null);
  }
  useEffect(() => {
    const handle = (e) => {
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === "f" &&
        !document.querySelector("dialog[open]")
      ) {
        e.preventDefault();
        show();
      } else if (open && e.key === "Escape") close();
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [open]);
  useEffect(() => {
    let active = true;
    setImage(false);
    if (doc && open)
      pageText(doc, page)
        .then((data) => {
          if (active) setImage(!data.text.trim());
        })
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [doc, open, page]);
  useEffect(() => {
    const needle = query.toLowerCase().trim();
    let active = true;
    setIndex(0);
    setResults([]);
    setFailure("");
    setBusy(Boolean(doc && needle));
    select.current(null);
    if (!doc || !needle) return;
    const timer = setTimeout(async () => {
      const found = [];
      try {
        for (let n = 1; n <= doc.numPages && active; n++) {
          const { text, runs, view } = await pageText(doc, n);
          if (!active) return;
          for (
            let i = text.indexOf(needle);
            i >= 0;
            i = text.indexOf(needle, i + needle.length)
          ) {
            const rects = runs
              .filter((r) => r.end > i && r.start < i + needle.length)
              .map((r) => bounds(r, i, needle.length, view));
            found.push({ page: n, rects });
          }
          if (found.length && (n % 10 === 0 || found[0].page === n))
            setResults([...found]);
          if (n % 10 === 0) await new Promise((done) => setTimeout(done, 0));
        }
        if (active) setResults(found);
      } catch (e) {
        if (active) setFailure(e.message);
      } finally {
        if (active) setBusy(false);
      }
    }, 110);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [doc, query]);
  const match = results[index];
  useEffect(() => {
    if (match) select.current(match);
  }, [match]);
  function step(by) {
    if (results.length)
      setIndex((i) => (i + by + results.length) % results.length);
  }
  if (!open)
    return (
      <button
        className="icon"
        aria-label={t("Buscar no PDF")}
        title={t("Buscar no PDF (⌘F)")}
        onClick={show}
      >
        <Search size={15} />
      </button>
    );
  return (
    <div className="pdf-find">
      <input
        ref={field}
        type="search"
        aria-label={t("Buscar no PDF")}
        placeholder={t("Buscar no PDF")}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            step(e.shiftKey ? -1 : 1);
          }
        }}
      />
      <span role="status">
        {failure ||
          (results.length
            ? index + 1 + " / " + results.length
            : busy
              ? t("Buscando…")
              : query.trim()
                ? t("Sem resultados")
                : "")}
      </span>
      <button
        className="icon"
        disabled={!results.length}
        aria-label={t("Ocorrência anterior")}
        onClick={() => step(-1)}
      >
        <ChevronUp size={14} />
      </button>
      <button
        className="icon"
        disabled={!results.length}
        aria-label={t("Próxima ocorrência")}
        onClick={() => step(1)}
      >
        <ChevronDown size={14} />
      </button>
      <button className="icon" aria-label={t("Fechar busca")} onClick={close}>
        <X size={14} />
      </button>
      {image && <small>{t("Página sem texto pesquisável")}</small>}
    </div>
  );
}
