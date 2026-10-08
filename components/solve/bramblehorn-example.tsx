"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BRAMBLEHORN_EXAMPLE, type ExampleBeat } from "../../lib/bramblehorn-example";
import { spriteRects } from "../medieval/sprites";
import { useStoryOverlay } from "./story-strip";

const X = [22, 78, 134, 190], Y = [184, 150, 116, 82];
/** Stable stairs: journeys never remove or change the counting problem. Production sprite art. */
export function BramblehornExampleScene({ beat, u, planted = false }: { beat: ExampleBeat; u: number; planted?: boolean }) {
  const route = beat.route;
  const segment = route ? Math.min(route.length - 1, Math.floor(u * route.length)) : 0;
  const v = route ? Math.min(1, u * route.length - segment) : 0;
  const from = route?.slice(0, segment).reduce((a, b) => a + b, 0) ?? 0;
  const to = from + (route?.[segment] ?? 0);
  const kx = planted ? 232 : X[from] + (X[to] - X[from]) * v;
  const ky = planted ? 82 : Y[from] + (Y[to] - Y[from]) * v - Math.sin(v * Math.PI) * 16;
  return <svg viewBox="0 0 360 220" role="img" aria-label={planted ? "The Seed growing at the Heartwood shrine" : "Three unchanged stairs from the ground to the Heartwood shrine"} shapeRendering="crispEdges" data-testid="worked-example-scene" data-progress={u}>
    <rect width="360" height="220" fill="#0B0A10"/>
    {Array.from({length: 8}, (_, i) => <g key={i}><rect x={i * 48} y="15" width="34" height="48" fill="#262B27"/><rect x={i * 48 + 12} y="40" width="9" height="150" fill="#2B1F14"/></g>)}
    <rect y="185" width="360" height="35" fill="#382719"/>
    {[1,2,3].map(i => <g key={i} data-testid={`example-stair-${i}`}><rect x={X[i]-14} y={Y[i]} width="56" height={185-Y[i]} fill="#5C4028"/><rect x={X[i]-14} y={Y[i]} width="56" height="5" fill="#C9A24E"/><text x={X[i]+12} y={Y[i]+19} fill="#FFF3C4" fontSize="11" textAnchor="middle">step {i}</text></g>)}
    <text x="28" y="205" fill="#FFF3C4" fontSize="10" textAnchor="middle">ground</text>
    <rect x="226" y="82" width="42" height="8" fill="#8A8F9C"/><rect x="237" y="90" width="20" height="95" fill="#3C3A47"/>
    <text x="246" y="52" textAnchor="middle" fill="#FFF3C4" fontSize="10">SHRINE</text>
    {spriteRects("bramblehorn", 272, 59, 2.8)}
    {route?.map((move, i) => { const a = route.slice(0,i).reduce((s,n)=>s+n,0), b = a+move; return <path key={i} d={`M${X[a]} ${Y[a]-27} Q${(X[a]+X[b])/2} ${Y[b]-52} ${X[b]} ${Y[b]-27}`} fill="none" stroke="#8BE29E" strokeWidth="3"/>; })}
    {beat.counts && beat.counts.length >= 3 && [beat.counts.length-2, beat.counts.length-3].map(source => { const dest=beat.counts!.length-1; return <g key={`count-${source}`}><path d={`M${X[source]} ${Y[source]-52} Q${X[dest]-22} ${Y[dest]-63} ${X[dest]} ${Y[dest]-50}`} fill="none" stroke="#8BE29E" strokeWidth="2"/>{u < .65 && <circle cx={X[source]+(X[dest]-X[source])*Math.min(1,u/.65)} cy={Y[source]-52+(Y[dest]-Y[source])*Math.min(1,u/.65)} r="3" fill="#FFF3C4"/>}</g>; })}
    {beat.counts && beat.counts.length >= 3 && <text x="142" y="15" textAnchor="middle" fill="#FFF3C4" fontSize="12">{beat.counts.at(-2)} + {beat.counts.at(-3)} = {u >= .65 ? beat.counts.at(-1) : "?"} ways</text>}
    {beat.counts?.map((count,i)=><g key={i}><rect x={X[i]-13} y={Y[i]-44} width="28" height="19" fill="#F3E9D2"/><text x={X[i]+1} y={Y[i]-30} textAnchor="middle" fill="#2A1C10" fontSize="13">{i === beat.counts!.length-1 && i >= 2 && u < .65 ? "?" : count}</text></g>)}
    {spriteRects("knight", kx-5, ky-18, 1.5)}
    {!planted && <rect x={kx+11} y={ky-10} width="4" height="4" fill="#8BE29E"/>}
    {planted && <g fill="#8BE29E"><rect x="253" y="65" width="3" height="17"/><rect x="245" y="68" width="8" height="4"/><rect x="256" y="61" width="8" height="4"/></g>}
    {route && <text x="163" y="210" textAnchor="middle" fill="#8BE29E" fontSize="12">{route.join(" + ")} = 3 steps</text>}
  </svg>;
}

/** Separate, user-paced teaching player. Does not read or mutate submitted replay state. */
export function BramblehornWorkedExample({ onDone }: { onDone: () => void }) {
  const overlay = useStoryOverlay();
  const [mounted, setMounted] = useState(false), [reduced, setReduced] = useState(false);
  const [index, setIndex] = useState(0), [u, setU] = useState(1), [playing, setPlaying] = useState(false);
  const last = useRef(0), close = useRef<HTMLButtonElement>(null);
  const beat = BRAMBLEHORN_EXAMPLE[index];
  // Python computes the sum before replacing the two stored counts.
  const slots = (index === 5 || index === 6) && !reduced && u < .65 ? BRAMBLEHORN_EXAMPLE[index-1].slots : beat.slots;
  useEffect(() => {
    setMounted(true);
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => { setReduced(mq.matches); if (mq.matches) { setPlaying(false); setU(1); } };
    update(); mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  useEffect(() => { if (overlay && mounted) close.current?.focus(); }, [overlay, mounted]);
  useEffect(() => {
    if (!playing || reduced) return;
    let frame = 0; last.current = 0;
    const tick = (now: number) => {
      const elapsed = last.current ? now-last.current : 0; last.current = now;
      setU(value => Math.min(1, value + elapsed/beat.ms));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, reduced, beat.ms, index]);
  useEffect(() => {
    if (!playing || u < 1) return;
    if (index === BRAMBLEHORN_EXAMPLE.length-1) setPlaying(false);
    else { setIndex(i=>i+1); setU(0); }
  }, [u, playing, index]);
  const step = (i: number) => { setPlaying(false); setIndex(i); setU(1); };
  const body = <section className={`mq-story mq-worked ${overlay ? "mq-story--card" : ""}`} data-testid="worked-example" data-beat={index} data-playing={playing} role={overlay ? "dialog" : undefined} aria-modal={overlay || undefined} aria-label="Bramblehorn worked example" onKeyDown={event => {
    if (event.key === "Escape") { event.preventDefault(); onDone(); }
    if (overlay && event.key === "Tab") {
      const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
      const first=buttons[0], last=buttons.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
  }}>
    <div className="mq-story__head"><b>Worked example · n = 3</b><button ref={close} className="mq-btn mq-btn--secondary mq-story__btn" onClick={onDone}>Skip</button></div>
    <div className="mq-story__stage"><BramblehornExampleScene beat={beat} u={reduced ? 1 : u}/></div>
    <div className="mq-worked__state" data-testid="worked-example-state"><b>{beat.slots ? "Program state · two latest counts" : "Public example · not your submitted code"}</b>{slots ? <div>{slots.map(s=><span key={s}>{s}</span>)}</div> : <p>One staircase. Separate possible journeys.</p>}{beat.code && <code>{beat.code}</code>}</div>
    <div className="mq-story__caption" aria-live="polite"><b>{beat.title}</b><p>{beat.caption}</p></div>
    <div className="mq-worked__controls">
      <button className="mq-btn mq-btn--secondary mq-story__btn" disabled={index===0} onClick={()=>step(index-1)}>← Back</button>
      <button className="mq-btn mq-btn--secondary mq-story__btn" disabled={reduced} onClick={()=>{ if (!playing && u===1) setU(0); setPlaying(p=>!p); }}>{playing ? "Pause" : "Play"}</button>
      <button className="mq-btn mq-btn--primary mq-story__btn" onClick={()=> index===BRAMBLEHORN_EXAMPLE.length-1 ? onDone() : step(index+1)}>{index===BRAMBLEHORN_EXAMPLE.length-1 ? "Done" : "Next →"}</button>
      <button className="mq-btn mq-btn--secondary mq-story__btn" onClick={()=>step(0)}>Replay</button>
      <span>{index+1} / {BRAMBLEHORN_EXAMPLE.length}{reduced ? " · Still frames" : ""}</span>
    </div>
  </section>;
  return overlay && mounted ? createPortal(<div className="mq-story-overlay">{body}</div>, document.body) : body;
}
