"use client";

import type { ReactNode } from "react";

type RewardGrant = { xp: number; shards: number; gold?: number };

export function CompletionMoment({ showFireworks, reward, isBoss, assisted, nextTitle, onNext, party, storyCaption, nextLabel, onClose, children }: { showFireworks: boolean; reward: RewardGrant | null; isBoss: boolean; assisted: "solution" | "hint" | null; nextTitle: string | null; onNext: () => void; /** Shows a ✕ that hides the panel (the combat log under it stays usable). */ onClose?: () => void; /** A party questline: "What next?" replaces the solo next-quest button. */ party?: ReactNode; storyCaption?: string; /** Hashbury handoff: the button's own wording ("Continue: …" / "Back to the map"). */ nextLabel?: string; /** Hashbury payoff (art, tick/stamp/plate/key, handoff line), under the story caption. */ children?: ReactNode }) {
  const clearLabel = assisted === "solution" ? "Solution-assisted clear." : assisted === "hint" ? "Hint-assisted clear." : isBoss ? "The gate is open!" : "Clean clear.";
  return <div className="completion-moment relative mb-3 overflow-hidden rounded-2xl border border-emerald-300/40 bg-emerald-300/10 p-4 text-sm text-emerald-50" role="status" aria-live="polite" data-testid="completion-moment">
    {showFireworks ? <div className="pointer-events-none absolute inset-0" aria-hidden="true">
      <span className="firework firework-a">✦</span><span className="firework firework-b">✧</span><span className="firework firework-c">✦</span><span className="firework firework-d">✧</span>
    </div> : null}
    {onClose ? <button type="button" className="absolute right-2 top-2 z-10 grid h-8 w-8 place-items-center rounded-lg text-base font-bold text-emerald-100 hover:bg-emerald-300/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-200" aria-label="Close" data-testid="completion-close" onClick={onClose}>✕</button> : null}
    <div className={`relative flex flex-wrap items-center justify-between gap-3${onClose ? " pr-8" : ""}`}>
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-full border border-emerald-200 bg-emerald-300 text-2xl font-black text-stone-950 shadow-lg shadow-emerald-300/20" aria-label="Passed">✓</span>
        <div>
          <p className="text-xs uppercase tracking-[0.25em] text-emerald-200">{isBoss ? "Boss cleared" : "Quest passed"}</p>
          <b>{clearLabel}</b>
          <p className="mt-1 text-xs text-emerald-100">{reward ? `+${reward.xp} XP${reward.gold ? ` · +${reward.gold} Gold` : ""}${reward.shards ? ` · +${reward.shards} Shard` : ""}` : "Progress saved."}{party ? "" : nextTitle ? ` Next up: ${nextTitle}` : " Path complete."}</p>
        </div>
      </div>
      {party ? null : <button className="rounded-xl bg-emerald-300 px-4 py-2 text-sm font-bold text-stone-950 hover:bg-emerald-200" data-testid="completion-next" onClick={onNext}>{nextLabel ?? (nextTitle ? "Move to next quest" : "Return to campaign")}</button>}
    </div>
    {storyCaption ? <p className="relative mt-3" data-testid="forest-clear-transition">{storyCaption}</p> : null}
    {children ? <div className="relative mt-3">{children}</div> : null}
    {party ? <div className="relative mt-3">{party}</div> : null}
  </div>;
}
