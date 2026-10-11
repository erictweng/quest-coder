/**
 * Hashbury (Region 1 · Arrays & Hashing): the nine bosses as static map data, and the town's geometry.
 *
 * The town is laid out like a hash map. The main avenue is the array; the nine numbered lanes off it are the
 * buckets. Each boss lives on lane `laneFor(key)` = (the alphabet number of the key's first letter) mod 9, so you
 * walk straight to its door instead of searching every street. No quest packs exist yet: every boss is
 * "coming soon" until its pack ships (see docs/HASHBURY.md).
 *
 * Pure data only (no React, no imports with side effects): the map, the town planner and unit tests share it.
 */
import type { Point } from "./world-map.ts";

export const HASHBURY_NAME = "Hashbury";
export const HASHBURY_REGION_LABEL = "Region 1 · Arrays & Hashing";
export const LANES = 9;

/** Lane for a key: its first letter's number (A = 1 … Z = 26) mod 9. */
export function laneFor(key: string): number {
  const letter = key.trim().toUpperCase().charCodeAt(0) - 64;
  if (letter < 1 || letter > 26) throw new Error(`laneFor: "${key}" must start with a letter`);
  return letter % LANES;
}
/** "B = 2, 2 mod 9 = 2" (the directory's worked example for a key). */
export function hashWhy(key: string): string {
  const n = key.trim().toUpperCase().charCodeAt(0) - 64;
  return `${key.trim()[0].toUpperCase()} = ${n}, ${n} mod ${LANES} = ${n % LANES}`;
}

export type HashburyDifficulty = "Easy" | "Medium";
export type HashburyReward = { xp: number; gold: number; shards: number };
export type HashburyStep = { title: string; xp: number; gold: number };
/** What the map shows for a boss. Every boss is "soon" until its pack ships; later PRs pass real progress. */
export type HashburyBossState = "soon" | "locked" | "open" | "cleared";
/** Per-boss map state (keyed by boss number 1-9). Missing bosses are "soon". Built by lib/hashbury-progress.ts. */
export type HashburyStates = Partial<Record<number, { state: HashburyBossState; done?: number }>>;

export type HashburyBoss = {
  /** Quest order, 1-9 (boss 9 is the finale). */
  n: number;
  /** The name that is hashed to pick the lane. */
  key: string;
  lane: number;
  /** House number on the lane: the chain of houses down the lane, then this door (`Lane 2, No. 5`). */
  house: number;
  npc: string;
  role: string;
  building: string;
  /** Short label on the map. */
  tag: string;
  /** Town sprite (lib/hashbury-sprites.ts). */
  sprite: string;
  /** The questline's title (the map card heading). */
  title: string;
  story: string;
  lc: string;
  difficulty: HashburyDifficulty;
  quests: HashburyStep[];
  boss: HashburyStep;
  /** Whole questline: quests + boss (bosses 1-3: 150 XP / 50 Gold; 4-9: 300 / 100; one Shard each). Placeholder for
   *  the map until the errand's pack ships; then the pack's per-challenge `rewards` are the truth. */
  rewards: HashburyReward;
};

/**
 * Teaching-quest [XP, Gold] by questline class and quest count (DECISIONS #4, B12 rewards.md). The boss always takes
 * the rest: 105 XP / 35 Gold (Easy) or 210 / 70 (Medium), plus the questline's one Shard. Each line totals 150 / 50
 * (Easy) or 300 / 100 (Medium). Easy with 2 quests is B12's proposal (no current line uses it; the test fixture does).
 */
export const HASHBURY_QUEST_REWARDS: Record<HashburyDifficulty, Partial<Record<number, readonly (readonly [number, number])[]>>> = {
  Easy: { 2: [[20, 7], [25, 8]], 3: [[12, 4], [15, 5], [18, 6]] },
  Medium: { 2: [[40, 13], [50, 17]], 3: [[25, 8], [30, 10], [35, 12]] }
};
export const HASHBURY_BOSS_REWARD: Record<HashburyDifficulty, HashburyReward> = {
  Easy: { xp: 105, gold: 35, shards: 1 },
  Medium: { xp: 210, gold: 70, shards: 1 }
};
/** The approved split for a questline, or a thrown error for a class with no approved table (never a silent fallback). */
export function questRewardTable(difficulty: HashburyDifficulty, questCount: number) {
  const table = HASHBURY_QUEST_REWARDS[difficulty][questCount];
  if (!table) throw new Error(`Hashbury: no approved reward split for a ${questCount}-quest ${difficulty} questline`);
  return table;
}

/** A title as the end of a sentence: adds "." unless it already ends in punctuation (no "Point?."). */
export const endSentence = (title: string) => (/[.?!…]["”’)]?$/.test(title) ? title : `${title}.`);

function boss(o: Omit<HashburyBoss, "lane" | "quests" | "boss" | "rewards"> & { quests: string[]; bossTitle: string }): HashburyBoss {
  const table = questRewardTable(o.difficulty, o.quests.length);
  const quests = o.quests.map((title, i) => ({ title, xp: table[i][0], gold: table[i][1] }));
  const bossStep = { title: o.bossTitle, xp: HASHBURY_BOSS_REWARD[o.difficulty].xp, gold: HASHBURY_BOSS_REWARD[o.difficulty].gold };
  const rewards = { xp: quests.reduce((s, q) => s + q.xp, bossStep.xp), gold: quests.reduce((s, q) => s + q.gold, bossStep.gold), shards: 1 };
  return {
    n: o.n, key: o.key, lane: laneFor(o.key), house: o.house, npc: o.npc, role: o.role, building: o.building, tag: o.tag, sprite: o.sprite,
    title: o.title, story: o.story, lc: o.lc, difficulty: o.difficulty, quests, boss: bossStep, rewards
  };
}

/**
 * The nine bosses in quest order (NeetCode's Arrays & Hashing ladder). Quest counts follow the approved manifest
 * (3, 3, 3, 2, 3, 2, 3, 3, 2 = 24 teaching quests + 9 bosses = 33); quest and boss titles match each errand's pack (tests/unit/hashbury.test.ts checks this).
 */
export const HASHBURY_BOSSES: HashburyBoss[] = [
  boss({ n: 1, key: "Bramble", house: 1, npc: "Bramble", role: "ticket-keeper of the Midsummer Fair", building: "Bramble's Ticket Booth", tag: "Ticket Booth", sprite: "booth", title: "The Forged Tickets", story: "Forgers copied real tickets, so a serial turns up twice. Has any serial come through twice?", lc: "LC 217 · Contains Duplicate", difficulty: "Easy", quests: ["The Prize Tray", "Every Letter on the Sign", "The First Repeat"], bossTitle: "The Forged Tickets" }),
  boss({ n: 2, key: "Fizzwick", house: 1, npc: "Madame Fizzwick", role: "alchemist (licence self-issued)", building: "Fizzwick's Alchemy", tag: "Fizzwick's Alchemy", sprite: "alchemy", title: "The Alchemist's Recipe", story: "Did the apprentice put exactly the recipe's ingredients in the cauldron? Order doesn't matter, amounts do.", lc: "LC 242 · Valid Anagram", difficulty: "Easy", quests: ["Nib’s Equal Scoops", "The Label Without a Twin", "Nib's Cut-Out Label"], bossTitle: "Madame Fizzwick: The Alchemist's Recipe" }),
  boss({ n: 3, key: "Pennywhistle", house: 4, npc: "Old Pennywhistle", role: "shopkeeper since before coins were round", building: "Pennywhistle's Shop", tag: "Pennywhistle's", sprite: "shop", title: "Exact Change", story: "Buy exactly two items and spend your purse to the last coin. Which two shelves?", lc: "LC 1 · Two Sum", difficulty: "Easy", quests: ["Pennywhistle's Matching Price Tags", "The Price Gap Count", "The Nearby Repeat"], bossTitle: "Exact Change" }),
  boss({ n: 4, key: "Quill", house: 4, npc: "Postmaster Quill", role: "Hashbury Post", building: "Post Office", tag: "Post Office", sprite: "post", title: "The Scrambled Mail", story: "A storm scrambled the labels. Sort the mail into one sack per family seal.", lc: "LC 49 · Group Anagrams", difficulty: "Medium", quests: ["The Repeated Label Line", "Teams for the Mail Run"], bossTitle: "The Scrambled Mail" }),
  boss({ n: 5, key: "Marta", house: 2, npc: "Big Marta", role: "innkeeper of the Hungry Hog", building: "The Hungry Hog", tag: "The Hungry Hog", sprite: "tavern", title: "The Tavern Menu Board", story: "The sign has room for k dishes: this week's most-ordered.", lc: "LC 347 · Top K Frequent", difficulty: "Medium", quests: ["The Lunch Vote", "The Fair Photo Line", "The Order Spike"], bossTitle: "The Tavern Menu Board" }),
  boss({ n: 6, key: "Sir Coo", house: 4, npc: "Sir Coo", role: "royal courier pigeon", building: "Pigeon Loft", tag: "Pigeon Loft", sprite: "loft", title: "The One-Strip Pigeon", story: "One strip of parchment, many messages, any characters. Pack them so the far tower unpacks them exactly.", lc: "inspired by LC 271 · Encode and Decode Strings", difficulty: "Medium", quests: ["Sir Coo’s Practice Strip", "Sir Coo’s Tiny Hash Marks"], bossTitle: "The One-Strip Pigeon" }),
  boss({ n: 7, key: "Chef Pepperpot", house: 1, npc: "Chef Pepperpot", role: "the Gilded Ladle", building: "The Gilded Ladle", tag: "The Gilded Ladle", sprite: "kitchen", title: "The Soup Without One Spice", story: "For each spice, the soup's strength without it. You can't un-mix a pot, so no dividing.", lc: "LC 238 · Product of Array Except Self", difficulty: "Medium", quests: ["Which Way Does the Taste Point?", "The Ladle Tally", "The Balanced Serving Shelf"], bossTitle: "The Soup Without One Spice" }),
  boss({ n: 8, key: "Rosalind", house: 4, npc: "Rosalind", role: "head gardener to the Queen", building: "Queen's Garden", tag: "Queen's Garden", sprite: "garden", title: "The Queen's Flower Garden", story: "No flower twice in any row, column or 3×3 bed. Check her half-planted plan.", lc: "LC 36 · Valid Sudoku", difficulty: "Medium", quests: ["Read Down, Write Across", "Rosalind’s New Seedling Tray", "Rosalind’s Complete Collection"], bossTitle: "The Queen’s Flower Garden" }),
  boss({ n: 9, key: "Ned", house: 8, npc: "Old Ned", role: "ferryman of the Hashbury river", building: "Old Ned's Ferry", tag: "Old Ned's Ferry", sprite: "ferry", title: "The Flooded Stepping Stones", story: "A flood scattered the numbered stepping stones. Rebuild the longest unbroken path.", lc: "LC 128 · Longest Consecutive Sequence", difficulty: "Medium", quests: ["Ned's Landing Lights", "Ned's Missing Peg"], bossTitle: "The Flooded Stepping Stones" })
];

export const bossOnLane = (lane: number) => HASHBURY_BOSSES.find((b) => b.lane === lane)!;
export const addressOf = (b: HashburyBoss) => `Lane ${b.lane}, No. ${b.house}`;
/** "Hashbury, Boss 1, Bramble's Ticket Booth: The Forged Tickets, coming soon". */
export function stopLabel(b: HashburyBoss, state: HashburyBossState) {
  const word = state === "soon" ? "coming soon" : state === "locked" ? "locked" : state === "cleared" ? "cleared" : "open";
  return `Hashbury, Boss ${b.n}${b.n === 9 ? " (finale)" : ""}, ${b.building}: ${b.title}, ${word}`;
}

// ── geometry (world px; the world is 3760 × 1600 after the 1,120 px widening) ──────────────────────
const pt = (x: number, y: number): Point => ({ x, y });
export type Rect = { x0: number; y0: number; x1: number; y1: number };
export type Street = Rect & { kind: "avenue" | "plaza" | "lane"; lane?: number };

export const HASHBURY = {
  centre: pt(880, 840),
  sign: pt(880, 420),
  walls: { x0: 456, y0: 496, x1: 1304, y1: 1144 },
  avenue: { y0: 808, y1: 840 },
  plaza: { x0: 770, y0: 732, x1: 894, y1: 900 },
  eastGate: pt(1300, 824),
  westGate: pt(460, 824),
  southGate: pt(760, 1144),
  cubby: pt(832, 788),
  bridge: pt(1378, 824),
  /** Hashbury always clears its own patch of fog (a little narrower than a region's default). */
  fog: { at: pt(880, 860), r: 58, sx: 1.15 }
} as const;

/** Lane k's x: Lane 0 nearest the east gate, Lane 8 nearest the west wall. Even lanes run north, odd south. */
export const laneX = (k: number) => 1120 - 72 * k;
export const laneNorth = (k: number) => k % 2 === 0;
/** How deep each lane's boss sits (staggered so neighbouring labels never share a row). Lane 5 is full: its boss is the ferry outside the south gate. */
const DEPTH: Record<number, number> = { 0: 588, 2: 694, 4: 588, 6: 694, 8: 588, 1: 1050, 3: 962, 7: 1050 };
export const FERRY = pt(742, 1214);
export const FERRY_POOL = pt(872, 1236);
/** The new river arm: off the old river, down between Hashbury and the woods, along the south wall, to the west sea. */
export const RIVER_ARM: Point[] = [pt(1610, 615), pt(1480, 660), pt(1385, 760), pt(1372, 900), pt(1340, 1060), pt(1250, 1190), pt(1060, 1232), pt(860, 1232), pt(660, 1252), pt(480, 1300), pt(300, 1380), pt(140, 1460), pt(60, 1540), pt(20, 1600)];

/** A boss's map stop (the centre of its building). */
export const stopOf = (b: HashburyBoss): Point => (b.lane === 5 ? FERRY : pt(laneX(b.lane), DEPTH[b.lane]));

/** The avenue, the square and the nine lanes (each runs from the avenue to its boss; Lane 5 to the south gate). */
export function hashburyStreets(): Street[] {
  const w = HASHBURY.walls, av = HASHBURY.avenue, pl = HASHBURY.plaza;
  const out: Street[] = [{ kind: "avenue", x0: w.x0, y0: av.y0, x1: w.x1, y1: av.y1 }, { kind: "plaza", ...pl }];
  for (let k = 0; k < LANES; k += 1) {
    const x = laneX(k), stop = stopOf(bossOnLane(k));
    if (laneNorth(k)) out.push({ kind: "lane", lane: k, x0: x - 12, y0: stop.y, x1: x + 12, y1: k === 4 ? pl.y0 : av.y0 });
    else out.push({ kind: "lane", lane: k, x0: x - 12, y0: av.y1, x1: x + 12, y1: k === 5 ? w.y1 : stop.y });
  }
  return out;
}

export function segDist(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
