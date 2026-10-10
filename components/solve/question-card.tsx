import type { ReactNode } from "react";
import type { Challenge } from "../../lib/game-types";
import type { QuestionDetail } from "../../lib/tutorial-cards";

/** `code` spans in authored text render in monospace: the pixel font draws [ ] and ( ) like { }. */
export function withCode(text: string): ReactNode[] {
  return text.split(/(`[^`]+`)/g).filter(Boolean).map((part, i) => part.startsWith("`") && part.endsWith("`") ? <code key={i}>{part.slice(1, -1)}</code> : part);
}

/**
 * The quest's question, straight to the point. ONE component renders it in both the
 * combat log (stone, while coding) and the Quest Notebook (parchment), so the two
 * can never drift. With `detail`: numbered How it works steps, full-sentence Input/Output
 * and a Why line that walks the example. Without it: the pack's terse `problem` text.
 */
export function QuestionCard({ challenge, plain, flavour, detail, tone, testId, signature: ownSignature, exampleLine }: { challenge: Challenge; plain?: string; flavour?: string; detail?: QuestionDetail; tone: "stone" | "ink"; testId?: string; /** Hashbury: the scene card's own signature (may be a `class Solution:` block). */ signature?: string; /** Hashbury: the scene card's example, already in Python spelling. */ exampleLine?: string }) {
  const problem = challenge.problem;
  if (!problem) return null;
  const example = exampleLine ? { text: exampleLine } : problem.examples[0] ? { text: `${problem.examples[0].input} → ${problem.examples[0].output}` } : null;
  const signature = ownSignature ?? (challenge.signature ?? "").replace(/^def\s+/, "");
  const inputs = detail?.inputs ?? problem.inputs;
  const sayPlain = detail?.plain ?? plain;
  return <section className={`mq-question-card mq-question-card--${tone}`} data-testid={testId ?? (tone === "stone" ? "question-card" : "notebook-question-card")} aria-label="The question">
    {flavour ? <p className="mq-question-card__flavour" data-testid="question-flavour">{withCode(flavour)}</p> : null}
    {sayPlain ? <p className="mq-question-card__plain" data-testid="question-plain"><b>In plain words:</b> {withCode(sayPlain)}</p> : null}
    <dl>
      {signature ? <div><dt>Write</dt><dd><code data-testid="question-signature" className={signature.includes("\n") ? "mq-question-card__block" : undefined}>{signature}</code></dd></div> : null}
      {detail
        ? <div><dt>How it works</dt><dd><ol className="mq-question-card__steps" data-testid="question-steps">{detail.steps.map((step, i) => <li key={i}>{withCode(step)}</li>)}</ol></dd></div>
        : <div><dt>Task</dt><dd data-testid="question-task">{problem.statement}</dd></div>}
      <div><dt>Input</dt><dd data-testid="question-inputs">{inputs.length === 1 ? withCode(inputs[0]) : <ul>{inputs.map(item => <li key={item}>{withCode(item)}</li>)}</ul>}</dd></div>
      <div><dt>Output</dt><dd data-testid="question-output">{withCode(detail?.output ?? problem.output)}</dd></div>
      {example ? <div><dt>Example</dt><dd><code data-testid="question-example">{example.text}</code>{detail ? <p className="mq-question-card__why" data-testid="question-why"><b>Why:</b> {withCode(detail.why)}</p> : null}</dd></div> : null}
    </dl>
  </section>;
}
