"use client";

import { PixelSprite } from "../medieval/sprites";
import { describeQueue, short, villager, visibleRows, type QueueFrame, type QueueMode } from "../../lib/dragon-queue";
import { pythonText } from "../../lib/python-value";

/** Chests with more pouches than this show a window of coins around the one being counted. */
const COIN_WINDOW = 8;

function Coins({ pouches, counted, current, carried }: { pouches: number[]; counted: number; current: boolean; carried: number | null }) {
  let from = 0;
  if (pouches.length > COIN_WINDOW + 2) from = Math.max(0, Math.min(counted - Math.ceil(COIN_WINDOW / 2), pouches.length - COIN_WINDOW));
  const to = pouches.length > COIN_WINDOW + 2 ? from + COIN_WINDOW : pouches.length;
  return (
    <span className="mq-dq-coins">
      {carried !== null ? <span className="mq-dq-carry" data-testid="dq-carry">+{carried}</span> : null}
      {from > 0 ? <span className="mq-dq-more">{from} counted</span> : null}
      {pouches.slice(from, to).map((value, j) => {
        const index = from + j;
        const state = index < counted ? (current && index === counted - 1 ? " is-cur" : " is-done") : "";
        return <span key={index} className={`mq-dq-coin${state}`}>{value}</span>;
      })}
      {to < pouches.length ? <span className="mq-dq-more">{pouches.length - to} more</span> : null}
    </span>
  );
}

/**
 * Tutorial Island · the Picky Dragon's replay scene in the combat log: Marigold above two jars (total, richest) and
 * one row per villager's chest, pouches counted one by one; her eye sits on the richest chest so far. A thin renderer
 * over lib/dragon-queue.ts. `frame` null = preview before the first Run (the example queue, nothing counted). More
 * than 8 chests: only the current and richest rows, plus a "+N chests" row. The aria-label says what the picture shows.
 */
export function DragonQueue({ mode, rows, given, frame, previewCaption, step }: {
  mode: QueueMode;
  /** Pouches per chest (Quest 3: empty rows, the totals are given). */
  rows: number[][];
  given: number[] | null;
  frame: QueueFrame | null;
  previewCaption?: string;
  step?: { index: number; count: number };
}) {
  const caption = frame ? frame.caption : previewCaption ?? "";
  const label = frame ? describeQueue(frame, mode, given) : `${caption} ${rows.length === 1 ? "One chest" : `${rows.length} chests`} waiting, none counted yet.`;
  const eyeMode = mode === "pick" || mode === "shiny";
  const { rows: shown, folded } = visibleRows(rows.length, frame);
  const hotTotal = frame?.kind === "pouch";
  const hotRichest = frame && (frame.kind === "compare" || frame.kind === "chest") && frame.eye === frame.chest && frame.eye >= 0;
  const k = frame?.chest ?? -1;
  const vars = frame ? [
    k >= 0 && !given ? `chest = [${short(rows[k])}]` : null,
    frame.total !== null ? `total = ${frame.total}` : null,
    eyeMode && frame.richest !== null ? `richest = ${frame.richest}` : null,
    mode === "list" && frame.list ? `totals = [${short(frame.list)}]` : null,
    frame.kind === "end" ? `return ${Array.isArray(frame.got) ? `[${short(frame.got as number[])}]` : pythonText(frame.got)}` : null
  ].filter(Boolean).join(" · ") : null;
  return (
    <figure className="mq-dq" data-testid="dragon-queue" data-kind={frame?.kind ?? "preview"} data-mode={mode} aria-label={label}>
      <div className="mq-js-head">
        <b>{frame ? "Marigold's Queue" : "Marigold's Queue · example"}</b>
        {step ? <span className="mq-js-step">step {step.index + 1} / {step.count}</span> : null}
      </div>
      <div className="mq-dq-top" aria-hidden="true">
        <span className="mq-dq-dragon"><PixelSprite name="marigold" scale={4} /></span>
        <span className={`mq-dq-jar${hotTotal ? " is-hot" : ""}`} data-testid="dq-jar-total"><span>total</span><b>{frame?.total ?? "–"}</b></span>
        {eyeMode ? <span className={`mq-dq-jar${hotRichest ? " is-hot" : ""}`} data-testid="dq-jar-richest"><span>richest</span><b>{frame?.richest ?? "–"}</b></span> : null}
      </div>
      <ol className="mq-dq-rows" aria-hidden="true">
        {shown.map((r) => {
          const counted = frame?.counted[r] ?? 0;
          const current = Boolean(frame && frame.chest === r);
          const total = given ? given[r] : frame?.totals[r] ?? null;
          const carried = frame?.carried[r] ?? null;
          // Marked only where the code's total isn't this chest's pouches (the true sum only marks it).
          const off = !given && total !== null && (carried !== null || (counted >= rows[r].length && total !== rows[r].reduce((a, b) => a + b, 0)));
          const rich = eyeMode && frame?.eye === r;
          const cls = ["mq-dq-row", current ? "is-cur" : "", rich ? "is-rich" : "", off ? "is-off" : ""].filter(Boolean).join(" ");
          return (
            <li key={r} className={cls} data-testid="dq-row" data-row={r}>
              <span className="mq-dq-name"><PixelSprite name="villager" scale={2} /><span>{villager(r)}</span></span>
              {given ? <span className="mq-dq-coins"><PixelSprite name="chest" scale={2} /></span>
                : <Coins pouches={rows[r]} counted={counted} current={current && frame?.kind === "pouch"} carried={carried} />}
              <span className={`mq-dq-tot${total === null ? " is-q" : ""}`} data-testid="dq-total">{total === null ? "?" : total}</span>
              <span className="mq-dq-eye">{rich ? <span key={`eye-${frame?.event}`} className="mq-dq-eyepop" data-testid="dq-eye"><PixelSprite name="marigoldEye" scale={2} /></span> : null}</span>
            </li>
          );
        })}
        {folded ? <li className="mq-dq-row mq-dq-fold" data-testid="dq-fold">+{folded} chests</li> : null}
      </ol>
      <p className={`mq-js-say${frame?.mismatch ? " is-off" : ""}`} data-testid="dq-caption">{caption}</p>
      {vars ? <p className="mq-js-vars"><code>{vars}</code></p> : null}
      <p className="mq-js-legend">
        {given ? null : <span><i className="mq-js-key mq-dq-key-coin" />pouch being added</span>}
        {eyeMode ? <span><i className="mq-js-key mq-dq-key-eye" />Marigold&apos;s eye · richest so far</span> : null}
        {given ? null : <span><i className="mq-js-key mq-dq-key-off" />count that isn&apos;t this chest&apos;s</span>}
      </p>
    </figure>
  );
}
