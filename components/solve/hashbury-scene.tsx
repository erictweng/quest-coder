"use client";

import { createElement, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  HASHBURY_PAYOFF_STAGE, HASHBURY_PLATES, HASHBURY_STAGE, motionAt, pythonValue,
  type HashburyAttr, type HashburyFrame, type HashburyPayoff, type HashburyPrimitive, type HashburyScene
} from "../../lib/hashbury-scenes";
import { withCode } from "./question-card";

const PHONE = "(max-width: 639px)";
/**
 * Phone = the worked example is a dialog over the editor. Read synchronously on mount (the example only ever mounts
 * after a click, never during SSR): a first inline frame at 390px put the floating Quest Notebook button over the
 * bottom of the scene for a moment (supervisor's phone nit). The overlay (z 60) sits above that button (z 55).
 */
function usePhoneOverlay() {
  const [phone, setPhone] = useState(() => typeof window !== "undefined" && window.matchMedia(PHONE).matches);
  useEffect(() => {
    const media = window.matchMedia(PHONE);
    const change = () => setPhone(media.matches);
    change(); media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  return phone;
}

/** Data attribute names → React SVG props. Only the validated allowlist ever reaches here. */
const PROP: Record<HashburyAttr, string> = {
  x: "x", y: "y", width: "width", height: "height", fill: "fill", stroke: "stroke", "stroke-width": "strokeWidth", d: "d",
  points: "points", cx: "cx", cy: "cy", r: "r", x1: "x1", y1: "y1", x2: "x2", y2: "y2", "font-size": "fontSize",
  "text-anchor": "textAnchor", opacity: "opacity", transform: "transform"
};

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => setReduced(media.matches);
    change(); media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  return reduced;
}

/**
 * One primitive as a React SVG element: attributes go through React props, text through text children. Nothing from
 * the data is ever parsed as markup (no innerHTML / dangerouslySetInnerHTML anywhere in the scene player).
 */
function Node({ p, u, reduced }: { p: HashburyPrimitive; u: number; reduced: boolean }): ReactNode {
  const props: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(p.attrs)) props[PROP[k as HashburyAttr]] = v;
  if (p.key) props["data-object"] = p.key;
  if (p.motion) { const [x, y] = motionAt(p.motion, u, reduced); props.transform = `translate(${x} ${y})`; }
  const kids: ReactNode[] = [];
  if (p.text !== undefined) kids.push(p.text);
  (p.children ?? []).forEach((c, i) => kids.push(<Node key={i} p={c} u={u} reduced={reduced} />));
  return createElement(p.tag, props, ...kids);
}

export function HashburyDrawing({ drawing, u = 1, label, stage = HASHBURY_STAGE, testId = "hashbury-drawing", frameIndex }: { drawing: HashburyPrimitive[]; u?: number; label: string; stage?: { w: number; h: number }; testId?: string; frameIndex?: number }) {
  const reduced = useReducedMotion();
  return <svg className="mq-hb-svg" viewBox={`0 0 ${stage.w} ${stage.h}`} role="img" aria-label={label} focusable="false" shapeRendering="crispEdges" data-testid={testId} data-frame={frameIndex}
>
    {drawing.map((p, i) => <Node key={i} p={p} u={u} reduced={reduced} />)}
  </svg>;
}

/** The "Return …" badge sits outside the picture, in Python spelling. */
export function HashburyReturn({ value, testId = "hashbury-return" }: { value: HashburyFrame["result"]; testId?: string }) {
  return <p className="mq-hb-return" data-testid={testId}><b>Return</b> <code>{pythonValue(value)}</code></p>;
}

/** A story frame inside the shared StoryStrip (story-strip.tsx owns the clock, controls, overlay and focus). */
export function HashburyStoryPicture({ frame, index, u }: { frame: HashburyFrame; index: number; u: number }) {
  return <figure className="mq-hb-stage" data-testid="hashbury-story-picture" data-frame={index}>
    <figcaption className="mq-hb-stage__title">{frame.title}</figcaption>
    <HashburyDrawing drawing={frame.drawing} u={u} label={frame.title} frameIndex={index} />
    {"result" in frame ? <HashburyReturn value={frame.result} testId="hashbury-story-return" /> : null}
  </figure>;
}

/**
 * The worked example: the card's own public example traced frame by frame, at Forest pacing (each frame's `ms`,
 * 5200 by contract). Starts on a readable still; Play autoplays; Back/Next pause on complete stills; Pause freezes
 * the exact frame; the last frame waits for Done. Reduced motion: no Play, every frame is a complete still.
 * Phones show it as a dialog over the editor (focus trapped, page behind inert), like the Tutorial/Forest example.
 */
export function HashburyWorkedExample({ scene, onDone }: { scene: HashburyScene; onDone: () => void }) {
  const overlay = usePhoneOverlay();
  const reduced = useReducedMotion();
  const [mounted, setMounted] = useState(() => typeof document !== "undefined");
  const [index, setIndex] = useState(0);
  const [u, setU] = useState(1);
  const [playing, setPlaying] = useState(false);
  const close = useRef<HTMLButtonElement>(null);
  const frames = scene.worked.frames;
  const frame = frames[index];
  const end = index === frames.length - 1;
  const step = (next: number) => { setPlaying(false); setIndex(Math.max(0, Math.min(frames.length - 1, next))); setU(1); };
  const play = () => {
    if (reduced) return;
    if (playing) { setPlaying(false); return; }
    if (end && u >= 1) setIndex(0);
    if (u >= 1) setU(0);
    setPlaying(true);
  };

  useEffect(() => { setMounted(true); }, []);
  useEffect(() => { if (reduced) { setPlaying(false); setU(1); } }, [reduced]);
  useEffect(() => {
    if (!overlay || !mounted) return;
    close.current?.focus();
    const main = document.querySelector("main");
    const wasInert = main?.inert ?? false;
    const overflow = document.body.style.overflow;
    if (main) main.inert = true;
    document.body.style.overflow = "hidden";
    return () => { if (main) main.inert = wasInert; document.body.style.overflow = overflow; };
  }, [overlay, mounted]);
  // The clock: real elapsed time over this frame's ms (any refresh rate), then the next frame from u = 0.
  useEffect(() => {
    if (!playing || reduced) return;
    let raf = 0, last = 0;
    const tick = (now: number) => {
      const elapsed = last ? now - last : 0; last = now;
      setU((value) => Math.min(1, value + elapsed / frame.ms));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, reduced, frame.ms]);
  useEffect(() => {
    if (!playing || u < 1) return;
    if (end) setPlaying(false); else { setIndex((i) => i + 1); setU(0); }
  }, [playing, u, end]);

  const body = <section className={`mq-story mq-worked mq-tutorial-worked mq-hb-worked${overlay ? " mq-story--card" : ""}`} data-testid="hashbury-worked-example" data-quest={scene.id} data-step={index} data-playing={playing}
    role={overlay ? "dialog" : "region"} aria-modal={overlay || undefined} aria-label="Worked example" tabIndex={-1} onKeyDown={(event) => {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onDone(); return; }
      if (overlay && event.key === "Tab") {
        const controls = [...event.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled)")];
        const first = controls[0], last = controls.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
      if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
      if (event.key === "ArrowRight") { event.preventDefault(); step(index + 1); }
      if (event.key === "ArrowLeft") { event.preventDefault(); step(index - 1); }
    }}>
    <div className="mq-story__head"><b>Worked example · {scene.title}</b><button ref={close} type="button" className="mq-btn mq-btn--secondary mq-story__btn" onClick={onDone}>Skip</button></div>
    <p className="mq-teaching-disclosure">Public example · not your code · no quest clear</p>
    <p className="mq-hb-input" data-testid="hashbury-worked-input"><code>{pythonValue(scene.worked.input)}</code></p>
    <figure className="mq-hb-stage">
      <figcaption className="mq-hb-stage__title" data-testid="hashbury-worked-title">{frame.title}</figcaption>
      <HashburyDrawing drawing={frame.drawing} u={reduced ? 1 : u} label={frame.title} testId="hashbury-worked-drawing" frameIndex={index} />
    </figure>
    {"result" in frame ? <HashburyReturn value={frame.result} /> : null}
    <div className="mq-story__caption" aria-live="polite" aria-atomic="true" data-testid="teaching-caption"><p>{withCode(frame.caption)}</p></div>
    <div className="mq-worked__controls">
      <button type="button" className="mq-btn mq-btn--secondary mq-story__btn" disabled={index === 0} onClick={() => step(index - 1)}>← Back</button>
      {reduced ? null : <button type="button" className="mq-btn mq-btn--secondary mq-story__btn" aria-pressed={playing} onClick={play}>{playing ? "Pause" : "Play"}</button>}
      <button type="button" className="mq-btn mq-btn--primary mq-story__btn" onClick={() => end ? onDone() : step(index + 1)}>{end ? "Done" : "Next →"}</button>
      <button type="button" className="mq-btn mq-btn--secondary mq-story__btn" onClick={() => step(0)}>Replay</button>
      <span data-testid="hashbury-worked-count">Scene {index + 1} of {frames.length}{end ? " · Final scene — waits for Done" : ""}{reduced ? " · Still frames" : ""}</span>
    </div>
  </section>;
  return overlay && mounted ? createPortal(<div className="mq-story-overlay" data-testid="teaching-overlay">{body}</div>, document.body) : body;
}

/** The plate row (9 cubbies) and Town Key, as drawn after a boss clear and on the Cubby Wall. */
export function HashburyPlates({ plates, townKey, compact = false }: { plates: number; townKey: boolean; compact?: boolean }) {
  return <span className={`mq-hb-plates${compact ? " is-compact" : ""}`} data-testid="hashbury-plates" data-plates={plates} data-town-key={townKey}>
    <span className="sr-only">{plates} of {HASHBURY_PLATES} brass plates{townKey ? ", and the Town Key" : ""}</span>
    <span className="mq-hb-plates__row" aria-hidden="true">{Array.from({ length: HASHBURY_PLATES }, (_, i) => <i key={i} className={i < plates ? "is-on" : ""} />)}</span>
    {townKey ? <svg className="mq-hb-key" viewBox="0 0 16 8" aria-hidden="true" focusable="false" shapeRendering="crispEdges" data-testid="hashbury-town-key-icon">
      <rect x="0" y="1" width="6" height="6" fill="#F2C14E" /><rect x="2" y="3" width="2" height="2" fill="#2A1C10" />
      <rect x="6" y="3" width="10" height="2" fill="#F2C14E" /><rect x="12" y="5" width="2" height="2" fill="#F2C14E" /><rect x="15" y="5" width="1" height="2" fill="#F2C14E" />
    </svg> : null}
  </span>;
}

/**
 * Shown inside the post-clear card only after the real passing Submit: the scene's own payoff picture, then what
 * the clear earned (tick, or stamp + brass plate, + Town Key on the finale), then the handoff line. Continue lives
 * in the card (CompletionMoment) so there is one button and one focus target.
 */
export function HashburyPayoffPanel({ scene, payoff }: { scene: HashburyScene; payoff: HashburyPayoff }) {
  return <div className="mq-hb-payoff" data-testid="hashbury-payoff" data-kind={payoff.kind}>
    {scene.payoff.drawing?.length ? <HashburyDrawing drawing={scene.payoff.drawing} label={`Payoff: ${scene.title}`} stage={HASHBURY_PAYOFF_STAGE} testId="hashbury-payoff-art" /> : null}
    <p className="mq-hb-payoff__caption" data-testid="hashbury-payoff-caption">{withCode(payoff.caption)}</p>
    <p className="mq-hb-payoff__earned" data-testid="hashbury-payoff-earned">
      {payoff.kind === "tick"
        ? <><span className="mq-hb-tick" aria-hidden="true">✓</span> Errand step ticked in your Ledger.</>
        : <><span className="mq-hb-stamp" aria-hidden="true">★</span> Boss stamp · brass plate <b data-testid="hashbury-plate">{payoff.plate}</b> of {HASHBURY_PLATES} on the Cubby Wall.{payoff.townKey ? <> <b data-testid="hashbury-town-key">The Town Key is yours.</b></> : null}{payoff.kind === "finale" ? <> <b data-testid="hashbury-finale">Hashbury&apos;s last errand is done.</b></> : null}</>}
    </p>
    {payoff.kind === "tick" ? null : <HashburyPlates plates={payoff.plate ?? 0} townKey={payoff.townKey} compact />}
    <p className="mq-hb-payoff__handoff" data-testid="hashbury-handoff">{withCode(payoff.handoffCaption)}</p>
  </div>;
}
