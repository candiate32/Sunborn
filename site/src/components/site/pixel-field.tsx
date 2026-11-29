"use client";

import * as React from "react";

/**
 * A field of small squares that light up around the pointer and ripple when
 * clicked. On touch screens it ripples by itself. Purely decorative: it is
 * hidden from assistive tech and drawn once, still, under reduced motion.
 */
export function PixelField({ reduced }: { reduced: boolean }) {
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);

  React.useEffect(() => {
    const wrap = wrapRef.current!;
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const g = ctx;

    const CELL = 22;
    const SIZE = 12;
    let W = 0;
    let H = 0;
    let dpr = 1;
    let cols = 0;
    let rows = 0;
    let heat = new Float32Array(0);
    let seed = new Float32Array(0);
    const pointer = { x: -9999, y: -9999, on: false };
    const ripples: { x: number; y: number; r: number; life: number }[] = [];
    let raf = 0;
    let visible = false;
    let last = performance.now();
    let auto = 0;
    const touch = !window.matchMedia("(hover: hover)").matches;

    function resize() {
      const r = wrap.getBoundingClientRect();
      const w = Math.max(1, Math.round(r.width));
      const h = Math.max(1, Math.round(r.height));
      if (w === W && h === H) return;
      W = w;
      H = h;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      canvas.style.width = W + "px";
      canvas.style.height = H + "px";
      cols = Math.ceil(W / CELL) + 1;
      rows = Math.ceil(H / CELL) + 1;
      heat = new Float32Array(cols * rows);
      seed = new Float32Array(cols * rows);
      for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
      draw(0);
    }

    function draw(dt: number) {
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      const ox = (W - (cols - 1) * CELL) / 2;
      const oy = (H - (rows - 1) * CELL) / 2;
      const decay = Math.exp(-dt * 2.2);
      const t = performance.now() / 1000;
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const k = j * cols + i;
          const x = ox + i * CELL;
          const y = oy + j * CELL;
          // Vignette: squares fade toward the edges so the copy stays readable.
          const nx = (x / W - 0.5) * 2;
          const ny = (y / H - 0.5) * 2;
          const edge = Math.max(0, 1 - Math.hypot(nx * 0.8, ny * 1.05));
          let target = 0;
          if (pointer.on) {
            const d = Math.hypot(x - pointer.x, y - pointer.y);
            target = Math.max(0, 1 - d / 170);
            target *= target;
          }
          for (const rp of ripples) {
            const d = Math.hypot(x - rp.x, y - rp.y);
            const band = 1 - Math.min(1, Math.abs(d - rp.r) / 34);
            if (band > 0) target = Math.max(target, band * rp.life);
          }
          heat[k] = Math.max(target, heat[k] * decay);
          const h = heat[k];
          const twinkle = reduced ? 0 : 0.5 + 0.5 * Math.sin(t * 1.3 + seed[k] * 40);
          const base = 0.05 + 0.05 * twinkle * seed[k];
          const s = SIZE * (0.55 + 0.45 * Math.min(1, edge * 1.4 + h));
          if (h > 0.02) {
            g.fillStyle = `rgba(240, 96, 26, ${Math.min(0.9, h * 0.95) * (0.35 + 0.65 * edge)})`;
          } else {
            g.fillStyle = `rgba(13, 13, 14, ${base * edge})`;
          }
          g.fillRect(x - s / 2, y - s / 2, s, s);
        }
      }
    }

    function frame(now: number) {
      raf = 0;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i];
        rp.r += dt * 420;
        rp.life -= dt * 0.65;
        if (rp.life <= 0) ripples.splice(i, 1);
      }
      if (touch) {
        auto -= dt;
        if (auto <= 0) {
          auto = 2.4;
          ripples.push({ x: W * (0.2 + Math.random() * 0.6), y: H * (0.25 + Math.random() * 0.5), r: 0, life: 1 });
        }
      }
      draw(dt);
      if (visible) raf = requestAnimationFrame(frame);
    }

    function start() {
      if (reduced || raf || !visible || document.hidden) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }

    function stop() {
      cancelAnimationFrame(raf);
      raf = 0;
    }

    const section = wrap.parentElement ?? wrap;
    const local = (e: PointerEvent) => {
      const r = wrap.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const onMove = (e: PointerEvent) => {
      const p = local(e);
      pointer.x = p.x;
      pointer.y = p.y;
      pointer.on = true;
    };
    const onLeave = () => {
      pointer.on = false;
    };
    const onDown = (e: PointerEvent) => {
      const p = local(e);
      ripples.push({ ...p, r: 0, life: 1 });
      if (ripples.length > 6) ripples.shift();
    };

    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    resize();

    if (reduced) {
      draw(0);
      return () => ro.disconnect();
    }

    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) start();
      else stop();
    });
    io.observe(wrap);
    const onVis = () => (document.hidden ? stop() : start());
    document.addEventListener("visibilitychange", onVis);
    section.addEventListener("pointermove", onMove as EventListener, { passive: true });
    section.addEventListener("pointerleave", onLeave);
    section.addEventListener("pointerdown", onDown as EventListener);

    return () => {
      stop();
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      section.removeEventListener("pointermove", onMove as EventListener);
      section.removeEventListener("pointerleave", onLeave);
      section.removeEventListener("pointerdown", onDown as EventListener);
    };
  }, [reduced]);

  return (
    <div ref={wrapRef} className="pixel-field" aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  );
}
