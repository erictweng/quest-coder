# Forest ladder review evidence

Review-only implementation: Pip (LC 509) → Ulla (LC 1137) → Mallow (LC 746) → Old Bramblehorn (LC 70).

## Verified locally

On the implementation rebased onto main commit `1ed8bad`:

- Production build: passed.
- TypeScript lint (`tsc --noEmit --noUnusedLocals --noUnusedParameters`): passed.
- Unit tests: **298 passed**.
- Runner suite: **162 tests, OK, 2 skipped**.
- Pack projection check: passed.
- Privacy check: passed (7 public packs).
- Independent teaching verifier: **29 frames** checked against fresh Python traces; Ulla night 20: **128,287 vs 55 calls**; cards match Run case 1; no reference source in public teaching data.
- `forest-ladder.spec.ts`, `forest-continuity.spec.ts`, `editor-errors.spec.ts` on desktop Chromium and mobile Chromium: **16 passed**. Includes real Run/Submit, unlock continuity, boss worked-example controls/finale, player-code replay, error marking, Notebook, Solution gate, axe checks and overflow assertions.

### Explicit limits

The broader browser run did **not** complete and is not claimed green. Before interruption it reported missing preview elements in Dragon/Goblin scene tests; an earlier broad attempt also encountered other non-Forest scene/story expectations and the runner-boundary test's hardcoded default port. Those are not fixed or classified as proven baseline failures here. The final focused Forest/continuity/editor-error run passed on the rebased code. Remote CI is reported separately on the PR, not inferred from local tests.

## Screenshots

Viewport widths: **1920** desktop, **390** phone. `forest-ladder.spec.ts` produces the evidence through real UI interactions (not mock API results). Screenshots after code entry blur the editor; complete solutions are not exposed in evidence.

Each character has:

- `*-intro-*`: opening story beat.
- `*-intro-mid-*`: character/problem illustration mid-intro.
- `*-coding-*`: shared question card while coding.
- `*-example-*` / `*-example-end-*`: worked-example intermediate state and result.
- `*-notebook-*`: same question in the Notebook.
- `*-clear-*`: success-only Submit payoff.

Additional states: `ulla-slow-*` (counted repeated-work feedback) and `mallow-replay-*` (the player's own chalk marks on thorn steps).

The intro/teaching drawing code ports the approved mockup, including the reviewed nests-per-squirrel-pair correction. Phone screenshots also include the shared Question strip already on main.

## Reproduce

```sh
npm ci
npm run build
npm run lint
npm run test:unit
npm run test:runner
npm run test:packs
npm run test:privacy
python3 scripts/verify_forest_teaching.py
npx playwright test --project=chromium-full --project=mobile-chromium-smoke forest-ladder.spec.ts forest-continuity.spec.ts editor-errors.spec.ts
```

For evidence use `FOREST_LADDER_SHOTS=docs/evidence/forest-ladder` and `FOREST_LADDER_WIDTH=1920` or `390` with `forest-ladder.spec.ts`. Local verification used an untracked alternate-port config (3190 app / 8810 runner) to avoid other worktrees; that config is intentionally not shipped.

No merge or deployment was performed. See `docs/FOREST_LEETCODE_LADDER.md` for the later, separately authorized runner release requirement and existing-account behavior.
