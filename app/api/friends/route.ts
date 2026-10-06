import { NextResponse } from "next/server";
import { REQUEST_MESSAGES, type FriendsState } from "../../../lib/friends";
import { getFriendStore } from "../../../lib/friends-store";
import { createRateLimiter } from "../../../lib/rate-limit";
import { JsonRequestError, readCappedJson } from "../../../lib/read-json-request";
import { currentSession } from "../../../lib/session";

/**
 * Friends (C1). GET: your code, friends and requests. POST actions: request (by friend code), accept, decline,
 * remove (a friend or your own pending request), regenerate (a new code; the old one stops working).
 * Friend-code requests are limited in the store (10 tries an hour); this per-instance limit only stops floods.
 */
const MAX_BODY_BYTES = 2_000;
const actionLimit = createRateLimiter({ limit: 60, windowMs: 60_000 });

function stateResponse(state: FriendsState, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ ...extra, friends: state }, { headers: { "Cache-Control": "no-store" } });
}

export async function GET() {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const store = await getFriendStore();
  return stateResponse(await store.state(session.progressKey, session.displayName));
}

export async function POST(request: Request) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const limited = actionLimit(session.rateLimitKey);
  if (!limited.allowed) return NextResponse.json({ error: "Too many friend actions. Wait a moment.", code: "rate_limited" }, { status: 429, headers: { "Retry-After": String(limited.retryAfterSeconds) } });

  let body: { action?: unknown; code?: unknown; id?: unknown };
  try { body = await readCappedJson(request, MAX_BODY_BYTES) as typeof body; }
  catch (error) {
    if (error instanceof JsonRequestError) return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    return NextResponse.json({ error: "invalid request", code: "invalid_request" }, { status: 400 });
  }
  const store = await getFriendStore();
  const user = session.progressKey;
  const name = session.displayName;
  const id = typeof body?.id === "string" && /^\d{1,15}$/.test(body.id) ? body.id : null;

  switch (body?.action) {
    case "request": {
      if (typeof body.code !== "string" || body.code.length > 40) return NextResponse.json({ error: "invalid code" }, { status: 400 });
      const { result, state } = await store.request(user, name, body.code);
      return stateResponse(state, { result, message: REQUEST_MESSAGES[result] ?? "" });
    }
    case "accept":
    case "decline": {
      if (!id) return NextResponse.json({ error: "invalid id" }, { status: 400 });
      const { result, state } = await store.respond(user, name, id, body.action === "accept");
      return stateResponse(state, { result });
    }
    case "remove":
      if (!id) return NextResponse.json({ error: "invalid id" }, { status: 400 });
      return stateResponse(await store.remove(user, name, id));
    case "regenerate":
      return stateResponse(await store.regenerateCode(user, name));
    default:
      return NextResponse.json({ error: "unknown action" }, { status: 400 });
  }
}
