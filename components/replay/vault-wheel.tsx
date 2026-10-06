"use client";

import { useMemo } from "react";
import { describeWheel, seamAfter, stillPossible, wheelArc, wheelPoint, WHEEL_MAX_CHESTS, type WheelState } from "../../lib/vault-wheel";

const LANTERNS = [
  { key: "lo", color: "var(--mq-sapphire)" },
  { key: "mid", color: "var(--mq-gold)" },
  { key: "hi", color: "var(--mq-amethyst)" }
] as const;

/**
 * The Spun Vault seen from above (Region 2's replay scene). Before a run it shows the example vault with every lid
 * closed; during a replay, lanterns mark lo / mid / hi, opened chests show their numbers, chests outside lo..hi are
 * chalked, a gold arc covers what's still possible and the seam is drawn faintly (you can see it, the code can't).
 */
export function VaultWheel({ values, target, state, limit, caption }: {
  values: number[];
  target?: unknown;
  /** null = preview: nothing opened yet. */
  state: WheelState | null;
  /** Lockpicks for this vault (per-case budget). */
  limit?: number;
  caption?: string;
}) {
  const n = values.length;
  const small = n <= WHEEL_MAX_CHESTS;
  const opened = useMemo(() => new Set(state?.opened ?? []), [state]);
  const seam = seamAfter(values);
  const ranged = state && state.lo !== null && state.hi !== null;
  const out = (i: number) => Boolean(ranged && (i < (state!.lo as number) || i > (state!.hi as number)));
  const used = state?.opened.length ?? 0;
  const label = describeWheel(n, target, state, limit);
  const inner = small ? 82 : 106;

  // One lantern sign per chest; lo, mid and hi on the same chest share it ("lo mid hi").
  const lanterns: Array<{ index: number; keys: Array<(typeof LANTERNS)[number]> }> = [];
  for (const lantern of LANTERNS) {
    const index = state?.[lantern.key];
    if (index === null || index === undefined) continue;
    const sign = lanterns.find((l) => l.index === index);
    if (sign) sign.keys.push(lantern);
    else lanterns.push({ index, keys: [lantern] });
  }

  return (
    <figure className="mq-wheel" data-testid="vault-wheel" data-mode={state ? "replay" : "preview"}>
      <svg viewBox="-200 -200 400 400" role="img" aria-label={label}>
        <circle r="150" fill="var(--mq-oakEdge)" />
        <circle r="146" fill="var(--mq-oak)" />
        <circle r="140" fill="var(--mq-oakLight)" />
        <circle r={inner} fill="var(--mq-oak)" />
        <circle r={inner - 6} fill="var(--mq-stone)" />
        {ranged && (state!.hi as number) >= (state!.lo as number) ? (
          <path data-testid="wheel-range" d={wheelArc(state!.lo as number, state!.hi as number, n, small ? 143 : 126)} stroke="var(--mq-gold)" strokeOpacity="0.55" strokeWidth={small ? 8 : 22} fill="none" />
        ) : null}
        {seam >= 0 ? (() => {
          const [x0, y0] = wheelPoint(seam + 0.5, n, inner);
          const [x1, y1] = wheelPoint(seam + 0.5, n, 146);
          return <line x1={x0} y1={y0} x2={x1} y2={y1} stroke="var(--mq-gold)" strokeWidth="3" strokeDasharray="4 3" opacity="0.7" />;
        })() : null}
        {small ? values.map((value, i) => {
          const [x, y] = wheelPoint(i, n, 110);
          const [ix, iy] = wheelPoint(i, n, 68);
          const isOpen = opened.has(i);
          const chalked = out(i);
          return (
            <g key={i}>
              <g transform={`translate(${x} ${y})`} opacity={chalked ? 0.45 : 1} data-chest={i} data-open={isOpen || undefined} data-chalked={chalked || undefined}>
                {state?.found === i ? <rect x="-20" y="-17" width="40" height="33" fill="none" stroke="#FFE7A3" strokeWidth="3" /> : null}
                {state?.reading === i ? <rect x="-19" y="-16" width="38" height="31" fill="none" stroke="var(--mq-gold)" strokeWidth="2" /> : null}
                <rect x="-16" y="-13" width="32" height="25" fill="#7A4E2C" stroke="var(--mq-oakEdge)" strokeWidth="2" />
                <rect x="-16" y="-13" width="32" height="8" fill={isOpen ? "#120F0A" : "var(--mq-oakLight)"} />
                {chalked ? <path d="M-13 -11 L13 11 M13 -11 L-13 11" stroke="#EDEAE2" strokeWidth="2" opacity="0.8" /> : null}
                {isOpen ? (
                  <>
                    <rect x="-14" y="-3" width="28" height="13" fill="var(--mq-parchment)" />
                    <text y="8" textAnchor="middle" className="mq-wheel__num" fill="var(--mq-ink)">{value}</text>
                  </>
                ) : <rect x="-2" y="-6" width="4" height="6" fill="var(--mq-gold)" />}
              </g>
              <text x={ix} y={iy + 4} textAnchor="middle" className="mq-wheel__idx" fill="var(--mq-textMuted)">{i}</text>
            </g>
          );
        }) : (
          <>
            {[...opened].map((i) => {
              const [x0, y0] = wheelPoint(i, n, 112);
              const [x1, y1] = wheelPoint(i, n, 140);
              const found = state?.found === i;
              return <line key={i} x1={x0} y1={y0} x2={x1} y2={y1} stroke={found ? "#FFE7A3" : "var(--mq-parchment)"} strokeWidth={found ? 5 : 3} />;
            })}
            <text y="-6" textAnchor="middle" className="mq-wheel__big" fill="var(--mq-text)">{n.toLocaleString("en-US")} chests</text>
            <text y="16" textAnchor="middle" className="mq-wheel__idx" fill="var(--mq-textMuted)">{state ? `${stillPossible(state, n).toLocaleString("en-US")} still possible` : "all closed"}</text>
          </>
        )}
        {lanterns.map(({ index, keys }) => {
          const [x0, y0] = wheelPoint(index, n, 150);
          const [x1, y1] = wheelPoint(index, n, small ? 128 : 140);
          // Signs sit outside the rim; lo, mid and hi on one chest stack into a column.
          const [ax, ay] = wheelPoint(index, n, 170);
          const height = keys.length * 16;
          const width = Math.max(...keys.map((k) => k.key.length * 7 + 12));
          const cx = Math.max(-196 + width / 2, Math.min(196 - width / 2, ax));
          const top = Math.max(-196, Math.min(196 - height, ay - height / 2));
          return (
            <g key={index} data-lantern={keys.map((k) => k.key).join(" ")}>
              <line x1={x0} y1={y0} x2={x1} y2={y1} stroke={keys[0].color} strokeWidth="3" />
              {keys.map((k, row) => (
                <g key={k.key} transform={`translate(${cx} ${top + row * 16})`}>
                  <rect x={-width / 2} y="0" width={width} height="15" fill="var(--mq-stoneEdge)" stroke={k.color} strokeWidth="2" />
                  <text y="11" textAnchor="middle" className="mq-wheel__lantern" fill={k.color}>{k.key}</text>
                </g>
              ))}
            </g>
          );
        })}
        <rect x="-20" y="141" width="40" height="11" fill="var(--mq-gold)" stroke="var(--mq-stoneEdge)" strokeWidth="1.5" />
        <text y="150" textAnchor="middle" className="mq-wheel__gate" fill="var(--mq-oakEdge)">GATE</text>
      </svg>
      <figcaption className="mq-wheel__cap">
        <span>{typeof target === "number" ? <>Find <b>#{target}</b> · </> : null}{n} chest{n === 1 ? "" : "s"}{caption ? ` · ${caption}` : ""}</span>
        {limit ? (
          <span className="mq-wheel__picks" aria-label={`${limit - used} of ${limit} lockpicks left`}>
            <span aria-hidden="true">{limit <= WHEEL_MAX_CHESTS ? Array.from({ length: limit }, (_, i) => <i key={i} className={i < limit - used ? "" : "is-used"} />) : null}</span>
            <b>{Math.max(0, limit - used)}</b> of {limit} lockpicks left
          </span>
        ) : null}
      </figcaption>
    </figure>
  );
}
