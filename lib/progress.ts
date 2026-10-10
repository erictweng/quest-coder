import { addActivity, normalizeActiveDays, type ActiveDays } from "./activity.ts";

const DAY_MS = 24 * 60 * 60 * 1000;
export const MAX_GRANTS = 20;
export const MAX_ATTEMPTS_PER_CHALLENGE = 15;
export const MAX_SAVED_CODE_BYTES = 24_000;
export const MAX_NOTE_CHARS = 4_000;
const MAX_NOTED_QUESTS = 200;

/** Quest notebook position and size as fractions of the screen, so it lands in the same relative spot on any device. */
export type NotebookLayout = { x: number; y: number; w: number; h: number };

export type RewardGrant = { id: string; at: string; challengeId: string; xp: number; shards: number; gold?: number; skill?: string; skillXp?: number; reason: string };
/** `skills` maps a skill id (e.g. "dynamic-programming") to the XP earned in it; shown on the profile in a later milestone. */
export type RewardWallet = { xp: number; shards: number; gold: number; skills: Record<string, number>; grants: RewardGrant[]; shopPreviewUnlocked: boolean };
export type ReviewRecord = {
  packSlug: string;
  bossId: string;
  topic: string;
  intervalDays: number;
  nextDueAt: string;
  lastOutcome: "passed";
  streak: number;
  rating: number;
  snoozedUntil?: string;
};

export type ServerOwnedProgress = {
  version: number;
  cleared: Record<string, boolean>;
  solutionOpened: Record<string, boolean>;
  hintsOpened: Record<string, number>;
  /**
   * Help seen while the question was in practice (locked on the map): hints 1..n and the solution. Free: it never
   * feeds the hint/solution multipliers or the review schedule (applyClear, applyPartyReward, nextReview and the
   * Supabase reward SQL read only `hintsOpened` / `solutionOpened`). Optional and absent until first used, so old saves
   * and `emptyProgress()` (session pruning compares against it) are unchanged.
   */
  practiceRevealed?: PracticeRevealed;
  reviews: Record<string, ReviewRecord>;
  rewards: RewardWallet;
  /** Runs per local day ("YYYY-MM-DD"), recorded by the server on every run: streak + training calendar. */
  activeDays: ActiveDays;
  /** First-login choice for new players (Tutorial Island or the Forest). Set once; browsers can't write it in a save. */
  startChoice?: StartChoice;
};

export type StartChoice = "island" | "forest";

/** Practice help (see ServerOwnedProgress.practiceRevealed): hints seen per question (1..n) and solutions seen. */
export type PracticeRevealed = { hints: Record<string, number>; solutions: Record<string, boolean> };

export type ClientOwnedProgress = {
  attempts: Record<string, unknown[]>;
  savedCode: Record<string, string>;
  friendsEnabled: boolean;
  /** Per-challenge optimistic revisions used to reject stale draft overwrites. */
  savedCodeVersions: Record<string, number>;
  /** Last quest explicitly opened by this account, with an optimistic revision. */
  lastChallengeId?: string;
  lastChallengeVersion: number;
  /** Player's own notes per quest (Quest Notebook → Notes); never affects grading. */
  notes: Record<string, string>;
  notesVersions: Record<string, number>;
  notebookLayout?: NotebookLayout;
};

export type StoredProgress = ServerOwnedProgress & ClientOwnedProgress & { version: number };

export type ClearInput = {
  challengeId: string;
  baseXp: number;
  shards: number;
  /** Base gold before help multipliers; skill XP equals the XP granted. */
  gold?: number;
  skill?: string;
  hintMultiplier?: number;
  solutionMultiplier?: number;
  review?: { packSlug: string; topic: string; schedule: number[] };
};

export function emptyProgress(): StoredProgress {
  return {
    version: 0,
    cleared: {},
    solutionOpened: {},
    hintsOpened: {},
    attempts: {},
    savedCode: {},
    savedCodeVersions: {},
    lastChallengeId: undefined,
    lastChallengeVersion: 0,
    notes: {},
    notesVersions: {},
    reviews: {},
    rewards: { xp: 0, shards: 0, gold: 0, skills: {}, grants: [], shopPreviewUnlocked: false },
    activeDays: {},
    friendsEnabled: false
  };
}

export function normalizeProgress(value: unknown): StoredProgress {
  const raw = isRecord(value) ? value : {};
  const rewards = isRecord(raw.rewards) ? raw.rewards : {};
  return {
    version: nonNegativeInteger(raw.version),
    cleared: booleanRecord(raw.cleared),
    solutionOpened: booleanRecord(raw.solutionOpened),
    hintsOpened: numberRecord(raw.hintsOpened),
    reviews: isRecord(raw.reviews) ? raw.reviews as Record<string, ReviewRecord> : {},
    rewards: {
      xp: Number(rewards.xp) || 0,
      shards: Number(rewards.shards) || 0,
      gold: Number(rewards.gold) || 0,
      skills: numberRecord(rewards.skills),
      grants: Array.isArray(rewards.grants) ? rewards.grants.slice(0, MAX_GRANTS) as RewardGrant[] : [],
      shopPreviewUnlocked: rewards.shopPreviewUnlocked === true
    },
    activeDays: normalizeActiveDays(raw.activeDays),
    ...(raw.startChoice === "island" || raw.startChoice === "forest" ? { startChoice: raw.startChoice } : {}),
    ...(isRecord(raw.practiceRevealed) ? { practiceRevealed: normalizePracticeRevealed(raw.practiceRevealed) } : {}),
    ...normalizeClientProgress(raw)
  };
}

function normalizePracticeRevealed(raw: Record<string, unknown>): PracticeRevealed {
  return { hints: numberRecord(raw.hints), solutions: Object.fromEntries(Object.entries(booleanRecord(raw.solutions)).filter(([, seen]) => seen)) };
}

/** Hints already shown for a question: the larger of the recorded (paid) count and the practice (free) count. */
export function hintsSeen(progress: Pick<ServerOwnedProgress, "hintsOpened" | "practiceRevealed">, challengeId: string): number {
  return Math.max(progress.hintsOpened[challengeId] ?? 0, progress.practiceRevealed?.hints[challengeId] ?? 0);
}

/** The solution is already shown: recorded (paid) or seen in practice (free). */
export function solutionSeen(progress: Pick<ServerOwnedProgress, "solutionOpened" | "practiceRevealed">, challengeId: string): boolean {
  return Boolean(progress.solutionOpened[challengeId] || progress.practiceRevealed?.solutions[challengeId]);
}

/**
 * Practice hint (question in practice): the next hint is one past everything already shown, computed from stored
 * counts only. Stored in `practiceRevealed`, never in `hintsOpened`. Unchanged (same object) when nothing is new.
 * Mirrors quest_coder_record_practice_hint (supabase/migrations/202610170001_quest_coder_practice_revealed.sql).
 */
export function recordPracticeHint(current: StoredProgress, challengeId: string, hintTotal: number): StoredProgress {
  const total = Math.max(0, hintTotal);
  const seen = hintsSeen(current, challengeId);
  if (seen >= total) return current;
  const practice = current.practiceRevealed ?? { hints: {}, solutions: {} };
  return { ...current, version: current.version + 1, practiceRevealed: { ...practice, hints: { ...practice.hints, [challengeId]: seen + 1 } } };
}

/** Practice solution: shown and stored in `practiceRevealed` only. Unchanged when already shown either way. */
export function recordPracticeSolution(current: StoredProgress, challengeId: string): StoredProgress {
  if (solutionSeen(current, challengeId)) return current;
  const practice = current.practiceRevealed ?? { hints: {}, solutions: {} };
  return { ...current, version: current.version + 1, practiceRevealed: { ...practice, solutions: { ...practice.solutions, [challengeId]: true } } };
}

export function normalizeClientProgress(value: unknown): ClientOwnedProgress {
  const raw = isRecord(value) ? value : {};
  const attempts: Record<string, unknown[]> = {};
  for (const [id, list] of Object.entries(isRecord(raw.attempts) ? raw.attempts : {})) {
    if (Array.isArray(list)) attempts[id] = list.slice(0, MAX_ATTEMPTS_PER_CHALLENGE);
  }
  const savedCode: Record<string, string> = {};
  for (const [id, code] of Object.entries(isRecord(raw.savedCode) ? raw.savedCode : {})) {
    if (typeof code === "string" && Buffer.byteLength(code, "utf8") <= MAX_SAVED_CODE_BYTES) savedCode[id] = code;
  }
  const notes: Record<string, string> = {};
  for (const [id, note] of Object.entries(isRecord(raw.notes) ? raw.notes : {})) {
    if (typeof note === "string" && [...note].length <= MAX_NOTE_CHARS && id.length <= 200 && Object.keys(notes).length < MAX_NOTED_QUESTS) notes[id] = note;
  }
  return {
    attempts,
    savedCode,
    notes,
    notesVersions: numberRecord(raw.notesVersions),
    notebookLayout: normalizeNotebookLayout(raw.notebookLayout),
    friendsEnabled: raw.friendsEnabled === true,
    savedCodeVersions: numberRecord(raw.savedCodeVersions),
    lastChallengeId: typeof raw.lastChallengeId === "string" && raw.lastChallengeId.length <= 200 ? raw.lastChallengeId : undefined,
    lastChallengeVersion: nonNegativeInteger(raw.lastChallengeVersion)
  };
}

/**
 * Merges browser-owned fields without replacing whole maps. Attempts are unioned
 * by attempt id. A draft is accepted only when its per-challenge revision still
 * matches, so a delayed tab cannot overwrite a newer edit.
 */
export function mergeClientProgress(current: StoredProgress, payload: unknown): StoredProgress {
  const incoming = normalizeClientProgress(payload);
  const attempts = { ...current.attempts };
  let changed = false;
  for (const [challengeId, list] of Object.entries(incoming.attempts)) {
    const byId = new Map<string, unknown>();
    for (const attempt of [...list, ...(attempts[challengeId] ?? [])]) {
      const id = isRecord(attempt) && typeof attempt.id === "string" ? attempt.id : JSON.stringify(attempt);
      if (!byId.has(id)) byId.set(id, attempt);
    }
    const merged = [...byId.values()].slice(0, MAX_ATTEMPTS_PER_CHALLENGE);
    if (JSON.stringify(merged) !== JSON.stringify(attempts[challengeId] ?? [])) changed = true;
    attempts[challengeId] = merged;
  }

  const savedCode = { ...current.savedCode };
  const savedCodeVersions = { ...current.savedCodeVersions };
  for (const [challengeId, code] of Object.entries(incoming.savedCode)) {
    const currentRevision = savedCodeVersions[challengeId] ?? 0;
    const expectedRevision = incoming.savedCodeVersions[challengeId] ?? 0;
    if (expectedRevision !== currentRevision) continue;
    if (savedCode[challengeId] === code) continue;
    savedCode[challengeId] = code;
    savedCodeVersions[challengeId] = currentRevision + 1;
    changed = true;
  }

  const notes = { ...current.notes };
  const notesVersions = { ...current.notesVersions };
  for (const [challengeId, note] of Object.entries(incoming.notes)) {
    const currentRevision = notesVersions[challengeId] ?? 0;
    if ((incoming.notesVersions[challengeId] ?? 0) !== currentRevision || notes[challengeId] === note) continue;
    if (!(challengeId in notes) && Object.keys(notes).length >= MAX_NOTED_QUESTS) continue;
    notes[challengeId] = note;
    notesVersions[challengeId] = currentRevision + 1;
    changed = true;
  }
  let notebookLayout = current.notebookLayout;
  if (incoming.notebookLayout && JSON.stringify(incoming.notebookLayout) !== JSON.stringify(current.notebookLayout)) {
    notebookLayout = incoming.notebookLayout;
    changed = true;
  }

  if (current.friendsEnabled !== incoming.friendsEnabled) changed = true;

  let lastChallengeId = current.lastChallengeId;
  let lastChallengeVersion = current.lastChallengeVersion;
  if (incoming.lastChallengeId !== undefined && incoming.lastChallengeVersion === current.lastChallengeVersion
      && incoming.lastChallengeId !== current.lastChallengeId) {
    lastChallengeId = incoming.lastChallengeId;
    lastChallengeVersion += 1;
    changed = true;
  }

  return {
    ...current,
    version: current.version + (changed ? 1 : 0),
    attempts,
    savedCode,
    savedCodeVersions,
    notes,
    notesVersions,
    notebookLayout,
    friendsEnabled: incoming.friendsEnabled,
    lastChallengeId,
    lastChallengeVersion
  };
}

export function recordActivity(current: StoredProgress, day: string): StoredProgress {
  return { ...current, version: current.version + 1, activeDays: addActivity(current.activeDays, day) };
}

/**
 * Opening a hint on a question that is NOT in practice: the next NEW hint, one past everything already shown (recorded
 * or seen free in practice), is recorded in `hintsOpened` and counts toward the hint multiplier. Hints already seen in
 * practice are not re-recorded; when every hint has been shown, nothing changes. Mirrors quest_coder_record_hint
 * (replaced in 202610170001 with the same signature).
 */
export function recordHint(current: StoredProgress, challengeId: string, hintTotal: number): StoredProgress {
  const total = Math.max(0, hintTotal);
  const seen = hintsSeen(current, challengeId);
  if (seen >= total) return current;
  return { ...current, version: current.version + 1, hintsOpened: { ...current.hintsOpened, [challengeId]: seen + 1 } };
}

/** The first-login choice sticks: a second call (another tab, a replayed request) changes nothing. */
export function chooseStart(current: StoredProgress, choice: StartChoice): StoredProgress {
  if (current.startChoice) return current;
  return { ...current, version: current.version + 1, startChoice: choice };
}

export function recordSolution(current: StoredProgress, challengeId: string): StoredProgress {
  if (current.solutionOpened[challengeId]) return current;
  return { ...current, version: current.version + 1, solutionOpened: { ...current.solutionOpened, [challengeId]: true } };
}

export function unlockShop(current: StoredProgress): StoredProgress {
  if (current.rewards.shopPreviewUnlocked || current.rewards.shards < 1) return current;
  return {
    ...current,
    version: current.version + 1,
    rewards: { ...current.rewards, shards: current.rewards.shards - 1, shopPreviewUnlocked: true }
  };
}

export function applyClear(current: StoredProgress, clear: ClearInput, now = new Date()): { progress: StoredProgress; grant: RewardGrant | null } {
  const hintCount = current.hintsOpened[clear.challengeId] ?? 0;
  const solutionAssisted = Boolean(current.solutionOpened[clear.challengeId]);
  const next: StoredProgress = { ...current };
  let grant: RewardGrant | null = null;
  let changed = false;

  if (!current.cleared[clear.challengeId]) {
    const factor = solutionAssisted ? clear.solutionMultiplier ?? 0.5 : hintCount > 0 ? clear.hintMultiplier ?? 1 : 1;
    grant = {
      id: `${clear.challengeId}-first-clear`,
      at: now.toISOString(),
      challengeId: clear.challengeId,
      xp: Math.max(Math.min(5, clear.baseXp), Math.round(clear.baseXp * factor)),
      shards: clear.shards,
      gold: Math.round((clear.gold ?? 0) * factor),
      ...(clear.skill ? { skill: clear.skill } : {}),
      reason: clear.review ? "boss reward grant" : "quest reward grant"
    };
    if (clear.skill) grant.skillXp = grant.xp;
    next.cleared = { ...current.cleared, [clear.challengeId]: true };
    next.rewards = {
      ...current.rewards,
      xp: current.rewards.xp + grant.xp,
      shards: current.rewards.shards + grant.shards,
      gold: current.rewards.gold + (grant.gold ?? 0),
      skills: clear.skill ? { ...current.rewards.skills, [clear.skill]: (current.rewards.skills[clear.skill] ?? 0) + grant.xp } : current.rewards.skills,
      grants: [grant, ...current.rewards.grants].slice(0, MAX_GRANTS)
    };
    changed = true;
  }

  const existingReview = clear.review ? current.reviews[clear.review.packSlug] : undefined;
  const reviewIsDue = !existingReview || now.getTime() >= new Date(existingReview.nextDueAt).getTime();
  if (clear.review && reviewIsDue) {
    const { packSlug, topic, schedule } = clear.review;
    next.reviews = {
      ...current.reviews,
      [packSlug]: nextReview(current.reviews[packSlug], { packSlug, bossId: clear.challengeId, topic, schedule, hintCount, solutionAssisted, now })
    };
    changed = true;
  }
  if (changed) next.version = current.version + 1;
  return { progress: next, grant };
}

/**
 * Party play (C3), a member's clear in the leader's world: rewards for the solver, but their own campaign doesn't
 * move (no `cleared`). The party store makes sure this happens once per player and quest.
 */
export function applyPartyReward(current: StoredProgress, clear: ClearInput, now = new Date()): { progress: StoredProgress; grant: RewardGrant } {
  const hintCount = current.hintsOpened[clear.challengeId] ?? 0;
  const solutionAssisted = Boolean(current.solutionOpened[clear.challengeId]);
  const factor = solutionAssisted ? clear.solutionMultiplier ?? 0.5 : hintCount > 0 ? clear.hintMultiplier ?? 1 : 1;
  const grant: RewardGrant = {
    id: `${clear.challengeId}-party-clear`,
    at: now.toISOString(),
    challengeId: clear.challengeId,
    xp: Math.max(Math.min(5, clear.baseXp), Math.round(clear.baseXp * factor)),
    shards: clear.shards,
    gold: Math.round((clear.gold ?? 0) * factor),
    ...(clear.skill ? { skill: clear.skill, skillXp: Math.max(Math.min(5, clear.baseXp), Math.round(clear.baseXp * factor)) } : {}),
    reason: "party reward grant"
  };
  const rewards = {
    ...current.rewards,
    xp: current.rewards.xp + grant.xp,
    shards: current.rewards.shards + grant.shards,
    gold: current.rewards.gold + (grant.gold ?? 0),
    skills: clear.skill ? { ...current.rewards.skills, [clear.skill]: (current.rewards.skills[clear.skill] ?? 0) + grant.xp } : current.rewards.skills,
    grants: [grant, ...current.rewards.grants].slice(0, MAX_GRANTS)
  };
  return { progress: { ...current, rewards, version: current.version + 1 }, grant };
}

/** Party play (C3): the leader's world records a clear a party member made. No rewards for the leader. */
export function creditClear(current: StoredProgress, challengeId: string): StoredProgress {
  if (current.cleared[challengeId]) return current;
  return { ...current, cleared: { ...current.cleared, [challengeId]: true }, version: current.version + 1 };
}

export function nextReview(
  existing: ReviewRecord | undefined,
  input: { packSlug: string; bossId: string; topic: string; schedule: number[]; hintCount: number; solutionAssisted: boolean; now: Date }
): ReviewRecord {
  const schedule = input.schedule.length ? input.schedule : [1, 3, 7, 14, 30];
  const prior = existing?.intervalDays ?? 0;
  const assisted = input.solutionAssisted || input.hintCount > 0;
  const intervalDays = assisted
    ? Math.max(1, Math.min(prior || schedule[0], input.hintCount >= 2 ? 3 : 7))
    : schedule.find((days) => days > prior) ?? Math.min(prior * 2, schedule[schedule.length - 1]);
  return {
    packSlug: input.packSlug,
    bossId: input.bossId,
    topic: input.topic,
    intervalDays,
    nextDueAt: new Date(input.now.getTime() + intervalDays * DAY_MS).toISOString(),
    lastOutcome: "passed",
    streak: (existing?.streak ?? 0) + 1,
    rating: Math.max(0, Math.min(2400, (existing?.rating ?? 1000) + (assisted ? 20 : 80)))
  };
}

export function serverOwned(progress: StoredProgress): ServerOwnedProgress {
  const { cleared, solutionOpened, hintsOpened, practiceRevealed, reviews, rewards, activeDays, startChoice } = progress;
  return { version: progress.version, cleared, solutionOpened, hintsOpened, ...(practiceRevealed ? { practiceRevealed } : {}), reviews, rewards, activeDays, ...(startChoice ? { startChoice } : {}) };
}

function booleanRecord(value: unknown): Record<string, boolean> {
  if (!isRecord(value)) return {};
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, boolean] => typeof entry[1] === "boolean"));
}

export function normalizeNotebookLayout(value: unknown): NotebookLayout | undefined {
  if (!isRecord(value)) return undefined;
  const [x, y, w, h] = ["x", "y", "w", "h"].map((key) => value[key]);
  if (![x, y, w, h].every((part) => typeof part === "number" && Number.isFinite(part))) return undefined;
  const layout = { x, y, w, h } as NotebookLayout;
  if (layout.x < -1 || layout.x > 1 || layout.y < 0 || layout.y > 1 || layout.w <= 0 || layout.w > 1 || layout.h <= 0 || layout.h > 1) return undefined;
  const round = (part: number) => Math.round(part * 10_000) / 10_000;
  return { x: round(layout.x), y: round(layout.y), w: round(layout.w), h: round(layout.h) };
}

function numberRecord(value: unknown): Record<string, number> {
  if (!isRecord(value)) return {};
  const entries: [string, number][] = [];
  for (const [key, item] of Object.entries(value)) {
    const number = nonNegativeInteger(item);
    if (number >= 0 && Number.isFinite(Number(item))) entries.push([key, number]);
  }
  return Object.fromEntries(entries);
}

function nonNegativeInteger(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? Math.floor(number) : 0;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
