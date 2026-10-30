import { isInteractive, type Challenge } from "../../lib/game-types";
import { tutorialWorkflow } from "../../lib/tutorial-workflow-content";
import { PLAYGROUNDS } from "../playground";
import { LeetCodeStatement } from "./leetcode-statement";
import { QuestionCard } from "./question-card";
import { questionCardFor } from "./question-source";
import { HELP_FREE_LINE, HELP_UNCONFIRMED_LINE, practiceSeenHintLine, SOLUTION_SEEN_FREE_LINE, type HelpCost } from "./practice";

/* Journal pages are parchment: every text colour here is an ink token (see MEDIEVAL_TEXT_PAIRS). */
const PAGE_HEADING = "text-base font-bold text-[var(--mq-ink)]";
const INK = "text-[var(--mq-ink)]";
const INK_MUTED = "text-[var(--mq-inkMuted)]";
const CARD = "border-2 border-[var(--mq-parchmentEdge)] bg-[var(--mq-parchment2)] p-3";

export type QuestionPage = "problem" | "playground";

export function ProblemDetails({ challenge, attempts, helpUsed, docked = false, page = "problem", onPage }: { challenge: Challenge; attempts: number; helpUsed: number; /** Phone full-screen Notebook: one page at a time, chosen by the Problem / Playground buttons. */ docked?: boolean; page?: QuestionPage; onPage?: (page: QuestionPage) => void }) {
  // LeetCode's statement word for word: the same component and data as the combat log's copy.
  if (isInteractive(challenge)) {
    const statement = <div className="space-y-4">
      <div>
        <p className={`m-0 text-xs uppercase tracking-[0.2em] ${INK_MUTED}`}>Problem statement</p>
        <h3 className={`mt-1 text-xl font-bold ${INK}`}>{challenge.title}</h3>
        <div className="mt-2"><LeetCodeStatement text={challenge.leetcode} tone="ink" /></div>
      </div>
      <dl className="m-0 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        <InkStat label="Runtime" value="Python 3" />
        <InkStat label="Attempts" value={`${attempts}`} />
        <InkStat label="Help used" value={`${helpUsed} hints`} />
        <InkStat label="Goal" value={challenge.isBoss ? "final solve" : "learning quest"} />
      </dl>
    </div>;
    const Playground = PLAYGROUNDS[challenge.id];
    if (!Playground) return statement;
    // Open book (Eric's decision 5a): LeetCode's text on the left page, the playground on the right. A narrow journal
    // stacks them (container query in app/medieval.css); the phone Notebook shows one page at a time.
    const showProblem = !docked || page === "problem";
    const showPlayground = !docked || page === "playground";
    return <div className="mq-nb-spread" data-testid="notebook-spread" data-docked={docked || undefined}>
      {docked ? <div className="mq-nb-spread__tabs" role="group" aria-label="Question pages">
        {(["problem", "playground"] as const).map((p) => (
          <button key={p} type="button" className={`mq-btn mq-notch !min-h-[40px] text-sm ${page === p ? "mq-btn--primary" : "mq-btn--wood"}`} aria-pressed={page === p} onClick={() => onPage?.(p)}>
            <span aria-hidden="true">{p === "problem" ? "📜 " : "🧪 "}</span>{p === "problem" ? "Problem" : "Playground"}
          </button>
        ))}
      </div> : null}
      <div className="mq-nb-spread__book">
        <section className="mq-nb-spread__page mq-nb-spread__page--left" aria-label="Problem" data-testid="notebook-problem-page" hidden={!showProblem}>{statement}</section>
        <span className="mq-nb-spread__gutter" aria-hidden="true" />
        {/* Kept mounted while the phone shows the Problem page, so switching back keeps the playground's state. */}
        <section className="mq-nb-spread__page mq-nb-spread__page--right" aria-label="Playground" data-testid="notebook-playground" hidden={!showPlayground}><Playground /></section>
      </div>
    </div>;
  }
  const problem = challenge.problem;
  const teaching = tutorialWorkflow(challenge.id);
  const card = questionCardFor(challenge);
  if (!problem) {
    return <div><p className={`m-0 text-xs uppercase tracking-[0.2em] ${INK_MUTED}`}>Problem statement</p><p className={`mq-reading mt-2 ${INK}`}>{challenge.brief}</p></div>;
  }
  return <div className="space-y-4">
    <div>
      <p className={`m-0 text-xs uppercase tracking-[0.2em] ${INK_MUTED}`}>Problem statement</p>
      <h3 className={`mt-1 text-xl font-bold ${INK}`}>{challenge.title}</h3>
      {card ? <><QuestionCard {...card} tone="ink" /><p className={`m-0 mt-4 text-xs uppercase tracking-[0.2em] ${INK_MUTED}`}>Story & explanation</p><div className={`mq-reading ${INK}`} data-testid="problem-statement">{(teaching?.notebook ?? [problem.statement, problem.gamifiedStatement]).map((paragraph, i) => <p key={i} style={{ whiteSpace: "pre-line", overflowWrap: "anywhere" }}>{paragraph.replace(/\*\*/g, "").replace(/```(?:text|python)?\n?/g, "").replace(/`/g, "")}</p>)}</div></> : <><p className={`mq-reading mt-2 ${INK}`} style={{ whiteSpace: "pre-line" }} data-testid="problem-statement">{problem.statement}</p><p className="mq-reading mt-3 border-l-4 border-[var(--mq-inkRuby)] pl-3 text-[var(--mq-inkRuby)]" style={{ whiteSpace: "pre-line" }} data-testid="problem-story">{problem.gamifiedStatement}</p></>}
    </div>
    <dl className="m-0 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
      <InkStat label="Runtime" value="Python 3" />
      <InkStat label="Attempts" value={`${attempts}`} />
      <InkStat label="Help used" value={`${helpUsed} hints`} />
      <InkStat label="Goal" value={challenge.isBoss ? "final solve" : "learning quest"} />
    </dl>
    <div className="grid gap-3 lg:grid-cols-2">
      <div className={CARD}><h4 className={PAGE_HEADING}>Inputs</h4><ul className={`mq-reading mt-1 list-disc space-y-1 pl-5 ${INK}`}>{problem.inputs.map((item) => <li key={item}>{item}</li>)}</ul></div>
      <div className={CARD}><h4 className={PAGE_HEADING}>Output</h4><p className={`mq-reading mt-1 ${INK}`}>{problem.output}</p></div>
    </div>
    <div className={CARD}><h4 className={PAGE_HEADING}>Guarantees</h4><ul className={`mq-reading mt-1 list-disc space-y-1 pl-5 ${INK}`}>{problem.guarantees.map((item) => <li key={item}>{item}</li>)}</ul></div>
    <div className="grid gap-3 lg:grid-cols-2">{problem.examples.map((example, index) => <div key={`${example.input}-${index}`} className={CARD}><h4 className={PAGE_HEADING}>Example {index + 1}</h4><pre className="mq-ink-code mt-2 whitespace-pre-wrap">Input: {example.input}{"\n"}Output: {example.output}</pre><p className={`mq-reading mt-2 ${INK}`}>{example.explanation}</p></div>)}</div>
  </div>;
}

function InkStat({ label, value }: { label: string; value: string }) {
  return <div className={CARD}><dt className={`text-xs ${INK_MUTED}`}>{label}</dt><dd className={`m-0 truncate font-bold ${INK}`}>{value}</dd></div>;
}

export const SIGN_IN_FOR_HELP = "Sign in to open hints and solutions.";
export function percent(share: number) { return `${Math.round(share * 100)}%`; }

export function HintsPanel({ opened, total, signedIn, xpShare, onReveal, cost = "normal", practiceSeen = 0, recordedCount = 0 }: { opened: string[]; total: number; signedIn: boolean; xpShare: number; onReveal: () => void; /** Help opened in practice is free (the server decides). */ cost?: HelpCost; /** Server-stored counts: hints seen free in practice, and recorded hints. */ practiceSeen?: number; recordedCount?: number }) {
  const remaining = total - opened.length;
  const seenLine = cost === "free" ? null : practiceSeenHintLine(recordedCount, practiceSeen, total);
  return <div className={INK}>
    <h3 className={PAGE_HEADING}>Hints</h3>
    <p className="mq-reading mt-2" data-testid="hint-cost">Opened {opened.length} of {total}. {cost === "free" ? HELP_FREE_LINE : xpShare < 1 ? `A clear after opening any hint earns ${percent(xpShare)} of the quest XP.${cost === "unconfirmed" ? ` ${HELP_UNCONFIRMED_LINE}` : ""}` : "Hints do not reduce the quest XP."}</p>
    {seenLine ? <p className="mq-reading mt-2" data-testid="hint-seen-free">{seenLine}</p> : null}
    {opened.length ? <ol className="mq-reading mt-3 list-decimal space-y-2 pl-5">{opened.map((text, index) => <li key={index}>{text}</li>)}</ol> : null}
    {total === 0 ? <p className="mt-3">No hints for this quest yet.</p> : !signedIn ? <p className={`mt-3 ${INK_MUTED}`}>{SIGN_IN_FOR_HELP}</p> : remaining > 0 ? <button type="button" className="mq-btn mq-btn--wood mq-notch mt-4 text-sm" onClick={onReveal}>{opened.length ? "Reveal another hint" : "Reveal a hint"}</button> : <p className={`mt-3 ${INK_MUTED}`}>All hints are open.</p>}
  </div>;
}

export function SolutionGate({ solution, signedIn, xpShare, confirming, onAskConfirm, onCancel, onReveal, cost = "normal", seenInPractice = false }: { solution: string | undefined; signedIn: boolean; xpShare: number; confirming: boolean; onAskConfirm: () => void; onCancel: () => void; onReveal: () => void; /** Help opened in practice is free (the server decides). */ cost?: HelpCost; /** The server stored this solution as seen in practice (and not opened while unlocked). */ seenInPractice?: boolean }) {
  const free = cost === "free" || seenInPractice;
  if (solution !== undefined) return <div className={INK}><h3 className={PAGE_HEADING}>{free ? "Solution revealed: free in practice" : "Solution revealed — solution-assisted"}</h3>{free ? <p className="mq-reading mt-2" data-testid="solution-cost">{cost === "free" ? HELP_FREE_LINE : SOLUTION_SEEN_FREE_LINE}</p> : null}<pre className="mq-ink-code mt-3 max-h-[28rem] overflow-auto whitespace-pre-wrap" tabIndex={0} aria-label="Reference solution">{solution}</pre></div>;
  if (!signedIn) return <div className={INK}><h3 className={PAGE_HEADING}>Solution is hidden</h3><p className="mq-reading mt-2">{SIGN_IN_FOR_HELP}</p></div>;
  if (confirming) return <div className={INK}><h3 className={PAGE_HEADING}>Reveal solution?</h3><p className="mq-reading mt-2" data-testid="solution-cost">{cost === "free" ? `This will show the reference solution. ${HELP_FREE_LINE}` : <>This will show the reference solution and mark future clears as solution-assisted, which earns {percent(xpShare)} of the quest XP.{cost === "unconfirmed" ? ` ${HELP_UNCONFIRMED_LINE}` : ""}</>} Use it only if you want to study the answer.</p><div className="mt-4 flex flex-wrap gap-2"><button type="button" className="mq-btn mq-btn--wood mq-notch text-sm" onClick={onCancel}>Cancel</button><button type="button" className="mq-btn mq-btn--primary mq-notch text-sm" onClick={onReveal}>Reveal solution</button></div></div>;
  return <div className={INK}><h3 className={PAGE_HEADING}>Solution is hidden</h3><p className="mq-reading mt-2">Opening this tab does not reveal the answer. Confirm first if you want to view it.</p><button type="button" className="mq-btn mq-btn--wood mq-notch mt-4 text-sm" onClick={onAskConfirm}>I want to view the solution</button></div>;
}
