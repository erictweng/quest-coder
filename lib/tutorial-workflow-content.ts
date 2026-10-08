import data from "../content/teaching/tutorial-island.json";
import type { StoryBeat } from "./story-beats";
import type { RunResult } from "./game-types";
import { teachingSuccess, validateTutorialWorkflow, type TutorialWorkflow } from "./tutorial-workflow";

const lessons = data as TutorialWorkflow[];
validateTutorialWorkflow(lessons);
const byId = new Map(lessons.map(lesson => [lesson.id, lesson]));
const intros = new Map(lessons.map(lesson => [lesson.id, lesson.story.map((beat, i): StoryBeat => ({ picture: `tutorial:${lesson.id}:${i}`, caption: beat.caption, ms: beat.ms }))]));
export const tutorialWorkflow = (id: string) => byId.get(id);
export const tutorialIntro = (id: string) => intros.get(id) ?? null;

/** Call only with the actual runner response: successful examples/Run never produce a payoff. */
export function tutorialClearCaption(result: RunResult | null | undefined): string | undefined {
  return teachingSuccess(result ? byId.get(result.questId) : undefined, result);
}
export function tutorialOnwardStory(result: RunResult | null | undefined): string | undefined {
  if (!result?.passed || result.execution.mode !== "submit" || result.replay?.actual !== "") return undefined;
  return byId.get(result.questId)?.emptyStory;
}
