"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { describeVault, isChalked, ROW_ALL_CHESTS_MAX, rowLayout, stillPossible, type VaultState } from "../../lib/vault-row";

const LANTERNS = ["lo", "mid", "hi"] as const;
type Lantern = (typeof LANTERNS)[number];

/** 14×12 pixel chest; the lid lifts when the chest is open. */
function Chest({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 14 12" shapeRendering="crispEdges" aria-hidden="true">
      {open ? (
        <>
          <rect x="1" y="0" width="12" height="3" fill="var(--mq-oakLight)" />
          <rect x="1" y="0" width="12" height="1" fill="#B07A40" />
          <rect x="2" y="4" width="10" height="2" fill="var(--mq-gold)" />
        </>
      ) : (
        <>
          <rect x="1" y="2" width="12" height="4" fill="var(--mq-oakLight)" />
          <rect x="1" y="2" width="12" height="1" fill="#B07A40" />
          <rect x="6" y="4" width="2" height="3" fill="var(--mq-gold)" />
        </>
      )}
      <rect x="1" y="6" width="12" height="6" fill="var(--mq-oak)" />
      <rect x="1" y="6" width="12" height="1" fill="var(--mq-oakEdge)" />
      <rect x="0" y="6" width="1" height="6" fill="var(--mq-oakEdge)" />
      <rect x="13" y="6" width="1" height="6" fill="var(--mq-oakEdge)" />
      <rect x="3" y="7" width="1" height="5" fill="var(--mq-gold)" />
      <rect x="10" y="7" width="1" height="5" fill="var(--mq-gold)" />
    </svg>
  );
}

/**
 * The Spun Vault as one row of chests (Region 2's replay scene in the combat log). Before a run: the example vault,
 * every lid closed. During a replay: lanterns under lo / mid / hi, opened chests show their number (a lockpick each),
 * chests outside lo..hi are chalked, the seam shows once both chests beside it are open, and the returned chest glows.
 * The row scrolls sideways to keep lo, mid and hi in view; a lantern that's off screen gets a tag at the edge.
 */
export function VaultRow({ values, target, state, limit, caption }: {
  values: number[];
  target?: unknown;
  /** null = preview: nothing opened yet. */
  state: VaultState | null;
  /** Lockpicks for this vault (per-case budget). */
  limit?: number;
  caption?: string;
}) {
  const n = values.length;
  const items = useMemo(() => rowLayout(values, state), [values, state]);
  const opened = useMemo(() => new Set(state?.opened ?? []), [state]);
  const used = state?.opened.length ?? 0;
  const ranged = Boolean(state && state.lo !== null && state.hi !== null);
  const label = describeVault(n, target, state, limit);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [edges, setEdges] = useState<{ left: Lantern[]; right: Lantern[] }>({ left: [], right: [] });

  const chestEl = useCallback((index: number | null | undefined) => (
    index === null || index === undefined ? null : trackRef.current?.querySelector<HTMLElement>(`[data-chest="${index}"]`) ?? null
  ), []);

  /** Tags for lanterns scrolled out of view. */
  const measureEdges = useCallback(() => {
    const track = trackRef.current;
    if (!track || !state) { setEdges({ left: [], right: [] }); return; }
    const box = track.getBoundingClientRect();
    const left: Lantern[] = [];
    const right: Lantern[] = [];
    for (const key of LANTERNS) {
      const el = chestEl(state[key]);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (r.right < box.left + 12) left.push(key);
      else if (r.left > box.right - 12) right.push(key);
    }
    setEdges((prev) => (prev.left.join() === left.join() && prev.right.join() === right.join() ? prev : { left, right }));
  }, [chestEl, state]);

  // Follow the search: show all of lo..hi when it fits, otherwise centre mid.
  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!track || !state) return;
    const lo = chestEl(state.lo), hi = chestEl(state.hi), mid = chestEl(state.mid);
    const span = lo && hi ? hi.offsetLeft + hi.offsetWidth - lo.offsetLeft : Infinity;
    const centre = lo && hi && span <= track.clientWidth - 24
      ? lo.offsetLeft + span / 2
      : mid ? mid.offsetLeft + mid.offsetWidth / 2
      : lo ? lo.offsetLeft + lo.offsetWidth / 2 : null;
    if (centre === null) return;
    const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const left = Math.max(0, centre - track.clientWidth / 2);
    if (typeof track.scrollTo === "function") track.scrollTo({ left, behavior: reduced ? "auto" : "smooth" });
    else track.scrollLeft = left;
  }, [chestEl, items, state]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    let frame = 0;
    const onScroll = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measureEdges); };
    const settle = window.setTimeout(measureEdges, 450);
    measureEdges();
    track.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => { cancelAnimationFrame(frame); window.clearTimeout(settle); track.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); };
  }, [measureEdges, items]);

  return (
    <figure className="mq-vault" data-testid="vault-row" data-mode={state ? "replay" : "preview"}>
      <div className="mq-vault__edges" aria-hidden="true">
        <span>{edges.left.map((key) => <span key={key} className={`mq-vault__lantern mq-vault__lantern--${key}`} data-edge={key}>◀ {key} #{state?.[key]}</span>)}</span>
        <span>{edges.right.map((key) => <span key={key} className={`mq-vault__lantern mq-vault__lantern--${key}`} data-edge={key}>{key} #{state?.[key]} ▶</span>)}</span>
      </div>
      <div ref={trackRef} className="mq-vault__track" role="img" aria-label={label} tabIndex={0}>
        <div className="mq-vault__lane">
          {items.map((item) => {
            if (item.kind === "seam") return <span key={`seam-${item.after}`} className="mq-vault__seam" data-testid="vault-seam"><span>seam</span></span>;
            if (item.kind === "stretch") {
              const count = item.to - item.from + 1;
              return (
                <span key={`s-${item.from}`} className={`mq-vault__stretch${item.live ? " is-live" : ""}`} data-stretch={item.live ? "live" : "chalked"}>
                  <b>{count.toLocaleString("en-US")}</b> {item.live ? "unopened" : "chalked"}
                  <small>#{item.from}–{item.to}</small>
                </span>
              );
            }
            const i = item.index;
            const isOpen = opened.has(i);
            const found = state?.found === i;
            const chalked = isChalked(state, i) && !found;
            const live = ranged && !chalked;
            const keys = state ? LANTERNS.filter((key) => state[key] === i) : [];
            return (
              <span key={i} className={`mq-vault__slot${chalked ? " is-chalked" : ""}${found ? " is-found" : ""}${live ? " is-live" : ""}${state?.reading === i ? " is-reading" : ""}`}
                data-chest={i} data-open={isOpen || undefined} data-chalked={chalked || undefined} data-found={found || undefined} data-lantern={keys.length ? keys.join(" ") : undefined}>
                <span className="mq-vault__idx">#{i}</span>
                <span className="mq-vault__chest">
                  <Chest open={isOpen} />
                  {chalked ? <svg className="mq-vault__chalk" viewBox="0 0 10 10" aria-hidden="true"><path d="M1 1L9 9M9 1L1 9" /></svg> : null}
                </span>
                <span className={`mq-vault__tag${isOpen ? " is-open" : ""}`}>{isOpen ? values[i] : "?"}</span>
                <span className="mq-vault__lanterns">
                  {keys.map((key) => <span key={key} className={`mq-vault__lantern mq-vault__lantern--${key}`}>▲ {key}</span>)}
                </span>
              </span>
            );
          })}
        </div>
      </div>
      <figcaption className="mq-vault__cap">
        <span>
          {typeof target === "number" ? <>Find <b>#{target}</b> · </> : null}{n.toLocaleString("en-US")} chest{n === 1 ? "" : "s"}{caption ? ` · ${caption}` : ""}
          {ranged ? <> · <b data-testid="vault-range">{stillPossible(state!, n).toLocaleString("en-US")}</b> still possible</> : null}
        </span>
        {limit ? (
          <span className="mq-vault__picks" aria-label={`${Math.max(0, limit - used)} of ${limit} lockpicks left`}>
            <span aria-hidden="true">{limit <= ROW_ALL_CHESTS_MAX ? Array.from({ length: limit }, (_, i) => <i key={i} className={i < limit - used ? "" : "is-used"} />) : null}</span>
            <b>{Math.max(0, limit - used)}</b> of {limit} lockpicks left
          </span>
        ) : null}
      </figcaption>
    </figure>
  );
}
