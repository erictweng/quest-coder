# Forest continuity and Bramblehorn teaching

## Story contract

The shared purpose is to carry Wren's last Heartwood Seed to the Heartwood shrine. Pip sends the player to Ulla; Ulla supplies navigation to Mallow after counting journeys; Mallow's complete map supplies the passage to the shrine after its count labels are restored. A returned count is never described as directions or a physical gate key.

- Pip keeps the family winter-store request, chatter, youngest covering their ears, and the empty-tail → 1 → 6 → 8 recursion demonstration. Wren's opening uses a new deterministic picture in the same bounded story strip.
- Ulla retains the approved fixed-cave/counting explanation and personality. Only her arrival connection changes. This does **not** claim to add the separately deferred full memoization worked example.
- Mallow explains the meaning of each map number and returns the requested row from left to right. The illustrated teaching case is row 2, `[1, 2, 1]`, including the row-0 base and previous-row addition. Public Run/replay cases remain unchanged.
- Bramblehorn notices the carried Seed on arrival. His short encounter states the task without destroying stairs. Counting journeys never changes the physical staircase.
- Short transitions appear in the existing successful-Submit completion panel (over the editor on wide screens, so the extra dialogue cannot cover the combat-log controls). The first boss clear plants the Seed in the existing first finale card; rematches use the completion panel's same payoff. Run, wrong Submit, the intro and the worked example cannot plant the Seed.

## Separate worked example

`lib/bramblehorn-example.ts` defines deliberately public teaching data for `n = 3`. `components/solve/bramblehorn-example.tsx` renders the approved tiny staircase with existing production knight/Bramblehorn sprites, stable steps, the three journeys, incoming counts, two labelled program slots and `return 3`.

A **Worked example** button is offered in the boss combat log after the intro. It is manual by default, with Back/Next, optional Play/Pause, Replay and Skip; finishing shows Done. Reduced motion uses complete stills and disables Play. Phone placement follows the existing story overlay, with Escape and a local Tab loop. Desktop placement keeps the compiler usable. The completion/skip preference only changes the button to **Replay worked example**; the example never auto-opens on subsequent visits.

Opening the example pauses submitted replay without changing its cursor/source/results. Closing returns to that exact replay or the illustrated statement. New results and quest changes dismiss the example. It is never passed to the grader or represented as the player's code.

## Boundaries preserved

No IDs, function names, signatures, starters, hints, reference algorithms, grading cases, replay-case IDs, runtime budgets, rewards, unlocks or submitted-code replay files changed. The boss still accepts `1 <= n <= 45`; the ground's empty route is algorithm initialization, not a new public input. No global intro validation/duration limit changed. No Spun Vault or island content changed.

The Python reference is executed by `tests/unit/bramblehorn-example.test.ts`, recording the real pairs `[1,1]`, `[1,2]`, `[2,3]` and independently enumerating all three journeys. Existing content tests were updated for the approved short intro and row-2 teaching case, not relaxed grading limits.

## Verification notes

- Keep narrative transitions clear of both the combat-log controls and reward toasts. Browser bounding-box checks cover the Forest completion panel, including its left edge; checking only `toBeVisible()` misses a half-clipped panel.
- Do not mix Tailwind's independent `translate` utility with a custom `transform` override for this panel. Own its centering in one CSS rule and override that same property at the desktop breakpoint; inspect the optimized build, not only source CSS.
- Dismiss the story/worked example when Run/Submit starts, not only when its result arrives. Otherwise a still-visible story **Skip** can be mistaken for the pending submitted-replay **Skip**.

## Review and release

This is front-end/content presentation work; no runner redeploy or database migration is required. Implementation lives on `feat/forest-campaign-continuity`. Tests and screenshots are recorded separately in the implementation evidence directory; the existing local alternate Playwright config and shot config are not deliverable source.
