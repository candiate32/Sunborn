"use client";

import * as React from "react";
import { Icon } from "./icons";
import { useReducedMotion } from "./hooks";
import { SplitReveal } from "./fx";
import { SEMANTIC_THRESHOLD, diffTokens } from "@/lib/decision";
import { createSimulatedCache, normalize, similarity } from "@/lib/sim-cache.mjs";
import { simulatedAnswer } from "@/lib/scenarios";

/**
 * "One prompt, five stages": a pinned, scroll-driven walk through the cache
 * decision. Every value shown comes from running the playground's simulator
 * on this example: the normalized key, each similarity score, the guardrail
 * verdict and the answer.
 */

const CACHED = [
  "What is the capital of France?",
  "Convert a 5 km run into miles for my training log",
  "Which foods should I eat before a long run?",
  "Which stretches should I do before a long run?",
];
const INCOMING = "Convert a 10 km run into miles for my training log!!";

// Illustrative layout for the embedding view. Scores are real; positions are not.
const SPACE = [
  { x: 16, y: 24 },
  { x: 68, y: 64 },
  { x: 28, y: 70 },
  { x: 52, y: 12 },
];
const LANDING = { x: 84, y: 30 };

function useExample() {
  return React.useMemo(() => {
    const cache = createSimulatedCache({ answerFor: simulatedAnswer, rng: () => 0.5 });
    CACHED.forEach((p) => cache.query(p));
    const result = cache.query(INCOMING);
    const scores = CACHED.map((p) => similarity(p, INCOMING));
    return { result, scores, key: normalize(INCOMING), keys: CACHED.map(normalize) };
  }, []);
}

const STAGES = [
  { n: "01", name: "Normalize", text: "Formatting is folded away so trivial differences share one key." },
  { n: "02", name: "Exact lookup", text: "The key is checked against every stored key. Identical means instant." },
  { n: "03", name: "Semantic lookup", text: "No identical key, so the closest earlier prompt by meaning is found." },
  { n: "04", name: "Guardrails", text: "Close wording is only a candidate. Checks look for changes in meaning." },
  { n: "05", name: "Model", text: "Reuse refused, so the model answers, and that answer is stored." },
];

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));

export function Journey() {
  const reduced = useReducedMotion();
  const ex = useExample();
  const outer = React.useRef<HTMLDivElement>(null);
  const [p, setP] = React.useState(0);

  React.useEffect(() => {
    if (reduced) return;
    let raf = 0;
    const measure = () => {
      raf = 0;
      const el = outer.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const span = r.height - window.innerHeight;
      setP(clamp(-r.top / Math.max(1, span)));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      cancelAnimationFrame(raf);
    };
  }, [reduced]);

  const head = (
    <div className="section-head journey-head">
      <span className="eyebrow">How it works</span>
      <SplitReveal as="h2" className="h2" id="how-title" segs={[{ t: "One prompt. " }, { t: "Five stages.", em: true }, { t: " Every reuse earned." }]} />
      <p className="lead">
        Follow a single request through Sunborn. It looks almost exactly like something already in the cache, which is exactly
        why it is dangerous.
      </p>
    </div>
  );

  if (reduced) {
    return (
      <section className="section journey journey-static" id="how" aria-labelledby="how-title">
        <div className="wrap">
          {head}
          <ol className="journey-list">
            {STAGES.map((s, i) => (
              <li key={s.n} className="journey-panel">
                <StageHead s={s} />
                <StageView i={i} lp={1} ex={ex} />
              </li>
            ))}
          </ol>
          <Fine />
        </div>
      </section>
    );
  }

  const f = p * STAGES.length;
  const stage = Math.min(STAGES.length - 1, Math.floor(f));
  const lp = clamp(f - stage);

  return (
    <section className="journey" id="how" aria-labelledby="how-title">
      <div className="wrap journey-intro">{head}</div>
      <div className="journey-track" ref={outer} style={{ "--p": p } as React.CSSProperties}>
        <div className="journey-stick">
          <div className="wrap journey-grid">
            <ol className="journey-rail" aria-label="Stages">
              {STAGES.map((s, i) => (
                <li key={s.n} data-state={i < stage ? "done" : i === stage ? "now" : "next"}>
                  <span className="journey-n mono">{s.n}</span>
                  <div>
                    <b>{s.name}</b>
                    <p>{s.text}</p>
                  </div>
                  <span className="journey-fill" style={{ "--lp": i < stage ? 1 : i === stage ? lp : 0 } as React.CSSProperties} />
                </li>
              ))}
            </ol>
            <div className="journey-stage" data-spot="">
              <div className="journey-stage-bar">
                <span className="mono">
                  stage {STAGES[stage].n} / 05 · {STAGES[stage].name.toLowerCase()}
                </span>
                <span className="journey-dots" aria-hidden="true">
                  {STAGES.map((s, i) => (
                    <i key={s.n} data-on={i <= stage ? "" : undefined} />
                  ))}
                </span>
              </div>
              {STAGES.map((s, i) => (
                <div key={s.n} className="journey-pane" data-active={i === stage ? "" : undefined} data-past={i < stage ? "" : undefined} aria-hidden={i !== stage}>
                  <StageView i={i} lp={i < stage ? 1 : i === stage ? lp : 0} ex={ex} />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="wrap">
        <Fine />
      </div>
    </section>
  );
}

function Fine() {
  return (
    <p className="fineprint">
      Every value above is computed live by the playground&apos;s simulator on this example. The embedding map&apos;s positions are
      illustrative; its scores are not. The gateway scores real embeddings in Qdrant against a calibrated bound.
    </p>
  );
}

function StageHead({ s }: { s: (typeof STAGES)[number] }) {
  return (
    <div className="journey-panel-head">
      <span className="journey-n mono">{s.n}</span>
      <b>{s.name}</b>
      <p>{s.text}</p>
    </div>
  );
}

type Ex = ReturnType<typeof useExample>;

function StageView({ i, lp, ex }: { i: number; lp: number; ex: Ex }) {
  if (i === 0) return <Normalize lp={lp} ex={ex} />;
  if (i === 1) return <Exact lp={lp} ex={ex} />;
  if (i === 2) return <Semantic lp={lp} ex={ex} />;
  if (i === 3) return <Guard lp={lp} ex={ex} />;
  return <Model lp={lp} ex={ex} />;
}

/* 01: characters fold to lowercase and punctuation falls away. */
function Normalize({ lp, ex }: { lp: number; ex: Ex }) {
  const chars = [...INCOMING];
  const len = chars.length;
  return (
    <div className="jv jv-norm">
      <span className="jv-label">Incoming request</span>
      <p className="jv-chars" aria-label={INCOMING}>
        {chars.map((c, k) => {
          const at = (k / len) * 0.65;
          const on = lp > at;
          const drop = !/[a-z0-9.\s]/i.test(c);
          const lower = c.toLowerCase();
          const changes = lower !== c;
          return (
            <span
              key={k}
              aria-hidden="true"
              data-drop={drop && on ? "" : undefined}
              data-flip={changes && on ? "" : undefined}
              data-mark={(drop || changes) && !on ? "" : undefined}
            >
              {changes && on ? lower : c}
            </span>
          );
        })}
      </p>
      <div className="jv-arrow" data-on={lp > 0.7 ? "" : undefined} aria-hidden="true">
        <Icon name="arrow-down" size={18} />
      </div>
      <div className="jv-key" data-on={lp > 0.75 ? "" : undefined}>
        <span className="jv-label">Cache key</span>
        <code>{ex.key}</code>
      </div>
    </div>
  );
}

/* 02: a scanner walks the stored keys; none is identical. */
function Exact({ lp, ex }: { lp: number; ex: Ex }) {
  const slots = 12;
  const scan = Math.floor(lp * (ex.keys.length + 1.2));
  return (
    <div className="jv jv-exact">
      <div className="jv-probe">
        <span className="jv-label">Looking up</span>
        <code>{ex.key}</code>
      </div>
      <div className="jv-slots">
        {Array.from({ length: slots }, (_, k) => {
          const key = ex.keys[k];
          const state = !key ? "empty" : k < scan ? "checked" : k === scan ? "scan" : "idle";
          return (
            <div key={k} className="jv-slot" data-state={state}>
              {key ? (
                <>
                  <code>{key}</code>
                  <span className="jv-ne mono">{k < scan ? "≠" : ""}</span>
                </>
              ) : (
                <span className="mono">empty</span>
              )}
            </div>
          );
        })}
      </div>
      <div className="jv-stamp" data-on={lp > 0.85 ? "" : undefined} data-tone="miss">
        No identical key · <span className="mono">exact miss</span>
      </div>
    </div>
  );
}

/* 03: the incoming prompt lands in meaning-space next to its nearest neighbour. */
function Semantic({ lp, ex }: { lp: number; ex: Ex }) {
  const best = ex.scores.indexOf(Math.max(...ex.scores));
  const fly = clamp(lp / 0.45);
  const x = 104 + (LANDING.x - 104) * (1 - Math.pow(1 - fly, 3));
  const y = 6 + (LANDING.y - 6) * (1 - Math.pow(1 - fly, 3));
  const lines = clamp((lp - 0.45) / 0.3);
  const pick = lp > 0.8;
  return (
    <div className="jv jv-sem">
      <div className="jv-space">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {SPACE.map((s, k) => (
            <line
              key={k}
              x1={x}
              y1={y}
              x2={x + (s.x - x) * lines}
              y2={y + (s.y - y) * lines}
              data-best={k === best && pick ? "" : undefined}
              style={{ opacity: lines === 0 ? 0 : k === best ? 1 : 0.6 }}
            />
          ))}
        </svg>
        {SPACE.map((s, k) => (
          <div key={k} className="jv-pt" data-best={k === best && pick ? "" : undefined} style={{ left: `${s.x}%`, top: `${s.y}%` }}>
            <i />
            <span>{CACHED[k]}</span>
            <em className="mono" style={{ opacity: lines }}>
              {ex.scores[k].toFixed(2)}
            </em>
          </div>
        ))}
        <div className="jv-pt jv-in" style={{ left: `${x}%`, top: `${y}%` }}>
          <i />
          <span>{INCOMING}</span>
        </div>
      </div>
      <div className="jv-stamp" data-on={pick ? "" : undefined} data-tone="hit">
        Candidate · similarity <span className="mono">{ex.scores[best].toFixed(2)}</span> ≥ <span className="mono">{SEMANTIC_THRESHOLD.toFixed(2)}</span>
      </div>
    </div>
  );
}

/* 04: a beam sweeps both prompts and catches the changed number. */
function Guard({ lp, ex }: { lp: number; ex: Ex }) {
  const cached = ex.result.matchedPrompt ?? CACHED[1];
  const d = diffTokens(INCOMING, cached);
  const beam = clamp(lp / 0.7);
  const verdict = lp > 0.75;
  const row = (label: string, tokens: { text: string; changed: boolean }[]) => {
    const words = tokens.filter((t) => t.text.trim());
    return (
      <div className="jv-row">
        <span className="jv-label">{label}</span>
        <p>
          {words.map((t, k) => {
            const pos = k / words.length;
            const hit = t.changed && beam > pos;
            return (
              <span key={k} data-hit={hit ? "" : undefined}>
                {t.text}
              </span>
            );
          })}
        </p>
      </div>
    );
  };
  return (
    <div className="jv jv-guard">
      <div className="jv-rows" style={{ "--beam": beam } as React.CSSProperties}>
        {row("Cached", d.b.tokens)}
        {row("Incoming", d.a.tokens)}
        <span className="jv-beam" aria-hidden="true" />
      </div>
      <div className="jv-verdict" data-on={verdict ? "" : undefined}>
        <span className="jv-x" aria-hidden="true">
          <Icon name="x" size={18} stroke={2.6} />
        </span>
        <div>
          <b>Reuse refused</b>
          <span>{ex.result.guardrail}</span>
        </div>
      </div>
      <p className="jv-note" data-on={verdict ? "" : undefined}>
        A similarity-only cache would have answered “5 km” here.
      </p>
    </div>
  );
}

/* 05: the model answers, and the answer is written into a free slot. */
function Model({ lp, ex }: { lp: number; ex: Ex }) {
  const answer = ex.result.answer;
  const typed = answer.slice(0, Math.round(clamp((lp - 0.15) / 0.45) * answer.length));
  const stored = lp > 0.7;
  return (
    <div className="jv jv-model">
      <div className="jv-modelrow">
        <div className="jv-tile" data-on={lp > 0.05 ? "" : undefined}>
          <span />
          <span />
          <span />
        </div>
        <div className="jv-answer">
          <span className="jv-label">Model answer</span>
          <p>
            {typed}
            {typed.length < answer.length ? <i className="jv-caret" /> : null}
          </p>
        </div>
      </div>
      <div className="jv-store">
        <span className="jv-label">Cache</span>
        <div className="jv-mini">
          {Array.from({ length: 12 }, (_, k) => (
            <i key={k} data-full={k < ex.keys.length ? "" : undefined} data-new={k === ex.keys.length && stored ? "" : undefined} />
          ))}
        </div>
        <span className="jv-storenote" data-on={stored ? "" : undefined}>
          Stored. Ask it again and it is an exact hit.
        </span>
      </div>
    </div>
  );
}
