"use client";

import { Fragment } from "react";
import { PixelSprite } from "../medieval/sprites";
import { ARROW, cardWindow, describeDance, gridWindow, type DanceFrame, type DanceMode, type Tile } from "../../lib/wobble-dance";

/** The Dance Card along the top: one tile per letter, read ones on darker stone, the current one gold, counted ones lit. */
function DanceCard({ card, frame }: { card: string; frame: DanceFrame | null }) {
  const current = frame && (frame.kind === "step" || frame.kind === "skip") ? frame.k : -1;
  const done = frame?.done ?? 0;
  const counted = new Set(frame?.counted ?? []);
  const at = current >= 0 ? current : frame?.kind === "end" ? Math.max(0, done - 1) : 0;
  const { from, to, before, after } = cardWindow(card.length, at);
  if (!card.length) return <p className="mq-wq-blank" aria-hidden="true">Blank card: no steps at all.</p>;
  return (
    <ol className="mq-wq-card" aria-hidden="true" data-testid="dance-card">
      {before ? <li className="mq-wq-fold">… {before.toLocaleString("en-US")} before</li> : null}
      {Array.from({ length: to - from + 1 }, (_, n) => {
        const j = from + n;
        const letter = card[j];
        const cls = ["mq-wq-tile",
          j < done && j !== current ? "is-done" : "",
          j === current ? (frame?.off ? "is-cur is-off" : "is-cur") : "",
          counted.has(j) ? "is-lit" : "",
          frame?.kind === "end" && frame.early && j >= done ? "is-unread" : ""
        ].filter(Boolean).join(" ");
        return <li key={j} className={cls} data-step={j}>{letter}<span className="mq-wq-arrow">{ARROW[letter] ?? ""}</span></li>;
      })}
      {after ? <li className="mq-wq-fold">… {after.toLocaleString("en-US")} more</li> : null}
    </ol>
  );
}

/** The village grid, drawn like a maths graph: y grows UP the page. At most 13 × 13 tiles, with arrows where the walk runs off it. */
function Village({ path, frame }: { path: Tile[]; frame: DanceFrame | null }) {
  const now = path[path.length - 1];
  const { x0, x1, y0, y1, cut } = gridWindow(path, now);
  const cols = x1 - x0 + 1;
  const trod = new Set(path.slice(0, -1).map((p) => `${p[0]},${p[1]}`));
  const rows: number[] = [];
  for (let y = y1; y >= y0; y -= 1) rows.push(y);
  const xs = Array.from({ length: cols }, (_, n) => x0 + n);
  const homeOff = x0 > 0 || x1 < 0 || y0 > 0 || y1 < 0;
  return (
    <div className="mq-wq-mapwrap" aria-hidden="true">
      <div className={`mq-wq-map${cut.left ? " cut-left" : ""}${cut.right ? " cut-right" : ""}${cut.up ? " cut-up" : ""}${cut.down ? " cut-down" : ""}`} style={{ gridTemplateColumns: `22px repeat(${cols}, minmax(0, 1fr))`, maxWidth: `${22 + cols * (cols > 7 ? 26 : 34)}px` }} data-testid="dance-grid">
        {rows.map((y) => (
          <Fragment key={y}>
            <span className="mq-wq-ax">{y}</span>
            {xs.map((x) => {
              const home = x === 0 && y === 0;
              const here = x === now[0] && y === now[1];
              const turnips = here && Boolean(frame?.turnips);
              const cls = ["mq-wq-cell", home ? "is-home" : "", !home && trod.has(`${x},${y}`) ? "is-trod" : "", here ? "is-here" : "", turnips ? "is-turnips" : ""].filter(Boolean).join(" ");
              return (
                <span key={x} className={cls} data-tile={`${x},${y}`}>
                  {turnips ? <span className="mq-wq-turnips" data-testid="dance-turnips"><span className="mq-wq-turnip mq-wq-turnip--a"><PixelSprite name="turnip" scale={2} /></span><span className="mq-wq-turnip mq-wq-turnip--b"><PixelSprite name="turnip" scale={2} /></span></span> : null}
                  {here ? <span key={`${frame?.kind}-${frame?.k}`} className="mq-wq-knight" data-testid="dance-knight"><PixelSprite name="wobblesworth" scale={3} /></span> : null}
                </span>
              );
            })}
          </Fragment>
        ))}
        <span className="mq-wq-ax">y/x</span>
        {xs.map((x) => <span key={x} className="mq-wq-ax">{x}</span>)}
        {cut.left ? <span className="mq-wq-edge mq-wq-edge--left">◀</span> : null}
        {cut.right ? <span className="mq-wq-edge mq-wq-edge--right">▶</span> : null}
        {cut.up ? <span className="mq-wq-edge mq-wq-edge--up">▲</span> : null}
        {cut.down ? <span className="mq-wq-edge mq-wq-edge--down">▼</span> : null}
      </div>
      {homeOff ? <p className="mq-wq-note">His doormat (0, 0) is off this map: {now[0] > 0 ? "←" : now[0] < 0 ? "→" : ""}{now[1] > 0 ? "↓" : now[1] < 0 ? "↑" : ""}</p> : null}
    </div>
  );
}

/**
 * Tutorial Island · Sir Wobblesworth's replay scene in the combat log: the Dance Card over his village grid.
 * A thin renderer over lib/wobble-dance.ts. `frame` null = preview before the first Run (the example card, him on his
 * start tile, no answer). Count quests (Q1/Q2) show the card only, counted letters lit. The aria-label says what the
 * picture shows; reduced motion drops the hop (every element's resting style is the frame's end state).
 */
export function WobbleDance({ mode, card, letter, frame, previewStart, previewCaption, step }: {
  mode: DanceMode;
  card: string;
  letter?: string;
  frame: DanceFrame | null;
  /** Preview only: the tile he starts on, and what to say. */
  previewStart?: Tile;
  previewCaption?: string;
  /** "step 3 / 10" for the header; omitted in preview. */
  step?: { index: number; count: number };
}) {
  const caption = frame ? frame.caption : previewCaption ?? "";
  const label = frame ? describeDance({ mode, card, letter }, frame) : `${caption} Sir Wobblesworth waits at ${previewStart ? `${previewStart[0]}, ${previewStart[1]}` : "0, 0"}.`;
  const path = frame ? frame.path : previewStart ? [previewStart] : null;
  const now = path?.[path.length - 1];
  const letterNow = frame && frame.kind === "step" ? card[frame.k] : null;
  const vars = !frame || (frame.kind === "start" && mode !== "one") ? null
    : mode === "count"
      ? `${letterNow ? `step = "${letterNow}" · ` : ""}${letter ? `letter = "${letter}" · ` : ""}counted = ${frame.counter ?? "?"}${frame.kind === "end" ? ` · return ${frame.said}` : ""}`
      : `${letterNow ? `step = "${letterNow}" · ` : ""}${now ? `x = ${now[0]} · y = ${now[1]}` : "x, y not found"}${frame.kind === "end" ? ` · return ${frame.said}` : ""}`;
  const tone = frame?.off ? " is-off" : frame?.good ? " is-good" : "";
  return (
    <figure className="mq-wq" data-testid="wobble-scene" data-mode={mode} data-kind={frame?.kind ?? "preview"} aria-label={label}>
      <div className="mq-js-head">
        <b>{frame ? "The Dance Card" : "The Dance Card · example"}{letter ? <span className="mq-wq-count"> · counting {letter}</span> : null}</b>
        {step ? <span className="mq-js-step">step {step.index + 1} / {step.count}</span> : null}
      </div>
      <DanceCard card={card} frame={frame} />
      {mode !== "count" ? (path ? <Village path={path} frame={frame} /> : <p className="mq-wq-blank">He can&apos;t find his feet. Name his position <code>x</code> and <code>y</code> to see him walk.</p>) : null}
      <p className={`mq-js-say mq-wq-say${tone}`} data-testid="wobble-caption">{caption}</p>
      {vars ? <p className="mq-js-vars"><code>{vars}</code></p> : null}
      {mode === "count" ? (
        <p className="mq-js-legend"><span><i className="mq-js-key mq-wq-key-cur" />reading now</span><span><i className="mq-js-key mq-wq-key-lit" />counted</span>{frame?.early ? <span><i className="mq-js-key mq-wq-key-unread" />never read</span> : null}</p>
      ) : (
        <p className="mq-js-legend">
          <span><i className="mq-js-key mq-wq-key-home" />doormat (0, 0)</span>
          <span><i className="mq-js-key mq-wq-key-trod" />been here</span>
          {frame?.early ? <span><i className="mq-js-key mq-wq-key-unread" />never read</span> : null}
          <span>U goes up the page: y + 1.</span>
        </p>
      )}
    </figure>
  );
}
