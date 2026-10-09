import { describeAttempt } from "../../lib/attempts";
import { formatCaseArguments, formatTime, formatValue } from "../../lib/format";
import type { Attempt, RunResult } from "../../lib/game-types";
import { PixelSprite } from "../medieval/sprites";

const STATUS_WORD: Record<string, string> = {
  passed: "passed",
  wrong_answer: "wrong answer",
  compile_error: "compile error",
  runtime_error: "runtime error",
  over_budget: "over budget",
  loop_guard: "loop guard",
  off_end_read: "off-end read",
  repeated_work: "too much repeated work",
  internal_error: "runner error"
};

/** One line per test case, each with a ✔/✖ sprite and a word, so the outcome never depends on colour. */
export function CasesPanel({ result }: { result: RunResult | null }) {
  const cases = result?.cases ?? [];
  const passedCount = cases.filter((testCase) => testCase.passed).length;
  return <div className="mq-log" data-testid="cases-panel">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-base font-bold">Cases</h3>{result ? <span className={`text-sm ${result.passed ? "text-[var(--mq-emerald)]" : "text-[var(--mq-ruby)]"}`}>{passedCount}/{cases.length} passed · {result.execution.mode ?? "run"} suite</span> : null}</div>
    {!result ? <p className="m-0 mt-2 text-sm text-[var(--mq-textMuted)]">Waiting for runner…</p> : cases.length === 0 ? <p className="m-0 mt-2 text-sm text-[var(--mq-textMuted)]">The runner returned no cases for this suite.</p> : (
      <ol className="m-0 mt-2 list-none p-0">
        {cases.map((testCase) => (
          <li key={testCase.caseId} className="mq-log__row" data-testid="case-row">
            <div className="flex items-center justify-between gap-3">
              <span className="flex min-w-0 items-center gap-2"><PixelSprite name={testCase.passed ? "check" : "cross"} scale={2} /><span className="truncate">{testCase.caseId === result.execution.replayCaseId ? "▶ " : ""}{testCase.caseId}</span></span>
              <span className={testCase.passed ? "text-[var(--mq-emerald)]" : "text-[var(--mq-ruby)]"}>{testCase.status}</span>
            </div>
            {result.execution.mode === "submit" && testCase.caseId.startsWith("hidden-") ? <p className="m-0 mt-1 text-xs text-[var(--mq-textMuted)]">Hidden case · inputs and expected value stay server-side</p> : <p className="m-0 mt-1 break-words font-mono text-xs text-[var(--mq-textMuted)]">{formatCaseArguments(testCase)} → expected {formatValue(testCase.expected)}{testCase.passed ? "" : ` · got ${formatValue(testCase.actual)}`}</p>}
            {testCase.error ? <p className="m-0 mt-1 text-xs text-[var(--mq-ruby)]">{STATUS_WORD[testCase.error.kind] ?? testCase.error.kind}: {testCase.phase ? `in ${testCase.phase}: ` : ""}{testCase.error.message}{testCase.error.line ? ` (line ${testCase.error.line})` : ""}</p> : null}
            {!testCase.passed && testCase.mismatch ? <p className="m-0 mt-1 text-xs text-[var(--mq-ruby)]" data-testid="case-mismatch">{testCase.mismatch}</p> : null}
          </li>
        ))}
      </ol>
    )}
  </div>;
}

export function AttemptHistory({ attempts }: { attempts: Attempt[] }) {
  return <div className="mq-log" data-testid="attempt-history">
    <h3 className="text-base font-bold">Attempt history</h3>
    <div className="mt-2 max-h-52 space-y-2 overflow-auto text-xs" tabIndex={0} aria-label="Attempt history list">
      {attempts.length ? attempts.map((attempt) => <div key={attempt.id} className="mq-log__row" data-testid="attempt-row"><b>{describeAttempt(attempt)}</b> · {formatTime(attempt.at)}<br />replay: {attempt.replayCaseId ?? "none"} · timeline: {attempt.timelinePointer}<br />{attempt.solutionAssisted ? "solution-assisted" : "unassisted"} · hints {attempt.hintCount}{attempt.message ? <><br /><span className="text-[var(--mq-ruby)]">{attempt.message}</span></> : null}</div>) : <p className="m-0 text-[var(--mq-textMuted)]">No attempts yet. Run basic or Submit all to log one.</p>}
    </div>
  </div>;
}
