import type { ThornState } from "../../lib/thorn-replay";

/** Mallow's thorn steps for the player's own replay: costs from the case, chalk marks exactly as the code wrote them. */
export function ThornSteps({ state }: { state: ThornState }) {
  const { cost, marks, markName, changed, at, window: [first, last], outcome } = state;
  const n = cost.length;
  const positions = Array.from({ length: last - first + 1 }, (_, k) => first + k);
  return <figure className="mq-thorns" data-testid="thorn-steps" data-outcome={outcome?.kind ?? ""} aria-label={state.caption}>
    <div className="mq-thorns__row">
      {first > 0 ? <span className="mq-thorns__more" aria-hidden="true">… {first} below</span> : null}
      {positions.map((k) => {
        const landing = k === n;
        const mark = marks[k];
        return <div key={k} className={`mq-thorns__step${landing ? " is-landing" : ""}${changed === k ? " is-new" : ""}${at === k ? " is-at" : ""}`} style={{ ["--rise" as string]: String(Math.min(k - first, 11)) }} data-testid={`thorn-step-${k}`}>
          <span className="mq-thorns__mark" data-testid={`thorn-mark-${k}`}>{mark === null ? "·" : mark}</span>
          <span className="mq-thorns__block">
            {landing ? <b>landing</b> : <><b>{cost[k]}</b><small>thorns</small></>}
          </span>
          <small className="mq-thorns__label">{landing ? `step ${n}` : `step ${k}`}</small>
        </div>;
      })}
      {last < n ? <span className="mq-thorns__more" aria-hidden="true">{n - last} more …</span> : null}
    </div>
    <figcaption className="mq-thorns__caption" aria-live="polite">{markName ? <span className="mq-thorns__legend">chalk = your <code>{markName}</code></span> : null}{state.caption}</figcaption>
  </figure>;
}
