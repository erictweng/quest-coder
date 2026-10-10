import { NextResponse } from "next/server";
import { chooseStartOnce, readServerProgress, recordHintOpened, recordPracticeHintOpened, recordPracticeSolutionOpened, recordSolutionOpened, unlockShopPreview, writeClientProgress, type StoredProgress } from "../../../lib/progress-store";
import { findChallengeById, revealedContent } from "../../../lib/quests";
import { helpAction } from "../../../lib/progress-practice";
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
  let body: { action?: unknown; challengeId?: unknown; choice?: unknown };
  try { body = await readCappedJson(request, MAX_BODY_BYTES) as { action?: unknown; challengeId?: unknown; choice?: unknown }; }
  catch (error) { return jsonBodyError(error); }
  const found = typeof body?.challengeId === "string" ? findChallengeById(body.challengeId) : null;
  // Help is open for every question (Eric, rounds 3 + 4). The server decides at the moment of the reveal, from its own
  // stored progress only (lib/progress-practice-server.ts practiceState, the same answer /api/run uses, plus
  // lib/progress-practice.ts helpAction):
  // - in practice: free, stored in `practiceRevealed` (never a multiplier input), so it survives reload, autosave and
  //   the unlock;
  // - not in practice: help already seen (incl. free in practice) is shown again and NOT recorded; only a new hint
  //   (max(recorded, practice) + 1) or a first-time solution is recorded and keeps today's multipliers.
  // The response always carries `revealed` (recorded + practice text), `practice`, `missing` (in practice) and
  // `recorded` (whether this call counted toward the multipliers).
  const openHelp = async (kind: "hint" | "solution") => {
    if (!found) return NextResponse.json({ error: "unknown challenge" }, { status: 400 });
    const id = found.challenge.id;
    const hintTotal = found.challenge.hints?.length ?? 0;
    const stored = await readServerProgress(session.progressKey);
    const state = await practiceState(session.progressKey, found.pack, found.challenge, stored.cleared);
    const action = helpAction(kind, state.helpPractice, stored, id, hintTotal);
    let progress = stored;
    if (action === "practice_hint") progress = await recordPracticeHintOpened(session.progressKey, id, hintTotal);
    else if (action === "practice_solution") progress = await recordPracticeSolutionOpened(session.progressKey, id);
    else if (action === "record_hint") progress = await recordHintOpened(session.progressKey, id, hintTotal);
    else if (action === "record_solution") progress = await recordSolutionOpened(session.progressKey, id);
    return NextResponse.json({
      progress,
      revealed: revealedContent(progress),
      practice: state.helpPractice,
      ...(state.helpPractice ? { missing: state.missing } : {}),
      recorded: action === "record_hint" || action === "record_solution"
    });
  };

  switch (body?.action) {
    case "open_hint":
      return openHelp("hint");
    case "open_solution":
      return openHelp("solution");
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
