import { NextResponse } from "next/server";
import { PARTY_MESSAGES, partyTopic, questKey, type PartyAction } from "../../../lib/party";
import { getPartyStore, type PartyOutcome } from "../../../lib/party-store";
import { readServerProgress } from "../../../lib/progress-store";
import { listPackSlugs, loadQuestPack } from "../../../lib/quests";
import { createRateLimiter } from "../../../lib/rate-limit";
import { JsonRequestError, readCappedJson } from "../../../lib/read-json-request";
import { pingTopics } from "../../../lib/realtime";
import { getBossStore } from "../../../lib/party-boss-store";
import { bossSummary, gateView } from "../../../lib/party-boss-service";
import { getDraftService } from "../../../lib/party-draft-server";
import { getAssistService } from "../../../lib/party-assist-server";
import { discoveredRegions } from "../../../lib/region-art";
import { currentSession } from "../../../lib/session";

/**
 * Parties (C2). GET is also the heartbeat (online dots, offline drops). POST actions: invite (a friend link id),
 * cancel_invite, join, decline, leave, kick (leader), ready, region (leader; a region the leader has discovered),
 * C3: start / end_run (leader), claim / unclaim (a quest of the party's running region; never the boss).
 * START (leader, { mode: "pick" | "shuffle" }) opens the quest draft: countdown, pick (or deal), clashes, then the
 * questline starts with everyone's quest claimed (lib/party-draft*.ts). "pick" { quest } points at a quest.
 */
const MAX_BODY_BYTES = 2_000;
const actionLimit = createRateLimiter({ limit: 60, windowMs: 60_000 });
const readLimit = createRateLimiter({ limit: 120, windowMs: 60_000 });
const ID = /^\d{1,15}$/;

async function respond(outcome: PartyOutcome, userId: string, displayName: string, action?: PartyAction) {
  const store = await getBossStore();
  const drafts = await getDraftService();
  // A new or ended questline ends any boss fight (C4).
  if (outcome.result === "ok" && outcome.state.party && action?.action === "end_run") await store.end(outcome.state.party.id);
  let ctx = outcome.state.party ? await store.context(userId).catch(() => null) : null;
  // Close a pick round that is due (time up / everyone chose); the questline may start here.
  if (ctx && await drafts.tick(ctx).catch(() => false)) {
    outcome = { ...outcome, state: (await (await getPartyStore()).state(userId, displayName)).state, topics: [...outcome.topics, partyTopic(ctx.partyId)] };
    ctx = await store.context(userId).catch(() => null);
  }
  if (outcome.state.party) {
    const boss = bossSummary(ctx, userId);
    // The ready room while the boss gate is open (no fight yet).
    const gate = ctx?.runRegion && listPackSlugs().includes(ctx.runRegion) ? gateView(ctx, loadQuestPack(ctx.runRegion), new Date()) : null;
    const draft = ctx ? await drafts.view(ctx, userId).catch(() => null) : null;
    // Assist rooms (ended ones are tidied here, with a ping so helpers' editors close).
    const assist = ctx ? await (await getAssistService()).summary(userId, ctx).catch(() => ({ assists: [], topics: [] as string[] })) : { assists: [], topics: [] as string[] };
    outcome = { ...outcome, topics: [...outcome.topics, ...assist.topics], state: { ...outcome.state, party: { ...outcome.state.party, boss, gate, draft, assists: assist.assists } } };
  }
  // Awaited (2 s cap): serverless functions may stop as soon as the response is sent.
  await pingTopics([...new Set(outcome.topics)]);
  return NextResponse.json({ result: outcome.result, message: PARTY_MESSAGES[outcome.result] ?? null, party: outcome.state }, { headers: { "Cache-Control": "no-store" } });
}

export async function GET() {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!readLimit(session.rateLimitKey).allowed) return NextResponse.json({ error: "slow down" }, { status: 429 });
  return respond(await (await getPartyStore()).state(session.progressKey, session.displayName), session.progressKey, session.displayName);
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
    case "start": return { action: "start", mode: body.mode === "shuffle" ? "shuffle" : "pick" };
    case "end_run": return { action: "end_run" };
    case "pick": return typeof body.quest === "string" && body.quest.length <= 120 ? { action: "pick", quest: body.quest } : null;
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
  const party = await getPartyStore();
  const drafts = await getDraftService();
  const user = session.progressKey;
  const plain = async (result: PartyOutcome["result"], topics: string[] = []) => ({ ...(await party.state(user, session.displayName)), result, topics });
  // The quest draft: START opens it, "pick" points at a quest. While it runs, the lineup's choices are frozen.
  if (action.action === "start") {
    const started = await drafts.start(user, session.displayName, action.mode ?? "pick");
    return respond(await plain(started.result, started.topics), user, session.displayName, action);
  }
  if (action.action === "pick") {
    const picked = await drafts.pick(user, action.quest);
    return respond(await plain(picked.result, picked.topics), user, session.displayName, action);
  }
  if (action.action === "ready" || action.action === "region" || action.action === "claim" || action.action === "unclaim" || action.action === "end_run") {
    const ctx = await (await getBossStore()).context(user).catch(() => null);
    if (ctx && await drafts.busy(ctx.partyId)) {
      if (action.action !== "end_run") return respond(await plain("draft_active"), user, session.displayName, action);
      // The leader ends it: the draft goes too.
      if (ctx.leader === user) await drafts.cancel(ctx.partyId);
      return respond(await plain(ctx.leader === user ? "ok" : "not_leader", [partyTopic(ctx.partyId)]), user, session.displayName, action);
    }
    if (ctx && action.action === "end_run" && ctx.leader === user) await drafts.cancel(ctx.partyId);
  }
  // The leader's world: any campaign region the leader has discovered (Tutorial Island isn't a party region yet).
  let allowed: string[] = [];
  if (action.action === "region") {
    const { cleared } = await readServerProgress(session.progressKey);
    allowed = discoveredRegions(listPackSlugs().map((slug) => loadQuestPack(slug)).filter((pack) => !pack.island), cleared).map((pack) => pack.slug);
  }
  // Claimable: every quest of every region except bosses (the store checks it's the party's region).
  if (action.action === "claim") {
    allowed = listPackSlugs().map((slug) => loadQuestPack(slug)).flatMap((pack) => pack.quests.map((quest) => questKey(pack.slug, quest.id)));
  }
  return respond(await party.act(user, session.displayName, action, allowed), user, session.displayName, action);
}
