"use client";

import { useReducer } from "react";
import { TWO_SUM_DEFAULT, TWO_SUM_MAX_LEN, TWO_SUM_MIN_LEN, twoSumCheck, twoSumFrames, twoSumPairs, twoSumReduce, twoSumVerdict, type Pair } from "../../lib/playground/two-sum";
import { Caption, IntField, LockedLine, PlaygroundHead, PlaygroundStep } from "./parts";
import { PredictFlap, Verdict } from "./predict-flap";
import { StepControls, useStepTimer } from "./step-controls";

const fmt = (pair: Pair) => `[${pair[0]},${pair[1]}]`;

/** LeetCode 1 · Two Sum: edit nums/target, pick two indices, then watch every pair get tried. */
export function TwoSumPlayground({ compact = false }: { compact?: boolean }) {
  const [s, dispatch] = useReducer(twoSumReduce, TWO_SUM_DEFAULT);
  const { nums, target, picks } = s;
  const frames = twoSumFrames(nums, target);
  useStepTimer(s, 900, dispatch);
  const frame = s.step >= 0 ? frames[s.step] : null;
  const live = frame && !("none" in frame) ? frame : null;
  const pairs = twoSumPairs(nums, target);
  const check = twoSumCheck(nums, target);
  const answer = pairs[0] ?? null;

  const [a, b] = picks;
  const sum = picks.length === 2 ? nums[a] + nums[b] : picks.length === 1 ? nums[a] : 0;
  const maxv = Math.max(Math.abs(target) * 1.6, Math.abs(sum) + 1, 1);
  const pct = (v: number) => `${Math.max(0, Math.min(100, (v / maxv) * 100))}%`;

  return (
    <div className={`mq-pg${compact ? " is-compact" : ""}`} data-testid="playground" data-playground="two-sum">
      <PlaygroundHead compact={compact} sub="change the input, guess, then watch" />

      <PlaygroundStep n={1} title="Input" sub="edit any number or the target">
        <div className="mq-pg-arr">
          {nums.map((value, i) => {
            const state = live && (i === live.i || i === live.j) ? (live.hit ? "hit" : "scan") : s.revealed && pairs.some((p) => p.includes(i)) ? "hit" : picks.includes(i) ? "pick" : "";
            const pointer = live ? (i === live.i ? "i" : i === live.j ? "j" : "") : "";
            return (
              <div key={i} className={`mq-pg-cellw${state ? ` is-${state}` : ""}`}>
                <span className="mq-pg-pointer" aria-hidden="true">
                  {pointer ? `${pointer}${live?.hit ? " ✓" : ""}` : state === "hit" ? "✓" : "\u00a0"}
                </span>
                <div className={`mq-pg-cell${state ? ` is-${state}` : ""}`}>
                  <IntField label={`nums[${i}]`} value={value} onCommit={(v) => dispatch({ type: "set-num", index: i, value: Number(v) })} />
                </div>
                <button type="button" className={`mq-pg-idx${picks.includes(i) ? " is-picked" : ""}`} aria-pressed={picks.includes(i)} aria-label={`Pick index ${i}`} onClick={() => dispatch({ type: "pick", index: i })}>
                  {picks.includes(i) ? <span aria-hidden="true">✓</span> : null}
                  {i}
                </button>
              </div>
            );
          })}
          <div className="mq-pg-row mq-pg-arr__edit">
            <button type="button" className="mq-pg-btn mq-pg-btn--sm" aria-label="Add a number" disabled={nums.length >= TWO_SUM_MAX_LEN} onClick={() => dispatch({ type: "add", value: Math.floor(Math.random() * 21) - 5 })}>
              <span aria-hidden="true">＋</span>
            </button>
            <button type="button" className="mq-pg-btn mq-pg-btn--sm" aria-label="Remove the last number" disabled={nums.length <= TWO_SUM_MIN_LEN} onClick={() => dispatch({ type: "remove" })}>
              <span aria-hidden="true">－</span>
            </button>
          </div>
        </div>
        <div className="mq-pg-row">
          <label className="mq-pg-target">
            <span className="mq-pg-mono">target =</span>
            <IntField label="target" value={target} onCommit={(v) => dispatch({ type: "set-target", value: Number(v) })} />
          </label>
          <button type="button" className="mq-pg-btn mq-pg-btn--sm" onClick={() => dispatch({ type: "random" })}>
            <span aria-hidden="true">🎲 </span>Random valid input
          </button>
        </div>
        <div aria-live="polite" data-testid="pg-constraint">
          {check.kind === "none" ? (
            <p className="mq-pg-warn">
              <span aria-hidden="true">⚠ </span>No two numbers add up to {target}. <b>&ldquo;Only one valid answer exists&rdquo;</b>, so this input could never be a test case.
            </p>
          ) : check.kind === "many" ? (
            <p className="mq-pg-warn">
              <span aria-hidden="true">⚠ </span>
              {check.pairs.length} pairs add up to {target}: <span className="mq-pg-mono">{check.pairs.map(fmt).join(" ")}</span>. <b>&ldquo;Only one valid answer exists&rdquo;</b> rules this input out.
            </p>
          ) : (
            <p className="mq-pg-ok">
              <span aria-hidden="true">✓ </span>Valid LeetCode input: exactly one pair adds up to the target.
            </p>
          )}
        </div>
      </PlaygroundStep>

      <PlaygroundStep n={2} title="Predict" sub="which two indices?">
        <p className="mq-pg-sumline">
          {picks.length === 0 ? (
            "Tap two index tags under the boxes."
          ) : picks.length === 1 ? (
            <>
              <span className="mq-pg-mono">
                nums[{a}] = {nums[a]}
              </span>{" "}
              … pick one more
            </>
          ) : (
            <>
              <span className="mq-pg-mono">
                nums[{a}] + nums[{b}] = {nums[a]} + {nums[b]} = <b>{sum}</b>
              </span>{" "}
              {sum === target ? <b className="mq-pg-good">= target</b> : <span className="mq-pg-mono">≠ target {target}</span>}
            </>
          )}
        </p>
        <div className="mq-pg-scale" aria-hidden="true">
          <b style={{ width: pct(sum) }} />
          <i style={{ left: pct(target) }} />
        </div>
        <PredictFlap revealed={s.revealed} onReveal={() => dispatch({ type: "reveal" })}>
          {answer ? (
            <>
              <p>
                Output: <span className="mq-pg-big">{pairs.map(fmt).join(" or ")}</span> <Verdict good={twoSumVerdict(nums, target, picks)} wrongText="Not this pair." />
              </p>
              {pairs.length > 1 ? <p className="mq-pg-why mq-pg-bad">{pairs.length} answers: the function can&apos;t know which one you want. That&apos;s what &ldquo;exactly one solution&rdquo; protects.</p> : null}
              <p className="mq-pg-why">
                Because <span className="mq-pg-mono">nums[{answer[0]}] + nums[{answer[1]}] = {nums[answer[0]]} + {nums[answer[1]]} = {target}</span>. <span className="mq-pg-mono">[{answer[1]},{answer[0]}]</span> is also accepted (&ldquo;any order&rdquo;).
              </p>
            </>
          ) : (
            <p>
              No valid answer for this input. <span className="mq-pg-why">No pair adds up to {target}.</span>
            </p>
          )}
        </PredictFlap>
      </PlaygroundStep>

      <PlaygroundStep n={3} title="Watch it" sub="what “add up to target” means">
        <StepControls state={s} total={frames.length} dispatch={dispatch} label="Watch every pair get tried" />
        <Caption>
          {!frame ? (
            <>
              Press <b>Play</b> to watch every pair get tried until one adds up to the target.
            </>
          ) : "none" in frame ? (
            "Tried every pair: none add up to the target."
          ) : (
            <>
              Try <code>i={frame.i}, j={frame.j}</code> → <code>{`${nums[frame.i]} + ${nums[frame.j]} = ${frame.sum}`}</code>{" "}
              {frame.hit ? (
                <>
                  = target {target} → return <code>{fmt([frame.i, frame.j])}</code> <span aria-hidden="true">✓</span>
                </>
              ) : (
                <>≠ {target}, keep going</>
              )}
            </>
          )}
        </Caption>
      </PlaygroundStep>
      <LockedLine what="one pass with a lookup table" />
    </div>
  );
}
