/**
 * A challenge's grading contract and the "source blocked" reply (runner/quest_runner.py owns the rules; the same
 * engine grades Run basic in the browser and Run/Submit on the runner, so this file only describes and checks shapes).
 *
 * `grading` lives in the pack (content/server → content/public and the runner's private pack), never in a request.
 * Absent means exact. Every comparison is type-exact: True is not 1, 1 is not 1.0, a tuple is not a list.
 */
export type Comparator = "exact" | "unordered_groups" | "unordered_distinct" | "unordered_pair" | "group_partition";
export type GradingContract = {
  comparator?: Comparator;
  /** group_partition only: the input with each person's requested group size (LeetCode 1282). */
  sizesInput?: string;
  /** encode(input) must return a str; decode(that str) runs in a fresh process and must give back the list exactly. */
  roundTrip?: { encode: string; decode: string; input: string };
  /** Source rules checked before anything runs, e.g. ["division"] blocks `/`, `//`, `/=`, `//=`. */
  forbid?: Array<"division">;
};

/** Where the code broke the rule: 1-based line; col/endCol (endCol exclusive) count UTF-16 code units like the
 *  editor's text (an emoji is 2), so they index the line directly (the editor's error-mark convention). */
export type SourceBlock = { code: string; message: string; line: number; col?: number; endLine?: number; endCol?: number };

/**
 * Code that breaks the challenge's source rule never runs. Not a timeline and not an attempt: no cases, no replay,
 * no streak day, no clear, no reward, and the attempt history doesn't grow.
 */
export type SourceBlockedResult = {
  schemaVersion: "source_blocked.v1";
  kind: "source_blocked";
  questId: string;
  status: "source_blocked";
  passed: false;
  executed: false;
  attemptDelta: 0;
  /** "check": the party boss's pre-Submit check (nothing executed either way). */
  mode?: "run" | "submit" | "check";
  block: SourceBlock;
  cases: [];
  replay: null;
};

const positiveInt = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 1_000_000;

/**
 * The reply as a SourceBlockedResult, or null when it is some other reply. A reply that says it is blocked but is
 * malformed throws: it must never be mistaken for a graded run.
 */
export function parseSourceBlocked(value: unknown): SourceBlockedResult | null {
  if (!value || typeof value !== "object" || (value as { kind?: unknown }).kind !== "source_blocked") return null;
  const raw = value as Record<string, unknown>;
  const block = raw.block as Record<string, unknown> | undefined;
  // A new protocol with no older producers: every no-attempt field must say so exactly. A reply that claims to be
  // blocked and also passed, executed, cost an attempt or carries cases/a replay is rejected, never "repaired".
  if (raw.schemaVersion !== "source_blocked.v1" || raw.status !== "source_blocked" || raw.passed !== false || raw.executed !== false
    || raw.attemptDelta !== 0 || !Array.isArray(raw.cases) || raw.cases.length !== 0 || raw.replay !== null
    || (raw.mode !== undefined && raw.mode !== "run" && raw.mode !== "submit" && raw.mode !== "check")
    || typeof raw.questId !== "string" || !block || typeof block !== "object"
    || typeof block.code !== "string" || typeof block.message !== "string" || !positiveInt(block.line)) {
    throw new Error("malformed source_blocked reply");
  }
  const clean: SourceBlock = { code: block.code.slice(0, 64), message: block.message.slice(0, 500), line: block.line };
  if (positiveInt(block.col)) clean.col = block.col;
  if (positiveInt(block.endLine)) clean.endLine = block.endLine;
  if (positiveInt(block.endCol) && (clean.col === undefined || block.endCol > clean.col)) clean.endCol = block.endCol;
  return {
    schemaVersion: "source_blocked.v1", kind: "source_blocked", questId: raw.questId, status: "source_blocked", passed: false, executed: false,
    attemptDelta: 0, mode: raw.mode as SourceBlockedResult["mode"], block: clean, cases: [], replay: null
  };
}

/** One line for the editor and the combat log, with the spot to fix. */
export function describeBlock(block: SourceBlock): string {
  return block.col ? `${block.message} (line ${block.line}, column ${block.col})` : `${block.message} (line ${block.line})`;
}
