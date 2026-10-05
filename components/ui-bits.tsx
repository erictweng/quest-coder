import type { RewardWallet } from "../lib/game-types";

export type StatBarData = { label: string; percent: number; detail: string };
export function StatusPill({ label, tone }: { label: string; tone: "cyan" | "gold" | "green" | "purple" | "pink" | "muted" }) {
  const tones = {
    cyan: "border-gold-300/40 bg-gold-300/10 text-gold-100",
    gold: "border-brass-300/40 bg-brass-300/10 text-brass-100",
    green: "border-emerald-300/40 bg-emerald-300/10 text-emerald-100",
    purple: "border-amethyst-300/40 bg-amethyst-300/10 text-amethyst-100",
    pink: "border-ruby-300/40 bg-ruby-300/10 text-ruby-100",
    muted: "border-stone-500/40 bg-stone-500/10 text-stone-300"
  };
  return <span className={`status-label rounded-xl border px-2 py-1 ${tones[tone]}`}>{label}</span>;
}
export function RewardPanel({ rewards, onSpend }: { rewards: RewardWallet; onSpend: () => void }) {
  return <aside className="rounded-3xl border border-brass-300/20 bg-brass-950/20 p-4"><h2 className="text-xl font-bold">Rewards</h2><p className="text-sm text-stone-400">XP tracks effort. Shards come from boss clears only.</p><div className="mt-3 grid grid-cols-2 gap-2"><Metric label="XP" value={`${rewards.xp}`} /><Metric label="Shards" value={`${rewards.shards}`} /></div><button className="control mt-3" onClick={onSpend}>Spend 1 Shard: unlock cosmetic shop preview</button><p className="mt-2 text-xs text-brass-100">{rewards.shopPreviewUnlocked ? "Shop preview unlocked." : "Shop preview locked."}</p><div className="mt-3 max-h-36 space-y-2 overflow-auto text-xs">{rewards.grants.length ? rewards.grants.map((grant) => <div key={grant.id} className="rounded-xl bg-white/5 p-2">+{grant.xp} XP · +{grant.shards} Shards · {grant.reason}</div>) : <p className="text-stone-400">Reward grant events appear after first-time quest or boss clears.</p>}</div></aside>;
}
export function StatBar({ stat }: { stat: StatBarData }) {
  return <div className="mt-4 rounded-2xl border border-gold-300/20 bg-gold-500/10 p-3"><div className="mb-2 flex items-center justify-between text-sm"><b>Stat bar</b><span>{stat.label}</span></div><div className="h-3 overflow-hidden rounded-full bg-stone-800"><div className="h-full rounded-full bg-gold-300" style={{ width: `${stat.percent}%` }} /></div><p className="mt-2 text-xs text-gold-100">{stat.detail}</p></div>;
}
export function Metric({ label, value }: { label: string; value: string }) { return <div className="rounded-2xl border border-white/10 bg-white/5 p-3"><p className="text-[0.65rem] uppercase tracking-[0.2em] text-stone-500">{label}</p><p className="mt-1 truncate font-bold text-gold-100">{value}</p></div>; }
