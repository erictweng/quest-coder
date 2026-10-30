"use client";

import { useEffect, useId, useState } from "react";
import type { LeetCodeText } from "../../lib/leetcode-text";
import { LeetCodeStatement, inline } from "./leetcode-statement";
import { QuestionCard, withCode } from "./question-card";
import type { QuestionCardData } from "./question-source";
import { useStoryOverlay } from "./story-strip";

/** Open/closed is remembered for this browser tab's session only. */
export const PHONE_QUESTION_KEY = "quest-coder:phone-question-open";

/**
 * Phones only (under 640px, the same breakpoint as the story card): the combat log sits below
 * the editor there, so its question card is ~800px down. This compact strip above the editor
 * shows the card's "In plain words" line and expands to the very same QuestionCard (same
 * component, same data via `questionCardFor`), so the wording can't drift. The combat-log card
 * stays where it is. Nothing here changes while the player types, so the editor never shifts.
 */
export function PhoneQuestionStrip({ card, leetcode, onOpenPlayground }: { card?: QuestionCardData | null; /** LeetCode's statement (presentation "interactive") instead of a question card. */ leetcode?: LeetCodeText; /** The quest has a playground: a button opens it in the Quest Notebook (its Playground page). */ onOpenPlayground?: () => void }) {
  const phone = useStoryOverlay();
  const panelId = useId();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    try { setOpen(sessionStorage.getItem(PHONE_QUESTION_KEY) === "1"); } catch { /* storage blocked: start collapsed */ }
  }, []);
  if (!phone || (!leetcode && !card?.challenge.problem)) return null;
  const plain = card ? card.detail?.plain ?? card.plain : undefined;
  const toggle = () => setOpen(value => {
    const next = !value;
    try { sessionStorage.setItem(PHONE_QUESTION_KEY, next ? "1" : "0"); } catch { /* not remembered */ }
    return next;
  });
  return <section className="mq-phone-question" data-testid="phone-question-strip" data-open={open} aria-label="Question">
    <button type="button" className="mq-phone-question__toggle" aria-expanded={open} aria-controls={panelId} onClick={toggle}>
      <span className="mq-phone-question__title">Question</span>
      {/* Name stays "Question"; aria-expanded carries the state. */}
      <span className="mq-phone-question__hint" aria-hidden="true">{open ? "Hide ▴" : "Full card ▾"}</span>
    </button>
    <div id={panelId} className="mq-phone-question__body">
      {leetcode
        ? open
          ? <LeetCodeStatement text={leetcode} tone="stone" testId="phone-lc-statement" />
          : <p className="mq-phone-question__plain" data-testid="phone-question-plain"><b>{leetcode.number}. {leetcode.title}:</b> {inline(leetcode.statement[0])}</p>
        : open && card
          ? <QuestionCard {...card} tone="stone" testId="phone-question-card" />
          : plain ? <p className="mq-phone-question__plain" data-testid="phone-question-plain"><b>In plain words:</b> {withCode(plain)}</p> : null}
    </div>
    {onOpenPlayground ? <div className="mq-phone-question__pg">
      <button type="button" className="mq-btn mq-btn--secondary mq-notch !min-h-[40px] !px-3 !py-1 text-sm" data-testid="phone-open-playground" onClick={onOpenPlayground}><span aria-hidden="true">🧪 </span>Open playground</button>
      <span className="mq-phone-question__hint">change the input, guess, watch</span>
    </div> : null}
  </section>;
}
