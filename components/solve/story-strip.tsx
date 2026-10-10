"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { spriteRects } from "../medieval/sprites";
import { STILL_U, beatAt, nextBeatStart, totalMs, type StoryBeat, type StoryBeatKind, type StoryExample, type StoryPanel } from "../../lib/story-beats";
import { STORY_SCENES, type BrambleState } from "../../lib/story-scenes";

/**
 * Story intro player + illustrated statement. Scenes are code-drawn SVG pixel art (viewBox 160×100) built from
 * the sprite kit, posed by lib/story-scenes.ts; every frame is a pure function of (picture, u), so the strip
 * renders deterministically and the statement reuses the same scenes as stills.
 */

// ---------- scene drawing ----------
const P = { sky: "#0B0A10", canopy: "#2A2A33", canopy2: "#1F1F27", loam: "#2B1F14", loam2: "#1C140C", mossD: "#1E6B3A", crack: "#B8323C", amberL: "#FFF3C4", seed: "#8BE29E", stone: "#8A8F9C", stoneD: "#3C3A47", parch: "#F3E9D2", ink: "#2A1C10", thought: "#DFF0FF", thoughtInk: "#1C2A3A" };
const STEP_W = 8, STEP_H = 5, GROUND = 86, STEP_X0 = 22, N = 10, TS = 1.5, TX = 106;
const stepTop = (i: number) => GROUND - i * STEP_H;
const stepX = (i: number) => STEP_X0 + (i - 1) * STEP_W;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const easeIn = (u: number) => u * u;

const R = (key: string, x: number, y: number, w: number, h: number, fill: string, opacity?: number) => <rect key={key} x={x} y={y} width={w} height={h} fill={fill} opacity={opacity} />;

/** Break a caption into lines of at most `max` characters for an SVG bubble. */
export function wrapWords(text: string, max: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (line && (line + " " + word).length > max) { lines.push(line); line = word; } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}

function Bubble({ kind, text, x, y, w, tailX }: { kind: StoryBeatKind; text: string; x: number; y: number; w: number; tailX: number }) {
  const lines = wrapWords(text, kind === "taunt" ? 16 : 20);
  const h = 4 + lines.length * 6.6;
  const fill = kind === "taunt" ? P.parch : P.thought, ink = kind === "taunt" ? P.ink : P.thoughtInk;
  return (
    <g aria-hidden="true">
      {R("b0", x, y, w, h, ink)}{R("b1", x + 1, y + 1, w - 2, h - 2, fill)}
      {kind === "taunt"
        ? <>{R("t0", tailX - 2, y + h, 3, 2, ink)}{R("t1", tailX, y + h + 2, 2, 2, ink)}{R("t2", tailX - 1, y + h - 1, 2, 2, fill)}</>
        : <>{R("t0", tailX, y + h + 1, 2, 2, ink)}{R("t1", tailX + 1, y + h + 4, 1, 1, ink)}</>}
      <text x={x + w / 2} y={y + 1.2} fontSize={5.2} fontWeight={700} fill={ink} textAnchor="middle" style={{ fontFamily: "var(--mq-font), ui-monospace, monospace" }}>
        {lines.map((line, i) => <tspan key={i} x={x + w / 2} dy={i === 0 ? 6 : 6.6}>{line}</tspan>)}
      </text>
    </g>
  );
}

/** Old Bramblehorn's shrine: canopy, loam, the living-wood staircase, the treant, the knight with the Seed, the ghost climber. */
function BrambleScene({ s, caption, kind }: { s: BrambleState; caption?: string; kind?: StoryBeatKind }) {
  const out: ReactNode[] = [];
  out.push(R("sky", 0, 0, 160, 100, P.sky));
  for (let i = 0; i < 9; i++) {
    const x = i * 19 - 6, h = 18 + ((i * 7) % 11);
    out.push(R(`c${i}`, x, 14 + (i % 3) * 4, 16, h, i % 2 ? P.canopy : P.canopy2, 0.8), R(`d${i}`, x + 4, 8 + (i % 3) * 4, 8, 8, P.canopy2, 0.8));
  }
  out.push(R("loam", 0, GROUND, 160, 100 - GROUND, P.loam), R("moss", 0, GROUND, 160, 1, P.mossD, 0.6), R("loam2", 0, 94, 160, 6, P.loam2));
  out.push(R("sh0", 120, GROUND - 8, 16, 8, P.stoneD), R("sh1", 122, GROUND - 10, 12, 2, P.stone), R("sh2", 126, GROUND - 13, 4, 3, P.seed, 0.5));
  const shown = Math.floor(s.stairs * N + 1e-6);
  for (let i = 1; i <= N; i++) {
    if (i > shown) continue;
    const drop = s.crumble && i <= 2 ? easeIn(clamp((s.crumble - (i - 1) * 0.25) / 0.75, 0, 1)) : 0;
    const dy = drop * 24, op = 1 - drop * 0.9;
    const x = stepX(i), top = stepTop(i) + dy;
    if (drop < 1) {
      out.push(<g key={`s${i}`} opacity={op}>{spriteRects("woodStep", x, top, 1)}{R("f", x, top + STEP_H, STEP_W, GROUND - stepTop(i) - STEP_H, "#5C4028")}{R("g", x, top + STEP_H, 2, GROUND - stepTop(i) - STEP_H, "#7A5637", 0.7)}</g>);
      if (s.cracks && i <= 2) out.push(R(`k${i}a`, x + 3, top + 1, 1, 3, P.crack), R(`k${i}b`, x + 5, top + 2, 1, 2, P.crack), R(`k${i}c`, x + 2, top + 4, 2, 1, P.crack));
      if (drop) for (let k = 0; k < 4; k++) out.push(R(`p${i}${k}`, x + 1 + k * 2, top + 6 + k * 3 + dy * 0.4, 1, 1, "#5C4028", op));
    }
    if (i === N) out.push(<g key="flag">{spriteRects("flag", x + STEP_W - 2, top - 6, 1)}</g>);
  }
  if (s.rise > 0) {
    const H = 44 * TS, baseY = GROUND - H + 3, y = baseY + (1 - s.rise) * (H + 4) + (s.lean ?? 0) * 3;
    out.push(<g key="tree" clipPath="url(#mq-story-ground)">{spriteRects("bramblehorn", TX, y, TS)}</g>);
    if (s.rise >= 1) out.push(R("e0", TX + 7 * TS, y + 11 * TS, TS, TS * 0.6, P.amberL, 0.9), R("e1", TX + 18 * TS, y + 11 * TS, TS, TS * 0.6, P.amberL, 0.9));
    if (s.rise < 1) for (let k = 0; k < 8; k++) out.push(R(`l${k}`, TX - 4 + k * 6, GROUND - 2 - ((k * 5) % 9) * s.rise, 2, 2, P.loam, 1 - s.rise));
  }
  const kx = 6, ky = GROUND - 12;
  out.push(<g key="knight">{spriteRects("knight", kx, ky, 1)}</g>);
  if (s.seedGlow !== undefined) out.push(R("seed", kx + 11, ky + 6, 2, 2, P.seed), R("glow", kx + 10, ky + 5, 4, 4, P.seed, 0.25 + 0.25 * Math.sin(s.seedGlow * 6.28)));
  if (s.ghost) {
    const g = s.ghost, gx = (g.step === 0 ? 10 : stepX(g.step)) - 1, gy = stepTop(g.step) - 12 - g.lift;
    out.push(<g key="ghost">{spriteRects("ghostKnight", gx, gy, 1, 0.7)}</g>);
  }
  if (s.taunt && kind === "taunt" && caption) out.push(<Bubble key="taunt" kind="taunt" text={caption} x={96} y={1} w={60} tailX={126} />);
  if (s.thought && kind === "thought" && caption) out.push(<Bubble key="thought" kind="thought" text={caption} x={4} y={38} w={70} tailX={14} />);
  return (
    <svg viewBox="0 0 160 100" preserveAspectRatio="xMidYMid meet" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
      <defs><clipPath id="mq-story-ground"><rect x="0" y="0" width="160" height={GROUND + 1} /></clipPath></defs>
      {out}
    </svg>
  );
}

/** One story picture at progress u. Speech/thought beats pass their caption so the bubble is drawn in the scene too. */
export function StoryPicture({ picture, u, caption, kind }: { picture: string; u: number; caption?: string; kind?: StoryBeatKind }) {
  const scene = STORY_SCENES[picture];
  if (!scene) return <svg viewBox="0 0 160 100" aria-hidden="true" focusable="false"><rect width="160" height="100" fill={P.sky} /></svg>;
  return <BrambleScene s={scene.pose(u)} caption={caption} kind={kind} />;
}

// ---------- hooks ----------
function useMedia(query: string, initial = false) {
  const [matches, setMatches] = useState(initial);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const update = () => setMatches(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, [query]);
  return matches;
}

/** True under 640px, where the story strip is a card over the editor rather than the combat log's contents. */
export function useStoryOverlay() {
  return useMedia("(max-width: 639px)");
}

// ---------- intro player ----------
export function StoryStrip({ title, beats, onDone, testId = "story-strip", renderPicture, sceneControls = false, forceOverlay = false, formatCaption }: { title: string; beats: StoryBeat[]; onDone: () => void; testId?: string; renderPicture?: (index: number, u: number) => ReactNode; sceneControls?: boolean; forceOverlay?: boolean; /** e.g. `code` spans (Hashbury captions); default: the caption as plain text. */ formatCaption?: (caption: string) => ReactNode }) {
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  const phoneOverlay = useStoryOverlay();
  const overlay = forceOverlay || phoneOverlay;
  const sectionRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!overlay || !sceneControls) return;
    const previous = document.activeElement as HTMLElement | null;
    const timer = window.setTimeout(() => sectionRef.current?.querySelector<HTMLButtonElement>("button")?.focus(), 0);
    return () => { window.clearTimeout(timer); if (previous?.isConnected) previous.focus(); };
  }, [overlay, sceneControls]);
  const total = useMemo(() => totalMs(beats), [beats]);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [mounted, setMounted] = useState(false);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const lastRef = useRef(0);
  useEffect(() => { setMounted(true); }, []);

  // Timed playback: a rAF loop adds the real elapsed time, so the beat plan is honoured on any refresh rate.
  const run = !reduced && playing;
  useEffect(() => {
    if (!run) return;
    let raf = 0;
    lastRef.current = 0;
    const tick = (now: number) => {
      // Read the previous timestamp here, not inside the updater: React may run updaters later, after it moved on.
      const elapsed = lastRef.current ? now - lastRef.current : 0;
      if (elapsed > 0) setT((current) => current + elapsed);
      lastRef.current = now;
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [run]);
  useEffect(() => {
    if (t < total || total <= 0) return;
    if (sceneControls) { setPlaying(false); setT(total - 1); }
    else doneRef.current();
  }, [t, total, sceneControls]);

  const at = beatAt(beats, Math.min(t, Math.max(0, total - 1)));
  const beat = beats[at.index];
  const u = reduced ? STILL_U : at.u;
  const jumpTo = (index: number) => {
    setPlaying(false);
    // Manual navigation lands on a readable still; Pause itself freezes the exact current frame.
    setT(beats.slice(0, index).reduce((sum, item) => sum + item.ms, 0) + beats[index].ms * STILL_U);
  };
  const next = useCallback(() => {
    const start = nextBeatStart(beats, t);
    if (start >= total) doneRef.current(); else setT(start);
  }, [beats, t, total]);
  const skip = useCallback(() => doneRef.current(), []);

  const body = (
    <section ref={sectionRef} onKeyDown={event => {
      if (!sceneControls) return;
      if (event.key === "Escape") { event.preventDefault(); skip(); }
      if (event.key === "ArrowRight") { event.preventDefault(); jumpTo(Math.min(beats.length - 1, at.index + 1)); }
      if (event.key === "ArrowLeft") { event.preventDefault(); jumpTo(Math.max(0, at.index - 1)); }
      if (event.key === "Tab" && overlay) {
        const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
        if (event.shiftKey && document.activeElement === buttons[0]) { event.preventDefault(); buttons.at(-1)?.focus(); }
        else if (!event.shiftKey && document.activeElement === buttons.at(-1)) { event.preventDefault(); buttons[0]?.focus(); }
      }
    }} className={`mq-story ${overlay ? "mq-story--card" : ""}`} data-testid={testId} aria-label={`Story: ${title}`} role={overlay ? "dialog" : undefined} aria-modal={overlay ? true : undefined} data-beat={at.index} data-placement={overlay ? "overlay" : "log"}>
      <div className="mq-story__head">
        <b>▶ Story · {title}</b>
        <button type="button" className="mq-btn mq-btn--secondary mq-notch mq-story__btn" onClick={skip} autoFocus={overlay}>Skip</button>
      </div>
      <div className="mq-story__stage">
        {renderPicture ? renderPicture(at.index, u) : <StoryPicture picture={beat.picture} u={u} caption={beat.kind ? beat.caption : undefined} kind={beat.kind} />}
      </div>
      <p className={`mq-story__caption ${beat.kind ? `is-${beat.kind}` : ""}`} aria-live="polite" data-testid="story-caption">
        {beat.kind ? <q>{beat.caption}</q> : formatCaption ? formatCaption(beat.caption) : beat.caption}
      </p>
      <div className="mq-story__beats" aria-hidden="true">{beats.map((_, k) => <i key={k} className={k < at.index ? "is-done" : k === at.index ? "is-on" : ""} />)}</div>
      <div className="mq-story__foot">
        <span>{sceneControls ? `Scene ${at.index + 1} of ${beats.length}` : reduced ? `Beat ${at.index + 1} of ${beats.length}` : overlay ? "Plays once, the first time you open this quest." : "Plays once in the combat log; the editor is yours."}</span>
        <span className="flex flex-wrap gap-2">
          {sceneControls ? <>
            <button type="button" className="mq-btn mq-btn--secondary mq-notch mq-story__btn" disabled={at.index === 0} onClick={() => jumpTo(at.index - 1)}>◀ Back</button>
            {!reduced ? <button type="button" className="mq-btn mq-btn--secondary mq-notch mq-story__btn" onClick={() => { if (!playing && t >= total - 1) jumpTo(at.index); setPlaying(p => !p); }} aria-pressed={!playing}>{playing ? "⏸ Pause" : "▶ Play"}</button> : null}
            <button type="button" className="mq-btn mq-btn--secondary mq-notch mq-story__btn" onClick={() => at.index === beats.length - 1 ? doneRef.current() : jumpTo(at.index + 1)}>{at.index === beats.length - 1 ? "Done" : "Next ▶"}</button>
          </> : reduced
            ? <button type="button" className="mq-btn mq-btn--secondary mq-notch mq-story__btn" onClick={next}>Next ▶</button>
            : <button type="button" className="mq-btn mq-btn--secondary mq-notch mq-story__btn" onClick={() => setPlaying((p) => !p)} aria-pressed={!playing}>{playing ? "⏸ Pause" : "▶ Play"}</button>}
        </span>
      </div>
    </section>
  );
  if (overlay && mounted) return createPortal(<div className="mq-story-overlay" data-testid="story-overlay">{body}</div>, document.body);
  return body;
}

// ---------- illustrated statement ----------
export function IllustratedStatement({ panels, example, submitLabel = "Submit" }: { panels: StoryPanel[]; example?: StoryExample[] | null; submitLabel?: string }) {
  return (
    <div className="mq-statement" data-testid="illustrated-statement">
      <p className="mq-statement__kicker">The problem, in pictures</p>
      <div className="mq-statement__panels">
        {panels.map((panel, i) => (
          <figure key={i} className="mq-statement__panel" data-testid="story-panel">
            <div className="mq-story__stage"><StoryPicture picture={panel.picture} u={1} /></div>
            <figcaption>{panel.caption}</figcaption>
          </figure>
        ))}
      </div>
      {example && example.length > 0 ? (
        <div className="mq-statement__example" data-testid="story-example">
          {example.map((line, i) => <div key={i}><code>{line.call} → {line.result}</code>{line.note ? <span className="mq-statement__note">· {line.note}</span> : null}</div>)}
        </div>
      ) : null}
      <p className="mq-statement__links"><span>Full text: Quest Notebook › Question</span><span aria-hidden="true">·</span><span>Run basic checks the examples; {submitLabel} runs every test.</span></p>
    </div>
  );
}
