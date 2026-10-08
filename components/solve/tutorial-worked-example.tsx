"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { teachingValue, type TutorialWorkflow } from "../../lib/tutorial-workflow";
import type { Challenge } from "../../lib/game-types";
import { QuestionCard } from "./question-card";
import { questionCardFor } from "./question-source";
import { useStoryOverlay } from "./story-strip";
import { TutorialTeachingScene } from "./tutorial-teaching-scene";

/** Optional public demonstration, isolated from editor, runner, replay and persistent progress. */
export function TutorialWorkedExample({ lesson, onDone }: { lesson: TutorialWorkflow; onDone: () => void }) {
  const overlay = useStoryOverlay();
  const [mounted, setMounted] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [exampleIndex, setExampleIndex] = useState(0);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const close = useRef<HTMLButtonElement>(null);
  const example = lesson.examples[exampleIndex];
  const frame = example.frames[index];
  const end = index === example.frames.length - 1;
  const step = (next: number) => { setPlaying(false); setIndex(Math.max(0, Math.min(example.frames.length - 1, next))); };

  useEffect(() => {
    setMounted(true);
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => { setReduced(media.matches); if (media.matches) setPlaying(false); };
    change(); media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  useEffect(() => {
    if (!overlay || !mounted) return;
    close.current?.focus();
    const main = document.querySelector("main");
    const wasInert = main?.inert ?? false;
    const overflow = document.body.style.overflow;
    if (main) main.inert = true;
    document.body.style.overflow = "hidden";
    return () => { if (main) main.inert = wasInert; document.body.style.overflow = overflow; };
  }, [overlay, mounted]);
  useEffect(() => {
    if (!playing || reduced || end) return;
    const timer = setTimeout(() => setIndex(current => current + 1), lesson.frameMs ?? 2400);
    return () => clearTimeout(timer);
  }, [playing, reduced, end, index, lesson.frameMs]);
  useEffect(() => { if (end) setPlaying(false); }, [end]);

  const body = <section className={`mq-story mq-worked mq-tutorial-worked${overlay ? " mq-story--card" : ""}`} data-testid="tutorial-worked-example" data-quest={lesson.id} data-step={index} data-case={exampleIndex} data-playing={playing} role={overlay ? "dialog" : "region"} aria-modal={overlay || undefined} aria-label="Worked example" tabIndex={-1} onKeyDown={event => {
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onDone(); return; }
    if (overlay && event.key === "Tab") {
      const controls = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), select, summary, [tabindex="0"]')];
      const first = controls[0], last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
    if (event.altKey || event.ctrlKey || event.metaKey || event.repeat || (event.target as HTMLElement).closest("select, input, textarea")) return;
    if (event.key === "ArrowRight") { event.preventDefault(); step(index + 1); }
    if (event.key === "ArrowLeft") { event.preventDefault(); step(index - 1); }
  }}>
    <div className="mq-story__head"><b>Worked example</b><button ref={close} type="button" className="mq-btn mq-btn--secondary mq-story__btn" onClick={onDone}>Skip</button></div>
    <p className="mq-teaching-disclosure">Public example · not your code · no quest clear</p>
    {example.frames.length ? <div className="mq-teaching-example-picker"><label>Example <select value={exampleIndex} onChange={event => { setPlaying(false); setIndex(0); setExampleIndex(Number(event.target.value)); }}>{lesson.examples.map((item, i) => <option value={i} key={i}>Example {i + 1} · {item.resultText}</option>)}</select></label><code>{example.call} → {example.resultText}</code></div> : null}
    <TutorialTeachingScene visual={frame.visual} caption={frame.caption} />
    <div className="mq-story__caption" aria-live="polite" aria-atomic="true" data-testid="teaching-caption">{frame.title ? <b>{frame.title}</b> : null}<p>{frame.caption}</p></div>
    <div className="mq-worked__controls">
      {frame.final ? <p className="mq-teaching-return" data-testid="teaching-result"><b>Return {frame.resultText}</b> · {example.resultType}</p> : null}
      <button type="button" className="mq-btn mq-btn--secondary mq-story__btn" disabled={index === 0} onClick={() => step(index - 1)}>← Back</button>
      <button type="button" className="mq-btn mq-btn--secondary mq-story__btn" disabled={reduced} onClick={() => { if (end) setIndex(0); setPlaying(value => !value); }}>{playing ? "Pause" : "Play"}</button>
      <button type="button" className="mq-btn mq-btn--primary mq-story__btn" onClick={() => end ? onDone() : step(index + 1)}>{end ? "Done" : "Next →"}</button>
      <button type="button" className="mq-btn mq-btn--secondary mq-story__btn" onClick={() => step(0)}>Replay</button>
      <button type="button" className="mq-btn mq-btn--secondary mq-story__btn" disabled={end} onClick={() => step(example.frames.length - 1)}>End</button>
      <span>{index + 1} / {example.frames.length}{reduced ? " · Still frames" : ""}</span>
    </div>
    <details className="mq-teaching-details"><summary>Program state</summary><dl>{Object.entries(frame.state).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{teachingValue(value)}</dd></div>)}</dl><p>{Object.keys(frame.state).length ? "Captured state at the next operation or return." : "This diagram was checked against real Python execution."} Complete source stays in the Notebook&apos;s existing Solution gate.</p>{example.note ? <p>{example.note}</p> : null}</details>
    {frame.final ? <p className="mq-teaching-technique">Tool learned: {lesson.technique}</p> : null}
  </section>;
  return overlay && mounted ? createPortal(<div className="mq-story-overlay" data-testid="teaching-overlay">{body}</div>, document.body) : body;
}

/** The question first, straight to the point; the picture and story rules stay one click away. */
export function TutorialRequest({ lesson, challenge }: { lesson: TutorialWorkflow; challenge: Challenge }) {
  return <div className="mq-teaching-request" data-testid="tutorial-request">
    <QuestionCard {...(questionCardFor(challenge) ?? { challenge })} tone="stone" />
    {lesson.reference ? <p className="mq-teaching-reference" data-testid="question-reference"><b>{lesson.reference}</b> · reference only, our own wording</p> : null}
    <details className="mq-teaching-details" data-testid="question-picture"><summary>Picture it · rules</summary><TutorialTeachingScene visual={lesson.picture ?? lesson.examples[0].frames[0].visual} caption={lesson.goal} /><ul>{lesson.rules.map(rule => <li key={rule}>{rule}</li>)}</ul></details>
    <p>Worked example shows the steps. Run basic checks your code; passing Submit clears the quest.</p>
  </div>;
}
