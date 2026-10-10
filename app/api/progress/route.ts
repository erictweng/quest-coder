import { NextResponse } from "next/server";
import { chooseStartOnce, readServerProgress, recordHintOpened, recordSolutionOpened, unlockShopPreview, writeClientProgress, type StoredProgress } from "../../../lib/progress-store";
import { findChallengeById, revealedContent } from "../../../lib/quests";
import { practiceHintCount, withPracticeReveal } from "../../../lib/progress-practice";
import { practiceState } from "../../../lib/progress-practice-server";
import { currentSession } from "../../../lib/session";
import { JsonRequestError, readCappedJson } from "../../../lib/read-json-request";

const MAX_BODY_BYTES = 1_000_000;

function progressResponse(progress: StoredProgress) {
  return NextResponse.json({ progress, revealed: revealedContent(progress) });
}

export async function GET() {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return progressResponse(await readServerProgress(session.progressKey));
}

/** Saves client-owned state: editor drafts, attempt history, and UI preferences. */
export async function PUT(request: Request) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  let body: { progress?: unknown };
  try { body = await readCappedJson(request, MAX_BODY_BYTES) as { progress?: unknown }; }
  catch (error) { return jsonBodyError(error); }
  if (!body || typeof body.progress !== "object" || body.progress === null) return NextResponse.json({ error: "invalid progress" }, { status: 400 });
  const clientProgress = body.progress as Record<string, unknown>;
  if ("lastChallengeId" in clientProgress) {
    const id = clientProgress.lastChallengeId;
    if (typeof id !== "string" || !findChallengeById(id)) delete clientProgress.lastChallengeId;
  }
  try { return progressResponse(await writeClientProgress(session.progressKey, clientProgress)); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "write failed" }, { status: 400 }); }
}

/** Player actions that change server-owned state: opening help, spending shards, and the first-login choice. */
export async function POST(request: Request) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  let body: { action?: unknown; challengeId?: unknown; choice?: unknown; count?: unknown };
  try { body = await readCappedJson(request, MAX_BODY_BYTES) as { action?: unknown; challengeId?: unknown; choice?: unknown; count?: unknown }; }
  catch (error) { return jsonBodyError(error); }
  const found = typeof body?.challengeId === "string" ? findChallengeById(body.challengeId) : null;
  // Help is open for every question. Practice is decided by the server at the moment of the reveal
  // (lib/progress-practice-server.ts, the same answer /api/run uses): help on a question in practice is FREE. It is
  // answered with the text and nothing is stored, so it never feeds the hint/solution multipliers when the question is
  // later solved for credit (Eric, round 3). Help on an unlocked question is recorded as before (today's multipliers).
  const practiceHelp = async (reveal: (stored: StoredProgress) => ReturnType<typeof withPracticeReveal>) => {
    if (!found) return null;
    const stored = await readServerProgress(session.progressKey);
    const state = await practiceState(session.progressKey, found.pack, found.challenge, stored.cleared);
    if (!state.practice) return null;
    return NextResponse.json({ progress: stored, revealed: reveal(stored), practice: true, missing: state.missing });
  };

  switch (body?.action) {
    case "open_hint": {
      if (!found) return NextResponse.json({ error: "unknown challenge" }, { status: 400 });
      const free = await practiceHelp((stored) => withPracticeReveal(revealedContent(stored), found.challenge, {
        kind: "hint", count: practiceHintCount(found.challenge, body.count, stored.hintsOpened[found.challenge.id] ?? 0)
      }));
      if (free) return free;
      return progressResponse(await recordHintOpened(session.progressKey, found.challenge.id, found.challenge.hints?.length ?? 0));
    }
    case "open_solution": {
      if (!found) return NextResponse.json({ error: "unknown challenge" }, { status: 400 });
      const free = await practiceHelp((stored) => withPracticeReveal(revealedContent(stored), found.challenge, { kind: "solution" }));
      if (free) return free;
      return progressResponse(await recordSolutionOpened(session.progressKey, found.challenge.id));
    }
    case "unlock_shop_preview":
      return progressResponse(await unlockShopPreview(session.progressKey));
    case "choose_start":
      // First-login choice (Tutorial Island or jump right in). Set once; repeats return the save unchanged.
      if (body.choice !== "island" && body.choice !== "forest") return NextResponse.json({ error: "invalid choice" }, { status: 400 });
      return progressResponse(await chooseStartOnce(session.progressKey, body.choice));
    default:
      return NextResponse.json({ error: "unknown action" }, { status: 400 });
  }
}

function jsonBodyError(error: unknown) {
  if (error instanceof JsonRequestError) return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
  return NextResponse.json({ error: "invalid request", code: "invalid_request" }, { status: 400 });
}
