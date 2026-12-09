import { t } from "../desktop/i18n.mjs";
import React, { useEffect, useRef } from "react";
import {
  LASER_TTL_MS,
  appendLaserPoint,
  computeLaserSegment,
  finishLaserStroke,
  hasActiveLaserTrail,
  pruneLaserStrokes,
} from "./laserTrail.mjs";

export default function LaserOverlay({
  active,
  passThrough = false,
  viewportRef,
  onZoomWheel,
  onScrollExtent,
}) {
  const canvasRef = useRef(null);
  const strokesRef = useRef([]);
  const activeStrokeIdRef = useRef(null);
  const hoverPointRef = useRef(null);
  const rafRef = useRef(null);
  const activeRef = useRef(active);
  activeRef.current = active;
  const onZoomWheelRef = useRef(onZoomWheel);
  onZoomWheelRef.current = onZoomWheel;
  const onScrollExtentRef = useRef(onScrollExtent);
  onScrollExtentRef.current = onScrollExtent;

  const drawFrame = () => {
    rafRef.current = null;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const targetW = Math.max(1, Math.round(rect.width * dpr));
    const targetH = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);

    const now = performance.now();
    strokesRef.current = pruneLaserStrokes(strokesRef.current, now, LASER_TTL_MS);

    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    for (const stroke of strokesRef.current) {
      const pts = stroke.points;
      if (!pts.length) continue;

      if (pts.length === 1) {
        const pt = pts[0];
        const { alpha } = computeLaserSegment(now - pt.t, LASER_TTL_MS, 1);
        if (alpha > 0.01) {
          ctx.save();
          ctx.shadowColor = `rgba(255, 42, 42, ${Math.min(1, alpha * 0.9)})`;
          ctx.shadowBlur = 14;
          ctx.fillStyle = `rgba(255, 48, 48, ${alpha})`;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = `rgba(255, 240, 240, ${alpha})`;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        continue;
      }

      // Soft glowing outer laser halo
      for (let i = 1; i < pts.length; i++) {
        const p0 = pts[i - 1];
        const p1 = pts[i];
        const progress = i / (pts.length - 1);
        const { alpha, width } = computeLaserSegment(now - p1.t, LASER_TTL_MS, progress);
        if (alpha <= 0.01) continue;

        ctx.save();
        ctx.strokeStyle = `rgba(255, 40, 40, ${(alpha * 0.34).toFixed(3)})`;
        ctx.lineWidth = width * 2.4;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();

        // Crisp crimson beam body
        ctx.strokeStyle = `rgba(255, 36, 36, ${alpha})`;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();

        // Bright hot inner core near the leading tip
        if (progress > 0.45 && alpha > 0.2) {
          ctx.strokeStyle = `rgba(255, 224, 224, ${(alpha * 0.78).toFixed(3)})`;
          ctx.lineWidth = Math.max(1, width * 0.36);
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Luminous leading dot while actively drawing
      if (stroke.active) {
        const tip = pts[pts.length - 1];
        ctx.save();
        ctx.shadowColor = "rgba(255, 36, 36, 0.95)";
        ctx.shadowBlur = 16;
        ctx.fillStyle = "#ff2b2b";
        ctx.beginPath();
        ctx.arc(tip.x, tip.y, 4.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fff5f5";
        ctx.beginPath();
        ctx.arc(tip.x, tip.y, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Subtle live pointer dot under cursor when hovering in Laser mode
    const hover = hoverPointRef.current;
    if (activeRef.current && hover && !activeStrokeIdRef.current) {
      ctx.save();
      ctx.shadowColor = "rgba(255, 36, 36, 0.85)";
      ctx.shadowBlur = 10;
      ctx.fillStyle = "rgba(255, 42, 42, 0.9)";
      ctx.beginPath();
      ctx.arc(hover.x, hover.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(hover.x, hover.y, 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (hasActiveLaserTrail(strokesRef.current)) {
      rafRef.current = requestAnimationFrame(drawFrame);
    }
  };

  const scheduleDraw = () => {
    if (!rafRef.current) {
      rafRef.current = requestAnimationFrame(drawFrame);
    }
  };

  useEffect(() => {
    if (!active) {
      hoverPointRef.current = null;
      if (activeStrokeIdRef.current) {
        strokesRef.current = finishLaserStroke(strokesRef.current, activeStrokeIdRef.current);
        activeStrokeIdRef.current = null;
      }
      scheduleDraw();
    }
  }, [active]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e) => {
      if (!activeRef.current) return;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        onZoomWheelRef.current?.(e);
        return;
      }
      const vp = viewportRef?.current;
      if (!vp) return;
      e.preventDefault();
      const dx = e.shiftKey && Math.abs(e.deltaX) < 0.5 && e.deltaY !== 0 ? e.deltaY : e.deltaX;
      const dy = e.shiftKey && Math.abs(e.deltaX) < 0.5 && e.deltaY !== 0 ? 0 : e.deltaY;
      const nextLeft = Math.max(0, vp.scrollLeft + dx);
      const nextTop = Math.max(0, vp.scrollTop + dy);
      onScrollExtentRef.current?.(nextLeft, nextTop);
      vp.scrollLeft = nextLeft;
      vp.scrollTop = nextTop;
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      canvas.removeEventListener("wheel", onWheel);
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [viewportRef]);

  const pointFromEvent = (e) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return null;
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  return (
    <canvas
      ref={canvasRef}
      className={
        "board-laser-overlay" +
        (active && !passThrough ? " active" : "")
      }
      data-laser-active={active ? "true" : "false"}
      aria-label={t("Camada de laser pointer do quadro")}
      onPointerDown={(e) => {
        if (!active || passThrough || e.button !== 0) return;
        const pt = pointFromEvent(e);
        if (!pt) return;
        e.preventDefault();
        e.stopPropagation();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        const id = "laser-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6);
        activeStrokeIdRef.current = id;
        hoverPointRef.current = pt;
        strokesRef.current = appendLaserPoint(strokesRef.current, id, pt, performance.now());
        drawFrame();
      }}
      onPointerMove={(e) => {
        if (!active || passThrough) return;
        const pt = pointFromEvent(e);
        if (!pt) return;
        hoverPointRef.current = pt;
        if (activeStrokeIdRef.current) {
          strokesRef.current = appendLaserPoint(
            strokesRef.current,
            activeStrokeIdRef.current,
            pt,
            performance.now(),
          );
        }
        drawFrame();
      }}
      onPointerUp={(e) => {
        if (!activeStrokeIdRef.current) return;
        e.currentTarget.releasePointerCapture?.(e.pointerId);
        strokesRef.current = finishLaserStroke(strokesRef.current, activeStrokeIdRef.current);
        activeStrokeIdRef.current = null;
        scheduleDraw();
      }}
      onPointerCancel={() => {
        if (!activeStrokeIdRef.current) return;
        strokesRef.current = finishLaserStroke(strokesRef.current, activeStrokeIdRef.current);
        activeStrokeIdRef.current = null;
        scheduleDraw();
      }}
      onPointerLeave={() => {
        hoverPointRef.current = null;
        scheduleDraw();
      }}
    />
  );
}
