import type { AttemptRecord } from "./attempts";
import type { GradingContract } from "./grading";
import type { LeetCodeText } from "./leetcode-text";
import type { Story } from "./story-beats";

/** Shapes shared by the page and its components. */
export type Status =
  | "passed"
  | "wrong_answer"
  | "compile_error"
  | "runtime_error"
  | "over_budget"
  | "loop_guard"
  | "off_end_read"
  | "repeated_work"
  | "internal_error";

export type TimelineEvent = {
  i: number;
  t?: number;
  kind: "line" | "read" | "write" | "compare" | "call" | "return" | "outcome" | "note";
  line?: number;
  vars?: Record<string, unknown>;
  ref?: { structure: "array"; name: string; index?: number; nodeId?: string; field?: string };
  value?: unknown;
  readCount?: number;
  status?: Status;
  expected?: unknown;
  actual?: unknown;
  message?: string;
  offEnd?: boolean;
  /** call/return events: the user function's name; a return that exited by raising sets `raised`. */
  fn?: string;
  raised?: boolean;
};

export type ReplayCase = {
  caseId: string;
  status: Status;
  passed: boolean;
  expected?: unknown;
  actual?: unknown;
  /** `col`/`endCol`: 1-based columns of the bad spot on `line` (endCol exclusive), when Python knows them.
   *  `repeated_work` (call budget ran out) adds `calls`, `limit` and the most repeated call with its count. */
  error?: { kind: Status; message: string; line?: number; col?: number; endCol?: number; calls?: number; limit?: number; repeatedCall?: string; repeatedCount?: number } | null;
  /** wrong_answer only: why, beyond the values (wrong type, a duplicate, someone missing from every group...). */
  mismatch?: string;
  /** Round-trip quests (encode, then decode in a fresh process): which call the verdict is about. */
  phase?: "encode" | "decode";
  budget: { enabled: boolean; limit?: number; used: number; unit: string; exceeded: boolean };
  summary: { durationMs: number; eventCount: number; truncated: boolean; memoryKb?: number };
  input: { structure: "array" | "linked_list"; values: number[]; target?: number; expectedIndex: unknown };
  arguments?: Record<string, unknown>;
  events: TimelineEvent[];
};

export type RunResult = {
  schemaVersion: "timeline.v0";
  questId: string;
  language: "python";
  status: Status;
  passed: boolean;
  startedAt: string;
  execution: { passes: string[]; replayCaseIndex: number; mode?: "run" | "submit"; suiteSize?: number; replayCaseId?: string | null; /** Submit failed: the replay is the first failed case, shown in full. */ replayFailed?: boolean };
  cases: ReplayCase[];
  replay: ReplayCase | null;
  limits: { maxEvents: number; maxDurationMs: number; maxReads?: number };
  security?: { profile: string; grading: string; fallback: string };
};

export type Hint = { id: string; cost: string };
export type ProblemExample = { input: string; output: string; explanation: string };
export type ProblemPrompt = { statement: string; gamifiedStatement: string; inputs: string[]; output: string; guarantees: string[]; examples: ProblemExample[] };
export type ReviewVariant = { id: string; title: string; mutation: string };
export type PackReview = { enabled: boolean; defaultSchedule: number[]; variants: ReviewVariant[]; rules?: Record<string, unknown> };
export type Pack = {
  slug: string;
  title: string;
  metadata: { shortDescription: string; displayName?: string; category?: string; topic?: string };
  concepts: string[];
  scene: { type: "array" | "linked_list"; renderer?: string; smallInputMode?: string };
  status?: string;
  /** Tutorial Island packs (lib/tutorial-island.ts): a questline in order, or an optional side boss. Campaign regions have none. */
  island?: { kind: "questline"; order: number; finale?: boolean } | { kind: "side"; after: number };
  /** Limits shared by the runner and the browser's Run basic. */
  runtime?: { timeLimitMs: number; timelineEventCap: number };
  quests: BaseChallenge[];
  boss: BaseChallenge;
  review?: PackReview;
  rewards?: {
    xp?: { solutionAssistedMultiplier?: number; hintAssistedMultiplier?: number };
    /** Whole-questline totals: quests share `questShare` (0.3), the boss gets the rest. */
    questline?: { xp: number; gold: number; questShare: number };
    skill?: { id: string; name: string };
  };
};
/**
 * A problem set (`problemSet: { category }`): quests only (no boss, no story, no review); never on the map, in
 * Campaigns or in a party; the Quests page lists it.
 */
export type ProblemSetPack = Omit<Pack, "boss" | "island" | "review"> & { problemSet: { category: string }; boss?: undefined };
/** What a solve screen may be showing: a region's pack or a problem set. */
export type AnyPack = Pack | ProblemSetPack;
/** A challenge shows LeetCode's statement word for word (no story intro or story card). */
export const isInteractive = (challenge: { presentation?: string; leetcode?: unknown }): challenge is { presentation: "interactive"; leetcode: LeetCodeText } =>
  challenge.presentation === "interactive" && Boolean(challenge.leetcode);

export type BaseChallenge = {
  id: string;
  order?: number;
  title: string;
  brief: string;
  starterCode: string;
  /** What Run/Submit call, e.g. "Solution().search" or "find_chest". */
  entrypoint?: string;
  /** Public function signature from the pack, e.g. "chest_total(chest: list[int]) -> int". */
  signature?: string;
  problem?: ProblemPrompt;
  hints?: Hint[];
  unlock: { requiresQuestIds: string[]; requiresPassed: boolean };
  /** 1 = easiest; harder quests earn a larger slice of the questline's 30%. */
  difficulty?: number;
  rewards?: { xp?: number; gold?: number; shards?: number };
  budget?: { enabled: boolean; unit?: string; absoluteLimit?: number };
  /** How answers are compared and which source rules apply (lib/grading.ts); absent = exact. */
  grading?: GradingContract;
  /** Public Run cases (the replay case is one of them). */
  tests?: { run: Array<{ id: string; input: Record<string, unknown>; expected: unknown }>; replayCaseId?: string };
  /** Opening story (intro beats) and the illustrated statement (panels); absent or null = none. */
  story?: Story | null;
  /**
   * "interactive": LeetCode's own statement, word for word (`leetcode`), where the question card shows: no story intro,
   * no story card, no boss intro card. Grading, rewards and the boss finale are unchanged.
   */
  presentation?: "interactive";
  leetcode?: LeetCodeText;
};
export type PackChallenge = BaseChallenge & {
  packSlug: string;
  packTitle: string;
  packSceneType: "array" | "linked_list";
  packConcepts: string[];
  isBoss: boolean;
};
export type Challenge = PackChallenge;
export type Attempt = AttemptRecord;
export type ReviewRecord = {
  packSlug: string;
  bossId: string;
  topic: string;
  intervalDays: number;
  nextDueAt: string;
  lastOutcome: Status;
  streak: number;
  rating: number;
  snoozedUntil?: string;
};
export type RewardGrant = { id: string; at: string; challengeId: string; xp: number; shards: number; gold?: number; skill?: string; skillXp?: number; reason: string };
/** `skills` maps a skill id (e.g. "dynamic-programming") to the XP earned in it; shown on the profile in a later milestone. */
export type RewardWallet = { xp: number; shards: number; gold: number; skills: Record<string, number>; grants: RewardGrant[]; shopPreviewUnlocked: boolean };
