import React, { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { FilePlus2, Sigma } from "lucide-react";
import { t } from "../desktop/i18n.mjs";
import ZoomControls, { clampDocumentZoom } from "./ZoomControls";
import { documentWheelStep } from "./documentWheelZoom";

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 5;
export const clampLatexZoom = value => clampDocumentZoom(value, MIN_ZOOM, MAX_ZOOM);

const LatexPreview = lazy(() => import("./LatexPdf"));

function PreviewButton({ vault, file, navigate, interactive, zoom, view }) {
  const button = useRef(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting),
      { rootMargin: "150px" });
    observer.observe(button.current);
    return () => observer.disconnect();
  }, []);

  const press = useRef(null);
  const allowClick = useRef(false);

  function start(event) {
    if (!event.isPrimary || event.button !== 0) return;
    allowClick.current = false;
    if (!interactive || event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return;

    const pages = event.target.closest(".tex-pages");
    const rect = pages?.getBoundingClientRect();
    // Account for board zoom and the CSS scaling of small boxes.
    const scale = rect?.width ? pages.offsetWidth / rect.width : 1;
    if (pages && ((event.clientX - rect.left) * scale >= pages.clientWidth ||
        (event.clientY - rect.top) * scale >= pages.clientHeight)) return;

    press.current = {
      id: event.pointerId, x: event.clientX, y: event.clientY,
      pages, scale, left: pages?.scrollLeft, top: pages?.scrollTop, dragged: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function move(event) {
    const drag = press.current;
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    // Once the pointer crosses the threshold, returning to the start is still a drag.
    if (!drag.dragged && Math.hypot(dx, dy) <= 4) return;
    drag.dragged = true;
    if (drag.pages) {
      drag.pages.scrollLeft = drag.left - dx * drag.scale;
      drag.pages.scrollTop = drag.top - dy * drag.scale;
    }
  }

  function finish(event) {
    if (press.current?.id !== event.pointerId) return;
    if (event.type === "pointerup") {
      move(event);
      const rect = event.currentTarget.getBoundingClientRect();
      allowClick.current = !press.current.dragged &&
        event.clientX >= rect.left && event.clientX < rect.right &&
        event.clientY >= rect.top && event.clientY < rect.bottom;
    }
    press.current = null;
  }

  return <button type="button" ref={button} className="latex-box-open latex-box-preview"
    data-pannable={interactive && zoom > 1 ? "" : undefined}
    aria-label={t("Abrir código e PDF")} title={t("Abrir código e PDF")}
    onPointerDown={start} onPointerMove={move} onPointerUp={finish}
    onLostPointerCapture={finish} onPointerCancel={finish}
    onClick={event => {
      // Keyboard activation has no pointer sequence.
      const activate = event.detail === 0 || allowClick.current;
      allowClick.current = false;
      if (activate && interactive && !event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey)
        navigate(file);
    }}>
    {visible && <Suspense fallback={t("Compilando…")}>
      <LatexPreview vault={vault} file={file} zoom={zoom} view={view} />
    </Suspense>}
  </button>;
}

export default function LatexBox({ vault, board, files, file, link, navigate, refresh, notify, interactive, zoom, changeZoom, view }) {
  const [creating, setCreating] = useState(false);
  const missing = file && !files.some(entry => entry.name === file);
  const linked = file && !missing;
  const box = useRef(null);
  const anchor = useRef(null);

  function adjustZoom(delta, event) {
    const next = clampLatexZoom(zoom + delta);
    if (next === zoom) return;
    const pages = box.current.querySelector(".tex-pages");
    if (pages) {
      const rect = pages.getBoundingClientRect();
      const x = event?.clientX ?? rect.left + rect.width / 2;
      const y = event?.clientY ?? rect.top + rect.height / 2;
      const page = document.elementFromPoint(x, y)?.closest(".tex-sheet");
      if (page && pages.contains(page)) {
        const sheet = page.getBoundingClientRect();
        anchor.current = {
          pages, page, x, y, keepTop: !event && pages.scrollTop === 0,
          u: (x - sheet.left) / sheet.width, v: (y - sheet.top) / sheet.height,
        };
      }
    }
    changeZoom(next);
  }

  // The board may itself be scaled. Convert screen deltas to local scroll units.
  useLayoutEffect(() => {
    if (!anchor.current) return;
    const { pages, page, x, y, u, v, keepTop } = anchor.current;
    anchor.current = null;
    const rect = page.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    pages.scrollLeft += (rect.left + u * rect.width - x) * page.offsetWidth / rect.width;
    if (!keepTop) pages.scrollTop += (rect.top + v * rect.height - y) * page.offsetHeight / rect.height;
  }, [zoom]);

  const step = useRef(adjustZoom);
  step.current = adjustZoom;
  useEffect(() => {
    if (!linked) return;
    const el = box.current;
    function wheel(event) {
      if (!(event.metaKey || event.ctrlKey) || !event.target.closest(".latex-box-preview")) return;
      event.preventDefault();
      event.stopPropagation();
      const delta = documentWheelStep(event.deltaY, event.deltaMode);
      if (delta) step.current(delta, event);
    }
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [linked]);

  async function create() {
    setCreating(true);
    try {
      const folder = board.split("/").slice(0, -1).join("/");
      const name = await window.solaris.createUntitled(vault, folder, "latex");
      link(name);
      await refresh([name]);
      navigate(name);
    } catch (error) {
      notify(error.message);
    } finally {
      setCreating(false);
    }
  }

  return <div className="box-media-wrap latex-box" ref={box}>
    <div className="box-mini-bar">
      <select aria-label={t("Vincular arquivo LaTeX")} value={file}
        disabled={creating} onChange={event => link(event.target.value)}>
        <option value="">{t("Selecione um arquivo .tex…")}</option>
        {missing && <option value={file}>{file}</option>}
        {files.map(entry => <option key={entry.name} value={entry.name}>{entry.name}</option>)}
      </select>
      {linked && <ZoomControls zoom={zoom} min={MIN_ZOOM} max={MAX_ZOOM} step={0.25}
        onStep={adjustZoom} onReset={() => adjustZoom(1 - zoom)}
        outLabel={t("Diminuir zoom do PDF")} inLabel={t("Aumentar zoom do PDF")}
        resetLabel={t("Ajustar à largura")} resetTitle={t("Ajustar à largura")} />}
    </div>
    {missing && <span className="hint">{t("Arquivo não encontrado.")}</span>}
    {linked
      ? <PreviewButton key={file} view={view} zoom={zoom} vault={vault} file={file} navigate={navigate} interactive={interactive} />
      : <button type="button" className="latex-box-open" disabled={creating} onClick={create}>
          <Sigma size={34} />
          <span><FilePlus2 size={15} />{t("Novo LaTeX (.tex)")}</span>
        </button>}
  </div>;
}
