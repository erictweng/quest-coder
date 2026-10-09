import type { RunResult } from "./game-types.ts";

export const SPUN_VAULT_IDS = ["vault-keepers-ledger", "vault-find-the-seam", "vault-smooth-stretch", "boss-mimic-king"] as const;
export type VaultAnswer = number | "found" | "left" | "right";
export type VaultInput = { nums: number[]; target?: number; lo?: number; hi?: number };
export type VaultFrame = VaultInput & {
  caption: string; detail?: string; mid?: number; opened: number[]; dim: number[];
  result?: VaultAnswer; spent: number; budget: number; kind: string; character: "odo" | "king";
  motion?: { type: "enter" | "spin" | "picks" | "pointer" | "open"; from: number; to: number };
};
export type VaultLesson = {
  id: string; title: string;
  card: { flavour: string; plain: string; signature: string; steps: string[]; inputs: string; output: string; example: { input: VaultInput; output: VaultAnswer }; why: string };
  opening: VaultFrame[];
  examples: { id: string; label: string; input: VaultInput; expected: VaultAnswer; frames: VaultFrame[] }[];
  payoff: { found: string; missing: string; onward: string };
};
function keys(value: unknown, allowed: string[], required = allowed): asserts value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Expected public object");
  const obj = value as Record<string, unknown>;
  if (Object.keys(obj).some(k => !allowed.includes(k)) || required.some(k => !(k in obj))) throw new Error("Unexpected or missing public teaching key");
}
function text(v: unknown): asserts v is string { if (typeof v !== "string" || !v.trim()) throw new Error("Expected teaching text"); }
function integer(v: unknown): asserts v is number { if (!Number.isSafeInteger(v)) throw new Error("Expected integer"); }
function numbers(v: unknown): asserts v is number[] { if (!Array.isArray(v)) throw new Error("Expected numbers"); v.forEach(integer); }
function answer(v: unknown): void { if (!Number.isSafeInteger(v) && !["found", "left", "right"].includes(String(v))) throw new Error("Invalid answer"); }
function input(v: unknown): void {
  keys(v, ["nums", "target", "lo", "hi"], ["nums"]); numbers(v.nums);
  if (!v.nums.length) throw new Error("Empty vault");
  for (const k of ["target", "lo", "hi"]) if (k in v) integer(v[k]);
}
export function validateVaultFrame(v: unknown): asserts v is VaultFrame {
  keys(v, ["caption", "detail", "nums", "target", "lo", "hi", "mid", "opened", "dim", "result", "spent", "budget", "kind", "character", "motion"], ["caption", "nums", "opened", "dim", "spent", "budget", "kind", "character"]);
  text(v.caption); text(v.kind); if (v.detail !== undefined) text(v.detail);
  numbers(v.nums); numbers(v.opened); numbers(v.dim); integer(v.spent); integer(v.budget);
  if (!v.nums.length || v.spent !== new Set(v.opened).size || v.spent > v.budget || v.spent < 0 || v.budget < 0) throw new Error("Invalid paid reads");
  if (!["odo", "king"].includes(String(v.character))) throw new Error("Invalid character");
  for (const i of [...v.opened, ...v.dim]) if (i < 0 || i >= v.nums.length) throw new Error("Invalid position");
  for (const k of ["target", "lo", "hi", "mid"]) if (v[k] !== undefined) integer(v[k]);
  if (v.result !== undefined) answer(v.result);
  if (v.motion !== undefined) { keys(v.motion, ["type", "from", "to"]); integer(v.motion.from); integer(v.motion.to); if (!["enter", "spin", "picks", "pointer", "open"].includes(String(v.motion.type))) throw new Error("Invalid motion"); }
}
/** Fail closed: authoring/source fields never cross this exact public schema. */
export function validateSpunVaultLesson(v: unknown): asserts v is VaultLesson {
  keys(v, ["id", "title", "card", "opening", "examples", "payoff"]);
  if (!(SPUN_VAULT_IDS as readonly unknown[]).includes(v.id)) throw new Error("Unknown Spun Vault lesson"); text(v.title);
  keys(v.card, ["flavour", "plain", "signature", "steps", "inputs", "output", "example", "why"]);
  for (const k of ["flavour", "plain", "signature", "inputs", "output", "why"]) text(v.card[k]);
  if (!Array.isArray(v.card.steps) || v.card.steps.length < 3) throw new Error("Missing question steps"); v.card.steps.forEach(text);
  keys(v.card.example, ["input", "output"]); input(v.card.example.input); answer(v.card.example.output);
  if (!Array.isArray(v.opening) || !v.opening.length || !Array.isArray(v.examples) || !v.examples.length) throw new Error("Missing scenes");
  v.opening.forEach(validateVaultFrame);
  for (const e of v.examples) {
    keys(e, ["id", "label", "input", "expected", "frames"]); text(e.id); text(e.label); input(e.input); answer(e.expected);
    if (!Array.isArray(e.frames) || !e.frames.length) throw new Error("Missing frames"); e.frames.forEach(validateVaultFrame);
    const frames = e.frames as VaultFrame[];
    if (frames.at(-1)?.result !== e.expected) throw new Error("Return mismatch");
    frames.forEach((f, i) => { if (JSON.stringify(f.nums) !== JSON.stringify((e.input as VaultInput).nums)) throw new Error("Search moved input"); if (i && frames[i - 1].opened.some(p => !f.opened.includes(p))) throw new Error("Paid read forgotten"); });
  }
  keys(v.payoff, ["found", "missing", "onward"]); Object.values(v.payoff).forEach(text);
}
/** Genuine passing Submit only; index zero is a win and -1 never recovers a Jewel. */
export function spunVaultPayoff(result: RunResult | null | undefined): string | undefined {
  if (!result?.passed || result.execution.mode !== "submit" || !(SPUN_VAULT_IDS as readonly string[]).includes(result.questId)) return undefined;
  const value = result.replay?.actual;
  if (result.questId === "vault-smooth-stretch") {
    if (!["found", "left", "right"].includes(String(value))) return undefined;
    return `“One sound decision.” Odo records “${value}” in his ledger. ${value === "found" ? "The middle position holds the target." : `The target lies to the ${value} of the middle.`} The Mimic King notices the ledger. “Choosing sides, are we? Just wait for my next spin!”`;
  }
  if (typeof value !== "number" || !Number.isInteger(value) || value < -1) return undefined;
  if (result.questId === "boss-mimic-king") return value === -1
    ? "“No chest has that number,” Odo says, crossing out the forged entry. The King’s grin slips. “You were meant to keep looking!” Odo closes the corrected ledger. The King folds his crown beneath his lid. This search is complete."
    : `Odo checks the chest at position ${value}. “The Crown Jewel is back in the ledger.” The King shuts his lid with a sulky click. Odo closes the corrected ledger. This search is complete.`;
  if (result.questId === "vault-find-the-seam") return value < 0 ? undefined : `“There is my starting place.” Odo straightens his marker beside position ${value}. “Claw marks. The Mimic King.” Odo lowers his voice. “Before we face him, tell me just which way to look.”`;
  return (value === -1 ? "“Not here, then. An honest gap is better than a guessed chest.” Odo closes the entry, satisfied." : `“There it is. The place, not the number.” Odo marks position ${value} in his ledger.`) + " Later that night, a clawed shadow approaches the carousel.";
}
/** All movement is a pure projection of the player's clock, never CSS animation. */
export function vaultPose(frame: VaultFrame, previous: VaultFrame, u: number, width: number) {
  const t = Math.min(1, Math.max(0, u)), n = frame.nums.length;
  const x = (i: number) => n === 1 ? width / 2 : 50 + i * (width - 100) / (n - 1);
  const m = frame.motion, lerp = (a: number, b: number) => a + (b - a) * t;
  const fresh = frame.opened.filter(i => !previous.opened.includes(i));
  return {
    spent: t < 1 && fresh.length ? previous.spent : frame.spent,
    chests: frame.nums.map((value, i) => ({ value, i, x: m?.type === "spin" ? lerp(x((i + ((m.to - m.from) || 1) + n) % n), x(i)) : x(i), y: 155 - (m?.type === "spin" ? Math.sin(t * Math.PI) * 35 : 0), open: frame.opened.includes(i), progress: fresh.includes(i) ? t : 1, dim: frame.dim.includes(i) })),
    pointer: m && ["pointer", "open"].includes(m.type) ? lerp(x(m.from), x(m.to)) : null,
    characterX: m?.type === "enter" ? lerp(-30, 72) : 72,
    characterY: 265 - (m?.type === "spin" ? Math.sin(t * Math.PI) * 10 : 0),
    arm: m && ["picks", "open"].includes(m.type) ? 8 + 18 * Math.sin(t * Math.PI) : 8,
    pickX: lerp(105, 185), pickY: lerp(288, 263), pickAngle: t * 90, x,
  };
}
