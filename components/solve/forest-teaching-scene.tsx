"use client";

import { useEffect, useState } from "react";
import { forestIntroShapes, stairsShapes, treeShapes, type ForestVisual, type Shape } from "../../lib/forest-teaching";

function ShapeEl({ s }: { s: Shape }) {
  if (s.t === "rect") return <rect x={s.x} y={s.y} width={s.w} height={s.h} fill={s.fill} opacity={s.o} />;
  if (s.t === "text") return <text x={s.x} y={s.y} fontSize={s.size} fill={s.fill} textAnchor={s.anchor} fontWeight={s.weight}>{s.s}</text>;
  if (s.t === "path") return <path d={s.d} fill="none" stroke={s.stroke} strokeWidth={s.width} strokeDasharray={s.dash} opacity={s.o} />;
  const rotate = s.rotate ? ` rotate(${s.rotate.deg} ${s.rotate.cx} ${s.rotate.cy})` : "";
  return <g transform={`translate(${s.x} ${s.y}) scale(${s.scale})${rotate}`} opacity={s.o}>{s.kids.map((kid, i) => <ShapeEl key={i} s={kid} />)}</g>;
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => setReduced(media.matches);
    change();
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  return reduced;
}

/** 0 → 1 over `ms` each time `key` changes (a new worked-example frame); 1 at once under reduced motion. */
function useFrameProgress(key: string, ms: number, reduced: boolean) {
  const [state, setState] = useState({ key, u: 1 });
  useEffect(() => {
    if (reduced) { setState({ key, u: 1 }); return; }
    let raf = 0, start = 0;
    const tick = (now: number) => {
      if (!start) start = now;
      const u = Math.min(1, (now - start) / ms);
      setState({ key, u });
      if (u < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [key, ms, reduced]);
  return state.key === key ? state.u : 0;
}

/**
 * The Forest ladder's teaching pictures: Pip's oak (one nest per pair), Ulla's moths and ledger, Mallow's thorn steps,
 * and the worked examples (call trees, chalk marks). Public demonstration only; the player's own replay stays in
 * components/replay and reads the real runner timeline.
 */
export function ForestTeachingScene({ visual, caption, u }: { visual: ForestVisual; caption: string; u?: number }) {
  const reduced = useReducedMotion();
  const frameKey = visual.kind === "forest-tree" ? `${visual.mode}:${visual.upto}` : visual.kind === "forest-stairs" ? `${visual.i ?? ""}:${visual.chalk.join(",")}:${visual.route?.join(",") ?? ""}` : "intro";
  const progress = useFrameProgress(frameKey, 1600, reduced || visual.kind === "forest-intro");
  if (visual.kind === "forest-intro") {
    const shapes = forestIntroShapes(visual.actor, visual.action, u ?? 0.9);
    return <figure className="mq-forest-scene mq-forest-scene--intro" data-testid="teaching-scene" data-scene={visual.kind} data-actor={visual.actor} data-action={visual.action} aria-label={caption}>
      <svg viewBox="0 0 160 100" shapeRendering="crispEdges" role="img" aria-label={caption} focusable="false">{shapes.map((s, i) => <ShapeEl key={i} s={s} />)}</svg>
    </figure>;
  }
  const shapes = visual.kind === "forest-tree" ? treeShapes(visual, progress, reduced) : stairsShapes(visual, progress, reduced);
  const stateTitle = visual.kind === "forest-stairs" ? "chalk marks" : visual.mode === "ledger" ? "with the ledger" : visual.mode === "forgetful" ? "no ledger" : "questions waiting";
  const ledger = visual.kind === "forest-tree" ? visual.ledger : undefined;
  return <figure className="mq-forest-scene" data-testid="teaching-scene" data-scene={visual.kind} data-progress={progress === 1 ? "1" : progress.toFixed(2)} aria-label={caption}>
    <svg viewBox="0 0 360 220" shapeRendering="crispEdges" role="img" aria-label={caption} focusable="false">{shapes.map((s, i) => <ShapeEl key={i} s={s} />)}</svg>
    <div className="mq-worked__state mq-forest-state" data-testid="worked-example-state">
      <b>Program state · {stateTitle}</b>
      <div>{visual.slots.map((slot) => <span key={slot}>{slot}</span>)}</div>
      {ledger ? <div data-testid="forest-ledger">{Object.keys(ledger).length ? Object.entries(ledger).sort((a, b) => Number(a[0]) - Number(b[0])).map(([night, moths]) => <span key={night}>night {night}: {moths}</span>) : <span>ledger: empty</span>}</div> : null}
      <code>{visual.code}</code>
    </div>
  </figure>;
}
