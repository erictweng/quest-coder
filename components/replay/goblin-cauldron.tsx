"use client";

import { PixelSprite } from "../medieval/sprites";
import { describeFrame, type CauldronFrame, type CauldronKind } from "../../lib/goblin-cauldron";
import { pythonText } from "../../lib/python-value";

/** Digit tiles: the live number (green), then the digits snipped this round (struck through; the newest gold). */
function Tiles({ frame, kind, value }: { frame: CauldronFrame | null; kind: CauldronKind; value: number | null }) {
  if (value === null) return <span className="mq-gc-empty">not a number</span>;
  const snipped = frame?.snipped ?? "";
  const live = value > 0 || !snipped ? String(value) : "";
  const end = frame?.kind === "end";
  const outcome = end ? frame?.outcome : undefined;
  const tiles = live.split("").map((digit, i) => {
    const peekedHere = kind === "divide" ? frame?.peekIndex === i : end && kind === "peek" && frame?.peeked !== null && i === live.length - 1;
    const mark = frame?.marks?.[i];
    const cls = ["mq-gc-dg", peekedHere ? "is-peek" : "", outcome === "lucky" ? "is-lucky" : outcome === "bad" ? "is-bad" : "", frame?.kind === "pour" ? "is-poured" : ""].filter(Boolean).join(" ");
    return (
      <span key={`l${i}-${digit}-${frame?.event ?? "p"}`} className="mq-gc-slot">
        <span className={cls}>{digit}</span>
        {kind === "divide" ? <span className={`mq-gc-mark${mark ? (mark.counted ? " is-yes" : " is-no") : ""}${mark?.off ? " is-off" : ""}`}>{mark ? (mark.counted ? "✓" : "✗") : ""}</span> : null}
      </span>
    );
  });
  const gone = snipped.split("").map((digit, i) => (
    <span key={`g${i}-${digit}-${snipped.length}`} className="mq-gc-slot">
      <span className={`mq-gc-dg is-gone${i === 0 && (frame?.kind === "digit" || (end && kind === "snip")) ? " is-just" : ""}`}>{digit}</span>
    </span>
  ));
  return <>{tiles}{gone}</>;
}

function Stew({ frame }: { frame: CauldronFrame | null }) {
  if (!frame || frame.chips === null) return null;
  const chips = frame.chips;
  if (!chips.length) return <span className="mq-gc-empty">{frame.kind === "end" ? "served" : "empty · total = 0"}</span>;
  const sum = chips.reduce((total, chip) => total + chip.value, 0);
  return (
    <>
      {chips.map((chip, i) => (
        <span key={`${i}-${chip.value}-${chips.length}`} className="mq-gc-chipwrap">
          {i > 0 ? <span className="mq-gc-plus">+</span> : null}
          <span className={`mq-gc-chip${chip.fresh ? " is-new" : ""}${chip.stale ? " is-stale" : ""}`}>{chip.value}</span>
        </span>
      ))}
      <span className="mq-gc-plus">=</span>
      <b className="mq-gc-sum">{sum}</b>
    </>
  );
}

/**
 * Tutorial Island · the Numerology Goblin's replay scene in the combat log: Grizzle's Cauldron. A thin renderer over
 * lib/goblin-cauldron.ts. `frame` null = preview before the first Run (the example's number only, never the answer).
 * The number as green digit tiles, snipped digits struck through (the newest gold), the stew as chips newest first,
 * the history line 9875 → 29 → 11 → 2, the lucky digit in gold at the end. The aria-label says what the caption says.
 */
export function GoblinCauldron({ kind, frame, preview, step }: {
  kind: CauldronKind;
  frame: CauldronFrame | null;
  /** Preview only: the example's number and caption. */
  preview?: { name: string; value: number; caption: string };
  /** "step 3 / 13" for the header; omitted in preview. */
  step?: { index: number; count: number };
}) {
  const name = frame?.name ?? preview?.name ?? "num";
  const value = frame ? frame.value : preview?.value ?? 0;
  const caption = frame ? frame.caption : preview?.caption ?? "";
  const label = frame ? describeFrame(frame) : `${caption} In the cauldron: ${name} = ${value}.`;
  const end = frame?.kind === "end";
  const state = !frame ? "" : end ? (frame.outcome === "lucky" ? "lucky!" : frame.outcome === "bad" ? "stopped" : "done") : kind === "spell" ? `round ${frame.round}` : "";
  const stewShown = kind === "spell" || kind === "stew";
  const vars = frame
    ? [
        frame.value !== null && !(end && kind !== "spell" && kind !== "stew") ? `${frame.name} = ${frame.value}` : null,
        stewShown && frame.total !== null && !(end && kind === "spell") ? `total = ${frame.total}` : null,
        kind === "divide" && frame.copy && !end ? `${frame.copy.name} = ${frame.copy.value}` : null,
        kind === "divide" && frame.count !== null && frame.count !== undefined ? `count = ${frame.count}` : null,
        end ? `return ${pythonText(frame.returned)}` : null
      ].filter(Boolean).join(" · ")
    : null;
  return (
    <figure className="mq-gc" data-testid="goblin-cauldron" data-kind={frame?.kind ?? "preview"} data-quest={kind} aria-label={label}>
      <div className="mq-gc-head">
        <b>{frame ? "Grizzle's Cauldron" : "Grizzle's Cauldron · example"}</b>
        {step ? <span className="mq-gc-step">step {step.index + 1} / {step.count}</span> : null}
      </div>
      <div className="mq-gc-scene" aria-hidden="true">
        <span className="mq-gc-grizzle"><PixelSprite name="goblin" scale={6} /></span>
        <div className="mq-gc-pot">
          <div className="mq-gc-lbl"><span>{kind === "divide" ? `${name} · kept whole` : name}</span><span>{state}</span></div>
          <div className={`mq-gc-digits${kind === "divide" ? " has-marks" : ""}`} data-testid="goblin-digits">
            <Tiles frame={frame} kind={kind} value={value} />
          </div>
          {stewShown ? (
            <>
              <div className="mq-gc-lbl"><span>the stew · total</span></div>
              <div className="mq-gc-stew" data-testid="goblin-stew">
                {frame && frame.chips === null ? <span className="mq-gc-empty">Name your running total <code>total</code> to see the stew.</span> : frame ? <Stew frame={frame} /> : <span className="mq-gc-empty">empty · total = 0</span>}
              </div>
            </>
          ) : null}
          {kind === "divide" && frame ? <div className="mq-gc-lbl"><span>count = <b className="mq-gc-sum">{frame.count ?? 0}</b></span></div> : null}
          {(kind === "peek" || kind === "snip") && end ? (
            <div className="mq-gc-lbl"><span>return <b className={frame.outcome === "bad" ? "mq-gc-ret is-bad" : "mq-gc-ret"}>{pythonText(frame.returned)}</b></span></div>
          ) : null}
          {kind === "spell" ? (
            <div className="mq-gc-hist" data-testid="goblin-history">
              {(frame?.history ?? [value ?? 0]).map((item, i, all) => (
                <span key={`${i}-${item}`}>{i > 0 ? <span className="mq-gc-arrow"> → </span> : null}<b className={end && i === all.length - 1 && frame?.outcome === "bad" ? "is-bad" : undefined}>{item}</b></span>
              ))}
            </div>
          ) : null}
        </div>
      </div>
      <p className={`mq-gc-say${frame?.off ? " is-off" : end && frame?.outcome === "lucky" ? " is-good" : ""}`}>{caption}</p>
      {vars ? <p className="mq-gc-vars"><code>{vars}</code></p> : null}
      <p className="mq-gc-legend">
        {kind !== "peek" && kind !== "divide" ? <span><i className="mq-gc-key mq-gc-key--just" />just snipped · // 10</span> : null}
        {stewShown ? <span><i className="mq-gc-key mq-gc-key--chip" />peeked into the stew · % 10</span> : null}
        {kind === "peek" || kind === "divide" ? <span><i className="mq-gc-key mq-gc-key--peek" />peeked · % 10</span> : null}
        {kind === "divide" ? <span><b className="mq-gc-yes">✓</b> counted · <b>✗</b> skipped</span> : null}
        {stewShown ? <span>Newest first: % 10 peels digits off the right.</span> : null}
      </p>
    </figure>
  );
}
