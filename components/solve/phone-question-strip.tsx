"use client";

import { useEffect, useId, useState } from "react";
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
export function PhoneQuestionStrip({ card }: { card: QuestionCardData }) {
  const phone = useStoryOverlay();
  const panelId = useId();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    try { setOpen(sessionStorage.getItem(PHONE_QUESTION_KEY) === "1"); } catch { /* storage blocked: start collapsed */ }
  }, []);
  if (!phone || !card.challenge.problem) return null;
  const plain = card.detail?.plain ?? card.plain;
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
      {open
        ? <QuestionCard {...card} tone="stone" testId="phone-question-card" />
        : plain ? <p className="mq-phone-question__plain" data-testid="phone-question-plain"><b>In plain words:</b> {withCode(plain)}</p> : null}
    </div>
  </section>;
}
