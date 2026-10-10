export type VersionedServerProgress = {
  version: number;
  cleared: Record<string, boolean>;
  solutionOpened: Record<string, boolean>;
  hintsOpened: Record<string, number>;
  reviews: Record<string, unknown>;
  rewards: unknown;
  /** Older servers may not send it yet. */
  activeDays?: Record<string, number>;
  /** First-login choice (Tutorial Island or the Forest); set once, so a snapshot without it keeps the current one. */
  startChoice?: "island" | "forest";
  /** Help seen free in practice (server truth, only grows); absent until first used, so a snapshot without it keeps the current one. */
  practiceRevealed?: { hints: Record<string, number>; solutions: Record<string, boolean> };
};

/** Server-owned snapshots are monotonic. Late responses may not roll them back. */
export function shouldApplyServerSnapshot(currentVersion: number, incomingVersion: number) {
  return Number.isFinite(incomingVersion) && incomingVersion >= currentVersion;
}

export function mergeServerSnapshot<T extends VersionedServerProgress>(current: T, incoming: VersionedServerProgress): T {
  if (!shouldApplyServerSnapshot(current.version, incoming.version)) return current;
  return {
    ...current,
    version: incoming.version,
    cleared: incoming.cleared,
    solutionOpened: incoming.solutionOpened,
    hintsOpened: incoming.hintsOpened,
    reviews: incoming.reviews,
    rewards: incoming.rewards,
    activeDays: incoming.activeDays ?? (current as VersionedServerProgress).activeDays ?? {},
    ...((incoming.startChoice ?? (current as VersionedServerProgress).startChoice) ? { startChoice: incoming.startChoice ?? (current as VersionedServerProgress).startChoice } : {}),
    ...((incoming.practiceRevealed ?? (current as VersionedServerProgress).practiceRevealed) ? { practiceRevealed: incoming.practiceRevealed ?? (current as VersionedServerProgress).practiceRevealed } : {})
  } as T;
}

/** Newest revision per key. Returns `current` itself when nothing is newer, so React effects keyed on it don't re-fire. */
export function mergeRevisionRecord(current: Record<string, number>, incoming: Record<string, number>) {
  let merged: Record<string, number> | null = null;
  for (const [key, revision] of Object.entries(incoming)) {
    if (revision > (current[key] ?? 0) || !(key in current)) {
      merged ??= { ...current };
      merged[key] = Math.max(current[key] ?? 0, revision);
    }
  }
  return merged ?? current;
}

export function validLastChallengeId(value: unknown, knownIds: ReadonlySet<string>) {
  return typeof value === "string" && knownIds.has(value) ? value : undefined;
}
