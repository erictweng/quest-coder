# Forest of Patience: LeetCode ladder

Status: implemented for review; not merged or deployed by this work.

## Approved content

The continuous journey carries Ranger Wren's last Heartwood Seed through Pip's oak, Ulla's lantern moths and Mallow's thorn steps to Old Bramblehorn's shrine.

- **Pip's Nests — LC 509 Fibonacci:** `patience-pip-nests`, `Solution.fib`. Count nests (one squirrel pair per nest). Months 0–6: 0, 1, 1, 2, 3, 5, 8. Plain recursion passes for 0 ≤ n ≤ 30.
- **Ulla's Lantern Moths — LC 1137 Tribonacci:** `patience-ulla-moths`, `Solution.tribonacci`. Count arrivals on night n, not all moths ever born. Night 5 worked example returns 7; the comparison at night 20 is 128,287 forgetful calls versus 55 ledger calls. Naive recursion passes the small public cases but hits the call budget on Submit.
- **Mallow's Thorn Steps — LC 746 Min Cost Climbing Stairs:** `patience-mallow-thorns`, `Solution.minCostClimbingStairs`. Start at step 0 or 1, pay when leaving a step, move one or two steps, finish above the last step. The worked example [4, 9, 2] costs 6. Approved input cap: 500 costs, rather than LeetCode's 1000, to keep recursive memo solutions within the Python stack limit. Naive recursion fails Submit with repeated work; correct loops also pass.
- **Old Bramblehorn — LC 70:** existing boss ID, statement, signature, reference, cases, budget, rewards, story, worked example and finale preserved. Only its prerequisite IDs and two hint callbacks to the retired root quests change.

The approved mockup's intro and worked-example structure is ported into the shared teaching player. Pip's reviewed visual correction puts each squirrel pair in its own nest. Question-card examples match each quest's first public Run case; Ulla's separate worked example remains night 5. Combat log, phone Question strip and Notebook reuse the same question-card data. Complete reference source stays behind the existing Solution gate.

## Implementation map

- Authoritative pack: `content/server/forest-of-patience-climbing-stairs.json`.
- Generated client pack: `content/public/forest-of-patience-climbing-stairs.json` (`npm run build:packs`).
- Public teaching data/cards: `content/teaching/forest-of-patience*.json`.
- Generator: `python3 scripts/build_forest_teaching.py`; traces actual Python execution, publishing only allowlisted state and explanation data.
- Independent verification: `python3 scripts/verify_forest_teaching.py`; rechecks 29 worked-example frames, call trees, repeats, ledger hits, chalk, first-Run examples and source exclusion.
- Pixel drawings: `lib/forest-teaching.ts`, `components/solve/forest-teaching-scene.tsx`.
- Mallow's own-code replay: `lib/thorn-replay.ts`, `components/replay/thorn-steps.tsx`. Draws the player's actual `dp`/`memo`, including wrong marks; it does not recompute a correct answer. Solutions with no tracked marks still have the generic execution trace.
- Grading and regression checks: `runner/tests/test_forest_bramblehorn.py`, `tests/unit/forest-ladder.test.ts`, `tests/unit/thorn-replay.test.ts`, `tests/e2e/forest-ladder.spec.ts`, `tests/e2e/forest-continuity.spec.ts`.

## Existing accounts

The three new IDs start uncleared; no mapping turns retired mini-quest clears into new clears. Previously earned rewards and the boss clear remain. A retained boss clear still reveals the following region, but replaying Bramblehorn requires the new three-quest ladder. A unit regression test pins this behavior.

## Review and eventual release

Screenshots and verification notes live in `docs/evidence/forest-ladder/`.

This is a review-only PR. No production action is part of it. After a separately authorized merge, the new quest IDs/private pack require a runner redeploy from the merged main branch:

```sh
git checkout main
git pull
scripts/deploy_runner_cloud_run.sh
```

Until that later redeploy, the old runner will not recognize the replacement quest IDs. No SQL migration is needed. Existing runner call-budget infrastructure is reused.
