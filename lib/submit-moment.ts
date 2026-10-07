import type { RunResult } from "./game-types.ts";

/**
 * Submit's moment (Eric, 2026-10-06): after Submit the combat log opens on the animation, not the case list.
 * - A pass replays the pack's replay case; the rewards wait until it ends (+ a short "suspense" hold), or Skip.
 * - A fail replays the first case it failed on (the runner sends that one case in full) and stops where it failed;
 *   once it ends the log says what went wrong. A syntax error never ran anything: no animation, just the error mark.
 * - Run keeps the case list first.
 */
export const SUSPENSE_MS = 800;
export const BOSS_SUSPENSE_MS = 1500;

type Result = Pick<RunResult, "passed" | "cases" | "replay" | "execution">;
type Case = RunResult["cases"][number];

/** Does this result open on the animation? */
export function submitAnimates(result: Result | null | undefined): boolean {
  if (!result || result.execution?.mode !== "submit" || !result.replay) return false;
  if ((result.replay.events?.length ?? 0) === 0) return false;
  return !result.cases.some((c) => c.status === "compile_error") && result.replay.status !== "compile_error";
}

export function suspenseMs(isBoss: boolean) { return isBoss ? BOSS_SUSPENSE_MS : SUSPENSE_MS; }

/** The case the animation shows: "Hidden case 3 of 12 · failed", or null for the usual replay case. */
export function failedReplayLabel(result: Result | null | undefined): string | null {
  const execution = result?.execution as (Result["execution"] & { replayFailed?: boolean }) | undefined;
  if (!result || !execution?.replayFailed) return null;
  const index = execution.replayCaseIndex;
  const total = execution.suiteSize ?? result.cases.length;
  return `Hidden case ${index + 1} of ${total} · failed`;
}

const show = (value: unknown) => {
  try { const text = JSON.stringify(value); return text === undefined ? String(value) : text.length > 120 ? `${text.slice(0, 117)}…` : text; }
  catch { return String(value); }
};

/** What went wrong on the replayed case, in one line ("Expected 89, got 55." / the error message). */
export function failureLine(result: Result | null | undefined): string | null {
  if (!result || result.passed) return null;
  const replay = result.replay as (Case & { error?: { message?: string } | null }) | null;
  const failed = result.cases.find((c) => c.status !== "passed");
  const source = (replay && replay.status !== "passed" ? replay : failed) as (Case & { error?: { message?: string } | null }) | undefined;
  if (!source) return null;
  if (source.status === "wrong_answer" && source.expected !== null && source.expected !== undefined) return `Expected ${show(source.expected)}, got ${show(source.actual)}.`;
  const message = source.error?.message;
  return message ? String(message).slice(0, 300) : null;
}
