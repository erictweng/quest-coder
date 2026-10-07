import type { Party } from "./party.ts";
import { MAX_HELPERS } from "./party-assist.ts";

/**
 * Who you could hop in and help right now (the ✚ chips in the solve top bar and on the map's party cards).
 * Same rules as the questline card's ✚ Assist: your own quest is done (no unfinished claim of yours), the teammate
 * is still in the party and still solving, and their room has a free helper seat (or you're already in it).
 */
export type AssistTarget = {
  quest: string;
  memberId: string;
  name: string;
  /** Index in the party list, for the member's colour. */
  index: number;
  /** You're already helping in this room: the chip takes you back. */
  helping: boolean;
  /** Their room already has MAX_HELPERS helpers. */
  full: boolean;
};

export function assistTargets(p: Party | null | undefined): AssistTarget[] {
  if (!p?.run) return [];
  const claims = p.run.claims;
  if (claims.some((c) => c.you && !c.cleared)) return [];
  const rooms = p.assists ?? [];
  const out: AssistTarget[] = [];
  p.members.forEach((member, index) => {
    if (member.you) return;
    const solving = claims.find((c) => c.memberId === member.id && !c.cleared);
    if (!solving) return;
    const room = rooms.find((r) => r.quest === solving.quest);
    const helping = room?.you === "helper";
    out.push({ quest: solving.quest, memberId: member.id, name: member.name, index, helping, full: !helping && (room?.helpers.length ?? 0) >= MAX_HELPERS });
  });
  return out;
}
