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
  /** "Region 1" etc. when the page shows it (Hashbury rows set it). */
  regionLabel?: string;
  /** Hashbury rows: the errand (= boss) number, 1-9. */
  errand?: number;
  /** The problem category (Arrays & Hashing, 1-D DP, Graphs…): `categoryOf` the row's pack. */
  category: string;
};

/**
 * Categories on the Quests page, in filter order. A row's category comes from its pack (`categoryOf`): a problem set's
 * `problemSet.category`, "Basics" for Tutorial Island, else the pack's `metadata.category` (named like LeetCode's lists).
 */
/** The approved order (Arrays & Hashing, Two Pointers, 1-D DP, Graphs, Binary Search, Basics), with each newer
 * category next to its closest one. Categories with no quests yet are left out of the filter. */
export const CATEGORY_ORDER = [
  "Arrays & Hashing", "Two Pointers", "Sliding Window", "Stack",
  "1-D DP", "2-D DP",
  "Graphs", "Advanced Graphs",
  "Binary Search", "Tries", "Heap / Priority Queue", "Backtracking", "Greedy", "Intervals", "Math & Geometry", "Bit Manipulation",
  "Basics",
] as const;
/** Older pack metadata spellings → the category's name on the Quests page. */
const CATEGORY_ALIASES: Record<string, string> = { "1-DP": "1-D DP" };

export function categoryOf(pack: { island?: unknown; problemSet?: { category: string }; metadata?: { category?: string; topic?: string } }): string {
  if (pack.problemSet?.category) return pack.problemSet.category;
  if (pack.island) return "Basics";
  const raw = pack.metadata?.category ?? pack.metadata?.topic ?? "Other";
  return CATEGORY_ALIASES[raw] ?? raw;
}

/** URL-safe id of a category ("Arrays & Hashing" → "arrays-hashing"): what the Category filter and /quests?category= hold. */
export const categoryId = (category: string) => category.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/** The Category filter's options: the rows' categories, known ones in CATEGORY_ORDER, any others after them A-Z. */
export function categoryOptions(rows: readonly Pick<QuestRow, "category">[]): { id: string; label: string }[] {
  const present = [...new Set(rows.map((row) => row.category))];
  const rank = (c: string) => { const i = (CATEGORY_ORDER as readonly string[]).indexOf(c); return i < 0 ? CATEGORY_ORDER.length : i; };
  return present.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b)).map((label) => ({ id: categoryId(label), label }));
}

/** The Quests page's Region cell and filter entry for every problem-set row (problem sets aren't regions). */
export const PROBLEM_SET_REGION = { slug: "problem-set", title: "Problem set" } as const;

/** Hashbury on the Quests page: one region, Region 1, whatever errand a row belongs to. */
export const HASHBURY_QUESTS_REGION = { slug: "hashbury", title: "Hashbury", label: "Region 1", topic: "Arrays & Hashing" } as const;

/**
 * Hashbury's rows in campaign order: errand 1's quests then its boss, errand 2's, … (`errands` as from
 * lib/hashbury-progress.ts `hashburyErrands()`). `base` builds a row the way the page builds any region's row (title,
 * state, tries, rewards…); this fixes the region fields and the order. Lock rows with lib/hashbury-progress.ts
 * `missingRequirements` so the errand chain shows the same lock the server enforces.
 */
export function hashburyQuestRows(errands: readonly { n: number; packSlug: string; steps: readonly { challengeId: string }[] }[], base: (challengeId: string, packSlug: string) => QuestRow): QuestRow[] {
  const region = HASHBURY_QUESTS_REGION;
  return [...errands].sort((a, b) => a.n - b.n).flatMap((errand) => errand.steps.map((step) => ({
    ...base(step.challengeId, errand.packSlug), regionSlug: region.slug, regionTitle: region.title, regionLabel: region.label, topic: region.topic, errand: errand.n
  })));
}

export type StatusFilter = "all" | "notStarted" | "inProgress" | "cleared";
export type QuestFilters = { query: string; status: StatusFilter; region: string; difficulty: number | "all"; /** A `categoryId`, or "all". */ category: string };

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
    if ((filters.category ?? "all") !== "all" && categoryId(row.category) !== filters.category) return false;
    if (!words.length) return true;
    const haystack = normalise([row.title, row.regionTitle, row.topic, row.category, ...row.concepts].join(" "));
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
