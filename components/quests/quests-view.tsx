"use client";

import { useMemo } from "react";
import { STATUS_FILTERS, actionWord, categoryOptions, filterQuests, summarise, type QuestFilters, type QuestRow } from "../../lib/quest-list";
import { DifficultyPips, StatusWord } from "../campaigns/campaigns-view";
import { PixelSprite } from "../medieval/sprites";

const EMPTY: QuestFilters = { query: "", status: "all", region: "all", difficulty: "all", category: "all" };

/** Quests: every quest from every region you've found, pinned to the cork board as one searchable table. */
/** Filters live in the page (and the /quests address), so Refresh and Back keep them. */
export function QuestsView({ rows, regions, onOpenQuest, filters, onFilters, practice = {} }: {
  rows: QuestRow[];
  /**
   * Practice mode (addendum 1): locked rows that open anyway, with why they are locked (words, not colour). Graded for
   * real; nothing is earned until the question unlocks on the map. A locked row missing here (a party lock) stays shut.
   */
  practice?: Record<string, string>;
  regions: { slug: string; title: string }[];
  onOpenQuest: (id: string) => void;
  filters: QuestFilters;
  onFilters: (next: QuestFilters) => void;
}) {
  const setFilters = onFilters;
  const shown = useMemo(() => filterQuests(rows, filters), [rows, filters]);
  const sum = summarise(rows);
  const categories = useMemo(() => categoryOptions(rows), [rows]);
  const set = (patch: Partial<QuestFilters>) => setFilters({ ...filters, ...patch });
  const filtered = JSON.stringify(filters) !== JSON.stringify(EMPTY);

  return (
    <section className="mq-pagehead-wrap" aria-labelledby="quests-title">
      <div className="mq-pagehead">
        <div>
          <p className="mq-kicker">Quest board</p>
          <h1 id="quests-title">All quests</h1>
          <p>Every quest from every region. Pick one and the code editor opens. Locked ones open as practice: graded for real, but nothing is earned until the map unlocks them.</p>
        </div>
      </div>

      <div className="mq-qtools">
        <label className="mq-search">
          <PixelSprite name="target" scale={2} />
          <span className="sr-only">Search quests</span>
          <input type="search" placeholder="Search quests or topics…" value={filters.query} onChange={(e) => set({ query: e.target.value })} />
        </label>
        <div className="mq-seg" role="group" aria-label="Status">
          {STATUS_FILTERS.map((f) => (
            <button key={f.id} type="button" aria-pressed={filters.status === f.id} onClick={() => set({ status: f.id })}>{f.label}</button>
          ))}
        </div>
        <label className="mq-select">
          <span>Region</span>
          <select value={filters.region} onChange={(e) => set({ region: e.target.value })}>
            <option value="all">All</option>
            {regions.map((r) => <option key={r.slug} value={r.slug}>{r.title}</option>)}
          </select>
        </label>
        <label className="mq-select">
          <span>Difficulty</span>
          <select value={String(filters.difficulty)} onChange={(e) => set({ difficulty: e.target.value === "all" ? "all" : Number(e.target.value) })}>
            <option value="all">All</option><option value="1">Easy</option><option value="2">Medium</option><option value="3">Hard</option>
          </select>
        </label>
        <label className="mq-select">
          <span>Category</span>
          <select value={filters.category ?? "all"} onChange={(e) => set({ category: e.target.value })}>
            <option value="all">All</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </label>
      </div>

      <p className="mq-qsum" data-testid="quest-summary">
        <span><b>{sum.cleared}</b> of <b>{sum.total}</b> cleared</span>
        <span><b>{sum.xpEarned}</b> XP earned</span>
        <span><b>{sum.bossesOpen}</b> boss{sum.bossesOpen === 1 ? "" : "es"} open</span>
        {sum.rematches ? <span><b>{sum.rematches}</b> rematch{sum.rematches === 1 ? "" : "es"} due</span> : null}
      </p>

      <div className="mq-qboard">
        <div className="mq-qboard__sheet">
          <div className="mq-qtable-scroll">
          <table className="mq-qtable">
            <caption className="sr-only">Quests{filtered ? `, filtered: ${shown.length} shown` : ""}</caption>
            <thead>
              <tr>
                <th scope="col">Quest</th>
                <th scope="col" className="mq-hide-sm">Region</th>
                <th scope="col" className="mq-hide-sm">Category</th>
                <th scope="col" className="mq-hide-sm">Difficulty</th>
                <th scope="col" className="mq-hide-sm">Reward</th>
                <th scope="col" className="mq-hide-sm">Tries</th>
                <th scope="col">Status</th>
                <th scope="col"><span className="sr-only">Action</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => (
                <tr key={row.id} className={row.state === "locked" ? "is-locked" : undefined}>
                  <th scope="row">{row.title}{row.state === "locked" && (practice[row.id] ?? row.lockedReason) ? <small data-testid={practice[row.id] ? "practice-reason" : undefined}>{practice[row.id] ?? row.lockedReason}</small> : null}</th>
                  <td className="mq-hide-sm">{row.regionLabel ? `${row.regionLabel} · ` : ""}{row.regionTitle}</td>
                  <td className="mq-hide-sm">{row.category}</td>
                  <td className="mq-hide-sm"><DifficultyPips level={row.difficulty} /></td>
                  <td className="mq-hide-sm">{row.xp} XP · {row.gold} Gold{row.shards ? ` · ${row.shards} Shard` : ""}</td>
                  <td className="mq-hide-sm">{row.tries}</td>
                  <td><StatusWord row={row} /></td>
                  <td className="mq-qtable__act">
                    {row.state === "locked" ? (practice[row.id] ? <button type="button" className="mq-btn mq-btn--secondary mq-btn--sm" aria-label={`Practice: ${row.title}`} data-testid="practice-open" onClick={() => onOpenQuest(row.id)}>Practice</button> : null) : (
                      <button type="button" className={`mq-btn ${row.state === "cleared" ? "mq-btn--wood" : "mq-btn--primary"} mq-btn--sm`} aria-label={`${actionWord(row)}: ${row.title}`} onClick={() => onOpenQuest(row.id)}>{actionWord(row)}</button>
                    )}
                  </td>
                </tr>
              ))}
              {shown.length === 0 ? (
                <tr className="mq-qtable__empty"><td colSpan={8}>No quests match. <button type="button" className="mq-linkbtn" onClick={() => setFilters(EMPTY)}>Clear filters</button></td></tr>
              ) : null}
              <tr className="mq-qtable__empty"><td colSpan={8}>More quests are being charted. New regions will appear here.</td></tr>
            </tbody>
          </table>
          </div>
        </div>
      </div>
    </section>
  );
}
