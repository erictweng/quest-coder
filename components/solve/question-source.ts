import type { ComponentProps } from "react";
import { isInteractive, type Challenge } from "../../lib/game-types";
import { tutorialCard, tutorialWorkflow } from "../../lib/tutorial-workflow-content";
import type { QuestionCard } from "./question-card";
import { spunVaultLesson, spunVaultCard } from "../../lib/spun-vault-teaching-content";
import { hashburyScene } from "../../content/teaching/hashbury";
import { exampleLine } from "../../lib/hashbury-scenes";

/** Everything a QuestionCard shows, minus where it sits (tone/test id). */
export type QuestionCardData = Omit<ComponentProps<typeof QuestionCard>, "tone" | "testId">;

/**
 * The ONE place that decides a quest's question card data. The combat log card, the Quest
 * Notebook Question tab and the phone Question strip all read it here, so their wording can
 * never drift. A new campaign with question cards (e.g. Forest) adds its lookup here and every
 * surface picks it up. Returns null when the quest has no question card.
 */
export function questionCardFor(challenge: Challenge): QuestionCardData | null {
  // presentation "interactive": LeetCode's own statement replaces the card (components/solve/leetcode-statement.tsx).
  if (isInteractive(challenge) || !challenge.problem) return null;
  const vault = spunVaultLesson(challenge.id);
  if (vault) return { challenge, plain: vault.card.plain, flavour: vault.card.flavour, detail: spunVaultCard(challenge.id) };
  // Hashbury: the scene file's card is the single source (combat log, Notebook, phone strip).
  const hb = hashburyScene(challenge.id);
  if (hb) return { challenge, plain: hb.card.plain, flavour: hb.card.flavour, signature: hb.card.signature, exampleLine: exampleLine(hb.card), detail: { plain: hb.card.plain, steps: hb.card.steps, inputs: hb.card.inputs, output: hb.card.output, why: hb.card.why } };
  const teaching = tutorialWorkflow(challenge.id);
  if (teaching) return { challenge, plain: teaching.goal, flavour: teaching.hook, detail: tutorialCard(challenge.id) };
  return null;
}
