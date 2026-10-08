import { ROOT_ROWS, type ForestPose } from "../../lib/forest-story";
import { spriteRects } from "../medieval/sprites";

// Original, swappable pixel placeholders; pose and layout remain independent of art.
const ART = {
  squirrel: [".....ttt..", "....tttt..", ".ee.tttt..", ".sssttt...", "ssssst....", ".ssss.....", ".ssss.....", ".ss.ss...."],
  owl: ["..f....f..", ".ffffffff.", "fwEffffEwf", "ffffbbffff", ".ffffffff.", ".ffddddff.", "..ffddff..", "..ffffff..", "...ff.ff.."],
  mole: ["..mmmmm...", ".mmmmmmm..", "mmxmmxmmp.", "mmmmmmmmpp", "mmmnnnmmp.", ".mmmmmmm..", "..mm.mm..."],
};
const PAL: Record<string, string> = { t: "#986038", e: "#FFF3C4", s: "#C28B51", f: "#8C7A66", w: "#F3E9D2", E: "#F2C14E", b: "#F5A05A", d: "#6A5A4A", m: "#796673", x: "#302434", p: "#E8C2A8", n: "#E39A8A" };
function Critter({ name, x, y, scale = 1.5 }: { name: keyof typeof ART; x: number; y: number; scale?: number }) {
  return <g transform={`translate(${x} ${y}) scale(${scale})`}>{ART[name].flatMap((row, j) => [...row].map((c, i) => c === "." ? null : <rect key={`${j}-${i}`} x={i} y={j} width="1" height="1" fill={PAL[c]} />))}</g>;
}
const Label = ({ x, y, children, fill = "#FFF3C4", size = 5.5 }: { x: number; y: number; children: React.ReactNode; fill?: string; size?: number }) => <text x={x} y={y} textAnchor="middle" fontSize={size} fill={fill} style={{ fontFamily: "ui-monospace, monospace" }}>{children}</text>;
const nx = (r: number, c: number) => 77 + (c - r / 2) * 23;
const ny = (r: number) => 17 + r * 16;
function Lattice({ s }: { s: ForestPose }) {
  const edges = s.action === "edges", parents = ["parents", "output"].includes(s.action), memo = s.action === "memo";
  return <>
    {ROOT_ROWS.slice(0, 5).flatMap((row, r) => row.map((_, c) => <g key={`edge-${r}-${c}`}>
      {r > 0 && c > 0 && <path d={`M${nx(r - 1, c - 1)} ${ny(r - 1)}L${nx(r, c)} ${ny(r)}`} stroke="#7A5637" />}
      {r > 0 && c < r && <path d={`M${nx(r - 1, c)} ${ny(r - 1)}L${nx(r, c)} ${ny(r)}`} stroke="#7A5637" />}
    </g>))}
    {ROOT_ROWS.slice(0, 5).flatMap((row, r) => row.map((v, c) => <g key={`${r}-${c}`}>
      <rect x={nx(r, c) - 5} y={ny(r) - 5} width="10" height="10" fill={(edges && (c === 0 || c === r)) || (parents && ((r === 4 && c === 2) || (s.u > .3 && r === 3 && (c === 1 || c === 2)))) || (memo && r === 2 && c === 1) ? "#8BE29E" : "#F3E9D2"} />
      <Label x={nx(r, c)} y={ny(r) + 2} fill="#2A1C10">{edges ? c === 0 || c === r ? 1 : "?" : v}</Label>
    </g>))}
    {ROOT_ROWS.slice(0, 5).map((_, r) => <Label key={r} x={10} y={ny(r) + 2} size={4.5}>r={r}</Label>)}
    <Label x={78} y={96}>{parents ? "(4,2): 3 + 3 = 6" : memo ? "(2,1) = 2 • reuse" : edges ? "c == 0 or c == r: 1" : "fork (r=4, c=2)"}</Label>
    {memo && <g transform={`translate(${s.u > .5 ? -5 : 0} 0)`}><rect x="126" y="29" width="32" height="24" fill="#F3E9D2"/><Label x={142} y={39} fill="#2A1C10" size={4}>(2,1):2</Label><Label x={142} y={47} fill="#2A1C10" size={4}>saved ✓</Label></g>}
    <Critter name="owl" x={135} y={8} scale={1.4} />
  </>;
}
function ChalkMap({ s }: { s: ForestPose }) {
  return <>{ROOT_ROWS.slice(0, s.rows).flatMap((row, r) => row.map((v, c) => {
    const x = 82 + (c - r / 2) * 18, y = 15 + r * 11;
    return <g key={`${r}-${c}`}><rect x={x - 7} y={y - 5} width="14" height="9" fill={r === s.rows - 1 ? "#FFF3C4" : "#F3E9D2"}/><Label x={x} y={y + 2} fill="#2A1C10">{s.action === "sum" && r === 2 && c === 1 && s.u < .5 ? "?" : v}</Label></g>;
  }))}
    {s.action === "sum" && <><path d="M73 31L80 33M91 31L84 33" stroke="#8BE29E" strokeWidth="2"/><Label x={83} y={53}>1 + 1 = 2</Label></>}
    {s.action === "base" && <Label x={83} y={33}>row 0 = [1]</Label>}
  </>;
}
export function ForestStoryScene({ s }: { s: ForestPose }) {
  const diagram = s.actor === "ulla" && ["fork", "parents", "edges", "memo", "output"].includes(s.action);
  return <svg viewBox="0 0 160 100" shapeRendering="crispEdges" aria-hidden="true" focusable="false" data-testid="forest-story-scene" data-actor={s.actor} data-action={s.action}>
    <rect width="160" height="100" fill="#120E0A" />
    {Array.from({ length: 9 }, (_, i) => <g key={i}><rect x={i * 19} y="12" width="14" height={18 + i % 3 * 5} fill="#262B27"/><rect x={i * 19 + 5} y="31" width="4" height="55" fill="#2B1F14"/></g>)}
    <rect y="86" width="160" height="14" fill="#382719"/>
    {diagram ? <Lattice s={s} /> : <>
      {spriteRects("knight", s.playerX, 72, 1.2)}
      {s.actor === "pip" && <>
        <rect x="44" y="80" width="103" height="6" fill="#7A5637" />
        {[2, 5, 1].map((n, k) => { const x = k === 0 ? s.actorX : 62 + k * 32, chatter = s.action === "chatter", y = 65 + (chatter ? Math.sin(s.u * 22 + k * 2) * 2 : 0); return <g key={k}>
          <Critter name="squirrel" x={x} y={y} scale={k === 2 ? 1.25 : 1.5} />
          {k === 0 && <><rect x={x + 1} y={y + 1} width="5" height="2" fill="#F3E9D2"/><rect x={x} y={y + 6} width="6" height="2" fill="#8BE29E"/></>}
          <rect x={x + 9} y={y - (s.action === "hello" || chatter ? 5 : 1)} width="5" height="7" fill="#986038" />
          <rect x={x + 3} y={y + 8} width="4" height="3" fill="#C9A24E" />
          {k === 2 && chatter && <><rect x={x} y={y + 2} width="3" height="4" fill="#E8C2A8"/><rect x={x + 6} y={y + 2} width="3" height="4" fill="#E8C2A8"/></>}
          {chatter && <Label x={x + 5} y={48 + k % 2 * 8}>{["Mine!", "And mine!", "…"][k]}</Label>}
          {Array.from({ length: n }, (_, a) => <rect key={a} x={57 + k * 32 + a % 3 * 4} y={81 - Math.floor(a / 3) * 3} width="3" height="3" fill="#C9A24E"/>)}
          {["piles", "ask", "empty", "return", "output"].includes(s.action) && <Label x={62 + k * 32} y={61}>{n}</Label>}
        </g>; })}
        {s.action === "protect" && <rect x={s.actorX - s.hand * 5} y="72" width="9" height="2" fill="#E8C2A8"/>}
        {s.action === "ask" && <Label x={s.tokenX} y={s.tokenY}>?</Label>}
        {s.action === "return" && <Label x={s.tokenX} y={s.tokenY}>{s.answer}</Label>}
        {s.action === "empty" && <Label x={128} y={41}>[] → 0</Label>}
        <Label x={90} y={96}>{s.action === "output" ? "2 + 6 = 8 acorns" : ["piles", "ask", "empty", "return"].includes(s.action) ? "acorns = [2, 5, 1]" : "Grandmother Pip & family"}</Label>
        {s.action === "approach" && <Label x={85} y={20}>Only road → Heartwood</Label>}
      </>}
      {s.actor === "ulla" && <>
        <rect x="106" y="29" width="50" height="5" fill="#7A5637"/><rect x="98" y="75" width="23" height="11" fill="#7A5637"/>
        <g transform={`translate(${s.actorX} ${s.actorY}) rotate(${s.action === "bonk" ? (s.u < .45 ? -18 * s.u / .45 : 12 * (1 - s.u)) : 0} 7 7)`}>
          <rect x="-4" y={4 + s.wing} width="7" height="3" fill="#8C7A66"/><rect x="13" y={4 - s.wing} width="7" height="3" fill="#8C7A66"/>
          <Critter name="owl" x={0} y={0}/>
          <path d={`M2 ${5 - (s.action === "stump" ? s.hand : 0)}h11`} stroke="#FFF3C4"/>
          {s.action === "bonk" && s.u > .4 && s.u < .7 && <Label x={18} y={-3}>✦</Label>}
        </g>
        <rect x="51" y="59" width="3" height="27" fill="#7A5637"/><rect x="39" y="57" width="47" height="9" fill="#F3E9D2"/><Label x={62} y={63} fill="#2A1C10" size={4.5}>Mallow's →</Label>
        {s.action === "sign" && <path d={`M37 78L${43 + s.hand * 10} 65`} stroke="#E8C2A8" strokeWidth="2"/>}
        {["sign", "request"].includes(s.action) && <><rect x="87" y="76" width="17" height="10" fill="#F3E9D2"/><Label x={96} y={82} fill="#2A1C10" size={3.5}>notes</Label></>}
      </>}
      {s.actor === "mallow" && <>
        <ChalkMap s={s}/>
        {s.action === "unveil" && <rect x={38 + s.hand * 107} y="6" width={107 * (1 - s.hand)} height="67" fill="#674B38"/>}
        <Critter name="mole" x={s.actorX} y={s.actorY} scale={2}/>
        {s.action === "catch" && <><rect x="121" y={8 + s.fall * 59} width="4" height="4" fill="#8A8F9C"/><rect x={123 - s.hand * 5} y="72" width="11" height="3" fill="#E8C2A8"/></>}
        {s.action === "erase" && Array.from({ length: 16 }, (_, i) => <rect key={i} x={36 + i * 7} y={12 + ((i * 7) % 15) + s.fall * 62} width="5" height="7" fill="#7A5637" opacity={1 - Math.max(0, s.u - .8) * 5}/>)}
        {s.action === "brush" && <path d={`M135 73L${77 + s.hand * 12} 20`} stroke="#E8C2A8" strokeWidth="3"/>}
        {s.action === "chalk" && <rect x={125 - s.hand * 85} y="76" width="5" height="2" fill="#F3E9D2"/>}
        <Label x={83} y={96}>{s.action === "output" ? "row 5: [1,5,10,10,5,1]" : "Old Mallow's chalk map"}</Label>
      </>}
    </>}
  </svg>;
}
