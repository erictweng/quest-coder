import { describeAttempt } from "../../lib/attempts";
import { formatCaseArguments, formatTime, formatValue } from "../../lib/format";
import type { Attempt, RunResult } from "../../lib/game-types";

export function CasesPanel({ result }: { result: RunResult | null }) {
  const cases = result?.cases ?? [];
  const passedCount = cases.filter((testCase) => testCase.passed).length;
  return <div className="rounded-2xl border border-white/10 bg-black/30 p-3" data-testid="cases-panel">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold">Cases</h3>{result ? <span className={`text-xs ${result.passed ? "text-emerald-300" : "text-rose-300"}`}>{passedCount}/{cases.length} passed · {result.execution.mode ?? "run"} suite</span> : null}</div>
    <div className="mt-2 space-y-2 text-sm">
      {!result ? <p className="text-slate-500">Waiting for runner…</p> : cases.length === 0 ? <p className="text-slate-500">The runner returned no cases for this suite.</p> : cases.map((testCase) => (
        <div key={testCase.caseId} className="rounded-xl bg-white/5 px-3 py-2" data-testid="case-row">
          <div className="flex items-center justify-between gap-3"><span>{testCase.caseId === result.execution.replayCaseId ? "▶ " : ""}{testCase.caseId}</span><span className={testCase.passed ? "text-emerald-300" : "text-rose-300"}>{testCase.status}</span></div>
          {result.execution.mode === "submit" && testCase.caseId.startsWith("hidden-") ? <p className="mt-1 text-xs text-slate-400">Hidden case · inputs and expected value stay server-side</p> : <p className="mt-1 font-mono text-xs text-slate-400">{formatCaseArguments(testCase)} → expected {formatValue(testCase.expected)}{testCase.passed ? "" : ` · got ${formatValue(testCase.actual)}`}</p>}
          {testCase.error ? <p className="mt-1 text-xs text-rose-200">{testCase.error.message}{testCase.error.line ? ` (line ${testCase.error.line})` : ""}</p> : null}
        </div>
      ))}
    </div>
  </div>;
}
export function AttemptHistory({ attempts }: { attempts: Attempt[] }) { return <div className="rounded-2xl border border-white/10 bg-black/30 p-3" data-testid="attempt-history"><h3 className="font-bold">Attempt history</h3><div className="mt-2 max-h-52 space-y-2 overflow-auto text-xs">{attempts.length ? attempts.map((attempt) => <div key={attempt.id} className="rounded-xl bg-white/5 p-2" data-testid="attempt-row"><b>{describeAttempt(attempt)}</b> · {formatTime(attempt.at)}<br />replay: {attempt.replayCaseId ?? "none"} · timeline: {attempt.timelinePointer}<br />{attempt.solutionAssisted ? "solution-assisted" : "unassisted"} · hints {attempt.hintCount}{attempt.message ? <><br /><span className="text-rose-200">{attempt.message}</span></> : null}</div>) : <p className="text-slate-500">No attempts yet. Run basic or Submit all to log one.</p>}</div></div>; }
