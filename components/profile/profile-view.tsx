"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { activeDayCount, bestStreak, currentStreak, localDayKey, trainingCalendar, type ActiveDays } from "../../lib/activity";
import type { AttemptRecord } from "../../lib/attempts";
import { levelFromXp } from "../../lib/levels";
import { PixelSprite } from "../medieval/sprites";
import { PublicCardBody, type PublicPlayer } from "./public-card";

export type ProfileSubmission = AttemptRecord & { questTitle: string };
export type ProfileSkill = { name: string; xp: number; locked: boolean };
export type ProfileGrant = { id: string; at: string; xp: number; gold: number; shards: number; reason: string };

const RESULT_WORDS: Record<AttemptRecord["status"], string> = {
  passed: "Passed",
  wrong_answer: "Wrong answer",
  compile_error: "Syntax error",
  runtime_error: "Crashed",
  over_budget: "Too slow",
  loop_guard: "Loop never ended",
  off_end_read: "Read past the end",
  repeated_work: "Too much repeated work",
  internal_error: "Runner error"
};
const WEEKDAYS = ["Mon", "", "Wed", "", "Fri", "", ""];

function when(at: string, today: string) {
  const date = new Date(at);
  if (!Number.isFinite(date.getTime())) return "—";
  const day = localDayKey(date);
  const time = date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  if (day === today) return `Today ${time}`;
  const yesterday = localDayKey(new Date(Date.now() - 86_400_000));
  if (day === yesterday) return `Yesterday ${time}`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/**
 * The private profile: only the player sees this page. Character sheet, stat tiles, the training calendar,
 * submissions, skills, reward history and settings (including Log out). "See my public card" shows what others see.
 */
export function ProfileView({ player, gold, questsTotal, bossesBeaten, activeDays, submissions, skills, grants, rematchesDue, shopPreviewUnlocked, onSpendShard, onOpenQuest, settings }: {
  player: PublicPlayer;
  gold: number;
  questsTotal: number;
  bossesBeaten: number;
  activeDays: ActiveDays;
  submissions: ProfileSubmission[];
  skills: ProfileSkill[];
  grants: ProfileGrant[];
  rematchesDue: number;
  shopPreviewUnlocked: boolean;
  onSpendShard: () => void;
  onOpenQuest: (id: string) => void;
  /** The settings rows (Q shortcut, account / Log out), rendered by the page. */
  settings: ReactNode;
}) {
  const level = levelFromXp(player.xp);
  const pct = level.xpForNext ? Math.round((level.xpIntoLevel / level.xpForNext) * 100) : 100;
  // Dates depend on the browser's time zone: computed after mount so server and browser HTML match.
  const [today, setToday] = useState<string | null>(null);
  useEffect(() => { setToday(localDayKey(new Date())); }, []);
  const [weeks, setWeeks] = useState(26);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const update = () => setWeeks(mq.matches ? 13 : 26);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  const calendar = useMemo(() => (today ? trainingCalendar(activeDays, today, weeks) : []), [activeDays, today, weeks]);
  const streak = today ? currentStreak(activeDays, today) : 0;
  const best = bestStreak(activeDays);
  const activeInRange = today && calendar.length ? activeDayCount(activeDays, calendar[0][0].day, today) : 0;
  const passedSubmits = submissions.filter((s) => s.mode === "submit" && s.passed).length;
  const [publicOpen, setPublicOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? submissions : submissions.slice(0, 8);

  return (
    <section className="mq-pagehead-wrap mq-profile" aria-labelledby="profile-title">
      <div className="mq-pagehead">
        <div>
          <p className="mq-kicker">Character sheet</p>
          <h1 id="profile-title">Your profile</h1>
          <p>Only you can see this page. Your public player card shows a smaller part of it.</p>
        </div>
        <button type="button" className="mq-btn mq-btn--secondary" onClick={() => setPublicOpen(true)}><PixelSprite name="knight" scale={2} />See my public card</button>
      </div>

      <div className="mq-prof">
        <aside className="mq-panel mq-panel--stone mq-sheet" aria-label="Character" data-testid="character-panel">
          <div className="mq-sheet__portrait" aria-hidden="true"><PixelSprite name="knight" scale={11} /></div>
          <h2>{player.name ?? "Wandering guest"}</h2>
          <p className="mq-sheet__title">Level {level.level} · {level.title}</p>
          <div className="mq-sheet__lv">
            <b>Lv {level.level}</b>
            <span className="mq-hm-bar" role="img" aria-label={`${level.xpIntoLevel} of ${level.xpForNext} XP to level ${level.level + 1}`}><i style={{ width: `${pct}%` }} /></span>
            <span>{level.xpIntoLevel} / {level.xpForNext} XP</span>
          </div>
          <div className="mq-sheet__purse">
            <div><PixelSprite name="coin" scale={3} />{gold} <small>Gold</small></div>
            <div><PixelSprite name="gem" scale={3} />{player.shards} <small>Shards</small></div>
          </div>
          <p className="mq-sheet__xp">{player.xp} XP total</p>
          <button type="button" className="mq-btn mq-btn--secondary mq-sheet__look" aria-disabled="true" title="Cosmetics are coming later">Change look <span className="mq-soon">Later</span></button>
        </aside>

        <div className="mq-prof__main">
          <ul className="mq-tiles" aria-label="Stats">
            <li><span>Streak</span><b><PixelSprite name="flame" scale={3} />{streak} day{streak === 1 ? "" : "s"}</b><small>Best: {best} day{best === 1 ? "" : "s"}</small></li>
            <li><span>Quests cleared</span><b>{player.questsCleared}</b><small>of {questsTotal}</small></li>
            <li><span>Bosses beaten</span><b>{bossesBeaten}</b><small>{rematchesDue ? `${rematchesDue} rematch${rematchesDue === 1 ? "" : "es"} due` : "No rematches due"}</small></li>
            <li><span>Submissions</span><b>{submissions.length}</b><small>{passedSubmits} passed Submit all</small></li>
          </ul>

          <section className="mq-panel mq-panel--stone" aria-labelledby="calendar-title" data-testid="training-calendar">
            <h2 id="calendar-title" className="mq-panel__h">Days you trained <small>Last {weeks} weeks · {activeInRange} active day{activeInRange === 1 ? "" : "s"}</small></h2>
            <div className="mq-heat" role="img" aria-label={`Training calendar: ${activeInRange} active days in the last ${weeks} weeks. Current streak ${streak} days, best ${best}.`} style={{ ["--weeks" as string]: weeks }}>
              {WEEKDAYS.map((label, d) => (
                <div key={d} className="mq-heat__row">
                  <span className="mq-heat__day" aria-hidden="true">{label}</span>
                  {calendar.map((column) => {
                    const cell = column[d];
                    return <i key={cell.day} className={`l${cell.level}${cell.future ? " is-future" : ""}${cell.day === today ? " is-today" : ""}`} title={cell.future ? undefined : `${cell.day}: ${cell.runs} run${cell.runs === 1 ? "" : "s"}`} />;
                  })}
                </div>
              ))}
            </div>
            <p className="mq-heat__key" aria-hidden="true">Less <i className="l0" /><i className="l1" /><i className="l2" /><i className="l3" /> More</p>
            <p className="mq-heat__note">A day counts when you run code. Your streak stays alive until the end of today.</p>
          </section>
        </div>
      </div>

      <div className="mq-prof2">
        <section className="mq-panel mq-panel--stone" aria-labelledby="subs-title" data-testid="submissions">
          <h2 id="subs-title" className="mq-panel__h">Submissions <small>Your code is private</small></h2>
          {submissions.length ? (
            <div className="mq-qtable-scroll">
              <table className="mq-subs">
                <thead><tr><th scope="col">Quest</th><th scope="col">Result</th><th scope="col" className="mq-hide-sm">Check</th><th scope="col" className="mq-hide-sm">Tests</th><th scope="col" className="mq-hide-sm">When</th><th scope="col"><span className="sr-only">Open</span></th></tr></thead>
                <tbody>
                  {shown.map((s) => (
                    <tr key={s.id}>
                      <th scope="row">{s.questTitle}{s.solutionAssisted ? <small>Solution-assisted</small> : null}</th>
                      <td><span className={s.passed ? "mq-res mq-res--ok" : "mq-res mq-res--bad"}><span aria-hidden="true">{s.passed ? "✓ " : "✖ "}</span>{RESULT_WORDS[s.status] ?? s.status}</span></td>
                      <td className="mq-hide-sm">{s.mode === "submit" ? "Submit all" : "Run basic"}</td>
                      <td className="mq-hide-sm">{s.totalCases ? `${s.passedCases} / ${s.totalCases}` : "—"}</td>
                      <td className="mq-hide-sm">{today ? when(s.at, today) : ""}</td>
                      <td className="mq-qtable__act"><button type="button" className="mq-btn mq-btn--secondary mq-btn--sm" aria-label={`Open ${s.questTitle}`} onClick={() => onOpenQuest(s.challengeId)}>Open</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="mq-empty">No submissions yet. Run basic or Submit all on any quest and it shows up here.</p>}
          {submissions.length > 8 ? <button type="button" className="mq-linkbtn mq-linkbtn--light" onClick={() => setShowAll((v) => !v)}>{showAll ? "Show fewer" : `Show all ${submissions.length}`}</button> : null}
        </section>

        <div className="mq-prof2__side">
          <section className="mq-panel mq-panel--stone" aria-labelledby="skills-title">
            <h2 id="skills-title" className="mq-panel__h">Skills <span className="mq-soon">Preview</span></h2>
            {skills.map((skill) => (
              <div key={skill.name} className={skill.locked ? "mq-skill is-locked" : "mq-skill"}>
                <span>{skill.locked ? <><PixelSprite name="lock" scale={2} /> {skill.name}</> : skill.name}</span>
                <b>{skill.locked ? "Undiscovered" : `${skill.xp} XP`}</b>
                {skill.locked ? null : <span className="mq-hm-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, Math.round((skill.xp / 300) * 100))}%` }} /></span>}
              </div>
            ))}
          </section>

          <section className="mq-panel mq-panel--stone" aria-labelledby="rewards-title">
            <h2 id="rewards-title" className="mq-panel__h">Reward history</h2>
            {grants.length ? (
              <ul className="mq-grants">
                {grants.slice(0, 5).map((g) => <li key={g.id}><span>{g.reason}</span><b>+{g.xp} XP{g.gold ? ` · +${g.gold} Gold` : ""}{g.shards ? ` · +${g.shards} Shard` : ""}</b></li>)}
              </ul>
            ) : <p className="mq-empty">Rewards appear after your first clear.</p>}
            <div className="mq-setting">
              <span>Shard shop {shopPreviewUnlocked ? "preview unlocked" : "(preview)"}</span>
              <button type="button" className="mq-btn mq-btn--secondary mq-btn--sm" onClick={onSpendShard} disabled={shopPreviewUnlocked || player.shards < 1}>{shopPreviewUnlocked ? "Unlocked" : "Spend 1 Shard"}</button>
            </div>
          </section>

          <section className="mq-panel mq-panel--stone" aria-labelledby="settings-title" data-testid="profile-settings">
            <h2 id="settings-title" className="mq-panel__h">Settings</h2>
            {settings}
          </section>
        </div>
      </div>

      {publicOpen ? <PublicCardDialog player={player} onClose={() => setPublicOpen(false)} /> : null}
    </section>
  );
}

function PublicCardDialog({ player, onClose }: { player: PublicPlayer; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const opener = useRef<Element | null>(null);
  useEffect(() => {
    opener.current = document.activeElement;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); (opener.current as HTMLElement | null)?.focus?.(); };
  }, [onClose]);
  return (
    <div className="mq-scrim" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="mq-panel mq-panel--stone mq-pubcard" role="dialog" aria-modal="true" aria-labelledby="pubcard-title">
        <button ref={closeRef} type="button" className="mq-pubcard__x" aria-label="Close public card" onClick={onClose}>✕</button>
        <p className="mq-pubcard__note">This is what other players see.</p>
        <div className="mq-pubcard__band">
          <div className="mq-sheet__portrait mq-sheet__portrait--sm" aria-hidden="true"><PixelSprite name="knight" scale={6} /></div>
          <h2 id="pubcard-title">{player.name ?? "Wandering guest"}</h2>
        </div>
        <div className="mq-hm-card"><PublicCardBody player={player} /></div>
      </div>
    </div>
  );
}
