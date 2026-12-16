import { t } from "../desktop/i18n.mjs";
import React, { useLayoutEffect, useRef } from "react";
import { addSample, traceTrail, trailOpacity, trimTrail } from "./laserTrail.mjs";

export function LaserToolIcon({ size = 13 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="17" cy="7" r="3.5" fill="currentColor" />
      <path d="M4 20L14.5 9.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      <path
        d="M17 1.5V3M22.5 7H21M20.8 3.2L19.7 4.3"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function paintTrail(ctx, points, now) {
  const opacity = trailOpacity(now - points.at(-1).t);
  const path = new Path2D();
  if (points.length === 1) {
    const { x, y } = points[0];
    path.arc(x, y, 3.5, 0, 2 * Math.PI);
    ctx.fillStyle = "#ff1423";
    ctx.globalAlpha = opacity;
    ctx.fill(path);
    return;
  }
  traceTrail(path, points);
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.globalAlpha = opacity;
  ctx.strokeStyle = "rgba(255, 16, 32, .12)";
  ctx.lineWidth = 10;
  ctx.stroke(path);
  ctx.strokeStyle = "rgba(255, 16, 32, .22)";
  ctx.lineWidth = 6;
  ctx.stroke(path);
  ctx.strokeStyle = "#ff1020";
  ctx.lineWidth = 3.6;
  ctx.stroke(path);
}

function paintTip(ctx, { x, y }) {
  ctx.globalAlpha = 1;
  const glow = ctx.createRadialGradient(x, y, 0, x, y, 13);
  glow.addColorStop(0, "#fff");
  glow.addColorStop(0.12, "#ffdadb");
  glow.addColorStop(0.22, "#ff1020");
  glow.addColorStop(0.34, "#ff0011");
  glow.addColorStop(0.4, "rgba(255, 0, 16, .42)");
  glow.addColorStop(1, "rgba(255, 0, 16, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(x - 13, y - 13, 26, 26);
}

export default function LaserOverlay({
  active,
  passThrough = false,
  hideTipOnRelease = false,
  viewportRef,
  onZoomWheel,
  onScrollExtent,
  label = t("Camada de laser pointer do quadro"),
}) {
  const canvasRef = useRef(null);
  const callbacks = useRef(null);
  callbacks.current = { onZoomWheel, onScrollExtent };
  const enabled = active && !passThrough;

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!enabled) return;
    const ctx = canvas.getContext("2d");
    let frame = null,
      tip = null,
      drawing = null;
    let strokes = [];

    function schedule() {
      if (frame === null) frame = requestAnimationFrame(paint);
    }
    function paint() {
      frame = null;
      const now = performance.now();
      const scale = window.devicePixelRatio || 1;
      const width = Math.round(canvas.clientWidth * scale);
      const height = Math.round(canvas.clientHeight * scale);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.scale(scale, scale);
      strokes = strokes.filter((stroke) => {
        trimTrail(stroke.points, now);
        if (stroke.points.length) paintTrail(ctx, stroke.points, now);
        return stroke === drawing || stroke.points.length;
      });
      if (tip) paintTip(ctx, tip);
      if (strokes.some((stroke) => stroke.points.length)) schedule();
    }

    function sample(event, rect) {
      const x = event.clientX - rect.left,
        y = event.clientY - rect.top;
      const last = drawing.points.at(-1);
      // Resuming after a pause must not make a fading stroke flash back on.
      if (last && trailOpacity(event.timeStamp - last.t) < 1) {
        if ((x - last.x) ** 2 + (y - last.y) ** 2 < 1) return;
        drawing = { id: drawing.id, points: [] };
        strokes.push(drawing);
      }
      if (!drawing.points.length && tip)
        addSample(drawing.points, tip.x, tip.y, event.timeStamp - 16);
      addSample(drawing.points, x, y, event.timeStamp);
    }
    function move(event) {
      if (!event.isPrimary || (drawing && drawing.id !== event.pointerId)) return;
      const rect = canvas.getBoundingClientRect();
      if (drawing) {
        for (const item of event.getCoalescedEvents?.() || []) sample(item, rect);
        sample(event, rect);
      }
      tip = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      schedule();
    }
    function down(event) {
      if (!event.isPrimary || event.button !== 0 || drawing) return;
      event.preventDefault();
      event.stopPropagation();
      canvas.setPointerCapture(event.pointerId);
      drawing = { id: event.pointerId, points: [] };
      strokes.push(drawing);
      tip = null;
      move(event);
    }
    function end(event) {
      if (drawing?.id !== event.pointerId) return;
      if (event.type === "pointerup") move(event);
      if (hideTipOnRelease || event.type !== "pointerup" || event.pointerType === "touch")
        tip = null;
      drawing = null;
      schedule();
    }
    function leave() {
      tip = null;
      schedule();
    }
    function reset() {
      if (drawing && canvas.hasPointerCapture(drawing.id)) canvas.releasePointerCapture(drawing.id);
      drawing = null;
      strokes = [];
      leave();
    }
    function wheel(e) {
      // Boards scroll in a sibling viewport. Notebook scrolling and zoom are native.
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) return callbacks.current.onZoomWheel?.(e);
      const vp = viewportRef.current;
      if (!vp) return;
      const horizontal = e.shiftKey && Math.abs(e.deltaX) < 0.5 && e.deltaY !== 0;
      const left = Math.max(0, vp.scrollLeft + (horizontal ? e.deltaY : e.deltaX));
      const top = Math.max(0, vp.scrollTop + (horizontal ? 0 : e.deltaY));
      callbacks.current.onScrollExtent?.(left, top);
      vp.scrollLeft = left;
      vp.scrollTop = top;
    }

    const controller = new AbortController();
    const { signal } = controller;
    canvas.addEventListener("pointerdown", down, { signal });
    canvas.addEventListener("pointerenter", move, { signal });
    canvas.addEventListener("pointermove", move, { signal });
    canvas.addEventListener("pointerleave", leave, { signal });
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
      canvas.addEventListener(type, end, { signal });
    if (viewportRef) canvas.addEventListener("wheel", wheel, { signal, passive: false });
    window.addEventListener("blur", reset, { signal });
    const resize = new ResizeObserver(schedule);
    resize.observe(canvas);
    return () => {
      controller.abort();
      resize.disconnect();
      reset();
      cancelAnimationFrame(frame);
      canvas.width = canvas.height = 1;
    };
  }, [enabled, viewportRef, hideTipOnRelease]);

  return (
    <canvas
      ref={canvasRef}
      className={"board-laser-overlay" + (enabled ? " active" : "")}
      data-laser-active={active ? "true" : "false"}
      aria-label={label}
    />
  );
}
