"use client";

import * as React from "react";

/**
 * The hero visualization: prompts stream in from the left, land in the cache
 * (a grid of pixel slots), and leave by one of four routes. Exact and
 * semantic hits leave straight away in orange; a semantic candidate can be
 * stopped at the guardrail gate and rerouted to the model; misses go to the
 * model and come back. It is an illustration of the flow, not a data plot:
 * nothing here is drawn from measurements.
 */

type Pt = { x: number; y: number };
type Seg = { pts: Pt[]; len: number[]; total: number };
type Kind = "exact" | "semantic" | "refused" | "miss";

interface Layout {
  w: number;
  h: number;
  narrow: boolean;
  cache: Pt;
  gate: Pt;
  model: Pt;
  cell: number;
  gap: number;
  grid: number;
}

interface Particle {
  route: Seg[];
  segIdx: number;
  dist: number;
  speed: number;
  kind: Kind;
  layer: 0 | 1;
  phase: "in" | "out";
  flashed: boolean;
}

const ACCENT = [240, 96, 26];
const CORAL = [255, 138, 101];
const INK = [42, 42, 46];
const REFUSE = [212, 52, 44];
const TRAIL = { exact: ACCENT, semantic: CORAL, miss: INK, refused: REFUSE } as const;

function bezier(p0: Pt, p1: Pt, p2: Pt, p3: Pt, n = 64): Seg {
  const pts: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    pts.push({
      x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
      y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
    });
  }
  const len = [0];
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  return { pts, len, total: len[len.length - 1] };
}

function at(seg: Seg, d: number): Pt {
  if (d <= 0) return seg.pts[0];
  if (d >= seg.total) return seg.pts[seg.pts.length - 1];
  let lo = 0;
  let hi = seg.len.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (seg.len[mid] < d) lo = mid;
    else hi = mid;
  }
  const f = (d - seg.len[lo]) / (seg.len[hi] - seg.len[lo] || 1);
  return { x: seg.pts[lo].x + (seg.pts[hi].x - seg.pts[lo].x) * f, y: seg.pts[lo].y + (seg.pts[hi].y - seg.pts[lo].y) * f };
}

function makeLayout(w: number, h: number): Layout {
  const narrow = w < 760;
  const grid = 6;
  const cell = narrow ? 6 : 8;
  const gap = narrow ? 3 : 4;
  return {
    w,
    h,
    narrow,
    grid,
    cell,
    gap,
    cache: narrow ? { x: w * 0.47, y: h * 0.56 } : { x: w * 0.665, y: h * 0.54 },
    gate: narrow ? { x: w * 0.7, y: h * 0.56 } : { x: w * 0.79, y: h * 0.54 },
    model: narrow ? { x: w * 0.8, y: h * 0.17 } : { x: w * 0.885, y: h * 0.2 },
  };
}

function buildPaths(L: Layout) {
  const { w, h, cache: C, gate: G, model: M } = L;
  const half = (L.grid * (L.cell + L.gap) - L.gap) / 2;
  const inputs: Seg[] = [];
  const count = L.narrow ? 5 : 7;
  for (let i = 0; i < count; i++) {
    const y0 = h * (0.12 + (0.78 * i) / (count - 1));
    const yIn = C.y + (i - (count - 1) / 2) * (L.cell + L.gap) * 0.9;
    inputs.push(bezier({ x: -20, y: y0 }, { x: w * (L.narrow ? 0.2 : 0.32), y: y0 }, { x: C.x - w * 0.16, y: yIn }, { x: C.x - half - 6, y: yIn }));
  }
  const outY = (k: number) => C.y + k * 16;
  const toGate = [-1, 0, 1].map((k) =>
    bezier({ x: C.x + half + 6, y: C.y + k * 10 }, { x: C.x + half + 30, y: C.y + k * 10 }, { x: G.x - 30, y: G.y + k * 6 }, { x: G.x - 4, y: G.y + k * 6 })
  );
  const exits = [-1, 0, 1].map((k) =>
    bezier({ x: G.x + 4, y: G.y + k * 6 }, { x: G.x + 50, y: G.y + k * 6 }, { x: w - 60, y: outY(k) + 24 }, { x: w + 20, y: outY(k) + 30 })
  );
  const gateToModel = bezier({ x: G.x, y: G.y - 8 }, { x: G.x, y: G.y - h * 0.12 }, { x: M.x - 40, y: M.y + 40 }, { x: M.x - 6, y: M.y + 18 });
  const cacheToModel = bezier({ x: C.x + 4, y: C.y - half - 6 }, { x: C.x + 10, y: C.y - h * 0.26 }, { x: M.x - w * 0.12, y: M.y }, { x: M.x - 36, y: M.y });
  const modelOut = bezier({ x: M.x + 36, y: M.y }, { x: M.x + w * 0.06, y: M.y }, { x: w - 30, y: M.y + h * 0.06 }, { x: w + 20, y: M.y + h * 0.08 });
  return { inputs, toGate, exits, gateToModel, cacheToModel, modelOut };
}

type Paths = ReturnType<typeof buildPaths>;

function sprite(rgb: number[], size: number, core: number) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const r = size / 2;
  const grad = g.createRadialGradient(r, r, 0, r, r, r);
  grad.addColorStop(0, `rgba(${rgb},1)`);
  grad.addColorStop(core, `rgba(${rgb},0.9)`);
  grad.addColorStop(core + 0.08, `rgba(${rgb},0.28)`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}

export interface HeroLabels {
  cache: Pt;
  gate: Pt;
  model: Pt;
  narrow: boolean;
}

export function HeroFlow({ reduced, onLayout }: { reduced: boolean; onLayout?: (l: HeroLabels) => void }) {
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const onLayoutRef = React.useRef(onLayout);
  onLayoutRef.current = onLayout;

  React.useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const sprites = {
      exact: sprite(ACCENT, 24, 0.14),
      semantic: sprite(CORAL, 24, 0.14),
      miss: sprite(INK, 20, 0.16),
      refused: sprite(REFUSE, 24, 0.14),
    };

    let L = makeLayout(1, 1);
    let P: Paths = buildPaths(L);
    let dpr = 1;
    let particles: Particle[] = [];
    let cells: number[] = [];
    let gateFlash = 0;
    let modelPulse = 0;
    let cacheRing = 0;
    let raf = 0;
    let last = 0;
    let spawnAcc = 0;
    let visible = true;
    let pageVisible = !document.hidden;
    let bg: HTMLCanvasElement | null = null;

    const rand = (a: number, b: number) => a + Math.random() * (b - a);
    let dims = { w: 0, h: 0 };

    function resize() {
      const rect = wrap!.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      if (w === dims.w && h === dims.h) return false;
      dims = { w, h };
      dpr = Math.min(window.devicePixelRatio || 1, w < 760 ? 1.5 : 2);
      canvas!.width = Math.round(w * dpr);
      canvas!.height = Math.round(h * dpr);
      canvas!.style.width = w + "px";
      canvas!.style.height = h + "px";
      L = makeLayout(w, h);
      P = buildPaths(L);
      cells = new Array(L.grid * L.grid).fill(0).map(() => (Math.random() < 0.35 ? rand(0.15, 0.4) : 0));
      particles = [];
      bg = renderBackground();
      onLayoutRef.current?.({ cache: L.cache, gate: L.gate, model: L.model, narrow: L.narrow });
      if (reduced) seedStatic();
      else warmStart();
      return true;
    }

    /** Begin mid-flow rather than from an empty screen. */
    function warmStart() {
      for (let i = 0; i < 300; i++) step(1 / 30);
      draw();
    }

    /** Static layer: dot grid, glow, and the route strokes. */
    function renderBackground() {
      const c = document.createElement("canvas");
      c.width = canvas!.width;
      c.height = canvas!.height;
      const g = c.getContext("2d")!;
      g.scale(dpr, dpr);
      const { w, h, cache: C } = L;

      // Warm light behind the cache.
      const glow = g.createRadialGradient(C.x, C.y, 0, C.x, C.y, Math.max(w, h) * 0.42);
      glow.addColorStop(0, "rgba(255,138,101,0.20)");
      glow.addColorStop(0.35, "rgba(255,170,120,0.08)");
      glow.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = glow;
      g.fillRect(0, 0, w, h);

      // Pixel dot grid, denser toward the cache.
      const step = L.narrow ? 18 : 22;
      for (let x = step / 2; x < w; x += step) {
        for (let y = step / 2; y < h; y += step) {
          const d = Math.hypot(x - C.x, y - C.y) / Math.max(w, h);
          const a = Math.max(0, 0.16 - d * 0.22);
          if (a <= 0.01) continue;
          g.fillStyle = `rgba(13,13,14,${a.toFixed(3)})`;
          g.fillRect(Math.round(x), Math.round(y), 1.5, 1.5);
        }
      }

      const stroke = (seg: Seg, from: string, to: string, width = 1) => {
        const a = seg.pts[0];
        const b = seg.pts[seg.pts.length - 1];
        const grad = g.createLinearGradient(a.x, a.y, b.x, b.y);
        grad.addColorStop(0, from);
        grad.addColorStop(1, to);
        g.strokeStyle = grad;
        g.lineWidth = width;
        g.beginPath();
        seg.pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
        g.stroke();
      };

      P.inputs.forEach((s) => stroke(s, "rgba(13,13,14,0)", "rgba(13,13,14,0.16)"));
      P.toGate.forEach((s) => stroke(s, "rgba(240,96,26,0.35)", "rgba(240,96,26,0.45)"));
      P.exits.forEach((s) => stroke(s, "rgba(240,96,26,0.45)", "rgba(240,96,26,0)", 1.2));
      stroke(P.cacheToModel, "rgba(13,13,14,0.22)", "rgba(13,13,14,0.3)");
      g.setLineDash([3, 4]);
      stroke(P.gateToModel, "rgba(212,52,44,0.35)", "rgba(13,13,14,0.25)");
      g.setLineDash([]);
      stroke(P.modelOut, "rgba(13,13,14,0.3)", "rgba(13,13,14,0)");
      return c;
    }

    function pickKind(): Kind {
      const r = Math.random();
      if (r < 0.34) return "exact";
      if (r < 0.62) return "semantic";
      if (r < 0.74) return "refused";
      return "miss";
    }

    function spawn(progress = 0) {
      const input = P.inputs[(Math.random() * P.inputs.length) | 0];
      const p: Particle = {
        route: [input],
        segIdx: 0,
        dist: input.total * progress,
        speed: rand(110, 170) * (L.narrow ? 0.75 : 1),
        kind: pickKind(),
        layer: Math.random() < 0.25 ? 0 : 1,
        phase: "in",
        flashed: false,
      };
      particles.push(p);
      return p;
    }

    function routeAfterCache(p: Particle) {
      const lane = (Math.random() * 3) | 0;
      if (p.kind === "exact") return [P.toGate[lane], P.exits[lane]];
      if (p.kind === "semantic") return [P.toGate[lane], P.exits[lane]];
      if (p.kind === "refused") return [P.toGate[lane], P.gateToModel, P.modelOut];
      return [P.cacheToModel, P.modelOut];
    }

    function step(dt: number) {
      const max = L.narrow ? 22 : 46;
      spawnAcc += dt * (L.narrow ? 2.2 : 4.2);
      while (spawnAcc > 1 && particles.length < max) {
        spawn();
        spawnAcc -= 1;
      }
      if (spawnAcc > 1) spawnAcc = 1;

      for (const p of particles) {
        const boost = p.phase === "out" && (p.kind === "exact" || p.kind === "semantic") ? 1.9 : 1;
        p.dist += p.speed * boost * dt * (p.layer === 0 ? 0.7 : 1);
        let seg = p.route[p.segIdx];
        while (p.dist >= seg.total) {
          p.dist -= seg.total;
          if (p.phase === "in" && p.segIdx === 0) {
            // Arrived at the cache.
            const idx = (Math.random() * cells.length) | 0;
            cells[idx] = 1;
            if (p.kind === "exact") cacheRing = 1;
            p.phase = "out";
            p.route = [p.route[0], ...routeAfterCache(p)];
          } else if (seg === P.toGate[0] || seg === P.toGate[1] || seg === P.toGate[2]) {
            if (p.kind === "refused") gateFlash = 1;
          } else if (seg === P.cacheToModel || seg === P.gateToModel) {
            modelPulse = 1;
            // The model's answer is stored: a fresh slot lights up.
            cells[(Math.random() * cells.length) | 0] = 0.8;
          }
          p.segIdx++;
          if (p.segIdx >= p.route.length) {
            p.segIdx = -1;
            break;
          }
          seg = p.route[p.segIdx];
        }
      }
      particles = particles.filter((p) => p.segIdx !== -1);

      for (let i = 0; i < cells.length; i++) cells[i] = Math.max(cells[i] > 0.2 ? 0.2 : cells[i], cells[i] - dt * 0.9);
      // Old entries are evicted now and then, so the grid never fills up.
      if (Math.random() < dt * 1.4) cells[(Math.random() * cells.length) | 0] = 0;
      gateFlash = Math.max(0, gateFlash - dt * 1.8);
      modelPulse = Math.max(0, modelPulse - dt * 1.6);
      cacheRing = Math.max(0, cacheRing - dt * 2.4);
    }

    function colorOf(p: Particle): keyof typeof sprites {
      if (p.phase === "in") return "miss";
      const seg = p.route[p.segIdx];
      if (p.kind === "refused") return seg === P.gateToModel || seg === P.modelOut ? "refused" : "semantic";
      if (p.kind === "miss") return "miss";
      return p.kind;
    }

    function draw() {
      const g = ctx!;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, canvas!.width, canvas!.height);
      if (bg) g.drawImage(bg, 0, 0);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const { cache: C, gate: G, model: M } = L;

      // Particles, far layer first.
      for (const layer of [0, 1] as const) {
        for (const p of particles) {
          if (p.layer !== layer || p.segIdx < 0) continue;
          const seg = p.route[p.segIdx];
          const pt = at(seg, p.dist);
          const spr = sprites[colorOf(p)];
          const size = layer === 0 ? 24 : 17;
          g.globalAlpha = layer === 0 ? 0.35 : p.phase === "in" ? 0.75 : 1;
          // Comet trail: a short stroke behind the head along the same path.
          const tail = at(seg, p.dist - (layer === 0 ? 22 : 34));
          const rgb = TRAIL[colorOf(p)];
          const grad = g.createLinearGradient(tail.x, tail.y, pt.x, pt.y);
          grad.addColorStop(0, `rgba(${rgb},0)`);
          grad.addColorStop(1, `rgba(${rgb},${layer === 0 ? 0.25 : 0.6})`);
          g.strokeStyle = grad;
          g.lineWidth = layer === 0 ? 1 : 1.6;
          g.lineCap = "round";
          g.beginPath();
          g.moveTo(tail.x, tail.y);
          for (let k = 1; k <= 4; k++) {
            const q = at(seg, p.dist - (layer === 0 ? 22 : 34) * (1 - k / 4));
            g.lineTo(q.x, q.y);
          }
          g.stroke();
          g.drawImage(spr, pt.x - size / 2, pt.y - size / 2, size, size);
        }
      }
      g.globalAlpha = 1;

      // Cache: a glass panel with a grid of pixel slots.
      const span = L.grid * (L.cell + L.gap) - L.gap;
      const pad = L.narrow ? 9 : 12;
      const x0 = C.x - span / 2;
      const y0 = C.y - span / 2;
      g.save();
      g.shadowColor = "rgba(60,30,10,0.18)";
      g.shadowBlur = 24;
      g.shadowOffsetY = 8;
      g.fillStyle = "rgba(255,255,255,0.9)";
      roundRect(g, x0 - pad, y0 - pad, span + pad * 2, span + pad * 2, 12);
      g.fill();
      g.restore();
      g.strokeStyle = "rgba(13,13,14,0.10)";
      g.lineWidth = 1;
      roundRect(g, x0 - pad + 0.5, y0 - pad + 0.5, span + pad * 2 - 1, span + pad * 2 - 1, 12);
      g.stroke();
      for (let r = 0; r < L.grid; r++) {
        for (let c = 0; c < L.grid; c++) {
          const v = cells[r * L.grid + c];
          const x = x0 + c * (L.cell + L.gap);
          const y = y0 + r * (L.cell + L.gap);
          g.fillStyle = v > 0.02 ? `rgba(240,96,26,${(0.12 + v * 0.88).toFixed(3)})` : "rgba(13,13,14,0.07)";
          g.fillRect(x, y, L.cell, L.cell);
        }
      }
      if (cacheRing > 0) {
        g.strokeStyle = `rgba(240,96,26,${(cacheRing * 0.6).toFixed(3)})`;
        g.lineWidth = 1.5;
        const grow = (1 - cacheRing) * 14;
        roundRect(g, x0 - pad - grow, y0 - pad - grow, span + (pad + grow) * 2, span + (pad + grow) * 2, 12 + grow);
        g.stroke();
      }

      // Guardrail gate: three ticks, red when it refuses.
      const gh = L.narrow ? 26 : 34;
      for (let i = -1; i <= 1; i++) {
        const fx = G.x + i * 4;
        g.fillStyle = gateFlash > 0 ? `rgba(212,52,44,${(0.35 + gateFlash * 0.65).toFixed(3)})` : "rgba(13,13,14,0.55)";
        g.fillRect(fx - 0.75, G.y - gh / 2, 1.5, gh);
      }
      if (gateFlash > 0) {
        g.fillStyle = `rgba(212,52,44,${(gateFlash * 0.14).toFixed(3)})`;
        g.beginPath();
        g.arc(G.x, G.y, 16 + (1 - gateFlash) * 10, 0, Math.PI * 2);
        g.fill();
      }

      // Model: a dark tile that pulses when called.
      const mw = L.narrow ? 58 : 72;
      const mh = L.narrow ? 30 : 36;
      if (modelPulse > 0) {
        g.fillStyle = `rgba(13,13,14,${(modelPulse * 0.08).toFixed(3)})`;
        roundRect(g, M.x - mw / 2 - 8 * modelPulse, M.y - mh / 2 - 8 * modelPulse, mw + 16 * modelPulse, mh + 16 * modelPulse, 12);
        g.fill();
      }
      g.fillStyle = "#151517";
      roundRect(g, M.x - mw / 2, M.y - mh / 2, mw, mh, 9);
      g.fill();
      g.fillStyle = "rgba(255,255,255,0.9)";
      for (let i = 0; i < 3; i++) g.fillRect(M.x - 9 + i * 7, M.y - 2, 4, 4);
    }

    function seedStatic() {
      particles = [];
      for (let i = 0; i < (L.narrow ? 10 : 22); i++) {
        const p = spawn(Math.random());
        if (Math.random() < 0.5) {
          p.phase = "out";
          p.route = [p.route[0], ...routeAfterCache(p)];
          p.segIdx = 1 + ((Math.random() * (p.route.length - 1)) | 0);
          p.dist = Math.random() * p.route[p.segIdx].total;
        }
      }
      cells = cells.map(() => (Math.random() < 0.4 ? rand(0.2, 0.9) : 0));
      draw();
    }

    function frame(now: number) {
      raf = 0;
      if (!visible || !pageVisible) return;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      step(dt);
      draw();
      raf = requestAnimationFrame(frame);
    }

    function start() {
      if (reduced || raf || !visible || !pageVisible) return;
      last = 0;
      raf = requestAnimationFrame(frame);
    }

    resize();

    const ro = new ResizeObserver(() => resize());
    ro.observe(wrap);
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) start();
    });
    io.observe(wrap);
    const onVis = () => {
      pageVisible = !document.hidden;
      if (pageVisible) start();
    };
    document.addEventListener("visibilitychange", onVis);
    start();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [reduced]);

  return (
    <div ref={wrapRef} className="hero-flow" aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  );
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
