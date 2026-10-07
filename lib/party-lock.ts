import type { PartyState } from "./party";

/**
 * Party lock (Eric's rule): once a party questline runs, its members are locked into it until they leave.
 * Solo players (no party, or a party with no running questline) can open anything. During a run a member may
 * open only:
 * - their own unfinished party claim (resume / Open my quest),
 * - quests they cleared IN THIS RUN (Replay),
 * - an Assist room they are in (as its owner or a helper),
 * - the run's boss while the fight is on and they haven't been voted out.
 * Everything else is locked, including quests cleared solo in other regions. Unclaiming keeps you in the run and
 * still locked; the leader's end_run or leaving the party unlocks everyone (the run disappears from the state).
 * Pure: the same rule runs in the page (open / hub rows) and in /api/run (grading).
 */
export type PartyLock = { allowed: boolean; reason?: string };

const ALLOWED: PartyLock = { allowed: true };

/**
 * @param state the party state as this player sees it (`you` flags); `memberId` overrides "me" (another member's view).
 * @param labelOf short quest label for the reason ("Q2"); defaults to the quest id.
 */
export function partyLock(state: PartyState | null | undefined, questId: string, memberId?: string, labelOf: (quest: string) => string = (q) => q): PartyLock {
  const party = state?.party;
  const run = party?.run;
  if (!party || !run) return ALLOWED;
  const me = memberId ?? party.members.find((m) => m.you)?.id;
  const mine = run.claims.filter((c) => (me !== undefined ? c.memberId === me : c.you));
  if (mine.some((c) => c.quest === questId)) return ALLOWED;
  const inRoom = (party.assists ?? []).some((a) => a.quest === questId && (me !== undefined ? a.owner === me || a.helpers.some((h) => h.id === me) : a.you));
  if (inRoom) return ALLOWED;
  // The fight is known only from the viewer's side (`boss.you`): a fighter who was voted out is locked out.
  const boss = party.boss;
  if (boss && boss.bossId === questId && boss.you !== "out") return ALLOWED;
  return { allowed: false, reason: lockReason(mine.find((c) => !c.cleared)?.quest ?? null, labelOf) };
}

/** Short, game-like: what the player can do instead. The hub rows add their own full stop. */
function lockReason(unfinished: string | null, labelOf: (quest: string) => string) {
  const first = unfinished ? `finish ${labelOf(unfinished)}` : "claim a quest";
  return `Party questline in progress: ${first}, Assist a teammate or wait for the boss`;
}

/**
 * Where Continue / "Up next" should take a locked member: their own unfinished party quest, else the last party
 * quest they cleared (Replay). Null when nothing of theirs is open (claim, Assist or leave from the questline card).
 */
export function ownPartyQuest(state: PartyState | null | undefined): string | null {
  const claims = state?.party?.run?.claims.filter((c) => c.you) ?? [];
  return claims.find((c) => !c.cleared)?.quest ?? claims.at(-1)?.quest ?? null;
}
