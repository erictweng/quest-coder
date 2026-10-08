import { TUTORIAL_WORKFLOW_IDS } from "./tutorial-workflow.ts";

/** Detailed, plain-language version of a question (Eric's approved card shape). */
export type QuestionDetail = { plain: string; steps: string[]; inputs: string[]; output: string; why: string };

const KEYS = ["inputs", "output", "plain", "steps", "why"];

/** Presentation validation, NOT a grader. Fail closed on an incomplete or malformed card set. */
export function validateTutorialCards(cards: Record<string, QuestionDetail>, expected: readonly string[] = TUTORIAL_WORKFLOW_IDS): void {
  const ids = Object.keys(cards);
  const missing = expected.filter(id => !cards[id]);
  const unknown = ids.filter(id => !expected.includes(id));
  if (missing.length || unknown.length) throw new Error(`Question cards: missing ${missing.join(", ") || "none"}; unknown ${unknown.join(", ") || "none"}`);
  for (const [id, card] of Object.entries(cards)) {
    if (Object.keys(card).sort().join() !== KEYS.join()) throw new Error(`Card keys: ${id}`);
    if (card.steps.some(step => /^\s*\d+[.)]\s/.test(step))) throw new Error(`Hand-numbered step in ${id}: the list numbers itself`);
    if (!card.plain || !card.output || !card.why || card.steps.length < 3 || card.steps.length > 4 || !card.inputs.length || [...card.steps, ...card.inputs].some(text => !text)) throw new Error(`Incomplete card: ${id}`);
    // Pixel font: brackets in prose read like braces. Only `code` spans may hold them.
    for (const text of [card.plain, card.output, card.why, ...card.steps, ...card.inputs]) {
      if (/[()[\]]/.test(text.replace(/`[^`]*`/g, ""))) throw new Error(`Bracket outside code in ${id}: ${text}`);
      if ((text.match(/`/g) ?? []).length % 2) throw new Error(`Unbalanced code span in ${id}: ${text}`);
    }
  }
}
