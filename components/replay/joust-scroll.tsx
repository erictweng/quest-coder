"use client";

import { PixelSprite } from "../medieval/sprites";
import { describeFrame, type ScrollFrame } from "../../lib/joust-scroll";
import { pythonText } from "../../lib/python-value";

/** The call bar: every call of the day, done ones dimmed by colour (never opacity), the current one gold. */
function CallBar({ calls, current }: { calls: string[]; current: number | null }) {
  return (
    <ol className="mq-js-calls" aria-hidden="true">
      {calls.map((call, i) => {
        const kind = call === "C" ? "C" : call === "D" ? "D" : call === "+" ? "P" : "N";
        const state = current === null ? "" : i < current ? " is-done" : i === current ? " is-cur" : "";
        return <li key={i} className={`mq-js-call mq-js-call--${kind}${state}`}>{call}</li>;
      })}
    </ol>
  );
}

/**
 * Tutorial Island · the Royal Joust's replay scene in the combat log: Herald Pip's Royal Scroll, newest line on top.
 * A thin renderer over lib/joust-scroll.ts. `frame` null = preview before the first Run (the example's calls, blank
 * scroll). C stamps OBJECTION on the top line and tears it off (reduced motion: it's simply gone); D and + highlight
 * the line(s) they read and ink the new line on top. The aria-label says what the picture shows.
 */
export function JoustScroll({ calls, frame, previewLines, step }: {
  /** The day's calls (tournament / shouts), or null for a single-scroll quest. */
  calls: string[] | null;
  frame: ScrollFrame | null;
  /** Preview only: the scroll the example starts with. */
  previewLines?: number[];
  /** "step 3 / 10" for the header; omitted in preview. */
  step?: { index: number; count: number };
}) {
  const lines = frame ? frame.lines : previewLines ?? [];
  const caption = frame ? frame.caption : calls ? `Example day: ${calls.length} calls. Run your code to watch Pip keep score.` : "Example scroll. Run your code to watch Pip change it.";
  const label = frame ? describeFrame(frame, calls) : `${caption} Royal Scroll, top line first: ${lines && lines.length ? [...lines].reverse().join(", ") : "blank"}.`;
  const read = new Set(frame?.read ?? []);
  const newest = lines ? lines.length - 1 : -1;
  const shown = lines ? lines.map((value, index) => ({ value, index })).reverse() : [];
  const callNow = frame?.callIndex ?? null;
  // D and + read the top of the scroll as it was BEFORE the new line went on: name those lines by that position.
  const beforeTop = newest - (frame?.added ? 1 : 0);
  const whyLabel = (index: number) => {
    if (index === newest) return frame?.added ? "new top · scroll[-1]" : "top line · scroll[-1]";
    if (read.has(index)) return index === beforeTop ? "read · was scroll[-1]" : "read · was scroll[-2]";
    return "";
  };
  const vars = frame && frame.lines
    ? `${frame.call !== null ? `call = "${frame.call}" · ` : ""}scroll = [${frame.lines.join(", ")}]${frame.kind === "end" ? ` · return ${pythonText(frame.total)}` : ""}`
    : null;
  return (
    <figure className="mq-js" data-testid="joust-scroll" data-kind={frame?.kind ?? "preview"} aria-label={label}>
      <div className="mq-js-head">
        <b>{frame ? "The Royal Scroll" : "The Royal Scroll · example"}</b>
        {step ? <span className="mq-js-step">step {step.index + 1} / {step.count}</span> : null}
      </div>
      {calls ? <CallBar calls={calls} current={frame ? (frame.kind === "end" ? calls.length : callNow) : null} /> : null}
      <div className="mq-js-scene">
        <span className="mq-js-pip" aria-hidden="true"><PixelSprite name="herald" scale={4} /></span>
        <div className="mq-js-scroll" aria-hidden="true">
          <span className="mq-js-rod" />
          <div className="mq-js-sheet">
            {frame?.kind === "tear" && frame.torn !== null ? (
              <div key={`torn-${frame.callIndex}`} className="mq-js-torn">
                <span className="mq-js-ghost">{frame.torn}</span>
                <span className="mq-js-stamp">OBJECTION</span>
              </div>
            ) : null}
            {lines === null ? <p className="mq-js-empty">Pip can&apos;t find your scroll. Name your list <code>scroll</code> (or <code>stack</code>) to see it drawn.</p>
              : shown.length === 0 ? <p className="mq-js-empty">Blank scroll. The King is waiting.</p>
              : (
                <ol className="mq-js-lines">
                  {shown.map(({ value, index }) => {
                    const cls = ["mq-js-line", index === newest ? "is-top" : "", read.has(index) ? "is-read" : "", frame?.added && index === newest ? "is-new" : ""].filter(Boolean).join(" ");
                    return (
                      <li key={`${index}-${frame?.callIndex ?? "p"}-${value}`} className={cls}>
                        <span className="mq-js-val">{value}</span>
                        <span className="mq-js-why">{whyLabel(index)}</span>
                      </li>
                    );
                  })}
                </ol>
              )}
          </div>
        </div>
      </div>
      <p className={`mq-js-say${frame?.mismatch ? " is-off" : ""}`}>{caption}</p>
      {vars ? <p className="mq-js-vars"><code>{vars}</code></p> : null}
      <p className="mq-js-legend">
        <span><i className="mq-js-key mq-js-key--top" />top line · scroll[-1]</span>
        <span><i className="mq-js-key mq-js-key--read" />lines being read</span>
        <span>Newest on top: Python keeps it at the <b>end</b> of the list.</span>
      </p>
    </figure>
  );
}
