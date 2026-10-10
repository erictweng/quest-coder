/**
 * Practice mode (addendum 1, Eric 2026-10-09): on the Quests page every question opens, even when the campaign has it
 * locked. A locked question is fully gradable, but earns nothing (no clear, rewards, plate/key, review, streak,
 * unlocks or handoff) until it unlocks on the map. The SERVER decides (`practice` / `missing` on the Run/Submit
 * response); these pure helpers only word it. Words, never colour alone.
 */
import { HASHBURY_BOSSES } from "../../lib/hashbury.ts";

/** An errand with no registered pack yet (lib/hashbury-errands.ts missingErrandBossId). */
const UNREGISTERED_ERRAND = /^hashbury-errand-(\d+)-boss-not-registered$/;
/** "Boss: The Forged Tickets" / "Quest 2: Pin It Up" → the bare title. */
const bare = (title: string) => title.replace(/^(Quest \d+|Boss):\s*/, "");

/** One requirement ID as words: its quest title, or "Boss n (title)" for an errand with no pack yet. */
export function requirementName(id: string, titleOf: (id: string) => string | null | undefined): string {
  const errand = UNREGISTERED_ERRAND.exec(id);
  if (errand) {
    const n = Number(errand[1]), boss = HASHBURY_BOSSES[n - 1];
    return boss ? `Hashbury Boss ${n} (${boss.title})` : `Hashbury Boss ${n}`;
  }
  const title = titleOf(id);
  return title ? bare(title) : id;
}

/** The unmet requirements as one phrase: "A", "A and B", "A, B and 2 more". */
export function requirementPhrase(missing: readonly string[], titleOf: (id: string) => string | null | undefined): string {
  const names = [...new Set(missing.map((id) => requirementName(id, titleOf)))];
  if (!names.length) return "the earlier quests";
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names[0]}, ${names[1]} and ${names.length - 2} more`;
}
const verb = (missing: readonly string[]) => (new Set(missing).size > 1 ? "are" : "is");

/** The solve screen's notice while a question is practice. */
export function practiceNotice(missing: readonly string[], titleOf: (id: string) => string | null | undefined): string {
  return `Practice: no rewards or campaign progress until ${requirementPhrase(missing, titleOf)} ${verb(missing)} cleared on the map.`;
}
/** The Quests page row's reason under a locked title. */
export function practiceRowReason(missing: readonly string[], titleOf: (id: string) => string | null | undefined): string {
  return `Locked on the map until ${requirementPhrase(missing, titleOf)} ${verb(missing)} cleared · practice only, no rewards`;
}
/** After a practice Submit that passes (no payoff, tick, plate, rewards or handoff). */
export function practiceClearText(missing: readonly string[], titleOf: (id: string) => string | null | undefined): string {
  return `Practice clear: every test passed, but ${practiceClearDetail(missing, titleOf).replace(/^But /, "")}`;
}
/** The practice result card's line under "Every test passed." */
export function practiceClearDetail(missing: readonly string[], titleOf: (id: string) => string | null | undefined): string {
  return `But nothing is earned yet. Come back when it's unlocked to earn it (clear ${requirementPhrase(missing, titleOf)} on the map first).`;
}

/** What the Run/Submit response says about practice (server truth); absent fields = not practice. */
export type PracticeFields = { practice?: boolean; missing?: string[] };
export function practiceOf(result: PracticeFields | null | undefined): { practice: boolean; missing: string[] } {
  return { practice: Boolean(result?.practice), missing: Array.isArray(result?.missing) ? result!.missing!.filter((id) => typeof id === "string") : [] };
}

/**
 * Which locked questions the Quests page may open as practice: every locked row except a party lock (that one is a
 * different rule: during a party questline the party decides; lib/party-lock.ts).
 */
export const canPractice = (row: { state: string }, partyLocked: boolean) => row.state === "locked" && !partyLocked;

/**
 * How the Notebook words the hint/solution cost (round 3: help opened in practice is free). Only the SERVER decides:
 * "free" once the server answered practice for this question (a help response or a Run/Submit with `practice: true`);
 * "unconfirmed" when only the browser's map lock says practice (the server decides at the moment of the reveal);
 * "normal" otherwise (today's multipliers).
 */
export type HelpCost = "free" | "unconfirmed" | "normal";
export function helpCost(serverPractice: boolean | undefined, locallyLocked: boolean): HelpCost {
  if (serverPractice === true) return "free";
  if (serverPractice === false) return "normal";
  return locallyLocked ? "unconfirmed" : "normal";
}
export const HELP_FREE_LINE = "Free in practice: nothing is recorded, so a later clear for credit still pays in full.";
export const HELP_UNCONFIRMED_LINE = "While this question is locked on the map, help is free (practice). The game checks when you open it.";

export const SOLUTION_SEEN_FREE_LINE = "Seen free in practice: it stays free and never makes a clear solution-assisted.";
/**
 * Round 4: after the unlock, hints already seen in practice stay visible and free; only a NEW hint counts. The next
 * hint is max(recorded, practice) + 1. Returns null when nothing was seen free beyond what is recorded.
 */
export function practiceSeenHintLine(recorded: number, practiceSeen: number, total: number): string | null {
  if (practiceSeen <= recorded) return null;
  const from = recorded + 1;
  const one = from === practiceSeen;
  const next = practiceSeen + 1;
  return `${one ? `Hint ${from} was` : `Hints ${from}\u2013${practiceSeen} were`} seen free in practice and ${one ? "stays" : "stay"} free.${next <= total ? ` The next one (hint ${next}) counts.` : ""}`;
}
