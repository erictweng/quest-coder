import { NextResponse } from "next/server";
import { parseSync } from "../../../../lib/party-boss";
import { getBossService } from "../../../../lib/party-boss-server";
import type { BossOutcome } from "../../../../lib/party-boss-service";
import { createRateLimiter } from "../../../../lib/rate-limit";
import { JsonRequestError, readCappedJson } from "../../../../lib/read-json-request";
import { pingTopics } from "../../../../lib/realtime";
import { currentSession } from "../../../../lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Party boss fight (C4). POST { action }:
 * - "start" (leader, from the questline card), "join", "leave";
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
  if (!actionLimit(session.rateLimitKey).allowed) return NextResponse.json({ error: "Too many actions. Wait a moment.", code: "rate_limited" }, { status: 429 });
  switch (body.action) {
    case "start": return respond(await boss.start(user));
    case "join": return respond(await boss.join(user));
    case "leave": return respond(await boss.leave(user));
    default: return NextResponse.json({ error: "invalid boss action" }, { status: 400 });
  }
}
