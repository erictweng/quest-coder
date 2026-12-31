"use client";

import { PixelSprite } from "../medieval/sprites";
import { U, describeMasq, guestState, lineLayout, masqVars, type MasqCase, type MasqFrame } from "../../lib/masquerade-line";
import { pythonText } from "../../lib/python-value";

/** Mask colours: palette tokens only (stone text on each is in MEDIEVAL_TEXT_PAIRS). The Duke's D is gold. */
const MASK_COLOURS = ["var(--mq-amethyst)", "var(--mq-sapphire)", "var(--mq-emerald)", "var(--mq-ember)", "var(--mq-ruby)", "var(--mq-gold)"];
const maskColour = (mask: string) => (mask === "d" ? "var(--mq-gold)" : MASK_COLOURS[Math.abs(mask.charCodeAt(0) * 5) % MASK_COLOURS.length]);

function PassChip({ frame, kase }: { frame: MasqFrame | null; kase: MasqCase }) {
  if (!frame) return kase.mask !== null ? <span className="mq-mb-chip">Counting {U(kase.mask)} masks</span> : null;
  if (frame.single) return <span className="mq-mb-chip">One walk · counting {U(kase.mask ?? "?")}</span>;
  if (frame.pass === 1) return <span className="mq-mb-chip is-gold">Pass 1 · filling the book</span>;
  if (frame.pass === 2) return <span className="mq-mb-chip is-em">Pass 2 · looking for a 1</span>;
  return <span className="mq-mb-chip">One walk · no book</span>;
}

function Line({ kase, frame }: { kase: MasqCase; frame: MasqFrame | null }) {
  const s = kase.guests;
  if (!s.length) return <p className="mq-mb-empty">The ballroom is empty: nobody came.</p>;
  return (
    <ol className="mq-mb-line" aria-hidden="true">
      {lineLayout(s.length, frame).map((item) => {
        if (item.kind === "stretch") {
          return (
            <li key={`s-${item.from}`} className={`mq-mb-stretch${item.walked ? " is-walked" : ""}`} data-stretch={item.walked ? "walked" : "waiting"}>
              <span>{item.from === item.to ? item.from : `${item.from}–${item.to}`}</span>
              <small>{item.walked ? "walked" : "waiting"}</small>
            </li>
          );
        }
        const mask = s[item.index];
        const st = guestState(item.index, mask, frame);
        const cls = ["mq-mb-g", st.cur && "is-cur", st.counted && "is-counted", st.copied && "is-copied", st.uniq && "is-uniq", st.win && "is-win", st.bad && "is-bad", st.twin && "is-twin", st.missed && "is-missed", st.passed && "is-passed", st.marked && "is-marked"].filter(Boolean).join(" ");
        const crowned = st.win || st.bad;
        return (
          <li key={item.index} className={cls} data-testid={`masq-guest-${item.index}`}>
            <span className="mq-mb-crown">{crowned ? <PixelSprite name="prizeCrown" scale={3} /> : st.copied ? <i className="mq-mb-x">✕</i> : null}</span>
            <span className="mq-mb-face" style={{ background: st.copied ? undefined : maskColour(mask) }}>{U(mask)}</span>
            <span className="mq-mb-ix">{item.index}</span>
          </li>
        );
      })}
    </ol>
  );
}

function Book({ frame, kase }: { frame: MasqFrame | null; kase: MasqCase }) {
  if (frame && frame.book === null) {
    return (
      <div className="mq-mb-book is-none" data-testid="masq-book" data-book="none">
        <h4>Tally book</h4>
        <p>No tally book in your code. It only looks at the line itself.</p>
      </div>
    );
  }
  const book = frame?.book ?? (kase.mask !== null ? { [kase.mask]: 0 } : {});
  const entries = Object.entries(book);
  return (
    <div className="mq-mb-book" data-testid="masq-book" data-book={frame?.single || (!frame && kase.mask !== null) ? "count" : "dict"}>
      <h4>{frame?.single || (!frame && kase.mask !== null) ? "Tally · one mask (count)" : "Tally book"}</h4>
      {entries.length ? (
        <ul className="mq-mb-ents">
          {entries.map(([key, value]) => {
            const cls = ["mq-mb-ent", frame?.hot === key && "is-hot", frame?.look === key && "is-look"].filter(Boolean).join(" ");
            const marks = typeof value === "number" && value > 0 ? "|".repeat(Math.min(value, 6)) + (value > 6 ? "+" : "") : "";
            return (
              <li key={`${key}-${frame?.event ?? "p"}`} className={cls} data-key={key}>
                <b>{U(key)}</b>
                <span className="mq-mb-tm">{marks}</span>
                <span className="mq-mb-n">{pythonText(value)}</span>
              </li>
            );
          })}
        </ul>
      ) : <p>Empty. Nobody&apos;s been counted yet.</p>}
    </div>
  );
}

/**
 * Tutorial Island · the Masquerade Ball's replay scene in the combat log: the line of guests (one letter-mask each)
 * over Lady Featherwhistle's tally book (the player's dict). A thin renderer over lib/masquerade-line.ts. `frame`
 * null = preview before the first Run (the example's line, an empty book). Pass 1 inks the changed tally green;
 * pass 2 reads one tally (sapphire) and greys out copied masks with a red ✕; the crown sits over the guest the code
 * returned. The aria-label says what the picture shows.
 */
export function MasqueradeLine({ kase, frame, step }: { kase: MasqCase; frame: MasqFrame | null; step?: { index: number; count: number } }) {
  const n = kase.guests.length;
  const previewCaption = kase.mask !== null
    ? `Example line: ${n} guests. Run your code to watch Lady Featherwhistle count the ${U(kase.mask)} masks.`
    : `Example line: ${n} guests. Run your code to watch Lady Featherwhistle's tally book fill up.`;
  const caption = frame ? frame.caption : previewCaption;
  const label = frame ? describeMasq(frame, kase.guests) : `${previewCaption} Masks in line: ${[...kase.guests].map(U).join(" ") || "none"}. The tally book is empty.`;
  const vars = frame ? masqVars(frame, kase) : "";
  const noBook = frame !== null && frame.book === null;
  return (
    <figure className="mq-mb" data-testid="masq-line" data-kind={frame?.kind ?? "preview"} data-pass={frame?.pass ?? ""} aria-label={label}>
      <div className="mq-js-head">
        <b>{frame ? "The Masquerade Line" : "The Masquerade Line · example"}</b>
        {step ? <span className="mq-js-step">step {step.index + 1} / {step.count}</span> : null}
      </div>
      <PassChip frame={frame} kase={kase} />
      <Line kase={kase} frame={frame} />
      <Book frame={frame} kase={kase} />
      <p className={`mq-js-say mq-mb-say${frame?.off ? " is-off" : frame?.good && frame.kind === "end" ? " is-good" : ""}`}>{caption}</p>
      {vars ? <p className="mq-js-vars mq-mb-vars"><code>{vars}</code></p> : null}
      <p className="mq-js-legend" aria-hidden="true">
        <span><i className="mq-js-key mq-mb-key-cur" />guest now</span>
        {noBook ? (
          <>
            <span><i className="mq-js-key mq-mb-key-bad" />guest your code crowned</span>
            <span><i className="mq-js-key mq-mb-key-twin" />same mask elsewhere</span>
          </>
        ) : frame?.single || (!frame && kase.mask !== null) ? (
          <span><i className="mq-js-key mq-mb-key-match" />counted</span>
        ) : (
          <>
            <span><i className="mq-js-key mq-js-key--read" />tally being written</span>
            <span><i className="mq-js-key mq-js-key--top" />tally being read</span>
          </>
        )}
      </p>
    </figure>
  );
}
