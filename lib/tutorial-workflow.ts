/**
 * Public, verified teaching data for every region with a teaching workflow (Tutorial Island, the Forest ladder).
 * Never import authoring programs or private grading fixtures here.
 */
import type { ForestVisual } from "./forest-teaching.ts";
export type TeachingValue = null | boolean | number | string | TeachingValue[] | { [key: string]: TeachingValue };
export type TeachingVisual =
  | { kind: "dragon"; rows: number[][]; given?: number[]; totals?: (number | null)[]; chest?: number; pouch?: number; total?: number; richest?: number; wanted?: number; comparison?: string; ordered?: number[] }
  | { kind: "goblin"; number: number; original?: number; digit?: number; total?: number; product?: number; count?: number; rounds?: number[]; removed?: number; retained?: number[]; remainder?: number; qualifies?: boolean; digitPosition?: number; round?: number }
  | { kind: "wobble"; card: string; position: [number, number]; index?: number; count?: number; target?: string; path?: [number, number][]; matched?: number[] }
  | { kind: "masquerade"; mode: "mirror" | "guests" | "alphabet"; items: string[]; selected?: number; counts?: Record<string, number>; positions?: number[]; winner?: number; matched?: string; present?: string[]; backwards?: string; word?: string; unvisited?: number[]; target?: string; count?: number }
  | { kind: "joust"; calls?: string[]; callIndex?: number; scores: number[]; read?: number[]; torn?: number; text?: string; converted?: number; saved?: { name: string; value: number }[]; arithmetic?: string }
  | ForestVisual;
export type TeachingFrame = {
  /** Optional bold line above the caption (the Forest worked examples). */
  title?: string;
  caption: string;
  /** Captured values at an actual Python event; no full source or invented locals. */
  state: Record<string, TeachingValue>;
  visual: TeachingVisual;
  final: boolean;
  resultText?: string;
};
export type TeachingCase = {
  label: string;
  input: Record<string, TeachingValue>;
  call: string;
  result: TeachingValue;
  resultText: string;
  resultType: string;
  note?: string;
  frames: TeachingFrame[];
};
export type TutorialWorkflow = {
  id: string;
  hook: string;
  goal: string;
  rules: string[];
  notebook: string[];
  technique: string;
  story: { caption: string; ms: number; visual: TeachingVisual }[];
  examples: TeachingCase[];
  /** Neutral, accurate checking dialogue; only shown on passing Submit. */
  success: string;
  successBranches?: Partial<Record<"true" | "false" | "empty" | "match" | "zero" | "negative" | "positive", string>>;
  emptyStory?: string;
  /** A separate story action, never substituted for a computed result. */
  onward?: string;
  /** "LeetCode 509 · Fibonacci Number": a reference label only, the wording is ours. */
  reference?: string;
  /** Autoplay pace of the worked example (default 2400 ms per frame). */
  frameMs?: number;
  /** Still for the "Picture it" toggle under the question card (default: the first worked-example frame). */
  picture?: TeachingVisual;
};

export const TUTORIAL_WORKFLOW_IDS = [
  "dragon-chests-wanted", "dragon-count-one-chest", "dragon-ooh-shiny", "dragon-whole-queue", "boss-big-pick",
  "goblin-peek-last-coin", "goblin-snip", "goblin-digit-stew", "goblin-tax-form", "goblin-digits-divide", "boss-shrinking-spell",
  "wobble-read-dance-card", "wobble-so-many-lefts", "wobble-one-step", "wobble-whole-dance", "boss-home-yet",
  "masq-mirror-spell", "masq-how-many-dukes", "masq-tally-book", "masq-every-letter", "masq-one-of-a-kind", "boss-prize-originality",
  "joust-read-the-shout", "joust-write-it-down", "joust-doesnt-count", "joust-crowd-goes-wild", "joust-combo", "boss-grand-tournament",
] as const;

/** Forest of Patience LeetCode ladder: Pip (LC 509), Ulla (LC 1137), Mallow (LC 746). The boss keeps its own worked example. */
export const FOREST_WORKFLOW_IDS = ["patience-pip-nests", "patience-ulla-moths", "patience-mallow-thorns"] as const;

export type TeachingSubmit = { passed: boolean; execution: { mode?: string }; replay: { actual?: unknown } | null };
/** Checking correctness is independent of result truthiness, and Run can never clear. */
export function teachingSuccess(lesson: TutorialWorkflow | undefined, result: TeachingSubmit | null | undefined): string | undefined {
  if (!lesson || !result?.passed || result.execution.mode !== "submit") return undefined;
  const value = result.replay?.actual, branches = lesson.successBranches;
  const branch = value === false ? branches?.false : value === true ? branches?.true
    : value === -1 ? branches?.negative : typeof value === "number" && value >= 0 ? (value === 0 ? branches?.zero ?? branches?.positive : branches?.positive)
    : value === "" ? branches?.empty : typeof value === "string" ? branches?.match : undefined;
  return [lesson.success, branch, lesson.onward].filter(Boolean).join(" ");
}

/** Type-preserving learner labels. Tuples carry their explicit resultText from Python. */
export function teachingValue(value: TeachingValue): string {
  if (value === null) return "None";
  if (typeof value === "boolean") return value ? "True" : "False";
  if (typeof value === "string") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(teachingValue).join(", ")}]`;
  if (typeof value === "object") return `{${Object.entries(value).map(([key, item]) => `${JSON.stringify(key)}: ${teachingValue(item)}`).join(", ")}}`;
  return String(value);
}

/** Presentation validation, NOT a grader. Fail closed at build/test time on incomplete data. */
export function validateTutorialWorkflow(items: TutorialWorkflow[], complete = true, expected: readonly string[] = TUTORIAL_WORKFLOW_IDS, region = "Tutorial Island"): void {
  const ids = new Set<string>();
  for (const item of items) {
    if (ids.has(item.id) || !expected.includes(item.id)) throw new Error(`Unknown/duplicate teaching ID: ${item.id}`);
    ids.add(item.id);
    if (!item.hook || !item.goal || !item.rules.length || !item.notebook.length || !item.success || !item.technique) throw new Error(`Incomplete explanation: ${item.id}`);
    const ms = item.story.reduce((sum, beat) => sum + beat.ms, 0);
    if (!item.story.length || item.story.length > 10 || ms < 10000 || ms > 35000 || item.story.some(beat => beat.ms < 1000 || beat.ms > 8000)) throw new Error(`Intro cap: ${item.id}`);
    if (!item.examples.length) throw new Error(`Missing example: ${item.id}`);
    for (const example of item.examples) {
      const final = example.frames.at(-1);
      if (!example.frames.length || !final?.final || final.resultText !== example.resultText || example.frames.slice(0, -1).some(frame => frame.final)) throw new Error(`Invalid endpoint: ${item.id}`);
      if (example.frames.some(frame => !frame.caption || !frame.visual || !frame.state)) throw new Error(`Incomplete frame: ${item.id}`);
    }
  }
  if (complete && (ids.size !== expected.length || expected.some(id => !ids.has(id)))) throw new Error(`Incomplete ${region}: ${ids.size}/${expected.length}`);
}
