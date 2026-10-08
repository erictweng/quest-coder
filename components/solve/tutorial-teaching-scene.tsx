"use client";

import { Fragment } from "react";
import { PixelSprite } from "../medieval/sprites";
import type { TeachingVisual } from "../../lib/tutorial-workflow";
import { isForestVisual } from "../../lib/forest-teaching";
import { ForestTeachingScene } from "./forest-teaching-scene";

/** Public teaching diagrams only. Player replay remains in components/replay and reads the real runner timeline. */
export function TutorialTeachingScene({ visual, caption, u }: { visual: TeachingVisual; caption: string; u?: number }) {
  if (isForestVisual(visual)) return <ForestTeachingScene visual={visual} caption={caption} u={u} />;
  const v = visual;
  return <figure className={`mq-teaching-scene mq-teaching-scene--${v.kind}`} data-testid="teaching-scene" data-scene={v.kind} aria-label={caption}>
    {v.kind === "dragon" ? <>
      <div className="mq-teaching-character"><PixelSprite name="marigold" scale={4} /><b>Marigold&apos;s counting table</b></div>
      {v.wanted !== undefined ? <div className="mq-teaching-offering"><PixelSprite name="chest" scale={4} /><b>{v.wanted} chest wanted</b></div> : null}
      {v.given ? <p>Ready-written totals · comparison practice</p> : null}
      <ol className="mq-teaching-chests">{v.rows.map((row, i) => <li key={i} className={v.chest === i ? "is-current" : ""}><PixelSprite name="chest" scale={2} /><span className="mq-teaching-pouches">{row.map((coins, j) => <span key={j} className={`mq-teaching-pouch${v.chest === i && v.pouch === j ? " is-current" : ""}`}><PixelSprite name="coin" scale={1} /><b>{coins}</b></span>)}</span><span>total: {v.given?.[i] ?? v.totals?.[i] ?? "?"}</span></li>)}</ol>
      <div className="mq-teaching-tallies">{v.total !== undefined ? <span>this chest <b>{v.total}</b></span> : null}{v.richest !== undefined ? <span>biggest so far <b>{v.richest}</b></span> : null}</div>
      {v.ordered ? <p>Answer list, in queue order: [{v.ordered.join(", ")}]</p> : null}
    </> : v.kind === "goblin" ? <>
      <div className="mq-teaching-character"><PixelSprite name="goblin" scale={4} /><b>Grizzle&apos;s digit workshop</b></div>
      {v.original !== undefined ? <p>Original number stays <b>{v.original}</b></p> : null}
      <div className="mq-teaching-digits" aria-label={`Number left: ${v.number}`}>{String(v.number).split("").map((digit, i) => <b key={i}>{digit}</b>)}</div>
      {v.digit !== undefined ? <p>Peeked digit: <b>{v.digit}</b></p> : null}
      <div className="mq-teaching-tallies">{v.total !== undefined ? <span className="mq-teaching-cauldron">digit sum <b>{v.total}</b></span> : null}{v.product !== undefined ? <span>digit product <b>{v.product}</b></span> : null}{v.count !== undefined ? <span>dividing positions <b>{v.count}</b></span> : null}</div>
      {v.removed !== undefined ? <p>Snipped digit: <s>{v.removed}</s> · kept number: <b>{v.retained?.join("") || "0"}</b></p> : null}
      {v.digitPosition !== undefined ? <p>Original digit position {v.digitPosition} · rightmost examined first</p> : null}
      {v.remainder !== undefined ? <p>Original ÷ digit leaves <b>{v.remainder}</b>: {v.qualifies ? "counts" : "does not count"}</p> : null}
      {v.round !== undefined ? <p>Stirring round {v.round} · fresh bowl each round</p> : null}
      {v.rounds?.length ? <p>Complete rounds: {v.rounds.join(" → ")}</p> : null}
    </> : v.kind === "wobble" ? <>
      <div className="mq-teaching-character"><PixelSprite name="wobblesworth" scale={3} /><b>Wobblesworth&apos;s Dance Card</b></div>
      <div className="mq-teaching-cards">{v.card.length ? [...v.card].map((direction, i) => <span key={i} className={i === v.index ? "is-current" : ""}>{direction}</span>) : <p>Blank card · no steps</p>}</div>
      {v.count !== undefined ? <p>{v.target ? `${v.target} steps counted` : "Letters counted"}: <b>{v.count}</b></p> : <>
        <div className="mq-teaching-grid" aria-label={`Position (${v.position.join(", ")}), home is (0, 0)`}>
          {[2, 1, 0, -1, -2].map(y => <Fragment key={y}>{[-2, -1, 0, 1, 2].map(x => <span key={x} data-position={`${x},${y}`} className={`${x === 0 && y === 0 ? "is-home" : ""} ${v.path?.some(p => p[0] === x && p[1] === y) ? "is-visited" : ""}`}>
            {x === v.position[0] && y === v.position[1] ? <PixelSprite name="wobblesworth" scale={2} /> : null}{x === 0 && y === 0 ? <small>HOME</small> : null}
          </span>)}</Fragment>)}
        </div><p>Now ({v.position.join(", ")}) · up increases y</p><small>Follow all steps, then check the endpoint. The picture&apos;s edge is not a wall.</small>
      </>}
    </> : v.kind === "masquerade" ? <>
      <div className="mq-teaching-character"><PixelSprite name="herald" scale={3} /><b>{v.mode === "mirror" ? "Lady Featherwhistle’s mirror door" : v.mode === "alphabet" ? "The midnight alphabet spell" : "Lady Featherwhistle’s guest line"}</b></div>
      {v.mode === "alphabet" ? <div className="mq-teaching-alphabet">{[..."abcdefghijklmnopqrstuvwxyz"].map(letter => <span key={letter} className={v.present?.includes(letter) ? "is-current" : ""}>{letter}{v.present?.includes(letter) ? " ✓" : ""}</span>)}</div> : <ol className={`mq-teaching-guests${v.mode === "mirror" ? " is-mirror" : ""}`}>{v.items.map((item, i) => <li key={i} className={`${v.selected === i ? "is-current" : ""} ${v.positions?.includes(i) ? "is-eligible" : ""}`}>
        <small>position {i}</small>{v.mode !== "mirror" ? <PixelSprite name="villager" scale={2} /> : null}<b>{item}</b>{v.winner === i ? <span><PixelSprite name="prizeCrown" scale={2} /> first unique</span> : null}
      </li>)}</ol>}
      {v.word !== undefined && v.backwards !== undefined ? <p>Word <b>{v.word}</b> · backwards <b>{v.backwards}</b></p> : null}
      {v.unvisited?.length ? <p>Not inspected yet: positions {v.unvisited.join(", ")}</p> : null}
      {v.count !== undefined ? <p>Requested mask {v.target}: <b>{v.count}</b> guests counted</p> : null}
      {v.mode === "mirror" ? <p>{v.matched === undefined ? "Check one word at a time." : v.matched === "" ? 'No matching word · return "". The door stays shut.' : `First matching word: ${v.matched}`}</p> : null}
      {v.counts ? <div className="mq-teaching-book"><b>Tally book</b><div>{Object.entries(v.counts).length ? Object.entries(v.counts).map(([mask, count]) => <span key={mask}>{mask}: <b>{count}</b></span>) : <span>Empty book · {"{}"}</span>}</div></div> : null}
      {v.winner === -1 ? <p data-testid="teaching-no-winner">No unique guest · -1. The prize chair stays unclaimed.</p> : null}
      {v.positions ? <p>Eligible positions: [{v.positions.join(", ")}]</p> : null}
      {!v.items.length && v.mode === "guests" ? <p>Empty ballroom · nobody is missing from the count.</p> : null}
    </> : <>
      <div className="mq-teaching-character"><PixelSprite name="herald" scale={4} /><b>Pip&apos;s Royal Scroll</b></div>
      {v.calls ? <div className="mq-teaching-cards" aria-label="Calls in order">{v.calls.map((call, i) => <span key={i} className={i === v.callIndex ? "is-current" : ""}>{call}</span>)}</div> : null}
      {v.text !== undefined ? <p>Text shout: <code>{JSON.stringify(v.text)}</code>{v.converted !== undefined ? <> → integer <b>{v.converted}</b></> : null}</p> : null}
      <div className="mq-teaching-scroll"><b>Newest on top</b>{v.scores.length ? <ol>{v.scores.map((score, i) => ({score, i})).reverse().map(({score, i}) => <li key={i} className={v.read?.includes(i) ? "is-read" : ""}><b>{score}</b><small>{i === v.scores.length - 1 ? "newest" : `position ${i}`}</small></li>)}</ol> : <p>Blank scroll · no scores</p>}</div>
      {v.saved?.length ? <p>Values read earlier: {v.saved.map(item => `${item.name} = ${item.value}`).join(" · ")}</p> : null}
      {v.arithmetic ? <p>{v.arithmetic} · write one new line</p> : null}
      {v.torn !== undefined ? <p className="mq-teaching-torn">Canceled: <s>{v.torn}</s> · not counted</p> : null}
      <p>List order: [{v.scores.join(", ")}] · newest at the right</p>
    </>}
  </figure>;
}
