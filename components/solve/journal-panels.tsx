import type { Challenge } from "../../lib/game-types";
import { Metric } from "../ui-bits";

export function ProblemDetails({ challenge, attempts, helpUsed }: { challenge: Challenge; attempts: number; helpUsed: number }) {
  const problem = challenge.problem;
  if (!problem) {
    return <div className="terminal-card rounded-2xl p-4"><p className="text-xs uppercase tracking-[0.25em] text-cyan-200">Problem statement</p><p className="mt-3 text-base leading-7 text-slate-100">{challenge.brief}</p></div>;
  }
  return <div className="space-y-4">
    <div className="terminal-card rounded-2xl p-4">
      <p className="text-xs uppercase tracking-[0.25em] text-cyan-200">Problem statement</p>
      <h3 className="mt-2 text-xl font-black">{challenge.title}</h3>
      <p className="mt-3 text-base leading-7 text-slate-100">{problem.statement}</p>
      <p className="mt-3 rounded-xl border border-purple-300/20 bg-purple-300/10 p-3 text-sm leading-6 text-purple-50">{problem.gamifiedStatement}</p>
    </div>
    <div className="grid gap-3 sm:grid-cols-2">
      <Metric label="Runtime" value="Python 3 · CPython" />
      <Metric label="Attempts" value={`${attempts}`} />
      <Metric label="Help used" value={`${helpUsed} hints`} />
      <Metric label="Goal" value={challenge.isBoss ? "final solve" : "learning quest"} />
    </div>
    <div className="grid gap-3 lg:grid-cols-2">
      <div className="rounded-2xl border border-white/10 bg-white/5 p-4"><h4 className="font-bold text-cyan-100">Inputs</h4><ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-300">{problem.inputs.map((item) => <li key={item}>{item}</li>)}</ul></div>
      <div className="rounded-2xl border border-white/10 bg-white/5 p-4"><h4 className="font-bold text-cyan-100">Output</h4><p className="mt-2 text-sm text-slate-300">{problem.output}</p></div>
    </div>
    <div className="rounded-2xl border border-white/10 bg-white/5 p-4"><h4 className="font-bold text-cyan-100">Guarantees</h4><ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-300">{problem.guarantees.map((item) => <li key={item}>{item}</li>)}</ul></div>
    <div className="grid gap-3 lg:grid-cols-2">{problem.examples.map((example, index) => <div key={`${example.input}-${index}`} className="rounded-2xl border border-yellow-300/20 bg-yellow-300/5 p-4"><h4 className="font-bold text-yellow-100">Example {index + 1}</h4><pre className="mt-2 whitespace-pre-wrap rounded-xl bg-slate-950 p-3 text-xs text-slate-100">Input: {example.input}{"\n"}Output: {example.output}</pre><p className="mt-2 text-sm text-slate-300">{example.explanation}</p></div>)}</div>
  </div>;
}
export const SIGN_IN_FOR_HELP = "Sign in to open hints and solutions.";
export function percent(share: number) { return `${Math.round(share * 100)}%`; }
export function HintsPanel({ opened, total, signedIn, xpShare, onReveal }: { opened: string[]; total: number; signedIn: boolean; xpShare: number; onReveal: () => void }) {
  const remaining = total - opened.length;
  return <div className="rounded-2xl border border-amber-300/20 bg-amber-300/5 p-4 text-sm text-amber-50">
    <h3 className="font-bold">Hints</h3>
    <p className="mt-2">Opened {opened.length} of {total}. {xpShare < 1 ? `A clear after opening any hint earns ${percent(xpShare)} of the quest XP.` : "Hints do not reduce the quest XP."}</p>
    {opened.length ? <ol className="mt-3 list-decimal space-y-2 pl-5 leading-6">{opened.map((text, index) => <li key={index}>{text}</li>)}</ol> : null}
    {total === 0 ? <p className="mt-3">No hints for this quest yet.</p> : !signedIn ? <p className="mt-3 text-amber-200">{SIGN_IN_FOR_HELP}</p> : remaining > 0 ? <button className="control mt-4" onClick={onReveal}>{opened.length ? "Reveal another hint" : "Reveal a hint"}</button> : <p className="mt-3 text-amber-200">All hints are open.</p>}
  </div>;
}
export function SolutionGate({ solution, signedIn, xpShare, confirming, onAskConfirm, onCancel, onReveal }: { solution: string | undefined; signedIn: boolean; xpShare: number; confirming: boolean; onAskConfirm: () => void; onCancel: () => void; onReveal: () => void }) {
  if (solution !== undefined) return <div className="rounded-2xl border border-amber-300/20 bg-amber-300/5 p-4"><h3 className="font-bold text-amber-100">Solution revealed — solution-assisted</h3><pre className="mt-3 max-h-[28rem] overflow-auto whitespace-pre-wrap rounded-xl bg-slate-950 p-3 font-mono text-xs text-amber-50">{solution}</pre></div>;
  if (!signedIn) return <div className="rounded-2xl border border-white/10 bg-white/5 p-4 text-sm text-slate-300"><h3 className="font-bold text-amber-100">Solution is hidden</h3><p className="mt-2">{SIGN_IN_FOR_HELP}</p></div>;
  if (confirming) return <div className="rounded-2xl border border-amber-300/30 bg-amber-300/10 p-4 text-sm text-amber-50"><h3 className="font-bold">Reveal solution?</h3><p className="mt-2 leading-6">This will show the reference solution and mark future clears as solution-assisted, which earns {percent(xpShare)} of the quest XP. Use it only if you want to study the answer.</p><div className="mt-4 flex flex-wrap gap-2"><button className="control" onClick={onCancel}>Cancel</button><button className="rounded-xl bg-amber-300 px-4 py-2 font-bold text-slate-950" onClick={onReveal}>Reveal solution</button></div></div>;
  return <div className="rounded-2xl border border-white/10 bg-white/5 p-4 text-sm text-slate-300"><h3 className="font-bold text-amber-100">Solution is hidden</h3><p className="mt-2">Opening this tab does not reveal the answer. Confirm first if you want to view it.</p><button className="control mt-4" onClick={onAskConfirm}>I want to view the solution</button></div>;
}
