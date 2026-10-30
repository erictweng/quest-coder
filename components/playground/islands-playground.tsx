"use client";

import { useReducer } from "react";
import { ISLANDS_MAX, ISLANDS_MIN, ISLANDS_DEFAULT, islandsReduce, islandsScan, islandsView } from "../../lib/playground/islands";
import { Caption, IntField, LockedLine, PlaygroundHead, PlaygroundStep } from "./parts";
import { PredictFlap, Verdict } from "./predict-flap";
import { StepControls, useStepTimer } from "./step-controls";

/** Island colours cycle through five palette tokens (see .mq-pg-gc.is-c0..4); the number tag carries the meaning. */
const COLOURS = 5;

/** LeetCode 200 · Number of Islands: tap tiles to raise land or flood it, guess the count, watch the scan. */
export function IslandsPlayground({ compact = false }: { compact?: boolean }) {
  const [s, dispatch] = useReducer(islandsReduce, ISLANDS_DEFAULT);
  const { grid } = s;
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  const islands = islandsScan(grid);
  const total = islands.length + 1;
  useStepTimer(s, 1500, dispatch);
  const view = islandsView(grid, s.step, s.revealed);
  const cur = view.current !== null ? islands[view.current] : null;
  const count = islands.length;

  const tiles = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const land = grid[r][c] === 1;
      const owner = view.owner[r][c];
      const scanned = r * cols + c <= view.scannedTo;
      const isStart = owner ? islands[owner.island].start[0] === r && islands[owner.island].start[1] === c : false;
      const isCur = cur ? cur.start[0] === r && cur.start[1] === c : false;
      const flooding = owner && (owner.island === s.step || (s.step < 0 && s.revealed));
      let cls = `mq-pg-gc ${land ? "is-land" : "is-water"}`;
      if (scanned && !land) cls += " is-scanned";
      if (owner) cls += ` is-isl is-c${owner.island % COLOURS}`;
      if (isCur) cls += " is-cur";
      const label = `Row ${r}, column ${c}: ${land ? "land" : "water"}${owner ? `, island ${owner.island + 1}` : ""}. Tap to ${land ? "flood it" : "raise land"}.`;
      tiles.push(
        <button
          key={`${r}-${c}`}
          type="button"
          className={cls}
          style={flooding ? { animationDelay: `${owner.dist * 90}ms` } : undefined}
          aria-label={label}
          onClick={() => dispatch({ type: "toggle", row: r, col: c })}
        >
          <span aria-hidden="true">{owner ? (isStart ? <b className="mq-pg-tag">#{owner.island + 1}</b> : <small>#{owner.island + 1}</small>) : land ? "1" : "0"}</span>
        </button>
      );
    }

  const verdict = s.guess === "" ? null : Number(s.guess) === count;

  return (
    <div className={`mq-pg${compact ? " is-compact" : ""}`} data-testid="playground" data-playground="islands">
      <PlaygroundHead compact={compact} sub="tap tiles to raise land or flood it" />

      <PlaygroundStep n={1} title="Input" sub="tap a tile: land ⇄ water">
        <div className="mq-pg-row mq-pg-isl">
          <div className="mq-pg-grid" role="group" aria-label={`Map, ${rows} rows by ${cols} columns`} style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, var(--mq-pg-tile, 44px)))` }}>
            {tiles}
          </div>
          <div className="mq-pg-isl__side">
            <span className="mq-pg-mono">
              m = {rows}, n = {cols}
            </span>
            <div className="mq-pg-row" role="group" aria-label="Rows">
              <span className="mq-pg-lbl">rows</span>
              <button type="button" className="mq-pg-btn mq-pg-btn--sm" aria-label="Remove a row" disabled={rows <= ISLANDS_MIN} onClick={() => dispatch({ type: "rows", delta: -1 })}>
                <span aria-hidden="true">－</span>
              </button>
              <button type="button" className="mq-pg-btn mq-pg-btn--sm" aria-label="Add a row" disabled={rows >= ISLANDS_MAX} onClick={() => dispatch({ type: "rows", delta: 1 })}>
                <span aria-hidden="true">＋</span>
              </button>
            </div>
            <div className="mq-pg-row" role="group" aria-label="Columns">
              <span className="mq-pg-lbl">cols</span>
              <button type="button" className="mq-pg-btn mq-pg-btn--sm" aria-label="Remove a column" disabled={cols <= ISLANDS_MIN} onClick={() => dispatch({ type: "cols", delta: -1 })}>
                <span aria-hidden="true">－</span>
              </button>
              <button type="button" className="mq-pg-btn mq-pg-btn--sm" aria-label="Add a column" disabled={cols >= ISLANDS_MAX} onClick={() => dispatch({ type: "cols", delta: 1 })}>
                <span aria-hidden="true">＋</span>
              </button>
            </div>
            <button type="button" className="mq-pg-btn mq-pg-btn--sm" onClick={() => dispatch({ type: "random" })}>
              <span aria-hidden="true">🎲 </span>Random map
            </button>
            <button type="button" className="mq-pg-btn mq-pg-btn--ghost mq-pg-btn--sm" onClick={() => dispatch({ type: "flood-all" })}>
              Flood all
            </button>
          </div>
        </div>
        <p className="mq-pg-legend">
          <span>
            <i className="mq-pg-sw is-land" aria-hidden="true" />
            &ldquo;1&rdquo; land
          </span>
          <span>
            <i className="mq-pg-sw is-water" aria-hidden="true" />
            &ldquo;0&rdquo; water
          </span>
          <span>
            <b className="mq-pg-mono">#k</b> = island k
          </span>
          <span>beyond the edges = water</span>
        </p>
      </PlaygroundStep>

      <PlaygroundStep n={2} title="Predict" sub="how many islands?">
        <div className="mq-pg-row">
          <label className="mq-pg-lbl">
            My guess:{" "}
            <IntField label="My guess: how many islands" value={s.guess} digitsOnly maxLength={2} onCommit={(v) => dispatch({ type: "guess", value: v })} />
          </label>
        </div>
        <PredictFlap revealed={s.revealed} onReveal={() => dispatch({ type: "reveal" })}>
          <p>
            Output: <span className="mq-pg-big">{count}</span> <Verdict good={verdict} wrongText={`You said ${s.guess}.`} />
          </p>
          <p className="mq-pg-why">Each colour on the map is one island, with its number on it. Cells that only touch diagonally stay separate.</p>
        </PredictFlap>
      </PlaygroundStep>

      <PlaygroundStep n={3} title="Watch it" sub="what counts as one island">
        <StepControls state={s} total={total} dispatch={dispatch} label="Watch the map get scanned" />
        <Caption>
          {s.step < 0 ? (
            <>
              Press <b>Play</b>: scan left→right, top→bottom. Unclaimed land = a <b>new island</b>; land touching it (up / down / left / right only) joins it.
            </>
          ) : cur ? (
            <>
              Scan reaches <code>({cur.start[0]},{cur.start[1]})</code>: unclaimed land → <b>island #{(view.current ?? 0) + 1}</b>. It spreads to {cur.cells.length} connected cell{cur.cells.length > 1 ? "s" : ""} (up / down / left / right only).
            </>
          ) : (
            <>
              Scan finished: <b>{count}</b> island{count === 1 ? "" : "s"}. Return <code>{count}</code>.
            </>
          )}
        </Caption>
      </PlaygroundStep>
      <LockedLine what="flood fill / DFS" />
    </div>
  );
}
