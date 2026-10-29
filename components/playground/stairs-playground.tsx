"use client";

import { useCallback, useEffect, useId, useReducer, useRef, useState } from "react";
import { HOPS, STAIRS_DEFAULT, STAIRS_MAX_N, STAIRS_MIN_N, hopLift, hopPoint, stairGeometry, stairPaths, stairsReduce, toastText, tooFar, wayText, type Hop } from "../../lib/playground/stairs";
import { Caption, IntField, LockedLine, PlaygroundHead, PlaygroundStep, useReducedMotion } from "./parts";
import { PredictFlap, Verdict } from "./predict-flap";
import { StepControls, useStepTimer } from "./step-controls";

const HOP_MS = 420;
const THUD_MS = 110;
const TOP_PAUSE_MS = 900;

/** LeetCode 70 · Climbing Stairs: climb it by hand, guess the number of distinct ways, watch them listed. */
export function StairsPlayground({ compact = false }: { compact?: boolean }) {
  const [s, dispatch] = useReducer(stairsReduce, STAIRS_DEFAULT);
  const { n } = s;
  const paths = stairPaths(n);
  const total = paths.length + 1;
  useStepTimer(s, 1100, dispatch);
  const reduced = useReducedMotion();
  const markerId = `mq-pg-ah-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const sliderId = useId();

  const G = stairGeometry(n);
  const watching = s.step >= 0;
  const showPath = watching && s.step < paths.length ? paths[s.step] : null;
  const hopPath = showPath ?? s.path;
  const pos = showPath ? n : s.pos;

  // ---- hand climb: gravity arc + landing squash ("thud"), then the reducer records the landing ----
  const climberRef = useRef<SVGGElement>(null);
  const bodyRef = useRef<SVGGElement>(null);
  const [hopping, setHopping] = useState(false);
  const anim = useRef<{ raf: number; timeout: number }>({ raf: 0, timeout: 0 });
  useEffect(() => {
    const pending = anim.current;
    return () => {
      cancelAnimationFrame(pending.raf);
      window.clearTimeout(pending.timeout);
    };
  }, []);

  const hop = useCallback(
    (h: Hop) => {
      if (hopping || watching) return;
      if (tooFar(s, h)) {
        dispatch({ type: "hop-blocked", hop: h });
        return;
      }
      const from: [number, number] = [G.X(s.pos), G.Y(s.pos)];
      const to: [number, number] = [G.X(s.pos + h), G.Y(s.pos + h)];
      const peak = Math.min(from[1], to[1]) - hopLift(h);
      const climber = climberRef.current;
      const body = bodyRef.current;
      if (reduced || !climber || !body) {
        dispatch({ type: "land", hop: h });
        return;
      }
      setHopping(true);
      const t0 = performance.now();
      const frame = (now: number) => {
        const t = Math.min(1, (now - t0) / HOP_MS);
        const [x, y] = hopPoint(from, to, peak, t);
        climber.setAttribute("transform", `translate(${x},${y})`);
        if (t < 1) {
          anim.current.raf = requestAnimationFrame(frame);
          return;
        }
        body.setAttribute("transform", "translate(0,3) scale(1.15,0.82)");
        anim.current.timeout = window.setTimeout(() => {
          body.removeAttribute("transform");
          setHopping(false);
          dispatch({ type: "land", hop: h });
        }, THUD_MS);
      };
      anim.current.raf = requestAnimationFrame(frame);
    },
    [hopping, watching, s, G, reduced]
  );

  // Reaching the top records the way; the climber walks back down after a beat so the next climb can start.
  const atTop = s.pos === n && s.path.length > 0;
  useEffect(() => {
    if (!atTop) return;
    const id = window.setTimeout(() => dispatch({ type: "climb-reset" }), TOP_PAUSE_MS);
    return () => window.clearTimeout(id);
  }, [atTop]);

  const verdict = s.guess === "" ? null : Number(s.guess) === paths.length;

  // ---- drawing ----
  const blocks = [];
  for (let i = 0; i <= n; i++) {
    const x = G.pad + i * G.sw;
    const y = G.Y(i);
    blocks.push(
      <g key={i}>
        <rect x={x} y={y} width={G.sw + 0.5} height={G.H - y} className={i === n ? "mq-pg-st-top" : "mq-pg-st-step"} />
        <text x={G.X(i)} y={y + 16} textAnchor="middle" className={i === n ? "mq-pg-st-n is-top" : "mq-pg-st-n"}>
          {i}
        </text>
      </g>
    );
  }
  const arcs = [];
  let at = 0;
  for (const [k, h] of hopPath.entries()) {
    const x1 = G.X(at);
    const y1 = G.Y(at) - 12;
    const x2 = G.X(at + h);
    const y2 = G.Y(at + h) - 12;
    const mx = (x1 + x2) / 2;
    const my = Math.min(y1, y2) - (h === 1 ? 34 : 56);
    arcs.push(
      <g key={k} className={`mq-pg-arc is-h${h}`}>
        <path d={`M${x1},${y1} Q${mx},${my} ${x2},${y2}`} markerEnd={`url(#${markerId})`} />
        <text x={mx} y={my + 12} textAnchor="middle">
          +{h}
        </text>
      </g>
    );
    at += h;
  }

  const list = watching ? paths : s.found;

  return (
    <div className={`mq-pg${compact ? " is-compact" : ""}`} data-testid="playground" data-playground="stairs">
      <PlaygroundHead compact={compact} sub="climb it yourself, count the ways" />

      <PlaygroundStep n={1} title="Input" sub="pick n, then climb">
        <div className="mq-pg-row">
          <label htmlFor={sliderId} className="mq-pg-mono">
            n = <b>{n}</b>
          </label>
          <input id={sliderId} className="mq-pg-range" type="range" min={STAIRS_MIN_N} max={STAIRS_MAX_N} value={n} disabled={hopping} onChange={(e) => dispatch({ type: "set-n", n: Number(e.target.value) })} />
          <span className="mq-pg-note">(playground stops at {STAIRS_MAX_N} so every way fits; real n goes to 45)</span>
        </div>
        <div className="mq-pg-stairs">
          <svg viewBox={`0 0 ${G.W} ${G.H}`} role="img" aria-label={`Staircase with ${n} steps; the climber is on step ${pos}${pos === n ? ", the top" : ""}.`}>
            <defs>
              <marker id={markerId} viewBox="0 0 8 8" refX="6" refY="4" markerWidth="6" markerHeight="6" orient="auto">
                <path d="M0,0 L8,4 L0,8 z" className="mq-pg-st-head" />
              </marker>
            </defs>
            {blocks}
            <text x={G.X(n)} y={G.Y(n) - 46} textAnchor="middle" className="mq-pg-st-flag">
              🚩 TOP
            </text>
            {arcs}
            <g ref={climberRef} transform={`translate(${G.X(pos)},${G.Y(pos)})`} data-testid="pg-climber" data-pos={pos}>
              <g ref={bodyRef}>
                <rect x={-9} y={-26} width={18} height={18} className="mq-pg-cl-body" />
                <rect x={-5} y={-21} width={3} height={3} className="mq-pg-cl-ink" />
                <rect x={2} y={-21} width={3} height={3} className="mq-pg-cl-ink" />
                <rect x={-8} y={-8} width={5} height={8} className="mq-pg-cl-ink" />
                <rect x={3} y={-8} width={5} height={8} className="mq-pg-cl-ink" />
              </g>
            </g>
          </svg>
        </div>
        <div className="mq-pg-row mq-pg-climb">
          {HOPS.map((h) => (
            <button key={h} type="button" className="mq-pg-btn mq-pg-btn--gold" disabled={watching || hopping || atTop} onClick={() => hop(h)}>
              Climb {h}
            </button>
          ))}
          <button type="button" className="mq-pg-btn mq-pg-btn--ghost mq-pg-btn--sm" disabled={watching || hopping} onClick={() => dispatch({ type: "climb-reset" })}>
            Back to the bottom
          </button>
          <span className="mq-pg-mono mq-pg-small">this climb: {s.path.length ? `${wayText(s.path)} = ${s.pos}` : "—"}</span>
        </div>
        <p className={`mq-pg-toast is-${s.toast.kind}`} aria-live="polite" data-testid="pg-toast">
          {toastText(s.toast)}
        </p>
        <div>
          <p className="mq-pg-lbl">
            {watching ? "All ways" : "Ways you found"}{" "}
            <b>
              ({watching ? paths.length : s.found.length}
              {s.revealed || watching ? "" : " / ?"})
            </b>
          </p>
          <ul className="mq-pg-chips" data-testid="pg-ways">
            {list.length ? (
              list.map((way, i) => {
                const on = watching && i === s.step;
                const fresh = !watching && i === s.fresh;
                return (
                  <li key={wayText(way)} className={`mq-pg-chip${on ? " is-on" : ""}${fresh ? " is-new" : ""}`}>
                    {on ? <span aria-hidden="true">▶ </span> : fresh ? <span aria-hidden="true">★ </span> : null}
                    {wayText(way)}
                  </li>
                );
              })
            ) : (
              <li className="mq-pg-empty">none yet: reach the 🚩 to record a way</li>
            )}
          </ul>
        </div>
      </PlaygroundStep>

      <PlaygroundStep n={2} title="Predict" sub={`how many distinct ways for n = ${n}?`}>
        <div className="mq-pg-row">
          <label className="mq-pg-lbl">
            My guess:{" "}
            <IntField label="My guess: how many distinct ways" value={s.guess} digitsOnly maxLength={2} onCommit={(v) => dispatch({ type: "guess", value: v })} />
          </label>
        </div>
        <PredictFlap revealed={s.revealed} onReveal={() => dispatch({ type: "reveal" })}>
          <p>
            Output: <span className="mq-pg-big">{paths.length}</span> <Verdict good={verdict} wrongText={`You said ${s.guess}.`} />
          </p>
          <p className="mq-pg-why">
            You have found {s.found.length} of them by hand so far. Order matters: <span className="mq-pg-mono">1 + 2</span> and <span className="mq-pg-mono">2 + 1</span> are different ways.
          </p>
        </PredictFlap>
      </PlaygroundStep>

      <PlaygroundStep n={3} title="Watch it" sub="what “distinct ways” means">
        <StepControls state={s} total={total} dispatch={dispatch} label="Watch every distinct way" />
        <Caption>
          {!watching ? (
            <>
              Press <b>Play</b> to walk through every distinct way, one at a time.
            </>
          ) : showPath ? (
            <>
              Way <b>{s.step + 1}</b>: <code>{wayText(showPath)}</code> = {n}
            </>
          ) : (
            <>
              That&apos;s every way: <b>{paths.length}</b> distinct ways for <code>n = {n}</code>. Order matters: <code>1 + 2</code> and <code>2 + 1</code> are different.
            </>
          )}
        </Caption>
      </PlaygroundStep>
      <LockedLine what="build from smaller staircases" />
    </div>
  );
}
