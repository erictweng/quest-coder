/**
 * The Quests page: one row per quest across every region, plus the search, filters and summary.
 * Pure functions, so the rules are unit-tested and the page only renders.
 */

export type QuestRowState = "cleared" | "available" | "locked" | "review";

export type QuestRow = {
  id: string;
  title: string;
  brief: string;
  regionSlug: string;
  regionTitle: string;
  topic: string;
  concepts: string[];
  /** 1 (easy) to 3 (hard). Bosses count as 3. */
  difficulty: number;
  isBoss: boolean;
  xp: number;
  gold: number;
  shards: number;
  tries: number;
  state: QuestRowState;
  lockedReason?: string;
};

export type StatusFilter = "all" | "notStarted" | "inProgress" | "cleared";
export type QuestFilters = { query: string; status: StatusFilter; region: string; difficulty: number | "all" };

export const STATUS_FILTERS: { id: StatusFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "notStarted", label: "Not started" },
  { id: "inProgress", label: "In progress" },
  { id: "cleared", label: "Cleared" }
];

export const DIFFICULTY_LABELS = ["", "Easy", "Medium", "Hard"] as const;

export function difficultyOf(raw: number | undefined, isBoss: boolean) {
  if (isBoss) return 3;
  return Math.min(3, Math.max(1, Math.round(raw ?? 1)));
}

/** Where a quest is for the status filter. A rematch is still a clear. */
export function progressOf(row: Pick<QuestRow, "state" | "tries">): Exclude<StatusFilter, "all"> {
  if (row.state === "cleared" || row.state === "review") return "cleared";
  return row.tries > 0 ? "inProgress" : "notStarted";
}

/** Status shown in words (never colour alone). */
export function statusWord(row: Pick<QuestRow, "state" | "tries" | "isBoss">) {
  if (row.state === "review") return "Rematch due";
  if (row.state === "cleared") return row.isBoss ? "Defeated" : "Cleared";
  if (row.state === "locked") return "Locked";
  return row.tries > 0 ? "In progress" : "Not started";
}

/** The button on each row. */
export function actionWord(row: Pick<QuestRow, "state" | "tries" | "isBoss">) {
  if (row.state === "cleared") return "Replay";
  if (row.state === "review") return "Rematch";
  if (row.state === "locked") return "Locked";
  if (row.tries > 0) return "Resume";
  return row.isBoss ? "Fight" : "Start";
}

const normalise = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function filterQuests(rows: QuestRow[], filters: QuestFilters) {
  const words = normalise(filters.query).split(" ").filter(Boolean);
  return rows.filter((row) => {
    if (filters.status !== "all" && progressOf(row) !== filters.status) return false;
    if (filters.region !== "all" && row.regionSlug !== filters.region) return false;
    if (filters.difficulty !== "all" && row.difficulty !== filters.difficulty) return false;
    if (!words.length) return true;
    const haystack = normalise([row.title, row.regionTitle, row.topic, ...row.concepts].join(" "));
    return words.every((word) => haystack.includes(word));
  });
}

export function summarise(rows: QuestRow[]) {
  const cleared = rows.filter((row) => progressOf(row) === "cleared");
  return {
    total: rows.length,
    cleared: cleared.length,
    xpEarned: cleared.reduce((sum, row) => sum + row.xp, 0),
    bossesOpen: rows.filter((row) => row.isBoss && row.state === "available").length,
    rematches: rows.filter((row) => row.state === "review").length
  };
}
