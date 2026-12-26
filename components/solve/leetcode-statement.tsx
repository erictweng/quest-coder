import { Fragment, type ReactNode } from "react";
import { leetcodeUrl, parseInline, type Inline, type LeetCodeText } from "../../lib/leetcode-text";

function render(parts: Inline[]): ReactNode[] {
  return parts.map((part, i) => {
    switch (part.kind) {
      case "text": return <Fragment key={i}>{part.text}</Fragment>;
      case "sup": return <sup key={i}>{part.text}</sup>;
      case "code": return <code key={i}>{render(part.parts)}</code>;
      case "strong": return <strong key={i}>{render(part.parts)}</strong>;
      case "em": return <em key={i}>{render(part.parts)}</em>;
    }
  });
}

export const inline = (text: string) => render(parseInline(text));

/**
 * LeetCode's problem, word for word (`presentation: "interactive"`): statement, examples, constraints and follow-up.
 * ONE component renders it in the combat log (stone, before the first Run and above stale results) and in the Quest
 * Notebook's Question tab (parchment), from the challenge's `leetcode` data, so the two never drift.
 */
export function LeetCodeStatement({ text, tone, testId }: { text: LeetCodeText; tone: "stone" | "ink"; testId?: string }) {
  return <section className={`mq-question-card mq-question-card--${tone} mq-lc`} data-testid={testId ?? (tone === "stone" ? "lc-statement" : "notebook-lc-statement")} aria-label={`LeetCode ${text.number}: ${text.title}`}>
    <p className="mq-lc__head">
      <b className="mq-lc__title" data-testid="lc-title">{text.number}. {text.title}</b>
      <span className={`mq-lc__diff mq-lc__diff--${text.difficulty.toLowerCase()}`} data-testid="lc-difficulty">{text.difficulty}</span>
    </p>
    <div className="mq-lc__statement" data-testid="lc-paragraphs">
      {text.statement.map((paragraph, i) => <p key={i}>{inline(paragraph)}</p>)}
    </div>
    {text.examples.map((example, i) => (
      <div key={i} className="mq-lc__example" data-testid="lc-example">
        <p className="mq-lc__label">Example {i + 1}:</p>
        <pre className="mq-ink-code mq-lc__pre" tabIndex={0} aria-label={`Example ${i + 1}`}><b>Input:</b> {example.input}{"\n"}<b>Output:</b> {example.output}{example.explanation ? <>{"\n"}<b>Explanation:</b> {example.explanation}</> : null}</pre>
      </div>
    ))}
    <p className="mq-lc__label">Constraints:</p>
    <ul className="mq-lc__constraints" data-testid="lc-constraints">
      {text.constraints.map((line, i) => <li key={i}>{inline(line)}</li>)}
    </ul>
    {text.followUp ? <p className="mq-lc__follow" data-testid="lc-follow-up"><strong>Follow-up:</strong> {inline(text.followUp)}</p> : null}
    <p className="mq-lc__source" data-testid="lc-source">
      {text.credit
        ? <>Problem text by {text.credit.author} (<a href={text.credit.url} target="_blank" rel="noopener noreferrer">{text.credit.project}<span className="sr-only"> (new tab)</span></a>, {text.credit.license}), based on LeetCode {text.number}. </>
        : <>Problem text is LeetCode&apos;s, word for word. </>}
      <a href={leetcodeUrl(text.slug)} target="_blank" rel="noopener noreferrer">Open on LeetCode<span className="sr-only"> (new tab)</span></a>
    </p>
  </section>;
}
