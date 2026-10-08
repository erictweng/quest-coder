import { festivalStory } from "./island-festival-content";
import data from "../content/teaching/tutorial-island.json";
import cardData from "../content/teaching/tutorial-island-cards.json";
import forestData from "../content/teaching/forest-of-patience.json";
import forestCardData from "../content/teaching/forest-of-patience-cards.json";
import type { StoryBeat } from "./story-beats";
import type { RunResult } from "./game-types";
import { FOREST_WORKFLOW_IDS, teachingSuccess, validateTutorialWorkflow, type TutorialWorkflow } from "./tutorial-workflow";
import { validateTutorialCards, type QuestionDetail } from "./tutorial-cards";

// One teaching model for every region that has one: Tutorial Island and the Forest ladder, each validated against its own IDs.
const islandLessons = data as TutorialWorkflow[];
validateTutorialWorkflow(islandLessons);
const forestLessons = forestData as TutorialWorkflow[];
validateTutorialWorkflow(forestLessons, true, FOREST_WORKFLOW_IDS, "Forest of Patience");
const lessons = [...islandLessons, ...forestLessons];
validateTutorialCards(cardData as Record<string, QuestionDetail>);
validateTutorialCards(forestCardData as Record<string, QuestionDetail>, FOREST_WORKFLOW_IDS);
const cards: Record<string, QuestionDetail> = { ...(cardData as Record<string, QuestionDetail>), ...(forestCardData as Record<string, QuestionDetail>) };
/** Detailed question card for the combat log and Notebook (same data in both). */
export const tutorialCard = (id: string): QuestionDetail | undefined => cards[id];
const byId = new Map(lessons.map(lesson => [lesson.id, lesson]));
const intros = new Map(lessons.map(lesson => [lesson.id, lesson.story.map((beat, i): StoryBeat => ({ picture: `tutorial:${lesson.id}:${i}`, caption: beat.caption, ms: beat.ms }))]));
export const tutorialWorkflow = (id: string) => byId.get(id);
export const tutorialIntro = (id: string) => intros.get(id) ?? null;

/** Call only with the actual runner response: successful examples/Run never produce a payoff. */
export function tutorialClearCaption(result: RunResult | null | undefined): string | undefined {
  const previous = teachingSuccess(result ? byId.get(result.questId) : undefined, result);
  const festival = result ? festivalStory(result.questId) : undefined;
  return previous && festival ? `${festival.success} ${festival.handoff}` : previous;
}
export function tutorialOnwardStory(result: RunResult | null | undefined): string | undefined {
  if (!result?.passed || result.execution.mode !== "submit" || result.replay?.actual !== "") return undefined;
  return byId.get(result.questId)?.emptyStory;
}
