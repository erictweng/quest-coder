import { NextResponse } from "next/server";
import { parseSync } from "../../../../lib/party-boss";
import { getAssistService } from "../../../../lib/party-assist-server";
import type { AssistOutcome } from "../../../../lib/party-assist-service";
import { createRateLimiter } from "../../../../lib/rate-limit";
import { JsonRequestError, readCappedJson } from "../../../../lib/read-json-request";
import { pingTopics } from "../../../../lib/realtime";
import { currentSession } from "../../../../lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Party Assist. POST { action }:
 * - "join" { quest }: help a teammate on their unfinished quest (you have no unfinished quest yourself);
 * - "leave": a helper leaves; the owner leaving = Stop sharing (the room ends);
 * - "sync" { since, updates?, awareness?, ping? }: the shared editor's edits and cursor (as the boss fight's).
 * Only the owner's normal /api/run Submit counts; this route never grades.
 */
const MAX_BODY_BYTES = 64_000;
const syncLimit = createRateLimiter({ limit: 600, windowMs: 60_000 });
const actionLimit = createRateLimiter({ limit: 30, windowMs: 60_000 });

async function respond(outcome: AssistOutcome) {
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
  const assist = await getAssistService();
  const user = session.progressKey;
  if (body.action === "sync") {
    if (!syncLimit(session.rateLimitKey).allowed) return NextResponse.json({ error: "Too many edits at once. Slow down a moment.", code: "rate_limited" }, { status: 429 });
    const sync = parseSync(body);
    if (!sync) return NextResponse.json({ error: "invalid sync" }, { status: 400 });
    return respond(await assist.sync(user, sync));
  }
  if (!actionLimit(session.rateLimitKey).allowed) return NextResponse.json({ error: "Too many actions. Wait a moment.", code: "rate_limited" }, { status: 429 });
  switch (body.action) {
    case "join": {
      if (typeof body.quest !== "string" || !/^[a-z0-9-]{1,120}$/.test(body.quest)) return NextResponse.json({ error: "invalid quest" }, { status: 400 });
      return respond(await assist.join(user, body.quest));
    }
    case "leave": return respond(await assist.leave(user));
    default: return NextResponse.json({ error: "invalid assist action" }, { status: 400 });
  }
}
