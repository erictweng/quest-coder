"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { clashMs, DEAL_MS, normalizeDraftView, THROW_MS, type DraftView, type Throw } from "../../lib/party-draft";
import type { PartyApi, PartyQuestInfo } from "./party";

/* Pixel hands in the player's colour (char grids like components/medieval/sprites.tsx; swappable for drawn art). */
const HANDS: Record<"point" | Throw, string[]> = {
  point: ["......kk........", ".....kcck.......", ".....kcck.......", ".....kcck.......", ".....kcckkk.....", ".....kcckcckkk..", ".....kcckcckcck.", "..kk.kcckcckcckk", ".kcckkccccccckck", ".kccckccccccccck", "..kccccccccccck.", "...kcccccccccck.", "...kccccccccck..", "....kcccccccck..", "....kkkkkkkkkk..", "....kllllllllk.."],
  rock: ["................", "................", "................", "....kkkkkkkkk...", "...kcckcckcckk..", "...kcckcckcckck.", "..kkkkkkkkkkcck.", ".kcccccccckkcck.", ".kcccccccccccck.", ".kcccccccccccck.", "..kccccccccccck.", "...kcccccccccck.", "....kccccccccck.", "....kkkkkkkkkk..", "....kllllllllk..", "....kkkkkkkkkk.."],
  paper: ["....k.k.k.......", "...kckckck.k....", "...kckckckkck...", "...kckckckckck..", "...kckckckckck..", "...kckckckckck..", ".k.kccccccccck..", "kckkccccccccck..", "kcckcccccccck...", ".kcccccccccck...", "..kccccccccck...", "...kcccccccck...", "....kccccccck...", "....kkkkkkkkk...", "....klllllllk...", "....kkkkkkkkk..."],
  scissors: [".kk.......kk....", "kcck.....kcck...", "kcck....kcck....", ".kcck..kcck.....", ".kcck..kcck.....", "..kcckkcck......", "..kcckkcck......", ".kkccccccckk....", "kcckcccccckck...", "kccccccccccck...", ".kccccccccck....", "..kcccccccck....", "...kccccccck....", "...kkkkkkkkk....", "...klllllllk....", "...kkkkkkkkk...."]
};
function Hand({ kind, color, flip = false }: { kind: keyof typeof HANDS; color: string; flip?: boolean }) {
  return (
    <svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true" focusable="false" style={flip ? { transform: "rotate(180deg)" } : undefined}>
      {HANDS[kind].flatMap((row, y) => [...row].map((ch, x) => (ch === "." ? null : <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={ch === "k" ? "#0F0E13" : ch === "l" ? "#F1E2BF" : color} />)))}
    </svg>
  );
}
const THROW_WORD: Record<Throw, string> = { rock: "Rock", paper: "Paper", scissors: "Scissors" };

type Phase =
  | { kind: "count"; n: number }
  | { kind: "pick"; left: number; closing: boolean }
  | { kind: "shuffle" }
  | { kind: "clash"; index: number; throwIndex: number; revealed: boolean; done: boolean }
  | { kind: "deal"; left: number }
  | { kind: "none" };

/** Where the shared timeline is at server time `t`. */
export function draftPhase(d: DraftView, t: number): Phase {
  const opens = Date.parse(d.opensAt);
  if (d.stage === "cancelled") return { kind: "none" };
  if (d.round === 1 && t < opens) return { kind: "count", n: Math.max(1, Math.ceil((opens - t) / 1000)) };
  for (const [index, c] of d.clashes.entries()) {
    const start = Date.parse(c.showAt);
    if (t >= start && t < start + clashMs(c.throws.length)) {
      const into = t - start;
      const throwIndex = Math.min(c.throws.length - 1, Math.floor(into / THROW_MS));
      return { kind: "clash", index, throwIndex, revealed: into - throwIndex * THROW_MS > THROW_MS * 0.6 || into >= c.throws.length * THROW_MS, done: into >= c.throws.length * THROW_MS };
    }
  }
  if (d.mode === "shuffle" && d.dealAt && t < Date.parse(d.dealAt)) return { kind: "shuffle" };
  if (d.stage === "pick" || d.stage === "resolving") {
    if (t < opens) return { kind: "none" };
    const left = Math.max(0, Math.ceil((Date.parse(d.closesAt) - t) / 1000));
    return { kind: "pick", left, closing: d.stage === "resolving" || left === 0 };
  }
  if (d.dealAt && t >= Date.parse(d.dealAt) && t < Date.parse(d.dealAt) + DEAL_MS) return { kind: "deal", left: Math.max(1, Math.ceil((Date.parse(d.dealAt) + DEAL_MS - t) / 1000)) };
  return { kind: "none" };
}

/**
 * The START moment, over everything: 3 → 2 → 1, the pick board (pixel hands point at quests), rock-paper-scissors
 * clashes, the deal, then your quest opens. Every screen plays the same server timeline.
 */
export function PartyDraft({ party, questsOf, onOpenQuest }: { party: PartyApi; questsOf: (slug: string) => PartyQuestInfo[]; onOpenQuest: (id: string) => void }) {
  const raw = party.state?.party?.draft;
  const draft = useMemo(() => normalizeDraftView(raw), [raw]);
  const offset = useRef(0);
  useEffect(() => { if (draft) offset.current = Date.parse(draft.now) - Date.now(); }, [draft]);
  const [t, setT] = useState(() => Date.now());
  const visibleish = Boolean(draft && draft.stage !== "cancelled");
  useEffect(() => {
    if (!visibleish) return;
    const timer = window.setInterval(() => setT(Date.now() + offset.current), 200);
    return () => window.clearInterval(timer);
  }, [visibleish]);
  const mineNow = draft?.players.find((p) => p.you)?.quest ?? null;
  // Already played your quest (e.g. you reloaded later): the moment is over for you.
  const over = Boolean(draft?.stage === "done" && mineNow && party.state?.party?.run?.claims.some((c) => c.you && c.quest === mineNow && c.cleared));
  const phase: Phase = draft && !over ? draftPhase(draft, t) : { kind: "none" };

  // Ask the server again when a round should close or the deal ends (no Realtime ping is guaranteed at that moment).
  const refresh = party.refresh;
  useEffect(() => {
    if (!draft || draft.stage === "done" || draft.stage === "cancelled") return;
    const at = Date.parse(draft.closesAt) - (Date.now() + offset.current) + 300;
    const timer = window.setTimeout(() => void refresh(), Math.max(200, at));
    return () => window.clearTimeout(timer);
  }, [draft, refresh]);

  // Open my quest when the deal ends, once, and only if I watched it.
  const watched = useRef<string | null>(null);
  const opened = useRef<string | null>(null);
  const key = draft?.startedAt ?? "";
  const showing = phase.kind !== "none";
  useEffect(() => { if (showing && key) watched.current = key; }, [showing, key]);
  const mine = draft?.players.find((p) => p.you)?.quest ?? null;
  const dealEnded = Boolean(draft?.dealAt && t >= Date.parse(draft.dealAt) + DEAL_MS);
  useEffect(() => {
    if (!dealEnded || !mine || over || watched.current !== key || opened.current === key) return;
    opened.current = key;
    void refresh();
    onOpenQuest(mine);
  }, [dealEnded, mine, over, key, onOpenQuest, refresh]);

  const [hover, setHover] = useState<string | null>(null);
  const firstCard = useRef<HTMLButtonElement | null>(null);
  const boardUp = phase.kind === "pick";
  useEffect(() => { if (boardUp) firstCard.current?.focus(); }, [boardUp, draft?.round]);

  if (!draft || phase.kind === "none") return null;
  const info = questsOf(draft.region).filter((q) => !q.isBoss);
  const quest = (id: string) => info.find((q) => q.id === id) ?? { id, label: "Q?", title: id, isBoss: false };
  const me = draft.players.find((p) => p.you);
  const owner = (id: string) => draft.players.find((p) => p.quest === id) ?? null;

  if (phase.kind === "count") {
    return (
      <div className="mq-draft" data-testid="party-draft" data-phase="count">
        <div className="mq-draft__count" role="status" aria-live="assertive">
          <span key={phase.n} className="mq-draft__n" aria-hidden="true">{phase.n}</span>
          <span className="mq-draft__sub">{draft.mode === "pick" ? "Get ready to pick your quest" : "Shuffling the quests"}</span>
          <span className="sr-only">{phase.n}</span>
        </div>
      </div>
    );
  }

  if (phase.kind === "clash") {
    const c = draft.clashes[phase.index];
    const row = c.throws[phase.throwIndex] ?? [];
    const name = (id: string) => draft.players.find((p) => p.id === id)?.name ?? "Player";
    const color = (id: string) => draft.players.find((p) => p.id === id)?.color ?? "#F2C14E";
    const tie = phase.revealed && !phase.done && new Set(row.map((r) => r.t)).size !== 2;
    const loser = c.players.find((p) => p !== c.winner);
    const q = quest(c.quest);
    return (
      <div className="mq-draft mq-draft--clash" data-testid="party-draft" data-phase="clash">
        <div className="mq-draft__clash" role="dialog" aria-modal="true" aria-labelledby="draft-clash-title">
          <h2 id="draft-clash-title">CLASH!</h2>
          <p>{c.players.map(name).join(" and ")} both want <b>{q.label} · {q.title}</b>.<br />Rock, paper, scissors decides (the game throws for you).</p>
          <p className="mq-draft__rounds">Throw {phase.throwIndex + 1}{phase.throwIndex > 0 ? " · the last one was a tie" : ""}</p>
          <div className="mq-draft__throws">
            {row.map((r) => {
              const result = phase.done ? (r.p === c.winner ? " is-win" : " is-lose") : "";
              return (
                <span key={r.p} className={`mq-draft__throw${phase.revealed ? "" : " is-shaking"}${result}`}>
                  <Hand kind={phase.revealed ? r.t : "rock"} color={color(r.p)} />
                  <span>{name(r.p)}</span>
                  <b>{phase.revealed ? `${phase.done && r.p === c.winner ? "★ " : ""}${THROW_WORD[r.t]}` : "…"}</b>
                </span>
              );
            })}
          </div>
          <p role="status">
            {phase.done
              ? <><b>{name(c.winner)} wins {q.label}.</b> {loser ? `${name(loser)} ${draft.round > c.round ? "picks again" : "takes the quest that's left"}.` : ""}</>
              : tie ? "Tie! Throwing again…" : ""}
          </p>
        </div>
      </div>
    );
  }

  const cards = (mode: "pick" | "deal" | "shuffle") => (
    <div className="mq-draft__cards">
      {draft.quests.map((id, i) => {
        const q = quest(id);
        const own = owner(id);
        const taken = Boolean(own) && mode === "pick";
        const hands = mode === "pick" ? draft.players.filter((p) => p.choosing && (p.you ? (p.pick ?? hover) === id : p.pick === id)) : [];
        const canPick = mode === "pick" && Boolean(me?.choosing) && !taken && !(phase.kind === "pick" && phase.closing);
        const mineNow = mode === "pick" && me?.pick === id;
        return (
          <div key={id} className="mq-draft__slot">
            <div className="mq-draft__hands" aria-hidden="true">
              {hands.map((p) => (
                <span key={p.id} className={`mq-draft__hand${p.pick === id ? "" : " is-hover"}`} style={{ ["--c" as string]: p.color }}>
                  <Hand kind="point" color={p.color} flip />
                  <span className="mq-draft__tag">{p.name}{p.pick === id ? "" : " ?"}</span>
                </span>
              ))}
            </div>
            <button
              ref={i === 0 ? firstCard : undefined}
              type="button"
              className={`mq-draft__card${mode === "shuffle" ? " is-back" : ""}${taken ? " is-taken" : ""}`}
              style={{ ["--c" as string]: (own ?? me)?.color ?? "#F2C14E" }}
              aria-pressed={mode === "pick" ? mineNow : undefined}
              disabled={mode !== "pick" || !canPick}
              aria-label={mode === "shuffle" ? "Face-down quest" : `${q.label}: ${q.title}${own ? `, ${own.you ? "yours" : own.name + "'s"}` : ""}${hands.length ? `. Pointing: ${hands.map((h) => h.name).join(", ")}` : ""}`}
              onMouseEnter={() => canPick && setHover(id)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => canPick && setHover(id)}
              onClick={() => { if (canPick) void party.act({ action: "pick", quest: id }); }}
              data-testid="draft-card"
              data-quest={id}
            >
              <span className="mq-draft__num">{q.label}</span>
              <span className="mq-draft__title">{q.title}</span>
              {q.brief ? <span className="mq-draft__goal">{q.brief}</span> : null}
              {q.xp ? <span className="mq-draft__rew"><span>+{q.xp} XP</span>{q.gold ? <span>+{q.gold} gold</span> : null}</span> : null}
              {own && mode !== "shuffle" ? <span className="mq-draft__owner">{own.you ? "Yours" : own.name}</span> : null}
              {!own && mode === "deal" ? <span className="mq-draft__owner is-open">Open · first to finish takes it</span> : null}
            </button>
          </div>
        );
      })}
    </div>
  );

  if (phase.kind === "shuffle") {
    return (
      <div className="mq-draft" data-testid="party-draft" data-phase="shuffle">
        <div className="mq-draft__board is-shuffling" role="dialog" aria-modal="true" aria-labelledby="draft-title">
          <div className="mq-draft__head"><h2 id="draft-title">SHUFFLING…</h2><p role="status">The quests are dealt at random.</p></div>
          {cards("shuffle")}
        </div>
      </div>
    );
  }

  if (phase.kind === "deal") {
    const q = mine ? quest(mine) : null;
    return (
      <div className="mq-draft" data-testid="party-draft" data-phase="deal">
        <div className="mq-draft__board" role="dialog" aria-modal="true" aria-labelledby="draft-title">
          <div className="mq-draft__head"><h2 id="draft-title">QUESTS ASSIGNED</h2><p>Finish early? Assist a teammate from the questline card.</p></div>
          {cards("deal")}
          <p className="mq-draft__go" role="status">{q ? `Opening ${q.label} · ${q.title} in ${phase.left}…` : "Your quest is on the questline card."}</p>
        </div>
      </div>
    );
  }

  // Pick
  return (
    <div className="mq-draft" data-testid="party-draft" data-phase="pick">
      <div className="mq-draft__board" role="dialog" aria-modal="true" aria-labelledby="draft-title">
        <div className="mq-draft__head">
          <h2 id="draft-title">{draft.round > 1 ? "PICK AGAIN" : "CHOOSE YOUR QUEST"}</h2>
          <p>
            {me?.choosing ? "Point at a quest. " : me?.quest ? `You have ${quest(me.quest).label}. Waiting for the others. ` : "Waiting for the others. "}
            {phase.closing ? "Time's up…" : <><span className="mq-draft__timer">0:{String(phase.left).padStart(2, "0")}</span> left · no choice gets a random quest</>}
          </p>
        </div>
        {cards("pick")}
        <p className="mq-draft__roster">
          {draft.players.map((p) => (
            <span key={p.id} style={{ ["--c" as string]: p.color }}><i aria-hidden="true" />{p.name} {p.quest ? `✓ ${quest(p.quest).label}` : p.pick ? "✓ chosen" : p.choosing ? "… choosing" : ""}</span>
          ))}
        </p>
      </div>
    </div>
  );
}
