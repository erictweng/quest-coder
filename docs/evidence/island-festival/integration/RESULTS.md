# Verified results — Worker A

- `npm ci`: 85 packages, 0 vulnerabilities.
- Lint, pack projection check, public privacy check and production build: passed.
- Unit suite: 347 passed, zero failures.
- Runner suite: 162 tests, OK with two Python 3.9 expression-column skips. Those cases were independently rerun with Python 3.11: all 5 error-position tests passed, zero skips.
- Exact28 content aggregation: all four worker verifiers passed. Dragon5: 24 opening scenes and 14 real-runner public cases. All island server/public packs match pinned main.
- Unchanged teaching verification: 28 IDs, 68 exact Python result/type checks, 471 visual frames, 269 monotonic state checks.
- Final isolated Playwright run: 10 passed, zero failed/skipped, desktop 1920×1080 and Pixel 7 390×844 (`--workers=2`).
- Adjacent Picky Dragon regression: 4 passed, including grading/order/rewards, wrong-answer detection, starter TODO lines and real replay; the new arrival is dismissed through its real Skip controls.
- Browser coverage: every opening scene and worked-example frame; same Question cards in log/Notebook; Solution gate closed; no progress from teaching; real Run versus Submit; every quest's approved payoff; final boss Run cannot depart; reward finale before farewell; boarding/sailing/harbour; replay/Skip without duplicate rewards; draft/earned-state preservation; keyboard, Pause clock freeze, reduced motion, axe, overflow, page errors and idle-save checks.
- Supplemental Notebook/Source gate capture: 4 real desktop/phone screenshots; no reference source visible.
- Screenshot inventory: 256 local PNGs, including every ID × viewport × story/card/worked/payoff. 14 representative screenshots committed; complete set remains in the local evidence folder, listed by SHA-256 in the manifest.

## Fixes found by actual browser execution

1. Same-quest route canonicalization briefly dismissed the new arrival. Cinematic state now resets only when the challenge ID changes; first-entry and replay tests both pass.
2. Legacy absolute-SVG CSS clipped the React stage. A scoped static-position override restores its natural dimensions.
3. Approved longer success text pushed the final reward-card Next button out of the phone viewport. The caption-bearing finale now scrolls within a viewport-bound height; the real phone final-Submit/departure/replay journey passes.

## Scope limits

No push, PR, merge, deployment, runner service changes, pack changes, grading changes or progress migration. Dedicated festival coverage and the Picky Dragon regression ran; the remaining configured neighbouring specs, full default suite, multiplayer and other browser engines did not run here. Destination name remains the approved provisional “First campaign city”; existing navigation is unchanged. Stage shapes derive from the approved mock and are live React/vector art, not a claim of pixel-identical CSS layout. Earlier runs caught implementation failures and a first-open test-helper race (the editor mounted before the intro effect); only the final passing run is reported in browser-results.json.
