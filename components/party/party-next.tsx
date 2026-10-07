"use client";

import { useState } from "react";
import { MAX_HELPERS } from "../../lib/party-assist";
import { PARTY_MESSAGES, type PartyResult } from "../../lib/party";
import type { PartyApi, PartyQuestInfo } from "./party";

/**
 * Where you can go next in a running party questline, one button per quest (the boss stays on the questline card):
 * - ✚ Assist <name> · Q2: a teammate is still solving it and your own quest is done;
 * - Back to <name>'s editor: you're already helping there;
 * - Claim Q3: nobody has it (asks first if you're helping someone: claiming takes you out of their editor);
 * - ↺ Back to Q1: your cleared quest (replays are allowed; rewards were paid once);
 * - Open my quest: your unfinished one.
 * Shown on the completion card after a party clear and on the solve screen of a party quest you aren't solving.
 */
export function PartyNextMoves({ party, quests, current, onOpenQuest, onResumeQuest, onAssist, title = "What next?" }: {
  party: PartyApi;
  /** The running region's quests (bosses are skipped). */
  quests: PartyQuestInfo[];
  /** Your own quest on screen (left out); empty to list every quest. */
  current: string;
  onOpenQuest: (id: string) => void;
  /** Back to your own unfinished quest: keeps the code you left (every other open starts fresh). */
  onResumeQuest?: (id: string) => void;
  onAssist: (quest: string) => Promise<string | null>;
  title?: string;
}) {
  const [confirm, setConfirm] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const p = party.state?.party;
  if (!p?.run) return null;
  const claims = p.run.claims;
  const memberIds = new Set(p.members.map((m) => m.id));
  const assists = p.assists ?? [];
  const helping = assists.find((a) => a.you === "helper") ?? null;
  const busyMine = claims.some((c) => c.you && !c.cleared);
  const rows = quests.filter((q) => !q.isBoss && q.id !== current);
  if (!rows.length) return null;

  const run = async (quest: string, task: () => Promise<string | null>) => {
    setWorking(quest);
    setProblem(null);
    try { setProblem(await task()); } finally { setWorking(null); }
  };
  const claim = (quest: string) => run(quest, async () => {
    setConfirm(null);
    const result = await party.act({ action: "claim", quest });
    if (result !== "ok") return PARTY_MESSAGES[result as PartyResult] ?? "Couldn't claim that quest. Try again.";
    onOpenQuest(quest);
    return null;
  });

  return (
    <div className="mq-party-next" data-testid="party-next" role="group" aria-label={title}>
      <b className="mq-party-next__title">{title}</b>
      <ul className="mq-party-next__list">
        {rows.map((q) => {
          const c = claims.find((x) => x.quest === q.id);
          const room = assists.find((a) => a.quest === q.id);
          const free = !c || (!c.cleared && !memberIds.has(c.memberId));
          let action;
          if (c?.you && c.cleared) {
            action = <button type="button" className="mq-btn mq-btn--secondary mq-notch mq-party-next__go" onClick={() => onOpenQuest(q.id)}>↺ Back to {q.label}</button>;
          } else if (c?.you) {
            action = <button type="button" className="mq-btn mq-btn--primary mq-notch mq-party-next__go" onClick={() => (onResumeQuest ?? onOpenQuest)(q.id)}>Open my quest · {q.label}</button>;
          } else if (c?.cleared) {
            action = <span className="mq-party-chip mq-party-chip--ok">✓ {c.name}</span>;
          } else if (free) {
            action = confirm === q.id && helping ? (
              <span className="mq-party-next__confirm" role="alert">
                <span>Claiming {q.label} takes you out of {helping.ownerName}&apos;s editor.</span>
                <button type="button" className="mq-btn mq-btn--primary mq-notch mq-party-next__go" disabled={working !== null} onClick={() => void claim(q.id)}>Claim {q.label}</button>
                <button type="button" className="mq-btn mq-btn--secondary mq-notch mq-party-next__go" onClick={() => setConfirm(null)}>Keep helping</button>
              </span>
            ) : (
              <button type="button" className="mq-btn mq-btn--primary mq-notch mq-party-next__go" disabled={working !== null} onClick={() => (helping ? setConfirm(q.id) : void claim(q.id))}>Claim {q.label}</button>
            );
          } else if (room?.you === "helper") {
            action = <button type="button" className="mq-btn mq-btn--primary mq-notch mq-party-next__go" onClick={() => onOpenQuest(q.id)}>Back to {c!.name}&apos;s editor</button>;
          } else if (busyMine) {
            action = <span className="mq-party-chip mq-party-chip--wait">✎ {c!.name} solving</span>;
          } else if ((room?.helpers.length ?? 0) >= MAX_HELPERS) {
            action = <span className="mq-party-chip mq-party-chip--wait">Full · {MAX_HELPERS} helping</span>;
          } else {
            action = <button type="button" className="mq-btn mq-btn--primary mq-notch mq-party-next__go" disabled={working !== null} aria-label={`Assist ${c!.name} on ${q.label}`} onClick={() => void run(q.id, () => onAssist(q.id))}>{working === q.id ? "Joining…" : `✚ Assist ${c!.name}`}</button>;
          }
          return (
            <li key={q.id} className="mq-party-next__row" data-quest={q.id}>
              <span className="mq-party-next__label">{q.label}</span>
              <span className="mq-party-next__name">{q.title}</span>
              <span className="mq-party-next__act">{action}</span>
            </li>
          );
        })}
      </ul>
      {problem ? <p className="mq-party-next__problem" role="alert">{problem}</p> : null}
    </div>
  );
}
