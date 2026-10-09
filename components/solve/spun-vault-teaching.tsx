"use client";

import { useEffect, useRef, useState } from "react";
import { vaultPose, type VaultFrame, type VaultLesson } from "../../lib/spun-vault-teaching";
import { withCode } from "./question-card";

/** Typed React port of the approved Odo, Mimic and chest geometry. */
export function SpunVaultScene({ frame: f, previous = f, u = 1 }: { frame: VaultFrame; previous?: VaultFrame; u?: number }) {
  const stage = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState(320);
  useEffect(() => {
    const el = stage.current; if (!el) return;
    const observer = new ResizeObserver(() => setAvailable(el.clientWidth)); observer.observe(el);
    setAvailable(el.clientWidth); return () => observer.disconnect();
  }, []);
  const width = Math.max(280, available, f.nums.length * 45 + 60);
  const p = vaultPose(f, previous, u, width), chestWidth = Math.min(56, 480 / f.nums.length);
  return <div className="mq-vault-teaching-scene" data-testid="spun-vault-scene">
    <div ref={stage} className="mq-vault-teaching-scroll" tabIndex={0} role="region" aria-label="Chest diagram; wide rows scroll sideways">
      <svg viewBox={`0 0 ${width} 350`} style={{ width }} role="img" aria-label="Chests at fixed zero-based positions">
        <rect width={width} height="350" fill="#242833" /><path d={`M0 235H${width}`} stroke="#75634f" strokeWidth="5" />
        <text x="16" y="25" fill="#f1e2bf" fontSize="14">{f.target === undefined ? "Input values" : `Target VALUE: ${f.target}`} · Lockpicks: <tspan data-spent>{p.spent}</tspan> / {f.budget}</text>
        <text x="16" y="49" fill="#c6c4ba" fontSize="13">Values = ledger · ✓ = paid read.</text>
        {p.chests.map(c => <g key={c.i} data-vault-chest={c.i} data-value={c.value} data-open={c.open && c.progress >= 1} data-dim={c.dim} transform={`translate(${c.x} ${c.y})`} opacity={c.dim ? .36 : 1}>
          <text y="-24" fill="#f1e2bf" textAnchor="middle" fontSize="17">{c.value}</text>
          <rect x={-chestWidth / 2} width={chestWidth} height="35" fill="#875a35" stroke="#e0b762" strokeWidth="2" />
          <g data-vault-lid transform={`translate(0 ${c.open ? -18 * c.progress : 0}) rotate(${c.open ? -12 * c.progress : 0})`}><rect x={-chestWidth / 2} y="-5" width={chestWidth} height="12" fill="#a97743" stroke="#e0b762" strokeWidth="2" /></g>
          <rect x="-3" y="9" width="6" height="12" fill="#f3cf6d" />
          {c.open && c.progress >= 1 ? <text y="28" textAnchor="middle" fill="#fff0bc" fontSize="16">✓</text> : null}
        </g>)}
        {/* Position labels are fixed even during an explicit new-input spin. */}
        {f.nums.map((_, i) => <text key={i} data-vault-position={i} x={p.x(i)} y="216" textAnchor="middle" fill="#eee1c7" fontSize="15">{i}</text>)}
        <text x="16" y="245" fill="#c6c4ba" fontSize="13">POSITION · starts at 0</text>
        {(["lo", "mid", "hi"] as const).map((key, j) => f[key] !== undefined ? <g key={key} data-vault-marker={key} transform={`translate(${p.x(f[key]!)} ${70 + j * 18})`}><text textAnchor="middle" fill={["#8fe0af", "#f6d77b", "#aacfff"][j]} fontSize="15">{key}={f[key]}</text></g> : null)}
        {p.pointer !== null ? <path data-vault-pointer transform={`translate(${p.pointer} 145)`} d="M-7 -9L0 0 7-9" fill="none" stroke="#ffe59a" strokeWidth="4" /> : null}
        <g data-vault-character={f.character} transform={`translate(${p.characterX} ${p.characterY})`} shapeRendering="crispEdges">
          {f.character === "king" ? <>
            <rect x="-29" y="23" width="58" height="38" fill="#834257" stroke="#e2b75c" strokeWidth="3" />
            <g transform={`translate(0 ${-p.arm / 3})`}><path d="M-30 21v-14h60v14z" fill="#a76478" stroke="#e2b75c" strokeWidth="3" /><path d="M-18 6v-17l10 7 8-13 8 13 10-7V6z" fill="#eac45e" /><path d="M-19 21l5 10 5-10m14 0 5 10 5-10" fill="#fff2cc" /></g>
            <rect x="-18" y="37" width="8" height="5" fill="#fff2cc" /><rect x="10" y="37" width="8" height="5" fill="#fff2cc" />
          </> : <>
            <path d="M-12 0h24v22h-24z" fill="#e6b482" stroke="#241a25" strokeWidth="3" /><path d="M-18 23h36v30h-36z" fill="#5b927b" stroke="#241a25" strokeWidth="3" /><path d="M-12 54v13m24-13v13" stroke="#d8cbaa" strokeWidth="8" /><path d={`M17 29l${p.arm} -13`} stroke="#e6b482" strokeWidth="8" /><rect x="-8" y="8" width="4" height="4" /><rect x="4" y="8" width="4" height="4" /><path d="M-15 0v-13h30v13" fill="#647f9e" />
          </>}
          <text y="75" textAnchor="middle" fill="#f1e2bf" fontSize="15">{f.character === "king" ? "Mimic King" : "Odo"}</text>
        </g>
        {f.motion?.type === "picks" ? <path data-vault-pick transform={`translate(${p.pickX} ${p.pickY}) rotate(${p.pickAngle})`} d="M0 0h30v7" stroke="#ffe59a" strokeWidth="4" fill="none" /> : null}
      </svg>
    </div>
    {f.result !== undefined ? <p className="mq-vault-return" data-testid="spun-vault-return" aria-live="polite">Return <code>{String(f.result)}</code>{f.result === -1 ? " · not found" : typeof f.result === "number" ? " · position" : " · decision"}</p> : null}
  </div>;
}

/** Opt-in public operations, independent of the real runner and progression. */
export function SpunVaultWorkedExample({ lesson, onDone }: { lesson: VaultLesson; onDone: () => void }) {
  const [example, setExample] = useState(0), [index, setIndex] = useState(0), [u, setU] = useState(1);
  const [playing, setPlaying] = useState(false), [reduced, setReduced] = useState(false);
  const frames = lesson.examples[example].frames;
  useEffect(() => { const mq = matchMedia("(prefers-reduced-motion: reduce)"); const update = () => { setReduced(mq.matches); if (mq.matches) { setPlaying(false); setU(1); } }; update(); mq.addEventListener("change", update); return () => mq.removeEventListener("change", update); }, []);
  useEffect(() => {
    if (!playing || reduced) return;
    let raf = 0, last = 0;
    const tick = (now: number) => { const elapsed = last ? now - last : 0; last = now; setU(value => Math.min(1, value + elapsed / 2600)); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [playing, reduced]);
  useEffect(() => { if (!playing || u < 1) return; if (index === frames.length - 1) setPlaying(false); else { setIndex(i => i + 1); setU(0); } }, [u, index, frames.length, playing]);
  const jump = (i: number) => { setPlaying(false); setIndex(Math.max(0, Math.min(frames.length - 1, i))); setU(1); };
  const play = () => { if (playing) setPlaying(false); else if (!reduced) { if (u >= 1) setU(0); setPlaying(true); } };
  const frame = frames[index];
  return <section className="mq-vault-worked" data-testid="spun-vault-worked-example" onKeyDown={e => { if ((e.target as HTMLElement).matches("select,input")) return; if (e.key === "ArrowLeft") { e.preventDefault(); jump(index - 1); } if (e.key === "ArrowRight") { e.preventDefault(); jump(index + 1); } }}>
    <h3>Worked example · not your run</h3>
    <label>Public Run example <select value={example} onChange={e => { setPlaying(false); setExample(Number(e.target.value)); setIndex(0); setU(1); }}>{lesson.examples.map((item, i) => <option key={item.id} value={i}>{item.label}</option>)}</select></label>
    <p className="mq-vault-input"><code>{JSON.stringify(lesson.examples[example].input)}</code></p>
    <SpunVaultScene frame={frame} previous={frames[Math.max(0, index - 1)]} u={reduced ? 1 : u} />
    <p aria-live="polite">{withCode(frame.caption)}</p>{frame.detail ? <p>{withCode(frame.detail)}</p> : null}
    <p>Scene {index + 1} of {frames.length}{index === frames.length - 1 ? " · Final scene — waits for Done" : ""}</p>
    <div className="mq-vault-controls">
      <button type="button" className="mq-btn mq-btn--secondary" disabled={index === 0} onClick={() => jump(index - 1)}>Back</button>
      {!reduced ? <button type="button" className="mq-btn mq-btn--secondary" onClick={play}>{playing ? "Pause" : "Play"}</button> : null}
      <button type="button" className="mq-btn mq-btn--secondary" disabled={index === frames.length - 1} onClick={() => jump(index + 1)}>Next</button>
      <button type="button" className="mq-btn mq-btn--secondary" onClick={() => jump(0)}>Replay</button>
      <button type="button" className="mq-btn mq-btn--primary" onClick={onDone}>Done</button>
    </div>
  </section>;
}

export function SpunVaultRules({ lesson }: { lesson: VaultLesson }) {
  return <details className="mq-vault-rules"><summary>Story and illustrated rules</summary><SpunVaultScene frame={lesson.opening.at(-1)!} /><p>{withCode(lesson.opening.at(-1)!.caption)}</p><p>{withCode(lesson.opening.at(-1)!.detail ?? "")}</p></details>;
}
