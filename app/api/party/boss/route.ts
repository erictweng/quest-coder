import { NextResponse } from "next/server";
import { BOSS_MESSAGES, parseSync } from "../../../../lib/party-boss";
import { getBossService } from "../../../../lib/party-boss-server";
import type { BossOutcome } from "../../../../lib/party-boss-service";
import { createRateLimiter } from "../../../../lib/rate-limit";
import { JsonRequestError, readCappedJson } from "../../../../lib/read-json-request";
import { pingTopics } from "../../../../lib/realtime";
import { currentSession } from "../../../../lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Grading waits for the runner.
export const maxDuration = 60;

/**
 * Party boss fight (C4). POST { action }:
 * - "gate": { ready?, skip? } — the ready room's heartbeat (every 5 s while the boss gate card is up), Ready / Not yet,
 *   and the vote to go in without members gone for 30 s; the fight starts when everyone (still here) is ready;
 * - "start" (leader: Start anyway, everyone enters), "join", "leave";
 * - "submit": { head, on, localDate } — your Submit on version `head`; grading runs when every fighter submitted it;
 * - "vote": { member, on } — continue without a fighter gone for 30 s (everyone still connected must agree);
 * - "run": the latest result's graded run, for the Submit animation (fetched once per result);
 * - "sync": { since, updates?, awareness?, ping? } — the shared editor's edits and cursor, every 250 ms while typing.
 */
const MAX_BODY_BYTES = 64_000;
// Typing sends at most 4 syncs a second; heartbeats and pings add a little.
const syncLimit = createRateLimiter({ limit: 600, windowMs: 60_000 });
const actionLimit = createRateLimiter({ limit: 30, windowMs: 60_000 });

async function respond(outcome: BossOutcome) {
  await pingTopics(outcome.topics);
  return NextResponse.json(outcome.response, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  let body: Record<string, unknown>;
  try { body = (await readCappedJson(request, MAX_BODY_BYTES) ?? {}) as Record<string, unknown>; }
  catch (error) {
    if (error instanceof JsonRequestError) return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    return NextResponse.json({ error: "invalid request" }, { status: 400 });
  }
  const boss = await getBossService();
  const user = session.progressKey;
  if (body.action === "sync") {
    if (!syncLimit(session.rateLimitKey).allowed) return NextResponse.json({ error: "Too many edits at once. Slow down a moment.", code: "rate_limited" }, { status: 429 });
    const sync = parseSync(body);
    if (!sync) return NextResponse.json({ error: "invalid sync" }, { status: 400 });
    return respond(await boss.sync(user, sync));
  }
  if (body.action === "gate") {
    // Heartbeats share the sync budget (one every 5 s per open card).
    if (!syncLimit(session.rateLimitKey).allowed) return NextResponse.json({ error: "Too many requests. Wait a moment.", code: "rate_limited" }, { status: 429 });
    if ((body.ready !== undefined && typeof body.ready !== "boolean") || (body.skip !== undefined && typeof body.skip !== "boolean")) return NextResponse.json({ error: "invalid gate" }, { status: 400 });
    const outcome = await boss.gate(user, { ready: body.ready as boolean | undefined, skip: body.skip as boolean | undefined });
    await pingTopics(outcome.topics);
    return NextResponse.json({ result: outcome.result, message: BOSS_MESSAGES[outcome.result] ?? null, gate: outcome.gate, started: outcome.started }, { headers: { "Cache-Control": "no-store" } });
  }
  if (!actionLimit(session.rateLimitKey).allowed) return NextResponse.json({ error: "Too many actions. Wait a moment.", code: "rate_limited" }, { status: 429 });
  switch (body.action) {
    case "run": return NextResponse.json(await boss.run(user), { headers: { "Cache-Control": "no-store" } });
    case "start": return respond(await boss.start(user));
    case "join": return respond(await boss.join(user));
    case "leave": return respond(await boss.leave(user));
    case "submit": {
      const head = Number(body.head);
      if (typeof body.on !== "boolean" || !Number.isSafeInteger(head) || head < 0) return NextResponse.json({ error: "invalid submit" }, { status: 400 });
      return respond(await boss.submit(user, head, body.on, body.localDate));
    }
    case "vote": {
      if (typeof body.member !== "string" || !/^\d{1,15}$/.test(body.member) || typeof body.on !== "boolean") return NextResponse.json({ error: "invalid vote" }, { status: 400 });
      return respond(await boss.vote(user, body.member, body.on));
    }
    default: return NextResponse.json({ error: "invalid boss action" }, { status: 400 });
  }
}
