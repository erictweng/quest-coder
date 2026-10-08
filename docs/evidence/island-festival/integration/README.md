# Festival integration evidence

Worker A owns the React scene renderer, clock integration, arrival/departure, Dragon5 projection and all28 harness. B/C/D own the other three story JSON files and their independent verifiers.

## Final review evidence

`FINAL-REVIEW.md` records independent findings and remediation. `final-browser-results.json`/`final-browser.log` supersede the initial integration browser run: 45 passed, one expected unreleased-island skip, zero failures/flakes. `final-spacing-*` records the last phone/desktop SVG label-spacing check. The initial `RESULTS.md`, logs and manifest remain historical; consult the final evidence files for the reviewed implementation.

The approved tableaux now supply hook artwork; later scenes use typed, pure `festivalSceneState` action projections rendered as real React SVG. `festivalPayoff` projects player-facing completion copy rather than printing raw mockup directions.

## Data boundary

- `lib/island-festival.ts`: closed public story schema; final-departure guard requires a passing Submit of `boss-grand-tournament`, independent of result truthiness.
- `lib/island-festival-content.ts`: explicitly registers all four public files (28 IDs).
- `island-festival-art.json`: allowlisted SVG primitives compiled from the approved mock's original tableau drawings. No HTML injection, image underlay, reference source, scripts, external assets or authoring entries. React draws the primitives and uses StoryStrip's `u` to pose moving objects. Actual account editor, question cards, worked examples and grader remain the existing production components.
- No server/public grading packs, old worked-example data, cards, rewards or prerequisites changed.
- Arrival uses a separate per-browser seen key and replay control. Same-quest route canonicalization must not cancel the cinematic: reset it only on actual challenge ID changes.
- Departure follows the real boss reward/finale flow; Run and worked examples cannot open it. Its Done/Skip uses the existing next-quest/campaign navigation. First campaign city remains provisional.

## Commands

```sh
npm ci
python3 scripts/verify_island_festival.py
python3 scripts/verify_tutorial_workflow.py
npm run lint
npm run test:packs
npm run test:privacy
npm run test:unit
npm run test:runner
python3.11 -m unittest runner.tests.test_error_position -v
npm run build
npx playwright test --config playwright.festival.config.ts --project festival-desktop --project festival-phone
```

Browser config is isolated at app 3194 / runner 8814, `.data/island-festival-e2e`, `.data/island-festival-results`. New sign-ins use unique names. API seeding uses real runner Submits, not client progress edits. UI Submit screenshots crop the payoff element; never expose reference source. The main coverage walks every opening scene and every existing worked-example frame, checks cards/Notebook/Solution gate, earned-state preservation, Run/Submit separation, final departure and replay.

Final command results and the screenshot manifest are recorded beside this file. The complete local screenshot set is in `browser/`; representative screenshots are committed explicitly, not the entire generated set.
