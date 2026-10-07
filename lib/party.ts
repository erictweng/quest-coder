/**
 * Parties (C2). Rules, enforced by both stores (lib/party-store.ts, migration 202610080001):
 * - one party at a time, PARTY_SIZE seats; any member can invite an accepted friend (online or not);
 *   invites last INVITE_TTL_MS; joining another party leaves your current one;
 * - the leader picks the region (any region the leader has discovered: members join the leader's world);
 *   if the leader leaves, the longest-standing member leads; the party ends when the last member leaves;
 * - lobby members offline for LOBBY_DROP_MS are dropped, with a note to the others;
 * - any change to the lineup clears everyone's READY; picking or changing the region keeps it (only START needs READY).
 * - C3: when everyone's READY the leader STARTs the region's questline. Each member claims one quest at a time and
 *   solves it alone; the clear counts in the leader's world (leader's campaign), the solver gets the rewards
 *   (once per player and quest). Leaving releases your unfinished claims. The boss (together) is C4.
 * Browsers only see party ids, member/invite row ids and their own inbox key, never user ids.
 */
export const PARTY_SIZE = 3;
export const INVITE_TTL_MS = 10 * 60 * 1000;
export const ONLINE_WINDOW_MS = 70 * 1000;
export const LOBBY_DROP_MS = 2 * 60 * 1000;
export const NOTICE_MS = 60 * 1000;
/** Heartbeat while the tab is open: slow when Realtime pings arrive, fast when it isn't available (local dev). */
export const HEARTBEAT_MS = 30 * 1000;
export const POLL_MS_WITHOUT_REALTIME = 3 * 1000;
/** Without Realtime and not in a party (nothing to watch but your inbox): poll gently. */
export const IDLE_POLL_MS_WITHOUT_REALTIME = 10 * 1000;

export type PartyMember = { id: string; name: string; xp: number; leader: boolean; ready: boolean; online: boolean; you: boolean };
export type PartyInvite = { id: string; name: string; expiresAt: string };
export type IncomingInvite = { id: string; from: string; region: string | null; seats: number; expiresAt: string };
/** C3: a started party questline. `claims` lists claimed quests; the client knows the region's quest list. */
export type PartyClaim = { quest: string; memberId: string; name: string; you: boolean; cleared: boolean };
export type PartyRun = { region: string; claims: PartyClaim[] };
/** C4: the party boss fight, if any (added by the route from lib/party-boss-service.ts). */
export type PartyBoss = { bossId: string; region: string; status: "fighting" | "grading" | "won"; you: "joined" | "left" | "out"; startedAgo?: number } | null;
/** START draft (lib/party-draft.ts) and Assist rooms (lib/party-assist.ts), added by the route. */
export type Party = { id: string; region: string | null; members: PartyMember[]; invites: PartyInvite[]; notice: string | null; run: PartyRun | null; boss?: PartyBoss; gate?: import("./party-boss").PartyGate; draft?: import("./party-draft").DraftView | null; assists?: import("./party-assist").AssistSummary[] };
export type PartyState = { inbox: string; party: Party | null; incoming: IncomingInvite[] };

export type PartyResult =
  | "ok" | "invited" | "already_invited" | "already_member" | "not_friend" | "full"
  | "joined" | "declined" | "expired" | "not_found" | "not_leader" | "not_in_party" | "unknown_region"
  | "not_ready" | "no_region" | "run_active" | "no_run" | "taken" | "unknown_quest"
  | "draft_active" | "no_draft" | "not_choosing";

export const PARTY_MESSAGES: Partial<Record<PartyResult, string>> = {
  invited: "Invite sent.",
  already_invited: "They're already invited. The invite was renewed.",
  already_member: "They're already in your party.",
  not_friend: "You can only invite friends.",
  full: `The party is full (${PARTY_SIZE} players).`,
  expired: "That invite has expired.",
  not_found: "That invite is no longer there.",
  not_leader: "Only the party leader can do that.",
  not_in_party: "You're not in a party.",
  unknown_region: "Pick a region you've discovered.",
  not_ready: "Everyone needs to be READY first.",
  no_region: "Pick the party's region on the map first.",
  run_active: "The party questline is under way. End it first.",
  no_run: "The party hasn't started a questline.",
  taken: "Someone already claimed that quest.",
  unknown_quest: "That quest isn't part of the party's region.",
  draft_active: "Quests are being handed out. Wait a moment.",
  no_draft: "There's no quest pick going on.",
  not_choosing: "You already have your quest."
};

export type PartyAction =
  | { action: "invite"; friend: string }
  | { action: "cancel_invite"; id: string }
  | { action: "join" | "decline"; id: string }
  | { action: "leave" }
  | { action: "kick"; member: string }
  | { action: "ready"; ready: boolean }
  | { action: "region"; region: string }
  | { action: "start"; mode?: "pick" | "shuffle" }
  | { action: "end_run" }
  | { action: "pick"; quest: string }
  | { action: "claim" | "unclaim"; quest: string };

/** Everyone in the party except the leader has pressed READY (and there is someone besides the leader). */
export function everyoneReady(party: Party | null): boolean {
  if (!party) return false;
  const others = party.members.filter((m) => !m.leader);
  return others.length > 0 && others.every((m) => m.ready);
}

export function emptyPartyState(inbox = ""): PartyState {
  return { inbox, party: null, incoming: [] };
}

const str = (v: unknown, max = 200) => (typeof v === "string" ? v.slice(0, max) : "");
const arr = (v: unknown) => (Array.isArray(v) ? v.slice(0, 20) : []);
const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {});
const xpOf = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0; };

/** Defensive parse of a store/RPC result. */
export function normalizePartyState(value: unknown): PartyState {
  const v = obj(value);
  const p = v.party ? obj(v.party) : null;
  return {
    inbox: str(v.inbox, 80),
    party: p && str(p.id) ? {
      id: str(p.id, 80),
      region: typeof p.region === "string" ? p.region.slice(0, 120) : null,
      notice: typeof p.notice === "string" ? p.notice.slice(0, 160) : null,
      members: arr(p.members).map(obj).filter((m) => m.id !== undefined).map((m) => ({
        id: String(m.id), name: str(m.name, 80), xp: xpOf(m.xp), leader: m.leader === true, ready: m.ready === true, online: m.online === true, you: m.you === true
      })),
      invites: arr(p.invites).map(obj).filter((i) => i.id !== undefined).map((i) => ({ id: String(i.id), name: str(i.name, 80), expiresAt: str(i.expiresAt, 40) })),
      run: p.run && typeof obj(p.run).region === "string" ? {
        region: str(obj(p.run).region, 120),
        claims: arr(obj(p.run).claims).map(obj).filter((c) => typeof c.quest === "string").map((c) => ({
          quest: str(c.quest, 120), memberId: String(c.memberId ?? ""), name: str(c.name, 80), you: c.you === true, cleared: c.cleared === true
        }))
      } : null
    } : null,
    incoming: arr(v.incoming).map(obj).filter((i) => i.id !== undefined).map((i) => ({
      id: String(i.id), from: str(i.from, 80), region: typeof i.region === "string" ? i.region.slice(0, 120) : null,
      seats: Math.max(0, Math.min(PARTY_SIZE, Number(i.seats) || 0)), expiresAt: str(i.expiresAt, 40)
    }))
  };
}

/** Realtime topics. Pings carry nothing: they only tell a browser to ask the server again. */
export const partyTopic = (partyId: string) => `party:${partyId}`;
export const inboxTopic = (inbox: string) => `inbox:${inbox}`;

/** "region/quest" keys the route passes for claimable quests (every non-boss quest of every region). */
export const questKey = (region: string, quest: string) => `${region}/${quest}`;
