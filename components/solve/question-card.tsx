import type { Challenge } from "../../lib/game-types";

/**
 * The quest's question, straight to the point. ONE component renders it in both the
 * combat log (stone, while coding) and the Quest Notebook (parchment), so the two
 * can never drift: Task / Input / Output / Example all come from the pack's `problem`.
 * `plain` is the one-sentence everyday goal; `flavour` is at most one story line.
 */
export function QuestionCard({ challenge, plain, flavour, tone }: { challenge: Challenge; plain?: string; flavour?: string; tone: "stone" | "ink" }) {
  const problem = challenge.problem;
  if (!problem) return null;
  const example = problem.examples[0];
  const signature = (challenge.signature ?? "").replace(/^def\s+/, "");
  return <section className={`mq-question-card mq-question-card--${tone}`} data-testid={tone === "stone" ? "question-card" : "notebook-question-card"} aria-label="The question">
    {flavour ? <p className="mq-question-card__flavour" data-testid="question-flavour">{flavour}</p> : null}
    {plain ? <p className="mq-question-card__plain" data-testid="question-plain"><b>In plain words:</b> {plain}</p> : null}
    <dl>
      {signature ? <div><dt>Write</dt><dd><code data-testid="question-signature">{signature}</code></dd></div> : null}
      <div><dt>Task</dt><dd data-testid="question-task">{problem.statement}</dd></div>
      <div><dt>Input</dt><dd data-testid="question-inputs">{problem.inputs.length === 1 ? problem.inputs[0] : <ul>{problem.inputs.map(item => <li key={item}>{item}</li>)}</ul>}</dd></div>
      <div><dt>Output</dt><dd data-testid="question-output">{problem.output}</dd></div>
      {example ? <div><dt>Example</dt><dd><code data-testid="question-example">{example.input} → {example.output}</code></dd></div> : null}
    </dl>
  </section>;
}
