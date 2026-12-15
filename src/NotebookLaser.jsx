import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Focus, Pin, Undo2, X, CircleHelp } from "lucide-react";
import LaserOverlay, { LaserToolIcon } from "./LaserOverlay";
import { gesture } from "./notebookStudio.mjs";
import { t } from "../desktop/i18n.mjs";

function markFor(points, shape, root) {
  const mid = shape
    ? { x: shape.x + shape.width / 2, y: shape.y + shape.height / 2 }
    : points[Math.floor(points.length / 2)];
  const target = document
    .elementsFromPoint(mid.x, mid.y)
    .map((el) => el.closest("[data-ink]"))
    .find((el) => el && root.contains(el));
  if (!target) return null;
  const rect = target.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  const x = (n) => Math.round((10000 * (n - rect.left)) / rect.width),
    y = (n) => Math.round((10000 * (n - rect.top)) / rect.height);
  const mark = {
    target: target.dataset.ink,
    id: crypto.randomUUID(),
    type: shape?.type || "stroke",
  };
  if (shape?.type === "ring")
    return {
      ...mark,
      cx: x(mid.x),
      cy: y(mid.y),
      rx: x(mid.x) - x(shape.x),
      ry: y(mid.y) - y(shape.y),
    };
  const step = Math.ceil(points.length / 140);
  return {
    ...mark,
    points: points
      .filter((_, i) => i % step === 0 || i === points.length - 1)
      .map((p) => x(p.x) + "," + y(p.y))
      .join(" "),
  };
}

export function Marks({ marks, id }) {
  const visible = marks.filter((m) => m.target === id);
  if (!visible.length) return null;
  return (
    <svg className="nb-marks" viewBox="0 0 10000 10000" preserveAspectRatio="none" aria-hidden>
      {visible.map((m) =>
        m.type === "ring" ? (
          <ellipse key={m.id} cx={m.cx} cy={m.cy} rx={m.rx} ry={m.ry} fill="#ffc44540" />
        ) : (
          <polyline key={m.id} points={m.points} />
        ),
      )}
    </svg>
  );
}

export function useNotebookLaser({ vault, root, saved, save, paused = false, page }) {
  const [active, enable] = useState(false),
    [spot, focus] = useState(false),
    [help, hint] = useState(false);
  const [temp, update] = useState([]),
    [last, remember] = useState(null),
    [detail, show] = useState(null);
  const pointer = useRef(null),
    light = useRef(null),
    timer = useRef(null);
  function cancel() {
    clearTimeout(timer.current);
    pointer.current = null;
    show(null);
  }
  function toggle(next) {
    cancel();
    enable(next);
    focus(false);
    hint(false);
    update([]);
    remember(null);
  }
  useEffect(() => {
    function reset() {
      cancel();
      update((previous) => (previous.length ? [] : previous));
      remember(null);
    }
    reset();
    window.addEventListener("blur", reset);
    const el = root.current;
    el?.addEventListener("scroll", cancel, true);
    return () => {
      window.removeEventListener("blur", reset);
      el?.removeEventListener("scroll", cancel, true);
      clearTimeout(timer.current);
      pointer.current = null;
    };
  }, [page, paused, root]);
  useLayoutEffect(() => {
    if (!active || paused) return;
    const el = root.current;
    // Native scrollbars take space from the drawable area, especially on zoomed charts.
    const sync = () => el.style.setProperty("--nb-viewport", el.clientHeight + "px");
    const observer = new ResizeObserver(sync);
    sync();
    observer.observe(el);
    return () => {
      observer.disconnect();
      el.style.removeProperty("--nb-viewport");
    };
  }, [active, paused, root]);
  const ring = temp.find((m) => m.type === "ring");
  useEffect(() => {
    if (!ring) return;
    const timeout = setTimeout(() => update((list) => list.filter((m) => m !== ring)), 2400);
    return () => clearTimeout(timeout);
  }, [ring]);
  function pin() {
    if (!last) return;
    if (!save([...saved, last])) return;
    update(temp.filter((m) => m !== last));
    remember(null);
  }
  function undo() {
    if (temp.length) update(temp.slice(0, -1));
    else save(saved.slice(0, -1));
    remember(null);
  }
  function escape() {
    if (detail) cancel();
    else if (help) hint(false);
    else if (active) toggle(false);
    else return false;
    return true;
  }
  useEffect(() => {
    function key(e) {
      if (
        paused ||
        e.defaultPrevented ||
        e.repeat ||
        e.isComposing ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.shiftKey ||
        e.target.isContentEditable ||
        e.target.closest?.("input,textarea,select,dialog:not(.nb-stage),[role=dialog]")
      )
        return;
      if (e.key.toLowerCase() === "l") toggle(!active);
      else if (active && e.key.toLowerCase() === "p") pin();
      else if (active && e.key.toLowerCase() === "s") focus(!spot);
      else if (e.key !== "Escape" || !escape()) return;
      e.preventDefault();
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  async function magnify(token, rect, lens) {
    const view = root.current.getBoundingClientRect();
    const x = Math.ceil(Math.max(view.left, rect.x)),
      y = Math.ceil(Math.max(view.top, rect.y));
    const width = Math.floor(Math.min(view.right, rect.x + rect.width) - x);
    const height = Math.floor(Math.min(view.bottom, rect.y + rect.height) - y);
    if (width < 2 || height < 2) return;
    // Exclude the temporary red trail and dimmer from the magnified image.
    const layer = root.current.querySelector(".nb-laser");
    layer?.classList.add("nb-sampling");
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    if (pointer.current !== token) {
      layer?.classList.remove("nb-sampling");
      return;
    }
    const url = await window.solaris
      .notebookDetail(vault, { x, y, width, height })
      .catch(() => null);
    layer?.classList.remove("nb-sampling");
    if (pointer.current === token && url)
      show({
        url,
        lens,
        left: x - view.left + width / 2,
        top: y - view.top + height / 2,
        ratio: width / height,
      });
  }
  function down(e) {
    if (!e.isPrimary || e.button !== 0) return;
    cancel();
    hint(false);
    const x = e.clientX,
      y = e.clientY;
    const token = (pointer.current = { points: [{ x, y }], id: e.pointerId });
    timer.current = setTimeout(() => {
      token.hold = true;
      magnify(token, { x: x - 45, y: y - 45, width: 90, height: 90 }, true);
    }, 390);
  }
  function move(e) {
    if (light.current) {
      const r = root.current.getBoundingClientRect();
      light.current.style.background =
        "radial-gradient(circle at " +
        (e.clientX - r.left) +
        "px " +
        (e.clientY - r.top) +
        "px,transparent 78px, #020b1bc4 152px)";
    }
    const token = pointer.current;
    if (!token || token.id !== e.pointerId || token.hold) return;
    const { points } = token;
    const prev = points.at(-1);
    if (Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 2) return;
    if (points.length === 1 && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 5) return;
    clearTimeout(timer.current);
    points.push({ x: e.clientX, y: e.clientY });
    if (points.length > 3000) token.points = points.filter((_, i) => i % 2 === 0);
  }
  function end(e) {
    const token = pointer.current;
    if (!token || token.id !== e.pointerId) return;
    move(e);
    cancel();
    if (token.points.length < 2 || token.hold) return;
    const shape = gesture(token.points);
    if (shape?.type === "zoom") {
      const crop = (pointer.current = {});
      magnify(crop, shape, false);
      return;
    }
    const mark = markFor(token.points, shape, root.current);
    remember(mark);
    if (mark && shape)
      update((list) => [...list.filter((m) => m.type !== "ring").slice(-24), mark]);
  }
  const label = t("Laser vermelho · Arraste para apontar (L) · Esc para sair");
  const tools = (
    <>
      <button
        className="laser-tool-btn"
        title={label}
        aria-label={t("Laser")}
        aria-keyshortcuts="L"
        aria-pressed={active}
        onClick={() => toggle(!active)}
      >
        <LaserToolIcon size={16} />
        <span>{t("Laser")}</span>
      </button>
      {active && (
        <>
          <button
            title={t("Holofote (S)")}
            aria-label={t("Holofote (S)")}
            aria-pressed={spot}
            onClick={() => focus(!spot)}
          >
            <Focus size={16} />
          </button>
          <button
            title={t("Fixar traço (P)")}
            aria-label={t("Fixar traço (P)")}
            disabled={!last}
            onClick={pin}
          >
            <Pin size={15} />
          </button>
          <button
            title={t("Desfazer anotação")}
            aria-label={t("Desfazer anotação")}
            disabled={!saved.length && !temp.length}
            onClick={undo}
          >
            <Undo2 size={16} />
          </button>
          <button
            title={t("Gestos do laser")}
            aria-label={t("Gestos do laser")}
            aria-pressed={help}
            onClick={() => hint(!help)}
          >
            <CircleHelp size={16} />
          </button>
        </>
      )}
    </>
  );
  const layer = active && !paused && (
    <div className="nb-laser">
      <div
        onPointerDownCapture={down}
        onPointerMoveCapture={move}
        onPointerUpCapture={end}
        onPointerCancelCapture={cancel}
      >
        {spot && <div className="nb-spot" ref={light} />}
        <LaserOverlay active label={t("Ponteiro laser do notebook")} />
      </div>
      {help && (
        <div className="nb-help">
          {t(
            "Circule para destacar. Sublinhe para marcar. Segure para ampliar ou desenhe um retângulo para ver um detalhe.",
          )}
          <br />
          {t("P fixa o traço · S ativa o holofote · Esc sai do laser")}
        </div>
      )}
      {detail &&
        (detail.lens ? (
          <img
            className="nb-lens"
            src={detail.url}
            style={{ left: detail.left, top: detail.top }}
            alt={t("Lupa")}
          />
        ) : (
          <button className="nb-detail" aria-label={t("Fechar detalhe")} onClick={cancel}>
            <img
              src={detail.url}
              style={{ width: "min(90%, " + detail.ratio * 85 + "cqh)" }}
              alt=""
            />
            <X size={21} />
          </button>
        ))}
    </div>
  );
  return { tools, layer, active, marks: [...saved, ...temp] };
}
