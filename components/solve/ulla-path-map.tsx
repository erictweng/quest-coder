import { ullaMapPose } from "../../lib/ulla-paths";

/** One entrance and a fixed cave: movement rules come before the memoization technique. */
export function UllaPathMap({ action, u }: { action: string; u: number }) {
  const p = ullaMapPose(action, u), six = p.rows === 6, ledger = action === "notebook";
  const x = (r: number, c: number) => 80 + (c - r / 2) * (six ? 18 : 40);
  const y = (r: number) => 17 + r * (six ? 9 : 24);
  const known = ["route-right", "notebook", "cave-six"].includes(action);
  const label = (key: string, px: number, py: number, value: string, fill = "#F3E9D2", size = 5) => <text key={key} x={px} y={py} textAnchor="middle" fill={fill} fontSize={size} style={{ fontFamily: "ui-monospace, monospace" }}>{value}</text>;
  const from = p.nodes[p.segment], to = p.nodes[Math.min(p.nodes.length - 1, p.segment + 1)];
  return <g data-testid="ulla-path-map" data-rows={p.rows} data-position={p.position} data-route={p.route} data-count={known ? p.count : "unknown"}>
    <rect width="160" height="100" fill="#171720" />
    {Array.from({ length: p.rows }, (_, i) => i + 1).flatMap(r => Array.from({ length: r + 1 }, (_, c) => [c - 1, c].filter(pc => pc >= 0 && pc < r).map(pc => <path key={`${r}-${c}-${pc}`} d={`M${x(r-1,pc)} ${y(r-1)}L${x(r,c)} ${y(r)}`} stroke="#A58A61" strokeWidth="1.3" />)))}
    {p.route && <path data-testid="ulla-route" d={p.nodes.map((n, i) => `${i ? "L" : "M"}${x(n.row,n.position)} ${y(n.row)}`).join(" ")} fill="none" stroke="#8BE29E" strokeWidth="3" />}
    {Array.from({ length: p.rows + 1 }, (_, r) => Array.from({ length: r + 1 }, (_, c) => {
      const cave = r === p.rows && c === p.position;
      return <g key={`${r}-${c}`}><rect x={x(r,c)-3} y={y(r)-3} width="6" height="6" fill={cave ? "#F2C14E" : "#F3E9D2"}/>{r===p.rows&&label(`pos-${c}`,x(r,c),y(r)+9,String(c),"#CFC4AC",4)}</g>;
    }))}
    {p.route && <rect data-testid="ulla-traveller" x={x(from.row,from.position)+(x(to.row,to.position)-x(from.row,from.position))*p.fraction-2} y={y(from.row)+(y(to.row)-y(from.row))*p.fraction-2} width="4" height="4" fill="#FFF3C4" stroke="#1E6B3A" strokeWidth="1" />}
    {label("entrance",80,7,"ENTRANCE (0, 0)")}
    {label("row",14,y(p.rows)+1,`row ${p.rows}`,"#CFC4AC",4)}
    {label("cave",80,six?85:80,`CAVE (${p.rows}, ${p.position})${known ? `: ${p.count} routes` : ""}`,"#FFDF8C",5)}
    {ledger ? <><rect x="27" y="84" width="106" height="14" fill="#F3E9D2"/>{label("ledger",80,90,"Notebook: (2, 1) = 2","#2A1C10",4.5)}{label("reuse",80,96,"Saved answer. No recount!","#2A1C10",4.5)}</> : label("rule",80,95,six?"3 left + 3 right; 20 orders":action==="route-left"?"left, then right: route 1":action==="route-right"?"right, then left: route 2":action==="movement"?"Down-left or down-right ONLY":"How many journeys reach the cave?","#8BE29E",4.7)}
    {action==="route-right"&&label("sum",130,42,"1 + 1 = 2","#FFDF8C",4.5)}
  </g>;
}
