import type { ComponentProps } from "react";
import type { Challenge } from "../../lib/game-types";
import { tutorialCard, tutorialWorkflow } from "../../lib/tutorial-workflow-content";
import type { QuestionCard } from "./question-card";
import { spunVaultLesson, spunVaultCard } from "../../lib/spun-vault-teaching-content";

/** Everything a QuestionCard shows, minus where it sits (tone/test id). */
export type QuestionCardData = Omit<ComponentProps<typeof QuestionCard>, "tone" | "testId">;

/**
 * The ONE place that decides a quest's question card data. The combat log card, the Quest
 * Notebook Question tab and the phone Question strip all read it here, so their wording can
 * never drift. A new campaign with question cards (e.g. Forest) adds its lookup here and every
 * surface picks it up. Returns null when the quest has no question card.
 */
export function questionCardFor(challenge: Challenge): QuestionCardData | null {
  if (!challenge.problem) return null;
  const vault = spunVaultLesson(challenge.id);
  if (vault) return { challenge, plain: vault.card.plain, flavour: vault.card.flavour, detail: spunVaultCard(challenge.id) };
  const teaching = tutorialWorkflow(challenge.id);
  if (teaching) return { challenge, plain: teaching.goal, flavour: teaching.hook, detail: tutorialCard(challenge.id) };
  return null;
}
