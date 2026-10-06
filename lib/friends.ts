/**
 * Friends (C1): friend codes, requests and the shared shapes the store, API and friends book use.
 * Rules (both stores enforce them): a request only goes out by friend code or link and needs the other player to
 * accept; at most FRIEND_ATTEMPTS_PER_HOUR request attempts per player per hour (wrong codes count, so codes can't be
 * guessed); at most MAX_FRIENDS friends plus outgoing requests.
 */

/** No I, O, 0 or 1: easy to read aloud and type. 32 symbols, so a random byte maps without bias. */
export const FRIEND_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const FRIEND_ATTEMPTS_PER_HOUR = 10;
export const MAX_FRIENDS = 100;
export const FRIEND_CODE_PARAM = "friend";

/** `ABCD-EFGH` from 8 random bytes. */
export function friendCodeFromBytes(bytes: ArrayLike<number>): string {
  if (bytes.length < 8) throw new Error("need 8 random bytes");
  let raw = "";
  for (let i = 0; i < 8; i += 1) raw += FRIEND_CODE_ALPHABET[bytes[i] % 32];
  return `${raw.slice(0, 4)}-${raw.slice(4)}`;
}

/** Accepts what people actually type (lowercase, spaces, missing dash) and returns `ABCD-EFGH`, or null. */
export function normalizeFriendCode(input: unknown): string | null {
  if (typeof input !== "string" || input.length > 40) return null;
  const raw = input.toUpperCase().replace(/[\s-]/g, "");
  if (raw.length !== 8) return null;
  for (const ch of raw) if (!FRIEND_CODE_ALPHABET.includes(ch)) return null;
  return `${raw.slice(0, 4)}-${raw.slice(4)}`;
}

export function friendLink(origin: string, code: string): string {
  return `${origin.replace(/\/$/, "")}/?${FRIEND_CODE_PARAM}=${encodeURIComponent(code)}`;
}

/** `online`: seen in the last ONLINE_WINDOW_MS (lib/party.ts). */
export type FriendEntry = { id: string; name: string; xp: number; since: string; online?: boolean };
export type FriendRequestEntry = { id: string; name: string; xp: number; at: string };
export type FriendsState = {
  code: string;
  friends: FriendEntry[];
  incoming: FriendRequestEntry[];
  outgoing: FriendRequestEntry[];
};

export type FriendRequestResult =
  | "sent" | "accepted" | "already_friends" | "already_sent"
  | "not_found" | "self" | "friend_limit" | "their_limit" | "rate_limited";

export type FriendRespondResult = "accepted" | "declined" | "not_found" | "friend_limit" | "their_limit";

/** What the friends book says after a request. Never reveals whether someone declined you. */
export const REQUEST_MESSAGES: Record<FriendRequestResult, string> = {
  sent: "Request sent. They'll see it in their friends book.",
  accepted: "They had already asked you, so you're now friends.",
  already_friends: "You're already friends.",
  already_sent: "You already sent them a request.",
  not_found: "No player has that code. Check it and try again.",
  self: "That's your own code.",
  friend_limit: `You have ${MAX_FRIENDS} friends and requests already. Remove one first.`,
  their_limit: "Their friends list is full.",
  rate_limited: `That's ${FRIEND_ATTEMPTS_PER_HOUR} tries this hour. Try again later.`
};

export function emptyFriendsState(code = ""): FriendsState {
  return { code, friends: [], incoming: [], outgoing: [] };
}

/** Defensive parse of a store/RPC result into FriendsState (unknown fields dropped, lists capped). */
export function normalizeFriendsState(value: unknown): FriendsState {
  const v = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const list = (raw: unknown, dateKey: "since" | "at") => (Array.isArray(raw) ? raw : []).slice(0, 300).flatMap((item) => {
    const r = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    if (r.id === undefined || r.id === null || typeof r.name !== "string") return [];
    const xp = Number(r.xp);
    const entry: Record<string, unknown> = { id: String(r.id), name: r.name.slice(0, 80), xp: Number.isFinite(xp) && xp > 0 ? Math.floor(xp) : 0, [dateKey]: typeof r[dateKey] === "string" ? r[dateKey] : "" };
    if (dateKey === "since") entry.online = r.online === true;
    return [entry];
  });
  return {
    code: typeof v.code === "string" ? v.code : "",
    friends: list(v.friends, "since") as FriendEntry[],
    incoming: list(v.incoming, "at") as FriendRequestEntry[],
    outgoing: list(v.outgoing, "at") as FriendRequestEntry[]
  };
}
