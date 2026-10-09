"use client";

import { memo, type ReactNode } from "react";
import { HASHBURY, HASHBURY_BOSSES, LANES, addressOf, hashWhy, stopLabel, stopOf, type HashburyBoss, type HashburyBossState, type HashburyStates } from "../../lib/hashbury";
import { gridDims, gridRuns, townSprite } from "../../lib/hashbury-sprites";
import { REGION_SLOTS } from "../../lib/world-map";
import { BOSS_SCALE, hashburyTown, routeTo } from "../../lib/hashbury-town";
import { GridSprite, PixelSprite } from "../medieval/sprites";

export type { HashburyStates } from "../../lib/hashbury";
export const hbState = (states: HashburyStates | undefined, n: number) => states?.[n] ?? { state: "soon" as const, done: 0 };
/** The boss whose door the gold route leads to: the first open one (none while everything is coming soon). */
export const openBoss = (states: HashburyStates | undefined) => HASHBURY_BOSSES.find((b) => hbState(states, b.n).state === "open") ?? null;

/**
 * What a released (or previewed) errand pack says about itself (lib/hashbury-progress.ts `HashburyErrand`, structurally).
 * When a pack exists, the map cards and the directory use its titles, LC label and per-step rewards; the static
 * lib/hashbury.ts placeholders remain only for "soon" errands.
 */
export type HashburyErrandInfo = { n: number; title: string; lc: string; difficulty: "Easy" | "Medium"; steps: { title: string; isBoss: boolean; xp: number; gold: number; shards: number }[] };
export type HashburyKeysInfo = { plates: number; townKey: boolean };
const errandOf = (errands: HashburyErrandInfo[] | undefined, n: number) => errands?.find((e) => e.n === n) ?? null;
/** "Boss: The Forged Tickets" / "Quest 1: Is It on the Wall?" → the bare title (the card adds its own labels). */
const bare = (title: string) => title.replace(/^(Quest \d+|Boss):\s*/, "");
/** The card's step list, questline title, LC label and reward totals: from the pack when it exists. */
export function errandView(n: number, errands?: HashburyErrandInfo[]) {
  const b = HASHBURY_BOSSES[n - 1], e = errandOf(errands, n);
  if (!e) return {
    title: b.title, lc: b.lc, difficulty: b.difficulty, rewards: b.rewards, bossTitle: b.boss.title,
    steps: [...b.quests.map((q, k) => ({ label: `Quest ${k + 1} · ${q.title}`, xp: q.xp })), { label: `Boss · ${b.boss.title}`, xp: b.boss.xp }]
  };
  const quests = e.steps.filter((s) => !s.isBoss), boss = e.steps.find((s) => s.isBoss);
  return {
    title: e.title, lc: e.lc || b.lc, difficulty: e.difficulty, bossTitle: boss ? bare(boss.title) : e.title,
    rewards: e.steps.reduce((sum, s) => ({ xp: sum.xp + s.xp, gold: sum.gold + s.gold, shards: sum.shards + s.shards }), { xp: 0, gold: 0, shards: 0 }),
    steps: [...quests.map((q, k) => ({ label: `Quest ${k + 1} · ${bare(q.title)}`, xp: q.xp })), ...(boss ? [{ label: `Boss · ${bare(boss.title)}`, xp: boss.xp }] : [])]
  };
}

// The static town: one SVG (sprites defined once as <symbol>s, placed with <use>) plus a few HTML labels.
const BOX = { x: 200, y: 300, w: 1600, h: 1060 };

function Symbols({ names }: { names: string[] }) {
  return (
    <defs>
      {names.map((name) => {
        const g = townSprite(name), { w, h } = gridDims(name), smoke = g.smoke ?? 0;
        return [
          <symbol key={name} id={`hb-sym-${name}`} viewBox={`0 0 ${w} ${h - smoke}`}>
            {gridRuns(g, { from: smoke }).map((r, i) => <rect key={i} x={r.x} y={r.y} width={r.w} height={1} fill={r.fill} />)}
          </symbol>,
          smoke ? (
            <symbol key={`${name}-smoke`} id={`hb-sym-${name}-smoke`} viewBox={`0 0 ${w} ${smoke}`}>
              {gridRuns(g, { to: smoke }).map((r, i) => <rect key={i} x={r.x} y={r.y} width={r.w} height={1} fill={r.fill} />)}
            </symbol>
          ) : null
        ];
      })}
    </defs>
  );
}

function Use({ name, x, y, scale, className }: { name: string; x: number; y: number; scale: number; className?: string }) {
  const g = townSprite(name), { w, h } = gridDims(name), smoke = g.smoke ?? 0;
  const left = x - (w * scale) / 2 - BOX.x, top = y - (h * scale) / 2 - BOX.y;
  return (
    <g className={className}>
      {smoke ? <use className="hb-smoke" href={`#hb-sym-${name}-smoke`} x={left} y={top} width={w * scale} height={smoke * scale} /> : null}
      <use href={`#hb-sym-${name}`} x={left} y={top + smoke * scale} width={w * scale} height={(h - smoke) * scale} />
    </g>
  );
}

/** Everything in Hashbury that never changes with progress (drawn once, aria-hidden). */
export const HashburyArt = memo(function HashburyArt({ routeLane }: { routeLane: number | null }) {
  const town = hashburyTown();
  const names = [...new Set(["tree", "tower", "bridge", "stone", "gatehouse", "machine", ...town.items.map((i) => i.name)])];
  const pl = HASHBURY.plaza;
  const road = [{ x: 1380, y: 824 }, { x: 1520, y: 905 }, REGION_SLOTS[0].town];
  return (
    <>
      <svg className="hb-town" width={BOX.w} height={BOX.h} viewBox={`0 0 ${BOX.w} ${BOX.h}`} style={{ left: BOX.x, top: BOX.y }} shapeRendering="crispEdges" aria-hidden="true" focusable="false">
        <Symbols names={names} />
        {town.streets.filter((s) => s.kind !== "plaza").map((s, i) => <rect key={i} x={s.x0 - BOX.x} y={s.y0 - BOX.y} width={s.x1 - s.x0} height={s.y1 - s.y0} fill="none" stroke="#7E6A48" strokeWidth="2" />)}
        <rect x={pl.x0 - BOX.x} y={pl.y0 - BOX.y} width={pl.x1 - pl.x0} height={pl.y1 - pl.y0} fill="none" stroke="#9C8660" strokeWidth="3" strokeDasharray="6 4" />
        <polyline points={road.map((p) => `${p.x - BOX.x},${p.y - BOX.y}`).join(" ")} fill="none" stroke="#7A5C3E" strokeWidth="4" strokeDasharray="6 8" shapeRendering="auto" />
        {town.trees.map((t, i) => <Use key={`t${i}`} name="tree" x={t.x} y={t.y} scale={4} />)}
        {town.towers.map((t, i) => <Use key={`w${i}`} name="tower" x={t.x} y={t.y} scale={4} />)}
        <Use name="bridge" x={HASHBURY.bridge.x} y={HASHBURY.bridge.y + 2} scale={4} />
        {town.stones.map((s, i) => <Use key={`s${i}`} name="stone" x={s.x} y={s.y} scale={6} />)}
        {town.items.map((it, i) => <Use key={`i${i}`} name={it.name} x={it.x} y={it.y} scale={it.scale} className={it.cls} />)}
        <Use name="gatehouse" x={town.gate.x} y={town.gate.y} scale={4} />
        <Use name="machine" x={town.machine.x} y={town.machine.y} scale={4} />
      </svg>
      {town.numbers.map((n) => <span key={n.t} className="hb-hn lod-near" style={{ left: n.x, top: n.y }} aria-hidden="true">{n.t}</span>)}
      <span className="hb-plaque lod-mid" style={{ left: town.plaque.x, top: town.plaque.y }} aria-hidden="true">Address Office</span>
      <span className="hb-post lod-mid" style={{ left: town.post.x, top: town.post.y }} aria-hidden="true">
        <span>Bramble → Lane <b className="num">2</b></span><span>Fizzwick → Lane <b className="num">6</b></span>
      </span>
      {town.notes.map((n) => <span key={n.text} className="hb-note lod-near" style={{ left: n.x, top: n.y }} aria-hidden="true">{n.text}</span>)}
      {town.plates.map((p) => (
        <span key={p.lane} className={`hb-lane lod-mid${routeLane === p.lane ? " is-route" : ""}`} style={{ left: p.x, top: p.y }} aria-hidden="true">Lane <span className="num">{p.lane}</span></span>
      ))}
      <span className="hb-land" style={{ left: HASHBURY.cubby.x, top: HASHBURY.cubby.y }} aria-hidden="true">
        <span className="mq-hm-tag">The Cubby Wall</span><GridSprite grid={townSprite("cubby")} scale={4} />
      </span>
    </>
  );
});

/** Brass plates on the Cubby Wall (one per cleared boss, from hashburyKeys) and the Town Key once the finale falls. */
export function HashburyCubbyPlates({ keys }: { keys?: HashburyKeysInfo }) {
  if (!keys || (!keys.plates && !keys.townKey)) return null;
  return (
    <span className="hb-plates" style={{ left: HASHBURY.cubby.x, top: HASHBURY.cubby.y }} data-testid="hashbury-cubby-plates" data-plates={keys.plates} data-town-key={keys.townKey} aria-hidden="true">
      {Array.from({ length: LANES }, (_, i) => <i key={i} className={i < keys.plates ? "is-on" : ""} />)}
      {keys.townKey ? <b className="hb-plates__key">Town Key</b> : null}
    </span>
  );
}

/** The gold "walk straight there" route to the open boss (only drawn when a boss is open). */
export function HashburyRoute({ boss }: { boss: HashburyBoss }) {
  const pts = routeTo(boss.n).map((p) => `${p.x - BOX.x},${p.y - BOX.y}`).join(" ");
  return (
    <svg className="hb-town" width={BOX.w} height={BOX.h} viewBox={`0 0 ${BOX.w} ${BOX.h}`} style={{ left: BOX.x, top: BOX.y }} aria-hidden="true" data-testid="hashbury-route">
      <polyline points={pts} fill="none" stroke="#22180F" strokeWidth="8" strokeLinejoin="round" opacity=".55" />
      <polyline points={pts} fill="none" stroke="#F2C14E" strokeWidth="4" strokeDasharray="10 8" strokeLinejoin="round" />
    </svg>
  );
}

const statusWord = (s: HashburyBossState) => (s === "soon" ? "Soon" : s === "locked" ? "Locked" : s === "cleared" ? "Cleared" : "Open");

/** The nine boss buildings (real buttons) and the Town Directory board. */
export function HashburyStops({ states, errands, onOpenBoss, onOpenDirectory }: { states?: HashburyStates; errands?: HashburyErrandInfo[]; onOpenBoss: (n: number, opener: HTMLElement) => void; onOpenDirectory: (opener: HTMLElement) => void }) {
  const town = hashburyTown();
  return (
    <>
      {HASHBURY_BOSSES.map((b) => {
        const { state } = hbState(states, b.n), p = stopOf(b), locked = state === "soon" || state === "locked";
        return (
          <span key={b.n} className={`hb-node hb-node--${locked ? "locked" : state}${b.n === 9 ? " hb-node--finale" : ""}`} style={{ left: p.x, top: p.y }} data-testid="hashbury-stop">
            <button type="button" className="hb-bld" aria-label={stopLabel({ ...b, title: errandView(b.n, errands).title }, state)} onClick={(event) => onOpenBoss(b.n, event.currentTarget)}>
              {state === "open" ? <span className="hb-glow" /> : null}
              <span className="hb-art"><GridSprite grid={townSprite(b.sprite)} scale={BOSS_SCALE} grey={locked} /></span>
              <span className="hb-badge">{state === "cleared" ? <GridSprite grid={townSprite("checkGreen")} scale={3} /> : locked ? <GridSprite grid={townSprite("lockGrey")} scale={3} /> : <span aria-hidden="true">{b.n}</span>}</span>
              {state === "cleared" ? <span className="hb-flag"><GridSprite grid={townSprite("flagGreen")} scale={3} /></span> : null}
            </button>
            <span className="hb-tag" aria-hidden="true">{state === "cleared" ? "✓ " : state === "open" ? "▶ " : ""}{b.n} · {b.tag}</span>
          </span>
        );
      })}
      <button type="button" className="hb-dir" aria-label="Town Directory: which lane each name lives on" style={{ left: town.dir.x, top: town.dir.y }} onClick={(event) => onOpenDirectory(event.currentTarget)}>
        <span className="hb-dir__t">Town Directory</span>
        <span className="hb-dir__list" aria-hidden="true">
          <span className="h">name → lane</span>
          {HASHBURY_BOSSES.map((b) => {
            const { state } = hbState(states, b.n), cur = state === "open" ? " cur" : "";
            return [
              <span key={`m${b.n}`} className={state === "cleared" ? "ok" : cur.trim()}>{state === "cleared" ? "✓" : state === "open" ? "▶" : ""}</span>,
              <span key={`k${b.n}`} className={`k${cur}`}>{b.key}</span>,
              <span key={`v${b.n}`} className={`v${cur}`}>→ {b.lane}</span>
            ];
          })}
        </span>
      </button>
    </>
  );
}

function Row({ mark, children, status, selected }: { mark: "✓" | "▶" | "■"; children: ReactNode; status: ReactNode; selected?: boolean }) {
  return (
    <li className={selected ? "is-selected" : undefined}>
      <span aria-hidden="true" className={mark === "✓" ? "text-emerald-300" : mark === "▶" ? "text-gold-300" : ""}>{mark}</span>
      <span>{children}</span>
      <span className="mq-hm-pop__st">{status}</span>
    </li>
  );
}
const markOf = (s: HashburyBossState) => (s === "cleared" ? "✓" : s === "open" ? "▶" : "■");

/** A boss's map card: NPC, story, address, quests, rewards and (for now) a disabled "Coming soon" button. */
export function HashburyBossCard({ n, states, errands, onStart }: { n: number; states?: HashburyStates; errands?: HashburyErrandInfo[]; onStart?: (n: number) => void }) {
  const b = HASHBURY_BOSSES[n - 1], { state, done = 0 } = hbState(states, n), locked = state === "soon" || state === "locked";
  const view = errandView(n, errands), steps = view.steps;
  return (
    <>
      <p className="mq-hm-pop__eb">Hashbury · Boss {b.n} of 9{b.n === 9 ? " · Finale" : ""}</p>
      <h3 id="map-card-title">{view.title}</h3>
      <p className="mq-hm-pop__sub">{b.building} · {addressOf(b)} · {view.difficulty} · {state === "soon" ? "Coming soon" : <><span className="num">{done}/{steps.length}</span> cleared</>}</p>
      <div className="mq-hm-pop__npc">
        <span className="av"><GridSprite grid={townSprite(b.sprite)} scale={2} grey={locked} /></span>
        <p><b>{b.npc}</b>, {b.role}<br />{b.story}<br /><span className="mq-hm-pop__lc" data-testid="hashbury-card-lc">{view.lc}</span></p>
      </div>
      <ul className="mq-hm-pop__list">
        {steps.map((s, k) => {
          const mark = k < done ? "✓" : state === "open" && k === done ? "▶" : "■";
          return <Row key={s.label} mark={mark} selected={mark === "▶"} status={mark === "✓" ? "Cleared" : state === "soon" ? "Soon" : <><span className="num">{s.xp}</span> XP</>}>{s.label}</Row>;
        })}
      </ul>
      <div className="mq-hm-pop__rw">
        <span className="lbl">Questline reward · {view.difficulty} boss</span>
        <span><span className="num">{view.rewards.xp}</span>&nbsp;XP</span>
        <span><PixelSprite name="coin" scale={2} /><span className="num">{view.rewards.gold}</span>&nbsp;Gold</span>
        <span><PixelSprite name="gem" scale={2} /><span className="num">{view.rewards.shards}</span>&nbsp;Shard{view.rewards.shards === 1 ? "" : "s"}</span>
      </div>
      {state === "open" && onStart ? (
        <button type="button" className="mq-btn mq-btn--primary mq-hm-pop__go" data-testid="hashbury-start" onClick={() => onStart(n)}>{done ? "Continue" : "Start"}: {steps[done]?.label ?? view.title}</button>
      ) : state === "cleared" && onStart ? (
        <button type="button" className="mq-btn mq-btn--primary mq-hm-pop__go" data-testid="hashbury-start" onClick={() => onStart(n)}>Replay</button>
      ) : (
        <button type="button" className="mq-btn mq-btn--secondary mq-hm-pop__go mq-hm-pop__soon" disabled>{state === "locked" ? `Locked: clear Boss ${n - 1} first` : "Coming soon"}</button>
      )}
    </>
  );
}

/** The Town Directory: every name → its lane, in quest order, and the rule. */
export function HashburyDirectoryCard({ states, errands }: { states?: HashburyStates; errands?: HashburyErrandInfo[] }) {
  const next = openBoss(states);
  const example = next ?? HASHBURY_BOSSES[0];
  return (
    <>
      <p className="mq-hm-pop__eb">Hashbury · Address Office</p>
      <h3 id="map-card-title">Town Directory</h3>
      <p className="mq-hm-pop__sub">Your lane = your first letter&apos;s number (A = 1 … Z = 26) mod 9. Walk straight down that lane: no searching every street.</p>
      <ul className="mq-hm-pop__list" aria-label="Names and their lanes, in quest order">
        {HASHBURY_BOSSES.map((b) => {
          const { state } = hbState(states, b.n);
          return <Row key={b.n} mark={markOf(state)} selected={state === "open"} status={statusWord(state)}>{b.key} → Lane <span className="num">{b.lane}</span> · {b.building}{errandOf(errands, b.n) ? <> · {errandView(b.n, errands).title}</> : null}</Row>;
        })}
      </ul>
      <p className="mq-hm-pop__locked">{next ? "Next" : "For example"}: {example.key}. {hashWhy(example.key)}, so Lane {example.lane}.</p>
    </>
  );
}

/** The Hashbury sign's card: the region and its nine bosses. */
export function HashburyTownCard({ states, errands, keys }: { states?: HashburyStates; errands?: HashburyErrandInfo[]; keys?: HashburyKeysInfo }) {
  const cleared = HASHBURY_BOSSES.filter((b) => hbState(states, b.n).state === "cleared").length;
  const allSoon = HASHBURY_BOSSES.every((b) => hbState(states, b.n).state === "soon");
  return (
    <>
      <p className="mq-hm-pop__eb">Region 1 · Arrays &amp; Hashing</p>
      <h3 id="map-card-title">Hashbury</h3>
      <p className="mq-hm-pop__sub">A market town laid out like a hash map: {LANES} lanes off one avenue. {allSoon ? "Coming soon." : <><span className="num">{cleared}</span> of 9 bosses cleared.</>}</p>
      <ul className="mq-hm-pop__list">
        {HASHBURY_BOSSES.map((b) => {
          const { state } = hbState(states, b.n);
          return <Row key={b.n} mark={markOf(state)} selected={state === "open"} status={statusWord(state)}>{b.n} · {errandView(b.n, errands).title}</Row>;
        })}
      </ul>
      {allSoon ? <p className="mq-hm-pop__locked">Hashbury&apos;s quests are on their way. Until then, the Forest of Patience side quest is open.</p> : (
        <p className="mq-hm-pop__sub" data-testid="hashbury-town-keys">Cubby Wall: <span className="num">{keys?.plates ?? cleared}</span> of 9 brass plates{keys?.townKey ? <> · <b>Town Key earned</b></> : null}</p>
      )}
    </>
  );
}

