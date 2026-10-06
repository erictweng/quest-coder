import { NextResponse } from "next/server";
import { PARTY_MESSAGES, questKey, type PartyAction } from "../../../lib/party";
import { getPartyStore, type PartyOutcome } from "../../../lib/party-store";
import { readServerProgress } from "../../../lib/progress-store";
import { listPackSlugs, loadQuestPack } from "../../../lib/quests";
import { createRateLimiter } from "../../../lib/rate-limit";
import { JsonRequestError, readCappedJson } from "../../../lib/read-json-request";
import { pingTopics } from "../../../lib/realtime";
import { getBossStore } from "../../../lib/party-boss-store";
import { bossSummary } from "../../../lib/party-boss-service";
import { discoveredRegions } from "../../../lib/region-art";
import { currentSession } from "../../../lib/session";

/**
 * Parties (C2). GET is also the heartbeat (online dots, offline drops). POST actions: invite (a friend link id),
 * cancel_invite, join, decline, leave, kick (leader), ready, region (leader; a region the leader has discovered),
 * C3: start / end_run (leader), claim / unclaim (a quest of the party's running region; never the boss).
 */
const MAX_BODY_BYTES = 2_000;
const actionLimit = createRateLimiter({ limit: 60, windowMs: 60_000 });
const readLimit = createRateLimiter({ limit: 120, windowMs: 60_000 });
const ID = /^\d{1,15}$/;

async function respond(outcome: PartyOutcome, userId: string, action?: PartyAction) {
  const store = await getBossStore();
  // A new or ended questline ends any boss fight (C4).
  if (outcome.result === "ok" && outcome.state.party && (action?.action === "start" || action?.action === "end_run")) await store.end(outcome.state.party.id);
  if (outcome.state.party) {
    const boss = bossSummary(await store.context(userId).catch(() => null), userId);
    outcome = { ...outcome, state: { ...outcome.state, party: { ...outcome.state.party, boss } } };
  }
  // Awaited (2 s cap): serverless functions may stop as soon as the response is sent.
  await pingTopics(outcome.topics);
  return NextResponse.json({ result: outcome.result, message: PARTY_MESSAGES[outcome.result] ?? null, party: outcome.state }, { headers: { "Cache-Control": "no-store" } });
}

export async function GET() {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!readLimit(session.rateLimitKey).allowed) return NextResponse.json({ error: "slow down" }, { status: 429 });
  return respond(await (await getPartyStore()).state(session.progressKey, session.displayName), session.progressKey);
}

function parseAction(body: Record<string, unknown>): PartyAction | null {
  const id = typeof body.id === "string" && ID.test(body.id) ? body.id : null;
  switch (body.action) {
    case "invite": return typeof body.friend === "string" && ID.test(body.friend) ? { action: "invite", friend: body.friend } : null;
    case "cancel_invite": return id ? { action: "cancel_invite", id } : null;
    case "join": case "decline": return id ? { action: body.action, id } : null;
    case "leave": return { action: "leave" };
    case "kick": return typeof body.member === "string" && ID.test(body.member) ? { action: "kick", member: body.member } : null;
    case "ready": return typeof body.ready === "boolean" ? { action: "ready", ready: body.ready } : null;
    case "region": return typeof body.region === "string" && body.region.length <= 120 ? { action: "region", region: body.region } : null;
    case "start": case "end_run": return { action: body.action };
    case "claim": case "unclaim": return typeof body.quest === "string" && body.quest.length <= 120 ? { action: body.action, quest: body.quest } : null;
    default: return null;
  }
}

export async function POST(request: Request) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const limited = actionLimit(session.rateLimitKey);
  if (!limited.allowed) return NextResponse.json({ error: "Too many party actions. Wait a moment.", code: "rate_limited" }, { status: 429, headers: { "Retry-After": String(limited.retryAfterSeconds) } });
  let body: Record<string, unknown>;
  try { body = (await readCappedJson(request, MAX_BODY_BYTES) ?? {}) as Record<string, unknown>; }
  catch (error) {
    if (error instanceof JsonRequestError) return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    return NextResponse.json({ error: "invalid request", code: "invalid_request" }, { status: 400 });
  }
  const action = parseAction(body);
  if (!action) return NextResponse.json({ error: "invalid party action" }, { status: 400 });
  // The leader's world: any region the leader has discovered.
  let allowed: string[] = [];
  if (action.action === "region") {
    const { cleared } = await readServerProgress(session.progressKey);
    allowed = discoveredRegions(listPackSlugs().map((slug) => loadQuestPack(slug)), cleared).map((pack) => pack.slug);
  }
  // Claimable: every quest of every region except bosses (the store checks it's the party's region).
  if (action.action === "claim") {
    allowed = listPackSlugs().map((slug) => loadQuestPack(slug)).flatMap((pack) => pack.quests.map((quest) => questKey(pack.slug, quest.id)));
  }
  return respond(await (await getPartyStore()).act(session.progressKey, session.displayName, action, allowed), session.progressKey, action);
}
