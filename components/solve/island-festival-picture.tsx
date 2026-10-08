"use client";
import { createElement, type CSSProperties, type ReactNode } from "react";
import { spriteRects } from "../medieval/sprites";
import type { FestivalScene } from "../../lib/island-festival";
import art from "../../content/teaching/island-festival-art.json";

type Primitive = { tag: string; attrs: Record<string, string>; text: string; children: Primitive[] };
const drawings = art as unknown as Record<string, Primitive[][]>;
const allowed = new Set(["g", "rect", "path", "circle", "polyline", "text"]);
const names: Record<string, string> = { "class": "className", "stroke-width": "strokeWidth", "font-family": "fontFamily", "font-size": "fontSize", "text-anchor": "textAnchor" };
const clamp = (v: number) => Math.max(0, Math.min(1, v));
/** Object motion uses the StoryStrip clock, not CSS timers: Pause freezes geometry exactly. */
function primitive(node: Primitive, key: number, u: number): ReactNode {
  if (!allowed.has(node.tag)) return null;
  const attrs: Record<string, string | number | CSSProperties> = {};
  for (const [name, value] of Object.entries(node.attrs)) {
    if (name !== "style") attrs[names[name] ?? name] = value;
  }
  const c = node.attrs.class ?? "", t = clamp(u * 2), wave = Math.sin(t * Math.PI * 2);
  if (c === "push-chest") attrs.transform = `translate(${-40 + 60 * t} 0)`;
  if (c === "turn-slate") attrs.transform = `rotate(${180 * (1 - t)} 473 78)`;
  if (c === "walking-boot" || c.includes("walking-boot")) {
    const n = (name: string) => Number(node.attrs.style?.match(new RegExp(`${name}:(-?[0-9.]+)`))?.[1] ?? 0);
    const points = [[0,0],[36,0],[72,0],[72,-30],[36,-30]];
    const p = c.includes("rrul") ? points[Math.min(4, Math.floor(t * 5))] : [n("--dx") * t, n("--fromdy") * (1-t) + n("--dy") * t];
    attrs.transform = `translate(${p[0]} ${p[1]})`;
  }
  if (c === "quill-write") attrs.transform = `translate(${-25 * wave} ${6 * wave})`;
  if (c === "fan-wave") attrs.transform = `rotate(${12 * wave} 220 118)`;
  if (c === "license-flip") attrs.transform = `rotate(${-30 + 42*t} 510 105)`;
  if (c === "new-score") { attrs.opacity = t; attrs.transform = `translate(0 ${-18*(1-t)})`; }
  if (c === "torn-score" || c === "snipped-digit") attrs.transform = `translate(${-40*(1-t)} ${-40*(1-t)})`;
  if (c === "trace-path") { attrs.strokeDasharray = 400; attrs.strokeDashoffset = 400*(1-t); }
  if (c === "cow") attrs.transform = `translate(${-70+90*t} 60)`;
  if (c === "wide-placard") attrs.transform = `translate(${-50+32*t} 0)`;
  return createElement(node.tag, { ...attrs, key }, node.text || null, ...node.children.map((child,i) => primitive(child,i,u)));
}
const character = { dragon: "marigold", walk: "wobblesworth", masquerade: "herald", joust: "herald", goblin: "goblin", dock: "villager" } as const;
const labels = { dragon: "Marigold’s cave", walk: "Wobblesworth’s lane", masquerade: "Lady Featherwhistle’s preparations", joust: "Herald Pip’s tournament desk", goblin: "Grizzle’s optional stall", dock: "Puddlewick dock" };
export function FestivalPicture({ id, index, scene, u }: { id: string; index: number; scene: FestivalScene; u: number }) {
  const dock = scene.stage === "dock", phase = scene.phase, t = clamp(u*1.5);
  const sailing = phase === "sailaway" ? 235*t : phase === "harbour" ? -100 : phase === "arrive" ? 130*(1-t) : 0;
  const helperX = phase === "board" ? 245+150*t : phase === "sailaway" || phase === "harbour" ? 395+sailing : 245;
  const programme = phase === "programme-flight";
  return <div className="mq-festival-picture" data-testid="festival-picture" data-stage={scene.stage} data-scene={index} data-phase={phase} data-u={u.toFixed(3)}>
    <svg viewBox="0 0 600 290" role="img" aria-label={scene.action} shapeRendering="crispEdges">
      <rect width="600" height="290" fill={scene.stage === "joust" ? "#433945" : "#334b51"}/>
      <circle cx="530" cy="45" r="24" fill="#e5c783"/>
      <rect y="205" width="600" height="85" fill={dock ? "#436c81" : "#596645"}/>
      {scene.stage === "dragon" ? <path d="M0 200V50L60 16 115 55 150 200z" fill="#343136"/> : <g opacity=".65"><path d="M25 165V60h90v105z" fill="#8a755a"/><path d="M15 60l55 -38 55 38z" fill="#705035"/></g>}
      <path d="M10 24q280 35 570 0" stroke="#d4b673" fill="none" strokeWidth="3"/>
      {[50,120,190,260,330,400,470].map((x,i)=><path key={x} d={`M${x} 32l12 22 12 -22z`} fill={i%2 ? "#d7a967" : "#b57b91"}/>)}
      <text x="300" y="24" textAnchor="middle" fill="#fff1cb" fontSize="13">{phase === "harbour" ? "FIRST CAMPAIGN CITY" : scene.stage === "joust" ? "SUNSET TOURNAMENT" : "PUDDLEWICK · FESTIVAL DAY"}</text>
      {dock ? <>
        {phase === "harbour" ? <g>{[0,1,2,3,4].map(i=><rect key={i} x={350+i*43} y={i%2 ? 65 : 100} width="36" height={i%2 ? 120 : 85} fill="#c9b090" stroke="#6c6256" strokeWidth="5"/>)}</g> : null}
        <path d={phase === "harbour" ? "M350 212h250v14H350z" : "M0 212h310v14H0z"} fill="#aa8254"/>
        <g transform={`translate(${sailing} 0)`}><path d="M325 222h185l-32 38H355z" fill="#805536" stroke="#422f25" strokeWidth="5"/><path d="M415 222V94" stroke="#a78961" strokeWidth="6"/><path d="M420 100v90h68z" fill="#ead9ad"/></g>
        {phase === "farewell" ? <g>{spriteRects("marigold",25,150,1.5)}{spriteRects("wobblesworth",98,170,1.8)}{spriteRects("herald",162,174,1.8)}</g> : null}
        {phase === "welcome" ? <g>{spriteRects("villager",330,175,2)}<text x="370" y="191" fill="#fff1cb" fontSize="26">➜</text></g> : null}
        <g transform={`translate(${helperX} ${phase === "board" || phase === "sailaway" || phase === "harbour" ? 193 : 187})`}>{spriteRects("knight",0,0,2)}</g>
        <g transform={`translate(${programme ? 470-(470-helperX-25)*t : helperX+25} ${programme ? 38+140*t*t : 178}) rotate(${programme ? 300*(1-t) : 0})`}><rect width="24" height="32" fill="#eed8a9" stroke="#785638" strokeWidth="2"/><path d="M4 9h16m-16 7h16m-16 7h12" stroke="#785638" strokeWidth="2"/></g>
      </> : <>
        <g transform={`translate(${scene.animation === "enter" ? -20*(1-t) : 0} ${scene.animation === "celebrate" ? -5*Math.abs(Math.sin(t*Math.PI*2)) : 0})`}>{spriteRects(character[scene.stage],5,130,4)}</g>
        <g transform="translate(0 57)">{(drawings[id]?.[index] ?? []).map((node,i)=>primitive(node,i,u))}</g>
        {spriteRects("knight",558,167,1.7)}
      </>}
    </svg>
    <div className="mq-festival-props">{scene.props.map((p,i)=><span key={i}>{p}</span>)}</div>
    <p className="mq-festival-label">{scene.label ?? labels[scene.stage]}</p>
  </div>;
}
