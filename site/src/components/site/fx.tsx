"use client";

import * as React from "react";
import { useInView, useReducedMotion } from "./hooks";

/** A run of headline text; `em` renders as the italic accent. */
export type Seg = { t: string; em?: boolean };

/**
 * Headline whose words rise out of a mask one after another when it scrolls
 * into view. Screen readers get the plain sentence.
 */
export function SplitReveal({
  segs,
  as: Tag = "h2",
  className,
  id,
  delay = 0,
  immediate = false,
}: {
  segs: Seg[];
  as?: "h1" | "h2" | "h3" | "p";
  className?: string;
  id?: string;
  delay?: number;
  immediate?: boolean;
}) {
  const ref = React.useRef<HTMLHeadingElement>(null);
  const seen = useInView(ref, "0px 0px -12% 0px", true);
  const shown = immediate || seen;
  let n = 0;
  const label = segs.map((s) => s.t).join("");
  return (
    <Tag ref={ref} id={id} className={`split ${className ?? ""}`} data-on={shown ? "" : undefined} aria-label={label}>
      {segs.map((s, si) => {
        const words = s.t.split(/(\s+)/);
        const inner = words.map((w, wi) => {
          if (!w.trim()) return <React.Fragment key={wi}>{w}</React.Fragment>;
          const i = n++;
          return (
            <span className="split-w" key={wi} aria-hidden="true">
              <span style={{ "--wi": i, "--wd": `${delay}ms` } as React.CSSProperties}>{w}</span>
            </span>
          );
        });
        return s.em ? <em key={si}>{inner}</em> : <React.Fragment key={si}>{inner}</React.Fragment>;
      })}
    </Tag>
  );
}

const GLYPHS = "abcdefghijklmnopqrstuvwxyz0123456789#%&*+=<>/";

/** Text that resolves out of random glyphs, left to right. */
export function Scramble({ text, start = true, duration = 900, className }: { text: string; start?: boolean; duration?: number; className?: string }) {
  const reduced = useReducedMotion();
  const [out, setOut] = React.useState(text);
  React.useEffect(() => {
    if (!start || reduced) {
      setOut(text);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / duration);
      const fixed = Math.floor(p * text.length);
      let s = "";
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        s += i < fixed || ch === " " ? ch : GLYPHS[(Math.random() * GLYPHS.length) | 0];
      }
      setOut(s);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [text, start, duration, reduced]);
  return (
    <span className={className} aria-label={text}>
      <span aria-hidden="true">{out}</span>
    </span>
  );
}

/** Section eyebrow whose label decodes out of glyphs when it scrolls into view. */
export function Eyebrow({ children }: { children: string }) {
  const ref = React.useRef<HTMLSpanElement>(null);
  const seen = useInView(ref, "0px 0px -10% 0px", true);
  return (
    <span className="eyebrow" ref={ref}>
      <Scramble text={children} start={seen} duration={700} />
    </span>
  );
}

/** Rolls a measured number up from zero once it is on screen. */
export function CountUp({ value, decimals = 0, grouping = true }: { value: number; decimals?: number; grouping?: boolean }) {
  const ref = React.useRef<HTMLSpanElement>(null);
  const seen = useInView(ref, "0px 0px -10% 0px", true);
  const reduced = useReducedMotion();
  const fmt = React.useCallback(
    (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: grouping }),
    [decimals, grouping]
  );
  const [shown, setShown] = React.useState(fmt(value));
  React.useEffect(() => {
    if (!seen || reduced) {
      setShown(fmt(value));
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const dur = 1400;
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / dur);
      const e = 1 - Math.pow(1 - p, 4);
      setShown(fmt(value * e));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [seen, reduced, value, fmt]);
  return (
    <span ref={ref} aria-label={fmt(value)}>
      <span aria-hidden="true">{shown}</span>
    </span>
  );
}

/** An endless band of items. Pauses on hover; static under reduced motion. */
export function Marquee({ items, reverse = false }: { items: string[]; reverse?: boolean }) {
  return (
    <div className="marquee" data-reverse={reverse ? "" : undefined}>
      <div className="marquee-track">
        {[0, 1].map((k) => (
          <ul key={k} aria-hidden={k === 1 ? true : undefined}>
            {items.map((it) => (
              <li key={it}>
                <i aria-hidden="true" />
                {it}
              </li>
            ))}
          </ul>
        ))}
      </div>
    </div>
  );
}

/**
 * Page-wide pointer effects: cards with [data-spot] get a light that follows
 * the cursor, and [data-magnetic] buttons lean toward it.
 */
export function usePointerFx() {
  React.useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (!window.matchMedia("(hover: hover)").matches) return;
    let raf = 0;
    let ev: PointerEvent | null = null;
    const apply = () => {
      raf = 0;
      if (!ev) return;
      const { clientX: x, clientY: y } = ev;
      document.querySelectorAll<HTMLElement>("[data-spot]").forEach((el) => {
        const r = el.getBoundingClientRect();
        if (y < r.top - 200 || y > r.bottom + 200) return;
        el.style.setProperty("--mx", `${x - r.left}px`);
        el.style.setProperty("--my", `${y - r.top}px`);
      });
      document.querySelectorAll<HTMLElement>("[data-magnetic]").forEach((el) => {
        const r = el.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const dx = x - cx;
        const dy = y - cy;
        const d = Math.hypot(dx, dy);
        const reach = Math.max(r.width, 120);
        if (d < reach) {
          const k = (1 - d / reach) * 0.35;
          el.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
        } else if (el.style.transform) {
          el.style.transform = "";
        }
      });
    };
    const onMove = (e: PointerEvent) => {
      ev = e;
      if (!raf) raf = requestAnimationFrame(apply);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      cancelAnimationFrame(raf);
    };
  }, []);
}
