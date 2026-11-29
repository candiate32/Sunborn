"use client";

import * as React from "react";

/**
 * Hero scene: a 3D voxel cache. Prompts stream in from the left and land in a
 * slot. Hits leave at once (orange), a semantic candidate can be stopped at
 * the guardrail ring (red sparks) and rerouted to the model, and misses go to
 * the model, come back and write a new slot. The floor ripples on each hit.
 * It illustrates the flow; nothing on it is drawn from measurements.
 */

type V3 = { x: number; y: number; z: number };
type Kind = "exact" | "semantic" | "refused" | "miss";

interface Voxel {
  p: V3;
  stored: number;
  energy: number;
  tone: "hit" | "write";
}

interface Flight {
  a: V3;
  c: V3;
  b: V3;
  t: number;
  speed: number;
  kind: Kind;
  leg: "in" | "out" | "toModel" | "fromModel" | "exit";
  voxel: number;
  color: "ink" | "accent" | "coral" | "refuse";
}

interface Spark {
  p: V3;
  v: V3;
  life: number;
  color: "refuse" | "accent";
}

interface Ripple {
  r: number;
  life: number;
  color: "accent" | "refuse";
}

const RGB = {
  ink: "42,42,46",
  accent: "240,96,26",
  coral: "255,138,101",
  refuse: "212,52,44",
};

const N = 6;

function rnd(a: number, b: number) {
  return a + Math.random() * (b - a);
}

function bez(a: V3, c: V3, b: V3, t: number): V3 {
  const u = 1 - t;
  return {
    x: u * u * a.x + 2 * u * t * c.x + t * t * b.x,
    y: u * u * a.y + 2 * u * t * c.y + t * t * b.y,
    z: u * u * a.z + 2 * u * t * c.z + t * t * b.z,
  };
}

function easeInOut(t: number) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function glowSprite(rgb: string, size: number) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const r = size / 2;
  const grad = g.createRadialGradient(r, r, 0, r, r, r);
  grad.addColorStop(0, `rgba(${rgb},1)`);
  grad.addColorStop(0.18, `rgba(${rgb},0.85)`);
  grad.addColorStop(0.32, `rgba(${rgb},0.25)`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}

export interface CoreAnchors {
  cache: { x: number; y: number };
  ring: { x: number; y: number };
  model: { x: number; y: number };
}

export function HeroCore({ reduced, onAnchors }: { reduced: boolean; onAnchors?: (a: CoreAnchors) => void }) {
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const anchorsRef = React.useRef(onAnchors);
  anchorsRef.current = onAnchors;

  React.useEffect(() => {
    const wrap = wrapRef.current!;
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const sprites = {
      ink: glowSprite(RGB.ink, 32),
      accent: glowSprite(RGB.accent, 48),
      coral: glowSprite(RGB.coral, 48),
      refuse: glowSprite(RGB.refuse, 48),
    };

    let W = 0;
    let H = 0;
    let dpr = 1;
    let narrow = false;
    let scale = 1;
    let center = { x: 0, y: 0 };
    let raf = 0;
    let last = 0;
    let time = 0;
    let visible = true;
    let pageVisible = !document.hidden;

    // Camera, eased toward the pointer.
    let yaw = -0.5;
    let pitch = -0.38;
    let targetYaw = -0.5;
    let targetPitch = -0.38;
    let spin = 0;

    const S = 30;
    const voxels: Voxel[] = [];
    for (let i = 0; i < N; i++)
      for (let j = 0; j < N; j++)
        for (let k = 0; k < N; k++)
          voxels.push({
            p: { x: (i - (N - 1) / 2) * S, y: (j - (N - 1) / 2) * S, z: (k - (N - 1) / 2) * S },
            stored: Math.random() < 0.3 ? rnd(0.25, 0.55) : 0,
            energy: 0,
            tone: "hit",
          });

    const RING_R = 190;
    const MODEL: V3 = { x: 330, y: -250, z: 40 };
    let flights: Flight[] = [];
    let spawned: Flight[] = [];
    let sparks: Spark[] = [];
    let ripples: Ripple[] = [];
    let ringFlash = 0;
    let ringTone: "accent" | "refuse" = "accent";
    let modelPulse = 0;
    let spawnAcc = 0;

    function rotSpin(p: V3): V3 {
      const c = Math.cos(spin);
      const s = Math.sin(spin);
      return { x: p.x * c - p.z * s, y: p.y, z: p.x * s + p.z * c };
    }

    function project(p: V3) {
      // yaw around Y, then pitch around X
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      const x1 = p.x * cy - p.z * sy;
      const z1 = p.x * sy + p.z * cy;
      const cp = Math.cos(pitch);
      const sp = Math.sin(pitch);
      const y2 = p.y * cp - z1 * sp;
      const z2 = p.y * sp + z1 * cp;
      const D = 1100;
      const f = (D / (D + z2)) * scale;
      return { x: center.x + x1 * f, y: center.y + y2 * f, s: f, z: z2 };
    }

    function voxelWorld(i: number) {
      return rotSpin(voxels[i].p);
    }

    function resize() {
      const r = wrap.getBoundingClientRect();
      const w = Math.max(1, Math.round(r.width));
      const h = Math.max(1, Math.round(r.height));
      if (w === W && h === H) return;
      W = w;
      H = h;
      narrow = W < 760;
      dpr = Math.min(window.devicePixelRatio || 1, narrow ? 1.5 : 2);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      canvas.style.width = W + "px";
      canvas.style.height = H + "px";
      scale = narrow ? Math.min(0.78, W / 520) : Math.min(1.15, Math.max(0.75, W / 1350));
      center = narrow ? { x: W * 0.5, y: H * 0.55 } : { x: W * 0.69, y: H * 0.54 };
      if (reduced) drawStatic();
    }

    function spawnIn() {
      const target = (Math.random() * voxels.length) | 0;
      const a: V3 = { x: rnd(-1150, -850), y: rnd(-380, 380), z: rnd(-500, 500) };
      const b = voxelWorld(target);
      const c: V3 = { x: rnd(-520, -260), y: a.y * 0.3 + rnd(-160, 160), z: rnd(-420, 420) };
      const r = Math.random();
      const kind: Kind = r < 0.33 ? "exact" : r < 0.6 ? "semantic" : r < 0.74 ? "refused" : "miss";
      flights.push({ a, b, c, t: 0, speed: rnd(0.32, 0.5), kind, leg: "in", voxel: target, color: "ink" });
    }

    function exitPoint(): V3 {
      return { x: rnd(950, 1200), y: rnd(-220, 260), z: rnd(-400, 300) };
    }

    function ringPoint(from: V3): V3 {
      const ang = Math.atan2(from.z, from.x) + rnd(-0.4, 0.4);
      return { x: Math.cos(ang) * RING_R, y: 0, z: Math.sin(ang) * RING_R };
    }

    function burst(p: V3, color: "refuse" | "accent", n: number) {
      for (let i = 0; i < n; i++) {
        sparks.push({
          p: { ...p },
          v: { x: rnd(-140, 140), y: rnd(-160, 60), z: rnd(-140, 140) },
          life: 1,
          color,
        });
      }
    }

    function land(f: Flight) {
      const v = voxels[f.voxel];
      const here = f.b;
      switch (f.leg) {
        case "in": {
          if (f.kind === "exact" || f.kind === "semantic") {
            v.energy = 1;
            v.tone = "hit";
            v.stored = Math.max(v.stored, 0.35);
            ripples.push({ r: 0, life: 1, color: "accent" });
            const out = exitPoint();
            const viaRing = f.kind === "semantic";
            spawned.push({
              a: here,
              c: viaRing ? { x: 220, y: rnd(-60, 60), z: rnd(-120, 120) } : { x: 300, y: here.y, z: here.z },
              b: out,
              t: 0,
              speed: f.kind === "exact" ? 1.1 : 0.8,
              kind: f.kind,
              leg: "exit",
              voxel: f.voxel,
              color: f.kind === "exact" ? "accent" : "coral",
            });
            if (viaRing) {
              ringFlash = Math.max(ringFlash, 0.5);
              ringTone = "accent";
            }
          } else if (f.kind === "refused") {
            v.energy = 0.6;
            v.tone = "hit";
            const rp = ringPoint(here);
            spawned.push({ a: here, c: { x: (here.x + rp.x) / 2 + 30, y: here.y - 40, z: (here.z + rp.z) / 2 }, b: rp, t: 0, speed: 1.2, kind: "refused", leg: "out", voxel: f.voxel, color: "coral" });
          } else {
            spawned.push({ a: here, c: { x: here.x + 80, y: -260, z: here.z }, b: MODEL, t: 0, speed: 0.7, kind: "miss", leg: "toModel", voxel: f.voxel, color: "ink" });
          }
          break;
        }
        case "out": {
          // Stopped at the guardrail ring.
          burst(here, "refuse", 10);
          ringFlash = 1;
          ringTone = "refuse";
          ripples.push({ r: 0, life: 1, color: "refuse" });
          spawned.push({ a: here, c: { x: here.x + 120, y: -300, z: here.z }, b: MODEL, t: 0, speed: 0.8, kind: "refused", leg: "toModel", voxel: f.voxel, color: "refuse" });
          break;
        }
        case "toModel": {
          modelPulse = 1;
          // The answer comes back and is written into a slot.
          const slot = (Math.random() * voxels.length) | 0;
          spawned.push({ a: MODEL, c: { x: 160, y: -300, z: 60 }, b: voxelWorld(slot), t: 0, speed: 0.75, kind: f.kind, leg: "fromModel", voxel: slot, color: "ink" });
          spawned.push({ a: MODEL, c: { x: 700, y: -320, z: 0 }, b: { x: 1200, y: rnd(-260, -80), z: rnd(-200, 200) }, t: 0, speed: 0.7, kind: f.kind, leg: "exit", voxel: slot, color: "ink" });
          break;
        }
        case "fromModel": {
          const w = voxels[f.voxel];
          w.energy = 0.9;
          w.tone = "write";
          w.stored = Math.max(w.stored, 0.45);
          break;
        }
        default:
          break;
      }
    }

    function step(dt: number) {
      time += dt;
      spin += dt * 0.16;
      yaw += (targetYaw - yaw) * Math.min(1, dt * 3);
      pitch += (targetPitch - pitch) * Math.min(1, dt * 3);

      const rate = narrow ? 2.4 : 4.6;
      const max = narrow ? 40 : 90;
      spawnAcc += dt * rate;
      while (spawnAcc >= 1) {
        spawnAcc -= 1;
        if (flights.length < max) spawnIn();
      }

      const next: Flight[] = [];
      spawned = [];
      for (const f of flights) {
        f.t += dt * f.speed;
        if (f.t >= 1) {
          f.t = 1;
          land(f);
        } else next.push(f);
      }
      // land() queues each landing's follow-up flight.
      flights = next.concat(spawned);

      for (const s of sparks) {
        s.p.x += s.v.x * dt;
        s.p.y += s.v.y * dt;
        s.p.z += s.v.z * dt;
        s.v.y += 240 * dt;
        s.life -= dt * 1.4;
      }
      sparks = sparks.filter((s) => s.life > 0);
      for (const r of ripples) {
        r.r += dt * 380;
        r.life -= dt * 0.75;
      }
      ripples = ripples.filter((r) => r.life > 0);
      for (const v of voxels) {
        v.energy = Math.max(0, v.energy - dt * 0.9);
      }
      if (Math.random() < dt * 1.2) voxels[(Math.random() * voxels.length) | 0].stored = 0;
      ringFlash = Math.max(0, ringFlash - dt * 1.6);
      modelPulse = Math.max(0, modelPulse - dt * 1.5);
    }

    function draw() {
      const g = ctx!;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);

      const cc = project({ x: 0, y: 0, z: 0 });

      // Warm light behind the core.
      const glow = g.createRadialGradient(cc.x, cc.y, 0, cc.x, cc.y, 520 * scale);
      glow.addColorStop(0, "rgba(255,138,101,0.26)");
      glow.addColorStop(0.4, "rgba(255,170,120,0.09)");
      glow.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = glow;
      g.fillRect(0, 0, W, H);

      // Floor grid with depth fade.
      const FY = 300;
      g.lineWidth = 1;
      for (let i = -12; i <= 12; i++) {
        const a = project({ x: i * 70, y: FY, z: -700 });
        const b = project({ x: i * 70, y: FY, z: 700 });
        const grad = g.createLinearGradient(a.x, a.y, b.x, b.y);
        grad.addColorStop(0, "rgba(13,13,14,0)");
        grad.addColorStop(0.5, "rgba(13,13,14,0.07)");
        grad.addColorStop(1, "rgba(13,13,14,0)");
        g.strokeStyle = grad;
        g.beginPath();
        g.moveTo(a.x, a.y);
        g.lineTo(b.x, b.y);
        g.stroke();
      }
      for (let k = -10; k <= 10; k++) {
        const a = project({ x: -840, y: FY, z: k * 70 });
        const b = project({ x: 840, y: FY, z: k * 70 });
        const grad = g.createLinearGradient(a.x, a.y, b.x, b.y);
        grad.addColorStop(0, "rgba(13,13,14,0)");
        grad.addColorStop(0.5, `rgba(13,13,14,${(0.08 - Math.abs(k) * 0.006).toFixed(3)})`);
        grad.addColorStop(1, "rgba(13,13,14,0)");
        g.strokeStyle = grad;
        g.beginPath();
        g.moveTo(a.x, a.y);
        g.lineTo(b.x, b.y);
        g.stroke();
      }
      // Ripples on the floor.
      for (const r of ripples) {
        g.strokeStyle = `rgba(${RGB[r.color]},${(r.life * 0.5).toFixed(3)})`;
        g.lineWidth = 1.5;
        g.beginPath();
        for (let i = 0; i <= 48; i++) {
          const a = (i / 48) * Math.PI * 2;
          const p = project({ x: Math.cos(a) * r.r, y: FY, z: Math.sin(a) * r.r });
          if (i) g.lineTo(p.x, p.y);
          else g.moveTo(p.x, p.y);
        }
        g.stroke();
      }
      // Core shadow on the floor.
      const sh = project({ x: 0, y: FY, z: 0 });
      const shg = g.createRadialGradient(sh.x, sh.y, 0, sh.x, sh.y, 170 * sh.s);
      shg.addColorStop(0, "rgba(60,30,10,0.16)");
      shg.addColorStop(1, "rgba(60,30,10,0)");
      g.fillStyle = shg;
      g.beginPath();
      g.ellipse(sh.x, sh.y, 170 * sh.s, 46 * sh.s, 0, 0, Math.PI * 2);
      g.fill();

      // Guardrail ring, back half first.
      const ringPts: ReturnType<typeof project>[] = [];
      for (let i = 0; i <= 120; i++) {
        const a = (i / 120) * Math.PI * 2;
        ringPts.push(project({ x: Math.cos(a) * RING_R, y: 0, z: Math.sin(a) * RING_R }));
      }
      const ringColor = ringFlash > 0 ? RGB[ringTone] : "13,13,14";
      const drawRing = (front: boolean) => {
        g.lineWidth = 1.4;
        for (let i = 0; i < 120; i++) {
          const p = ringPts[i];
          const q = ringPts[i + 1];
          const isFront = p.z < 0;
          if (isFront !== front) continue;
          if (i % 3 === 2) continue; // dashes
          const base = front ? 0.32 : 0.12;
          g.strokeStyle = `rgba(${ringColor},${(base + ringFlash * 0.55).toFixed(3)})`;
          g.beginPath();
          g.moveTo(p.x, p.y);
          g.lineTo(q.x, q.y);
          g.stroke();
        }
      };
      drawRing(false);

      // Flights behind the core.
      const drawFlight = (f: Flight) => {
        const p = project(bez(f.a, f.c, f.b, f.leg === "in" ? easeInOut(f.t) : f.t));
        const tailT = Math.max(0, f.t - 0.07);
        const tp = project(bez(f.a, f.c, f.b, f.leg === "in" ? easeInOut(tailT) : tailT));
        const rgb = RGB[f.color];
        const gr = g.createLinearGradient(tp.x, tp.y, p.x, p.y);
        gr.addColorStop(0, `rgba(${rgb},0)`);
        gr.addColorStop(1, `rgba(${rgb},${f.color === "ink" ? 0.45 : 0.75})`);
        g.strokeStyle = gr;
        g.lineWidth = Math.max(0.8, 2.2 * p.s);
        g.lineCap = "round";
        g.beginPath();
        g.moveTo(tp.x, tp.y);
        g.lineTo(p.x, p.y);
        g.stroke();
        const size = (f.color === "ink" ? 16 : 26) * p.s;
        g.drawImage(sprites[f.color], p.x - size / 2, p.y - size / 2, size, size);
        return p.z;
      };
      const behind = flights.filter((f) => project(bez(f.a, f.c, f.b, f.t)).z > 0);
      const front = flights.filter((f) => project(bez(f.a, f.c, f.b, f.t)).z <= 0);
      behind.forEach(drawFlight);

      // Voxels, far to near.
      const vs = voxels.map((v, i) => ({ v, i, p: project(rotSpin(v.p)) })).sort((a, b) => b.p.z - a.p.z);
      for (const { v, p } of vs) {
        const size = S * 0.56 * p.s;
        const depth = Math.min(1, Math.max(0, (p.z + 160) / 320));
        const lit = Math.max(v.energy, v.stored);
        if (lit > 0.02) {
          const col = v.tone === "write" && v.energy > 0.05 ? "42,42,46" : "240,96,26";
          if (v.energy > 0.1) {
            const gs = size * (2.6 + v.energy * 2);
            g.globalAlpha = v.energy * 0.7;
            g.drawImage(v.tone === "write" ? sprites.ink : sprites.accent, p.x - gs / 2, p.y - gs / 2, gs, gs);
            g.globalAlpha = 1;
          }
          g.fillStyle = `rgba(${col},${(0.2 + lit * 0.8 - depth * 0.15).toFixed(3)})`;
          g.fillRect(p.x - size / 2, p.y - size / 2, size, size);
        } else {
          g.strokeStyle = `rgba(13,13,14,${(0.14 - depth * 0.08).toFixed(3)})`;
          g.lineWidth = 1;
          g.strokeRect(p.x - size / 2 + 0.5, p.y - size / 2 + 0.5, size - 1, size - 1);
        }
      }

      front.forEach(drawFlight);
      drawRing(true);

      // Sparks.
      for (const s of sparks) {
        const p = project(s.p);
        const sz = 14 * p.s * s.life;
        g.globalAlpha = Math.max(0, s.life);
        g.drawImage(sprites[s.color], p.x - sz / 2, p.y - sz / 2, sz, sz);
      }
      g.globalAlpha = 1;

      // Model: a dark tile that pulses when called.
      const m = project(MODEL);
      const mw = 78 * m.s;
      const mh = 40 * m.s;
      if (modelPulse > 0) {
        g.fillStyle = `rgba(13,13,14,${(modelPulse * 0.1).toFixed(3)})`;
        const gpad = 12 * modelPulse * m.s;
        roundRect(g, m.x - mw / 2 - gpad, m.y - mh / 2 - gpad, mw + gpad * 2, mh + gpad * 2, 12 * m.s);
        g.fill();
      }
      g.save();
      g.shadowColor = "rgba(0,0,0,0.25)";
      g.shadowBlur = 18;
      g.shadowOffsetY = 8;
      g.fillStyle = "#121214";
      roundRect(g, m.x - mw / 2, m.y - mh / 2, mw, mh, 10 * m.s);
      g.fill();
      g.restore();
      for (let i = 0; i < 3; i++) {
        const on = modelPulse > 0 ? (Math.floor(time * 10) + i) % 3 === 0 : i === 1;
        g.fillStyle = on ? "rgba(255,138,101,1)" : "rgba(255,255,255,0.75)";
        const d = 5 * m.s;
        g.fillRect(m.x - 11 * m.s + i * 9 * m.s, m.y - d / 2, d, d);
      }

      const ringFront = project({ x: 0, y: 0, z: -RING_R });
      anchorsRef.current?.({
        cache: { x: cc.x, y: cc.y + (N * S * 0.5 + 34) * cc.s },
        ring: { x: ringFront.x, y: ringFront.y + 22 },
        model: { x: m.x, y: m.y + mh / 2 + 10 },
      });
    }

    function drawStatic() {
      flights = [];
      for (let i = 0; i < (narrow ? 14 : 34); i++) {
        spawnIn();
        const f = flights[flights.length - 1];
        f.t = Math.random() * 0.95;
      }
      voxels.forEach((v) => (v.energy = Math.random() < 0.08 ? rnd(0.4, 0.9) : 0));
      draw();
    }

    function frame(now: number) {
      raf = 0;
      if (!visible || !pageVisible) return;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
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
    if (!reduced) {
      for (let i = 0; i < 360; i++) step(1 / 30);
      draw();
    }

    const onPointer = (e: PointerEvent) => {
      if (reduced) return;
      const r = wrap.getBoundingClientRect();
      const nx = (e.clientX - r.left) / r.width - 0.5;
      const ny = (e.clientY - r.top) / r.height - 0.5;
      targetYaw = -0.5 + nx * 0.7;
      targetPitch = -0.38 + ny * 0.3;
    };
    window.addEventListener("pointermove", onPointer, { passive: true });
    const ro = new ResizeObserver(resize);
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
      window.removeEventListener("pointermove", onPointer);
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
