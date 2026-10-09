import ledger from "../content/teaching/spun-vault/vault-keepers-ledger.json";
import seam from "../content/teaching/spun-vault/vault-find-the-seam.json";
import smooth from "../content/teaching/spun-vault/vault-smooth-stretch.json";
import king from "../content/teaching/spun-vault/boss-mimic-king.json";
import { validateSpunVaultLesson, type VaultLesson } from "./spun-vault-teaching";
import type { StoryBeat } from "./story-beats";
import type { QuestionDetail } from "./tutorial-cards";

const lessons: VaultLesson[] = [ledger, seam, smooth, king].map(raw => { validateSpunVaultLesson(raw); return raw; });
const byId = new Map(lessons.map(lesson => [lesson.id, lesson]));
const intros = new Map(lessons.map(lesson => [lesson.id, lesson.opening.map((frame, i): StoryBeat => ({ picture: `spun-vault:${lesson.id}:${i}`, caption: frame.caption, ms: 3200 }))]));
export const spunVaultLesson = (id: string) => byId.get(id);
export const spunVaultIntro = (id: string) => intros.get(id) ?? null;
export function spunVaultCard(id: string): QuestionDetail | undefined {
  const card = byId.get(id)?.card;
  return card ? { plain: card.plain, steps: card.steps, inputs: [card.inputs], output: card.output, why: card.why } : undefined;
}
