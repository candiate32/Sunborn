"use client";

import * as React from "react";
import { Shell } from "./shell";
import { Icon } from "./icons";
import { HeroCore, type CoreAnchors } from "./hero-core";
import { CountUp, Eyebrow, Marquee, SplitReveal } from "./fx";
import { Journey } from "./journey";
import { PixelField } from "./pixel-field";
import { useInView, useReducedMotion } from "./hooks";
import { usePlayground } from "./use-playground";
import { Composer, TurnView } from "./conversation";
import { SEMANTIC_THRESHOLD, diffTokens } from "@/lib/decision";
import { guardrailViolation, normalize, similarity } from "@/lib/sim-cache.mjs";
import { SCENARIOS } from "@/lib/scenarios";
import { BASE_PATH, REPO_URL, blob } from "@/lib/site";

const PLAYGROUND = `${BASE_PATH}/playground/`;

export function Landing() {
  return (
    <Shell page="home">
      <Hero />
      <ReasonBand />
      <ProductPreview />
      <Journey />
      <TwoWays />
      <Guardrails />
      <Performance />
      <Architecture />
      <FinalCta />
    </Shell>
  );
}

/* ------------------------------------------------------------------ Hero */

function Hero() {
  const reduced = useReducedMotion();
  const [tags, setTags] = React.useState<CoreAnchors | null>(null);
  return (
    <section className="hero hero-xl" id="top" aria-labelledby="hero-title">
      <div className="hero-art">
        <HeroCore reduced={reduced} onAnchors={setTags} />
        {tags ? (
          <div className="hero-tags" aria-hidden="true">
            <span style={{ left: tags.cache.x, top: tags.cache.y }} data-at="cache">
              cache
            </span>
            <span style={{ left: tags.ring.x, top: tags.ring.y }} data-at="ring">
              guardrails
            </span>
            <span style={{ left: tags.model.x, top: tags.model.y }} data-at="model">
              model
            </span>
          </div>
        ) : null}
      </div>
      <div className="hero-fade" aria-hidden="true" />
      <div className="wrap hero-in">
        <div className="hero-copy">
          <a className="hero-badge" href={REPO_URL}>
            <span className="hero-badge-dot" aria-hidden="true" />
            Open-source semantic cache for LLM APIs
            <Icon name="chevron" size={13} />
          </a>
          <SplitReveal
            as="h1"
            className="display"
            id="hero-title"
            immediate
            delay={120}
            segs={[{ t: "Answer the same question " }, { t: "once.", em: true }]}
          />
          <p className="lead">
            Sunborn sits between your app and the model. It serves repeated and reworded prompts from cache, and refuses to
            reuse an answer when a small change in wording changes the meaning.
          </p>
          <div className="hero-ctas">
            <a className="btn btn-primary btn-lg" href={PLAYGROUND} data-magnetic="">
              Explore Playground
              <Icon name="arrow" size={16} />
            </a>
            <a className="btn btn-line btn-lg" href="#how" data-magnetic="">
              How it works
            </a>
          </div>
        </div>
        <ul className="hero-legend" aria-label="What the animation shows">
          <li data-k="hit">
            <i />
            Exact and semantic hits leave from the cache
          </li>
          <li data-k="refuse">
            <i />
            Guardrails stop unsafe reuse
          </li>
          <li data-k="miss">
            <i />
            Misses go to the model, then get cached
          </li>
        </ul>
      </div>
      <a className="hero-cue" href="#product" aria-label="Scroll to the playground preview">
        <span aria-hidden="true">scroll</span>
        <i aria-hidden="true" />
      </a>
    </section>
  );
}

/* ------------------------------------------------------------ Reason codes */

// Reason codes emitted by the decision engine in crates/sunborn-semantic/src/decision.rs.
const REASONS_A = [
  "SEMANTIC_SIMILARITY_MATCH",
  "STAGE4_VERIFICATION_CASCADE_PASSED",
  "STAGE2_STRUCTURAL_GUARDRAIL_VIOLATION",
  "BORDERLINE_SIMILARITY_REVALIDATE",
  "NO_SEMANTIC_CANDIDATE_FOUND",
  "STAGE4_BELOW_CALIBRATED_SIMILARITY_BOUND",
  "HIGH_RISK_REVALIDATE",
];
const REASONS_B = [
  "CONTEXT_DIGEST_MISMATCH",
  "STAGE3_CAUSAL_DEPENDENCY_STALE",
  "AMBIGUOUS_SEMANTIC_CANDIDATES",
  "STAGE2_CROSS_ENCODER_CONTRADICTION_DETECTED",
  "STAGE2_STREAMING_OOD_DRIFT_DETECTED",
  "STAGE2_HIGH_RISK_BUDGET_EXCEEDED",
  "CROSS_ENCODER_CONTRADICTION",
];

function ReasonBand() {
  return (
    <section className="marquee-band" aria-labelledby="reasons-title">
      <div className="wrap">
        <h2 className="eyebrow" id="reasons-title">
          Every decision has a reason
        </h2>
        <span>
          Reason codes from{" "}
          <a className="link" href={blob("crates/sunborn-semantic/src/decision.rs")}>
            decision.rs
          </a>
        </span>
      </div>
      <Marquee items={REASONS_A} />
      <Marquee items={REASONS_B} reverse />
    </section>
  );
}

/* --------------------------------------------------------- Product preview */

function ProductPreview() {
  const pg = usePlayground({ persistLive: false });
  const reduced = useReducedMotion();
  const frameRef = React.useRef<HTMLDivElement>(null);
  const inView = useInView(frameRef, "0px 0px -25% 0px", true);
  const [draft, setDraft] = React.useState("");
  const [touched, setTouched] = React.useState(false);
  const started = React.useRef(false);
  const threadRef = React.useRef<HTMLDivElement>(null);

  // Play the first three tour steps once, typing them into the real composer.
  React.useEffect(() => {
    if (!inView || started.current) return;
    started.current = true;
    const tour = SCENARIOS.slice(0, 3).map((s) => s.prompt);
    if (reduced) {
      tour.forEach((p) => pg.send(p, { instant: true }));
      return;
    }
    let cancelled = false;
    const sleep = (t: number) => new Promise((r) => setTimeout(r, t));
    (async () => {
      await sleep(500);
      for (const p of tour) {
        for (let i = 1; i <= p.length; i++) {
          if (cancelled) return;
          setDraft(p.slice(0, i));
          await sleep(26);
        }
        await sleep(260);
        if (cancelled) return;
        setDraft("");
        await pg.send(p);
        await sleep(2200);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inView, reduced]);

  // Keep the start of the newest request in view.
  React.useEffect(() => {
    const el = threadRef.current;
    const last = el?.querySelector<HTMLElement>(".turn:last-child");
    if (el && last) el.scrollTo({ top: last.offsetTop - 20, behavior: reduced ? "auto" : "smooth" });
  }, [pg.turns, reduced]);

  const autoplaying = started.current && !touched && pg.turns.length < 3;
  const recent = pg.turns.slice(-2);

  return (
    <section className="section product" id="product" aria-labelledby="product-title">
      <div className="wrap">
        <div className="section-head center" data-reveal>
          <Eyebrow>The playground</Eyebrow>
          <SplitReveal className="h2" id="product-title" segs={[{ t: "Watch the cache decide, " }, { t: "one prompt at a time.", em: true }]} />
          <p className="lead">
            This is the real playground running in your browser. Ask a question, ask it again, then reword it, and follow the
            path each request takes.
          </p>
        </div>

        <div className="window" ref={frameRef} data-reveal data-spot="">
          <div className="window-bar">
            <span className="window-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span className="window-title mono">sunborn / playground</span>
            <span className="pill" data-tone="sim">
              <i />
              Simulation
            </span>
          </div>
          <div className="window-body">
            <div className="window-thread" ref={threadRef} aria-live="polite">
              {recent.length === 0 ? (
                <div className="window-empty">
                  <span className="mono">cache: empty</span>
                  <p>The first request always goes to the model.</p>
                </div>
              ) : (
                recent.map((t) => (
                  <TurnView key={t.id} turn={t} latest={t.id === pg.turns[pg.turns.length - 1]?.id} animate={!reduced} onAskAgain={(p) => pg.send(p)} />
                ))
              )}
            </div>
            <div className="window-compose">
              <div className="chips" role="group" aria-label="Try a prompt">
                {SCENARIOS.slice(0, 5).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className="chip"
                    disabled={autoplaying || pg.pending}
                    onClick={() => {
                      setTouched(true);
                      pg.send(s.prompt);
                    }}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              <Composer
                label="Prompt for the preview playground"
                placeholder="Ask anything, then ask it again in other words"
                busy={pg.pending || autoplaying}
                value={draft}
                onChange={(v) => {
                  setTouched(true);
                  setDraft(v);
                }}
                onSend={(t) => {
                  setTouched(true);
                  pg.send(t);
                }}
                hint={<span className="mono">Simulated · no key · runs in this tab</span>}
              />
            </div>
          </div>
        </div>
        <p className="center-note" data-reveal>
          <a className="btn btn-line" href={PLAYGROUND} data-magnetic="">
            Open the full playground
            <Icon name="arrow" size={15} />
          </a>
          <span className="muted small">Live mode sends the same prompts through a gateway you run.</span>
        </p>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------ How it works */

const EXACT_VARIANTS = ["What is the capital of France?", "what is the capital of france", "WHAT is the capital of France?!"];
const SEM_PAIR = ["What is the capital of France?", "Tell me France's capital city"] as const;

function TwoWays() {
  const sem = similarity(SEM_PAIR[0], SEM_PAIR[1]);
  return (
    <section className="section how" id="reuse" aria-labelledby="reuse-title">
      <div className="wrap">
        <div className="section-head" data-reveal>
          <Eyebrow>Two cache tiers</Eyebrow>
          <SplitReveal className="h2" id="reuse-title" segs={[{ t: "Two ways to reuse an answer. " }, { t: "Both have to be right.", em: true }]} />
          <p className="lead">
            Every request stops at the first stage that can answer it safely. Exact matches cost nothing to verify. Semantic
            matches are only candidates until the guardrails agree.
          </p>
        </div>

        <div className="how-grid">
          <article className="how-card" data-reveal data-spot="">
            <div className="how-card-head">
              <span className="how-tag mono">C1</span>
              <h3 className="h3">Exact caching</h3>
            </div>
            <p className="muted">Requests that differ only in formatting normalize to one key and share one answer.</p>
            <div className="norm">
              {EXACT_VARIANTS.map((v, i) => (
                <div key={v} className="norm-row" style={{ "--d": `${i * 80}ms` } as React.CSSProperties}>
                  <span>“{v}”</span>
                </div>
              ))}
              <div className="norm-arrow" aria-hidden="true">
                <svg viewBox="0 0 120 40" preserveAspectRatio="none">
                  <path d="M10 0 C10 24, 60 16, 60 40 M60 0 V40 M110 0 C110 24, 60 16, 60 40" />
                </svg>
              </div>
              <code className="norm-key">{normalize(EXACT_VARIANTS[0])}</code>
            </div>
            <p className="how-foot mono">key from the playground&apos;s normalizer · no model call on a match</p>
          </article>

          <article className="how-card" data-reveal data-spot="" style={{ "--d": "80ms" } as React.CSSProperties}>
            <div className="how-card-head">
              <span className="how-tag mono" data-a="">
                C2
              </span>
              <h3 className="h3">Semantic caching</h3>
            </div>
            <p className="muted">A reworded request is matched to the closest earlier prompt by meaning.</p>
            <div className="semx">
              <div className="semx-q">
                <span className="dp-label">Cached</span>
                <p>“{SEM_PAIR[0]}”</p>
              </div>
              <div className="semx-link" aria-hidden="true">
                <span className="semx-line" />
                <span className="semx-score mono">{sem.toFixed(2)}</span>
                <span className="semx-line" />
              </div>
              <div className="semx-q" data-new="">
                <span className="dp-label">Incoming</span>
                <p>“{SEM_PAIR[1]}”</p>
              </div>
            </div>
            <p className="how-foot mono">
              score from the playground&apos;s matcher · threshold {SEMANTIC_THRESHOLD.toFixed(2)}
            </p>
          </article>
        </div>

        <p className="fineprint" data-reveal>
          The playground&apos;s simulator follows this order with simplified rules: it folds case and punctuation and scores
          word overlap. The gateway canonicalizes whitespace, Unicode and the JSON body, and scores embeddings in Qdrant
          against a calibrated similarity bound.
        </p>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------- Guardrails */

const TRAPS = {
  Numbers: ["Convert a 5 km run into miles for my training log", "Convert a 10 km run into miles for my training log"],
  Negation: ["Which foods should I eat before a long run?", "Which foods should I not eat before a long run?"],
  Direction: ["Which stretches should I do before a long run?", "Which stretches should I do after a long run?"],
} as const;

type Trap = keyof typeof TRAPS;

const GATEWAY_CHECKS = [
  ["Numeric literals", "values and their order must match"],
  ["Negation polarity", "including antonym pairs"],
  ["Temporal and entity tokens", "dates, names and places must match"],
  ["Quantifier scope", "all / some / none are not interchangeable"],
  ["Risk score", "mutating, financial or security prompts are revalidated"],
  ["Freshness", "entries whose sources changed are invalidated"],
];

function Guardrails() {
  const [trap, setTrap] = React.useState<Trap>("Numbers");
  const [cached, asked] = TRAPS[trap];
  const sim = similarity(cached, asked);
  const verdict = guardrailViolation(cached, asked);
  const diff = diffTokens(asked, cached);
  return (
    <section className="section guard" id="guardrails" aria-labelledby="guard-title">
      <div className="wrap guard-grid">
        <div className="guard-copy" data-reveal>
          <Eyebrow>Intelligent guardrails</Eyebrow>
          <SplitReveal className="h2" id="guard-title" segs={[{ t: "Similar is not " }, { t: "the same.", em: true }]} />
          <p className="lead">
            A similarity score can&apos;t tell 5 km from 10 km, or “eat” from “don&apos;t eat”. Sunborn treats a semantic match as a
            proposal, then checks the parts of a prompt that change its meaning before any answer is reused.
          </p>
          <ul className="checks">
            {GATEWAY_CHECKS.map(([name, hint]) => (
              <li key={name}>
                <Icon name="shield" size={15} />
                <span>
                  <b>{name}</b> <span className="muted">{hint}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="fineprint">
            Checks listed from the gateway&apos;s structural fingerprint and decision engine in{" "}
            <a className="link" href={blob("crates/sunborn-semantic/src/guardrails.rs")}>
              sunborn-semantic
            </a>
            .
          </p>
        </div>

        <div className="guard-demo" data-reveal data-spot="" style={{ "--d": "100ms" } as React.CSSProperties}>
          <div className="guard-demo-head">
            <span className="dp-label">Try a trap</span>
            <div className="seg seg-sm" role="radiogroup" aria-label="Trap">
              {(Object.keys(TRAPS) as Trap[]).map((t) => (
                <button key={t} type="button" role="radio" aria-checked={trap === t} onClick={() => setTrap(t)}>
                  {t}
                </button>
              ))}
            </div>
          </div>
          <div className="guard-pair" key={trap}>
            <div className="dp-query">
              <span className="dp-label">Cached prompt</span>
              <p>
                {diff.b.tokens.map((t, i) => (t.changed ? <mark key={i}>{t.text}</mark> : <React.Fragment key={i}>{t.text}</React.Fragment>))}
              </p>
            </div>
            <div className="dp-query">
              <span className="dp-label">New prompt</span>
              <p>
                {diff.a.tokens.map((t, i) => (t.changed ? <mark key={i}>{t.text}</mark> : <React.Fragment key={i}>{t.text}</React.Fragment>))}
              </p>
            </div>
          </div>

          <div className="guard-compare">
            <div className="guard-col" data-bad="">
              <span className="dp-label">Similarity-only cache</span>
              <div className="guard-score">
                <b className="mono">{sim.toFixed(2)}</b>
                <span className="mono muted">≥ {SEMANTIC_THRESHOLD.toFixed(2)}</span>
              </div>
              <p>
                <Icon name="check" size={14} stroke={2} /> Reuses the cached answer
              </p>
            </div>
            <div className="guard-col" data-good="">
              <span className="dp-label">Sunborn</span>
              <div className="guard-verdict">
                <Icon name="x" size={14} stroke={2.4} />
                <b>{verdict ?? "No violation"}</b>
              </div>
              <p>Refuses the reuse and asks the model.</p>
            </div>
          </div>
          <p className="fineprint">Scores and verdicts computed live by the playground&apos;s simulator.</p>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------- Performance */

// research/results/adversarial_run.json: 39 pairs (30 that must not be reused, 9 that may be).
const ADVERSARIAL = [
  { name: "Exact match only", fp: 0, rate: 0 },
  { name: "Cosine similarity", fp: 22, rate: 73.33 },
  { name: "Structural checks only", fp: 12, rate: 40.0 },
  { name: "Structural + conformal", fp: 5, rate: 16.67 },
  { name: "Complete Sunborn", fp: 0, rate: 0, us: true },
];

function Performance() {
  const ref = React.useRef<HTMLDivElement>(null);
  const shown = useInView(ref, "0px 0px -15% 0px", true);
  return (
    <section className="section perf" id="performance" aria-labelledby="perf-title">
      <div className="wrap">
        <div className="section-head" data-reveal>
          <Eyebrow>Performance</Eyebrow>
          <SplitReveal className="h2" id="perf-title" segs={[{ t: "Measured, " }, { t: "with the caveats attached.", em: true }]} />
          <p className="lead">Every number on this page comes from a result file in the repository. Follow the links to reproduce them.</p>
        </div>

        <div className="kpis" data-reveal>
          <Kpi value={13241.1} decimals={0} unit="req/s" label="Gateway throughput" note="5,000 sequential requests, release build, in-process" />
          <Kpi value={0.07} decimals={3} unit="ms" label="P50 gateway overhead" note="Auth, routing, canonicalization and exact-cache admission" />
          <Kpi value={0.166} decimals={3} unit="ms" label="P99 gateway overhead" note="Same run. No network or TLS in the loop" />
          <Kpi value={0} unit="/ 200" label="Hard negatives reused" note="Held-out benchmark · precision 100%, recall 80.8%" accent />
        </div>
        <p className="fineprint" data-reveal>
          Sources:{" "}
          <a className="link" href={blob("benchmarks/results/gateway_performance_run.json")}>
            gateway_performance_run.json
          </a>{" "}
          (single machine, Windows 11, 20 logical cores; a real deployment adds a network hop) and{" "}
          <a className="link" href={blob("research/results/heldout_generalization_run.json")}>
            heldout_generalization_run.json
          </a>{" "}
          (320 pairs; the dataset informed the normalizer, so treat it as regression evidence).
        </p>

        <div className="perf-grid">
          <figure className="chart" ref={ref} data-shown={shown ? "" : undefined} data-reveal data-spot="">
            <figcaption>
              <b>Wrong reuses on adversarial prompt pairs</b>
              <span className="muted">False-hit rate on 30 pairs that must not share an answer. Lower is better.</span>
            </figcaption>
            <ul className="bars">
              {ADVERSARIAL.map((r, i) => (
                <li key={r.name} data-us={r.us ? "" : undefined} style={{ "--v": r.rate / 100, "--i": i } as React.CSSProperties}>
                  <span className="bars-name">{r.name}</span>
                  <span className="bars-track">
                    <span className="bars-fill" />
                  </span>
                  <span className="bars-val mono">
                    {r.rate.toFixed(r.rate % 1 ? 1 : 0)}%<span className="muted"> · {r.fp}</span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="fineprint">
              <a className="link" href={blob("research/results/adversarial_run.json")}>
                adversarial_run.json
              </a>{" "}
              · 39 pairs, 30 must not be reused · count of wrong reuses after the dot
            </p>
          </figure>

          <figure className="cmp" data-reveal data-spot="" style={{ "--d": "100ms" } as React.CSSProperties}>
            <figcaption>
              <b>Cheap and wrong is not savings</b>
              <span className="muted">Same 25-query workload, one blended cost model.</span>
            </figcaption>
            <table className="cmp-table">
              <thead>
                <tr>
                  <th scope="col">Strategy</th>
                  <th scope="col">Net savings</th>
                  <th scope="col">False hits</th>
                  <th scope="col">Stale reads</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">No cache</th>
                  <td className="mono">0%</td>
                  <td className="mono">0%</td>
                  <td className="mono">0%</td>
                </tr>
                <tr data-bad="">
                  <th scope="row">Naive cosine cache</th>
                  <td className="mono">91.9%</td>
                  <td className="mono">52.0%</td>
                  <td className="mono">83.3%</td>
                </tr>
                <tr data-us="">
                  <th scope="row">Sunborn</th>
                  <td className="mono">32.0%</td>
                  <td className="mono">0%</td>
                  <td className="mono">0%</td>
                </tr>
              </tbody>
            </table>
            <p className="fineprint">
              <a className="link" href={blob("benchmarks/results/competitive_benchmark_run.json")}>
                competitive_benchmark_run.json
              </a>{" "}
              · savings are net of gateway overhead. The naive cache looks cheapest because it answers the wrong question.
            </p>
          </figure>
        </div>
      </div>
    </section>
  );
}

function Kpi({
  value,
  decimals = 0,
  unit,
  label,
  note,
  accent,
}: {
  value: number;
  decimals?: number;
  unit: string;
  label: string;
  note: string;
  accent?: boolean;
}) {
  return (
    <div className="kpi" data-accent={accent ? "" : undefined} data-spot="">
      <span className="kpi-label">{label}</span>
      <span className="kpi-value">
        <b>
          <CountUp value={value} decimals={decimals} />
        </b>
        <span className="mono">{unit}</span>
      </span>
      <span className="kpi-note">{note}</span>
    </div>
  );
}

/* ------------------------------------------------------------ Architecture */

function Architecture() {
  return (
    <section className="section arch" id="architecture" aria-labelledby="arch-title">
      <div className="wrap">
        <div className="section-head" data-reveal>
          <Eyebrow>Technical architecture</Eyebrow>
          <SplitReveal
            className="h2"
            id="arch-title"
            segs={[{ t: "One gateway, " }, { t: "drop-in", em: true }, { t: " for the APIs you already call." }]}
          />
          <p className="lead">
            An async Rust gateway speaks the OpenAI and Anthropic message formats. Point an existing client at it and every
            response carries <code className="inline">sunborn_cached</code> and <code className="inline">sunborn_tier</code>.
          </p>
        </div>

        <div className="arch-diagram" data-reveal>
          <div className="arch-col">
            <span className="dp-label">Your app</span>
            <div className="arch-box">
              <b>Any OpenAI or Anthropic client</b>
              <code className="mono">POST /v1/chat/completions</code>
              <code className="mono">POST /v1/messages</code>
            </div>
          </div>

          <div className="arch-wire" aria-hidden="true">
            <span />
          </div>

          <div className="arch-col arch-core">
            <span className="dp-label">Sunborn gateway · Rust</span>
            <div className="arch-box arch-gw">
              <ol>
                <li>
                  <b>Auth &amp; tenancy</b>
                  <span>API keys, per-tenant caches</span>
                </li>
                <li>
                  <b>Canonicalize</b>
                  <span>whitespace, Unicode NFC, RFC 8785 JSON</span>
                </li>
                <li data-a="">
                  <b>C1 exact</b>
                  <span>in-memory tier + Dragonfly</span>
                </li>
                <li data-a="">
                  <b>C2 semantic</b>
                  <span>nearest prompt in Qdrant</span>
                </li>
                <li>
                  <b>Verification</b>
                  <span>structural guardrails, risk, freshness</span>
                </li>
                <li>
                  <b>Origin router</b>
                  <span>provider chosen by model name</span>
                </li>
              </ol>
            </div>
            <div className="arch-stores">
              <div className="arch-store">
                <b>Dragonfly</b>
                <span>exact tier</span>
              </div>
              <div className="arch-store">
                <b>Qdrant</b>
                <span>vectors</span>
              </div>
              <div className="arch-store">
                <b>Postgres</b>
                <span>metadata &amp; ledger</span>
              </div>
            </div>
          </div>

          <div className="arch-wire" aria-hidden="true">
            <span />
          </div>

          <div className="arch-col">
            <span className="dp-label">Providers</span>
            <div className="arch-box arch-prov">
              <span>
                <code className="mono">gpt-*</code> OpenAI
              </span>
              <span>
                <code className="mono">claude-*</code> Anthropic
              </span>
              <span>
                <code className="mono">gemini-*</code> Google
              </span>
              <span>
                <code className="mono">grok-*</code> xAI
              </span>
            </div>
          </div>
        </div>

        <div className="quick" data-reveal>
          <figure className="code">
            <figcaption>
              <Icon name="terminal" size={14} />1 · Start the stack
            </figcaption>
            <pre>
              <code>{`echo "GEMINI_API_KEY=your-key" >> deploy/.env
docker compose -f deploy/docker-compose.yml up -d --build`}</code>
            </pre>
          </figure>
          <figure className="code">
            <figcaption>
              <Icon name="terminal" size={14} />2 · Send a request
            </figcaption>
            <pre>
              <code>{`curl http://localhost:8080/v1/chat/completions \\
  -H "Content-Type: application/json" \\
  -H "x-api-key: $SUNBORN_API_KEY" \\
  -d '{"model":"gemini-3.5-flash-lite",
       "messages":[{"role":"user","content":"What is the capital of France?"}]}'`}</code>
            </pre>
          </figure>
        </div>
        <p className="fineprint" data-reveal>
          Full steps in{" "}
          <a className="link" href={blob("docs/QUICKSTART.md")}>
            docs/QUICKSTART.md
          </a>
          . Docker Compose for one machine; a Helm chart is in <code className="inline">deploy/helm</code>.
        </p>
      </div>
    </section>
  );
}

/* --------------------------------------------------------------- Final CTA */

function FinalCta() {
  const reduced = useReducedMotion();
  return (
    <section className="cta cta-xl" aria-labelledby="cta-title">
      <PixelField reduced={reduced} />
      <div className="wrap cta-in">
        <SplitReveal className="h2" id="cta-title" segs={[{ t: "Send a prompt. Then send it " }, { t: "in other words.", em: true }]} />
        <p className="lead" data-reveal>
          The playground runs in your browser with no key. Switch to Live mode to try a gateway you run yourself.
        </p>
        <div className="hero-ctas" data-reveal>
          <a className="btn btn-primary btn-lg" href={PLAYGROUND} data-magnetic="">
            Explore Playground
            <Icon name="arrow" size={16} />
          </a>
          <a className="btn btn-line btn-lg" href={REPO_URL} data-magnetic="">
            <Icon name="github" size={16} />
            View the source
          </a>
        </div>
        <span className="cta-hint" aria-hidden="true">
          {reduced ? "\u00a0" : "move · click anywhere"}
        </span>
      </div>
    </section>
  );
}
