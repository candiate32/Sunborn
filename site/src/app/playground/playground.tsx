"use client";

import * as React from "react";
import { Shell } from "@/components/site/shell";
import { FieldCanvas } from "@/components/template/field";
import { Icon } from "@/components/site/icons";
import { Composer, TurnView } from "@/components/site/conversation";
import { useReducedMotion } from "@/components/site/hooks";
import { latencyOf, outcomeOf, sessionStats, usePlayground } from "@/components/site/use-playground";
import { DEFAULT_LIVE } from "@/lib/live";
import { OUTCOME_LABEL, ms, usd, type Mode } from "@/lib/decision";
import { SCENARIOS } from "@/lib/scenarios";
import { blob } from "@/lib/site";
import { reveal } from "@/lib/reveal";

export function Playground() {
  return (
    <Shell page="playground">
      <PlaygroundBody />
    </Shell>
  );
}

function PlaygroundBody() {
  const pg = usePlayground();
  const reduced = useReducedMotion();
  const lastIdRef = React.useRef<number | null>(null);

  const modeTurns = pg.turns.filter((t) => t.mode === pg.mode);
  const stats = sessionStats(modeTurns);
  const done = new Set(modeTurns.filter((t) => t.status === "done").map((t) => t.prompt));
  const nextScenario = SCENARIOS.find((s) => !done.has(s.prompt));
  const latest = pg.turns[pg.turns.length - 1];

  // Bring each new request into view above the composer.
  React.useEffect(() => {
    if (!latest || latest.id === lastIdRef.current) return;
    lastIdRef.current = latest.id;
    const el = document.getElementById(`turn-${latest.id}`);
    el?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  }, [latest, reduced]);

  // The guided tour, session figures and history live in a drawer that slides
  // in from the right, so the chat can use the whole width.
  const [drawer, setDrawer] = React.useState(false);
  const drawerRef = React.useRef<HTMLElement>(null);
  React.useEffect(() => {
    if (!drawer) return;
    drawerRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawer(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawer]);
  const tourDone = SCENARIOS.filter((s) => done.has(s.prompt)).length;
  const pick = (prompt: string) => {
    setDrawer(false);
    pg.send(prompt);
  };

  const switchMode = (m: Mode, e?: React.MouseEvent) => {
    if (m !== pg.mode) reveal(() => pg.setMode(m), e);
  };

  return (
    <section className="pg" aria-labelledby="pg-title">
      <div className="wrap">
        <FieldCanvas field="redline" salt="sunborn-playground" live className="glass-stage pg-hero">
          <header className="pg-head">
            <div className="pg-title">
              <span className="eyebrow">Playground</span>
              <h1 className="h2" id="pg-title">
                See the cache <em>decide.</em>
              </h1>
            </div>
            <div className="pg-mode">
              <div className="seg" role="radiogroup" aria-label="Gateway mode">
                {(["sim", "live"] as const).map((m) => (
                  <button key={m} type="button" role="radio" aria-checked={pg.mode === m} onClick={(e) => switchMode(m, e)}>
                    {m === "sim" ? "Simulation" : "Live gateway"}
                  </button>
                ))}
              </div>
              <span className="pg-mode-note">{pg.mode === "sim" ? "Runs in your browser · no key" : "Your gateway · key stays in this tab"}</span>
            </div>
          </header>
        </FieldCanvas>

        <div className="pg-grid">
          <div className="pg-main">
            {pg.mode === "sim" ? (
              <p className="pg-banner">
                <b>Simulation.</b> The decision order matches the gateway, but matching is simplified and latency and cost
                figures are illustrative.
              </p>
            ) : (
              <LivePanel pg={pg} />
            )}

            <FieldCanvas field="redline" salt="sunborn-chat" live className="pg-chat">
              <div className="pg-glass">
                <div className="pg-thread" aria-live="polite">
                  {pg.turns.length === 0 ? (
                    <div className="pg-empty">
                      <div className="pg-empty-grid" aria-hidden="true">
                        {Array.from({ length: 9 }, (_, i) => (
                          <i key={i} data-a={i === 4 ? "" : undefined} />
                        ))}
                      </div>
                      <h2 className="h3">Ask anything. Then ask it again in other words.</h2>
                      <p className="muted">
                        The cache starts empty, so the first request always goes to the model. Follow the guided tour to see an
                        exact hit, a semantic hit and a refused reuse.
                      </p>
                      {nextScenario ? (
                        <button type="button" className="btn btn-line" onClick={() => pg.send(nextScenario.prompt)} disabled={pg.pending}>
                          Start the guided tour
                          <Icon name="arrow" size={15} />
                        </button>
                      ) : null}
                    </div>
                  ) : (
                    pg.turns.map((t) => (
                      <div key={t.id} id={`turn-${t.id}`} className="pg-turn">
                        <TurnView turn={t} latest={t.id === latest?.id} animate={!reduced} onAskAgain={(p) => pg.send(p)} />
                      </div>
                    ))
                  )}
                </div>

                <div className="pg-dock">
                  {nextScenario ? (
                    <button type="button" className="pg-next" onClick={() => pg.send(nextScenario.prompt)} disabled={pg.pending}>
                      <span className="mono">
                        Tour {SCENARIOS.indexOf(nextScenario) + 1}/{SCENARIOS.length}
                      </span>
                      <b>{nextScenario.label}</b>
                      <span className="pg-next-q">“{nextScenario.prompt}”</span>
                      <Icon name="arrow-up" size={14} />
                    </button>
                  ) : null}
                  <Composer
                    label="Prompt"
                    placeholder={pg.mode === "sim" ? "Ask anything, then ask it again in different words" : `Send a prompt to ${pg.live.baseUrl || DEFAULT_LIVE.baseUrl}`}
                    busy={pg.pending}
                    onSend={(t) => pg.send(t)}
                    autoFocus
                    hint={
                      <>
                        <span className="mono">{pg.mode === "sim" ? "simulated" : pg.live.model || DEFAULT_LIVE.model}</span>
                        <span className="composer-kbd">Enter to send · Shift+Enter for a new line</span>
                      </>
                    }
                  />
                </div>
              </div>
            </FieldCanvas>
          </div>

        </div>

        <button
          type="button"
          className="pg-drawer-tab"
          aria-expanded={drawer}
          aria-controls="pg-drawer"
          onClick={() => setDrawer((d) => !d)}
          data-hidden={drawer ? "" : undefined}
        >
          <span>Guided tour</span>
          <span className="mono">
            {tourDone}/{SCENARIOS.length}
          </span>
        </button>
        <div className="pg-scrim" data-open={drawer ? "" : undefined} onClick={() => setDrawer(false)} aria-hidden="true" />
        <aside
          id="pg-drawer"
          ref={drawerRef}
          tabIndex={-1}
          className="pg-side pg-drawer"
          aria-label="Guided tour and session"
          data-open={drawer ? "" : undefined}
          inert={!drawer}
        >
          <div className="pg-drawer-head">
            <b>Tour and session</b>
            <button type="button" className="icon-btn" onClick={() => setDrawer(false)} aria-label="Close">
              <Icon name="x" size={14} />
            </button>
          </div>
            <div className="card">
              <div className="card-head">
                <b>Guided tour</b>
                <span className="mono muted">
                  {tourDone}/{SCENARIOS.length}
                </span>
              </div>
              <p className="card-sub">Click in order. Each step uses what the cache learned before it.</p>
              <ol className="tour">
                {SCENARIOS.map((s, i) => {
                  const isDone = done.has(s.prompt);
                  const isNext = nextScenario?.id === s.id;
                  return (
                    <li key={s.id}>
                      <button
                        type="button"
                        onClick={() => pick(s.prompt)}
                        disabled={pg.pending}
                        data-next={isNext ? "" : undefined}
                        data-done={isDone ? "" : undefined}
                      >
                        <span className="tour-n" aria-hidden="true">
                          {isDone ? <Icon name="check" size={11} stroke={2.4} /> : i + 1}
                        </span>
                        <span className="tour-body">
                          <b>{s.label}</b>
                          <small>“{s.prompt}”</small>
                          {pg.mode === "sim" ? <em>Expect: {s.expect}</em> : null}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>

            <div className="card">
              <div className="card-head">
                <b>This session</b>
                <button type="button" className="icon-btn" onClick={pg.reset} disabled={pg.pending}>
                  <Icon name="trash" size={13} />
                  Reset
                </button>
              </div>
              <p className="card-sub">{pg.mode === "sim" ? "Simulation requests only. Figures are illustrative." : "Live requests only. Latency is the round trip from your browser; cost is estimated from the gateway's token counts."}</p>
              <dl className="stats">
                <Stat label="Requests" value={String(stats.total)} />
                <Stat label="Hit rate" value={`${stats.hitRate}%`} />
                <Stat label="Avg hit" value={stats.avgHit === null ? "–" : ms(stats.avgHit)} />
                <Stat label="Avg miss" value={stats.avgMiss === null ? "–" : ms(stats.avgMiss)} />
                <Stat label={pg.mode === "sim" ? "Saved" : "Saved (est.)"} value={usd(stats.saved)} tone="hit" />
                <Stat label={pg.mode === "sim" ? "Spent" : "Spent (est.)"} value={usd(stats.spent)} />
                {pg.mode === "sim" ? <Stat label="Unsafe reuses refused" value={String(stats.refused)} tone="refuse" wide /> : null}
              </dl>
            </div>

            {pg.turns.length > 0 ? (
              <div className="card">
                <div className="card-head">
                  <b>History</b>
                  <span className="mono muted">{pg.turns.length}</span>
                </div>
                <ul className="history">
                  {[...pg.turns].reverse().map((t) => {
                    const o = outcomeOf(t);
                    const lat = latencyOf(t);
                    return (
                      <li key={t.id}>
                        <a href={`#turn-${t.id}`} onClick={() => setDrawer(false)} data-tone={o ?? t.status}>
                          <i aria-hidden="true" />
                          <span className="history-q">{t.prompt}</span>
                          <span className="history-meta mono">
                            {t.status === "pending" ? "…" : t.status === "error" ? "error" : o ? OUTCOME_LABEL[o].split(" ·")[0] : ""}
                            {lat !== null ? ` · ${ms(lat)}` : ""}
                          </span>
                          <span className="sr-only">{t.mode === "sim" ? "simulated" : "live"}</span>
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
          </aside>
      </div>
    </section>
  );
}

function LivePanel({ pg }: { pg: ReturnType<typeof usePlayground> }) {
  const { live, updateLive, health, test } = pg;
  return (
    <div className="live">
      <div className="live-head">
        <span className="live-icon" aria-hidden="true">
          <Icon name="plug" size={15} />
        </span>
        <p>
          Requests go straight from your browser to a Sunborn gateway you run, and your key is kept only in this tab. Setup is in
          the{" "}
          <a className="link" href={blob("site/README.md")}>
            site README
          </a>
          .
        </p>
      </div>
      <div className="live-fields">
        <label>
          <span>Gateway URL</span>
          <input value={live.baseUrl} onChange={(e) => updateLive({ baseUrl: e.target.value })} spellCheck={false} inputMode="url" />
        </label>
        <label>
          <span>Sunborn API key</span>
          <input type="password" value={live.apiKey} onChange={(e) => updateLive({ apiKey: e.target.value })} placeholder="x-api-key" autoComplete="off" />
        </label>
        <label>
          <span>Model</span>
          <input value={live.model} onChange={(e) => updateLive({ model: e.target.value })} spellCheck={false} />
        </label>
      </div>
      <div className="live-test">
        <button type="button" className="btn btn-line btn-sm" onClick={test} disabled={health.state === "checking"}>
          <Icon name="redo" size={13} />
          {health.state === "checking" ? "Checking…" : "Test connection"}
        </button>
        {health.state === "ok" ? (
          <span className="live-ok" role="status">
            <Icon name="check" size={13} stroke={2.2} /> {health.detail}
          </span>
        ) : null}
        {health.state === "fail" ? (
          <span className="live-bad" role="status">
            {health.detail}
          </span>
        ) : null}
      </div>
    </div>
  );
}

function Stat({ label, value, tone, wide }: { label: string; value: string; tone?: "hit" | "refuse"; wide?: boolean }) {
  return (
    <div className="stat" data-tone={tone} data-wide={wide ? "" : undefined}>
      <dt>{label}</dt>
      <dd className="mono">{value}</dd>
    </div>
  );
}
