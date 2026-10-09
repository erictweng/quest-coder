"use client";

import { useState } from "react";
import { DIFFICULTY_LABELS, actionWord, statusWord, type QuestRow } from "../../lib/quest-list";
import { PixelSprite } from "../medieval/sprites";
import { regionLabel } from "../../lib/region-art";

export type CampaignRegion = {
  slug: string;
  title: string;
  topic: string;
  description: string;
  concepts: string[];
  cleared: number;
  total: number;
  rewards: { xp: number; gold: number; shards: number };
  /** Art tile: "forest" (trees), "vault" (chests) or "island" (Tutorial Island pennants). */
  art?: "forest" | "vault" | "island";
  /** Quests in order, boss last. */
  quests: QuestRow[];
  /** Tutorial Island packs: "Questline 4 · Finale" / "Optional side boss", and why a questline is still closed. */
  island?: { label: string; side: boolean; locked: boolean; lockedReason?: string };
};

/** Tutorial Island in Campaigns: its own section under the regions, never part of the region chain. */
export type CampaignIsland = { name: string; label: string; blurb: string; regions: CampaignRegion[] };

const ART_SPRITE = { forest: "tree", vault: "chest", island: "banner" } as const;

/** Difficulty as pips plus a word (never pips alone). */
export function DifficultyPips({ level, showWord = true }: { level: number; showWord?: boolean }) {
  return (
    <span className="mq-pips">
      <span aria-hidden="true">{[1, 2, 3].map((n) => <i key={n} className={n <= level ? "is-on" : undefined} />)}</span>
      <span className={showWord ? undefined : "sr-only"}>{DIFFICULTY_LABELS[level]}</span>
    </span>
  );
}

export function StatusWord({ row }: { row: QuestRow }) {
  const word = statusWord(row);
  const icon = row.state === "cleared" ? "✓" : row.state === "review" ? "↻" : row.state === "locked" ? "■" : row.tries > 0 ? "◐" : "▶";
  return <span className={`mq-qstatus mq-qstatus--${row.state === "available" && row.tries > 0 ? "progress" : row.state}`}><span aria-hidden="true">{icon} </span>{word}</span>;
}

/** Topic first, then concepts; "dynamic_programming" and "Dynamic Programming" count once. */
function topicChips(region: Pick<CampaignRegion, "topic" | "concepts">) {
  const seen = new Set<string>();
  return [region.topic, ...region.concepts].map((c) => c.replace(/_+/g, " ").trim()).filter((c) => {
    const key = c.toLowerCase();
    if (!c || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function rewardText(row: Pick<QuestRow, "xp" | "gold" | "shards">) {
  return [`${row.xp} XP`, `${row.gold} Gold`, row.shards ? `${row.shards} Shard${row.shards > 1 ? "s" : ""}` : null].filter(Boolean).join(" · ");
}

/**
 * Campaigns: "everything" about every region. A region list on the left (fogged regions say how to reveal them),
 * and the selected region's questline on the right.
 */
export function CampaignsView({ regions, island, selected, fogNames, revealHint, onSelect, onOpenQuest, onViewOnMap }: {
  regions: CampaignRegion[];
  island?: CampaignIsland | null;
  selected: string;
  fogNames: string[];
  revealHint: string;
  onSelect: (slug: string) => void;
  onOpenQuest: (id: string) => void;
  onViewOnMap: (slug: string) => void;
}) {
  const region = regions.find((r) => r.slug === selected) ?? island?.regions.find((r) => r.slug === selected) ?? regions[0];
  const [fogNote, setFogNote] = useState("");
  if (!region) return null;
  const next = region.quests.find((q) => q.state === "review") ?? region.quests.find((q) => q.state === "available");
  const boss = region.quests[region.quests.length - 1];
  return (
    <section className="mq-pagehead-wrap" aria-labelledby="campaigns-title">
      <div className="mq-pagehead">
        <div>
          <p className="mq-kicker">Campaigns</p>
          <h1 id="campaigns-title">Choose a region</h1>
          <p>Each region teaches one topic through a questline and ends with a boss.</p>
        </div>
        <button type="button" className="mq-btn mq-btn--secondary" onClick={() => onViewOnMap(region.slug)}><PixelSprite name="map" scale={3} />View on map</button>
      </div>

      <div className="mq-camps">
        <nav className="mq-camps__list" aria-label="Regions">
          {regions.map((r, index) => (
            <button key={r.slug} type="button" className="mq-camp" aria-current={r.slug === region.slug ? "true" : undefined} onClick={() => { setFogNote(""); onSelect(r.slug); }}>
              <span className={`mq-camp__art mq-camp__art--${r.art ?? "forest"}`} aria-hidden="true"><PixelSprite name={ART_SPRITE[r.art ?? "forest"]} scale={4} /></span>
              <span className="mq-camp__body">
                <b>{r.title}</b>
                <small>{r.topic} · {regionLabel(regions.map((x) => x.slug), index)}</small>
                <span className="mq-camp__prog"><span className="mq-hm-bar" aria-hidden="true"><i style={{ width: `${Math.round((r.cleared / Math.max(1, r.total)) * 100)}%` }} /></span>{r.cleared} of {r.total} cleared</span>
              </span>
            </button>
          ))}
          {fogNames.map((name) => (
            <button key={name} type="button" className="mq-camp mq-camp--fog" aria-disabled="true" onClick={() => setFogNote(`${name}: undiscovered. ${revealHint}`)}>
              <span className="mq-camp__art" aria-hidden="true"><PixelSprite name="lock" scale={4} /></span>
              <span className="mq-camp__body"><b>{name}</b><small>Undiscovered</small></span>
            </button>
          ))}
          <p className="mq-camps__note" role="status">{fogNote}</p>
          {island && island.regions.length ? (
            <section className="mq-camps__island" aria-labelledby="island-title" data-testid="campaigns-island">
              <h2 id="island-title" className="mq-camps__island-head">{island.name}<span className="mq-chip-beginner">{island.label}</span></h2>
              <p className="mq-camps__island-blurb">{island.blurb}</p>
              {island.regions.map((r) => (
                <button key={r.slug} type="button" className={`mq-camp mq-camp--island${r.island?.side ? " mq-camp--side" : ""}`} aria-current={r.slug === region.slug ? "true" : undefined} onClick={() => { setFogNote(""); onSelect(r.slug); }}>
                  <span className="mq-camp__art mq-camp__art--island" aria-hidden="true"><PixelSprite name={r.island?.locked ? "lock" : "banner"} scale={4} /></span>
                  <span className="mq-camp__body">
                    <b>{r.title}</b>
                    <small>{r.island?.label}{r.island?.locked ? " · Locked" : ""}</small>
                    <span className="mq-camp__prog"><span className="mq-hm-bar" aria-hidden="true"><i style={{ width: `${Math.round((r.cleared / Math.max(1, r.total)) * 100)}%` }} /></span>{r.cleared} of {r.total} cleared</span>
                  </span>
                </button>
              ))}
            </section>
          ) : null}
        </nav>

        <article className="mq-panel mq-panel--stone mq-camp-detail" aria-labelledby="region-title" data-testid="campaign-detail">
          <div className={`mq-camp-banner mq-camp-banner--${region.art ?? "forest"}`} aria-hidden="true">
            <span className="mq-camp-banner__trees">{Array.from({ length: region.art === "vault" ? 14 : region.art === "island" ? 12 : 24 }, (_, i) => <PixelSprite key={i} name={ART_SPRITE[region.art ?? "forest"]} scale={3 + (i % 3)} />)}</span>
          </div>
          <h2 id="region-title" className="mq-camp-banner__sign">{region.title}</h2>
          {region.island ? <p className="mq-camp-detail__kicker">{island?.name ?? "Tutorial Island"} · {region.island.label}</p> : null}
          <p className="mq-camp-detail__desc">{region.description}</p>
          {region.island?.locked && region.island.lockedReason ? <p className="mq-notice-line"><PixelSprite name="lock" scale={2} /> Locked: {region.island.lockedReason}</p> : null}
          <ul className="mq-chips" aria-label="Topics">
            {topicChips(region).map((c) => <li key={c}>{c}</li>)}
          </ul>
          <div className="mq-camp-detail__sum">
            <div className="mq-camp-detail__prog">
              <span><b>{region.cleared} of {region.total} cleared</b> · Region rewards: {rewardText(region.rewards)}</span>
              <span className="mq-hm-bar" aria-hidden="true"><i style={{ width: `${Math.round((region.cleared / Math.max(1, region.total)) * 100)}%` }} /></span>
            </div>
            {next ? (
              <button type="button" className="mq-btn mq-btn--primary" onClick={() => onOpenQuest(next.id)}>
                <PixelSprite name="sword" scale={3} />{next.state === "review" ? "Rematch the boss" : next.isBoss ? "Fight the boss" : `${actionWord(next)}: ${next.title.replace(/^Quest \d+:\s*/, "")}`}
              </button>
            ) : boss ? <p className="m-0 font-bold text-[var(--mq-emerald)]">✓ Region cleared</p> : null}
          </div>

          <ol className="mq-trail" aria-label={`${region.title} questline`}>
            {region.quests.map((q, i) => {
              const current = q.id === next?.id;
              return (
                <li key={q.id} className={`mq-trail__card${q.isBoss ? " mq-trail__card--boss" : ""}${current ? " is-current" : ""}${q.state === "locked" ? " is-locked" : ""}`}>
                  <span className="mq-trail__n">{q.isBoss ? "Boss gate" : `Quest ${i + 1}`}</span>
                  <h3>{q.title.replace(/^(Quest \d+|Boss):\s*/, "")}</h3>
                  <p className="mq-trail__brief">{q.state === "locked" && q.lockedReason ? `Locked: ${q.lockedReason}` : q.brief}</p>
                  <DifficultyPips level={q.difficulty} />
                  <div className="mq-trail__foot">
                    <span className="mq-trail__rw">{rewardText(q)}</span>
                    <StatusWord row={q} />
                  </div>
                  {q.state === "locked" ? null : (
                    <button type="button" className={`mq-btn ${current ? "mq-btn--primary" : "mq-btn--wood"} mq-trail__go`} aria-label={`${actionWord(q)}: ${q.title}`} onClick={() => onOpenQuest(q.id)}>{actionWord(q)}</button>
                  )}
                </li>
              );
            })}
          </ol>
        </article>
      </div>
    </section>
  );
}
