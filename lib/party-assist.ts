import type { PingKind } from "./party-boss.ts";

/**
 * Party Assist (C3b): during a running party questline, a player whose own quest is done (no unfinished claim)
 * can join a teammate's unfinished quest in a shared live editor (the boss fight's CodeMirror 6 + Yjs relay).
 * Rules, enforced by lib/party-assist-service.ts over both stores (migration 202610130001):
 * - one room per claimed quest, at most MAX_HELPERS helpers; a helper is in one room at a time;
 * - only the owner's Submit counts (through the normal /api/run path, with the shared code); helpers get no
 *   rewards for that quest and can't open its hints or solution (no hint penalty for the owner);
 * - the shared doc starts from the owner's saved draft (else the quest's starter code);
 * - the room ends when the owner clears the quest, the owner stops sharing, the questline ends or the party's
 *   lineup changes. A helper who claims a quest of their own drops out of the room.
 * Browsers only see member row ids, never user ids.
 */
export const MAX_HELPERS = 2;

export type AssistPerson = {
  /** Party member row id. */
  id: string;
  name: string;
  color: string;
  you: boolean;
  owner: boolean;
  /** ms since this person's last sync (null if never). */
  lastSeenAgo: number | null;
  ping: { line: number; kind: PingKind; ago: number } | null;
};
/** The room you're in (owner or helper), with the people in it. */
export type AssistView = { quest: string; region: string; head: number; people: AssistPerson[] };
/** In the party state: every live room of the party (for the questline card and the map chips). */
export type AssistSummary = { quest: string; owner: string; ownerName: string; helpers: Array<{ id: string; name: string; you: boolean }>; you: "owner" | "helper" | null };
export type AssistSyncResponse = { result: string; message?: string | null; room: AssistView | null; updates: Array<{ seq: number; data: string }>; awareness: Array<{ id: string; data: string }> };

export const ASSIST_MESSAGES: Record<string, string> = {
  not_in_party: "You're not in a party.",
  no_run: "The party hasn't started a questline.",
  busy: "Finish your own quest first. Assist opens once you have no quest in progress.",
  not_claimed: "That quest isn't being solved by a teammate right now.",
  own_quest: "That's your own quest.",
  full: `That quest already has ${MAX_HELPERS} helpers.`,
  no_room: "That shared editor has closed.",
  too_long: "The shared code is too long.",
  bad_update: "That edit couldn't be applied. Reloading the shared code."
};
