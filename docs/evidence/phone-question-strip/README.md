# Phone Question strip · evidence

Local runs on `feat/phone-question-strip` (GitHub Actions is off). Screenshots come from the
`phone Question strip` test in `tests/e2e/tutorial-workflow.spec.ts` (quest `dragon-chests-wanted`).

| File | What it shows |
| --- | --- |
| `phone-collapsed.png` | Pixel 7 390×844: strip above the editor, only the In plain words line |
| `phone-expanded.png` | Same, expanded: the full QuestionCard (keyboard focus ring on the toggle) |
| `phone-typing.png` | Collapsed strip while typing on line 4; the editor did not move |
| `desktop.png` | 1920×1080: no strip, card in the combat log as before |

Results:

- `npm run typecheck`, `npm run lint`: pass
- `npm run test:unit`: 282 / 282 pass
- `npm run build`, `npm run test:privacy`: pass
- `npx playwright test --config playwright.tutorial.config.ts` on the committed head: 38 passed,
  1 skipped, 3 failed. All 8 tutorial-workflow tests (desktop + phone, incl. the all-28 strip check
  and the new strip test) passed. The 3 failures are the `royal-joust` grading tests: `409
  prerequisite_locked`, because that run reused the `.data/tutorial-workflow-e2e` DB from an earlier
  run (the spec uses fixed player names). With the DB moved aside, `royal-joust.spec.ts` passes 5 / 5.
  Not related to this change. An earlier full run on a fresh DB (same app code, before the typing
  shot was adjusted in the spec) gave 41 passed, 1 skipped.
- The skip is `tutorial-island` "no island questline released", which only applies to an unreleased state.
- Strip test, phone + desktop, `--repeat-each=3`: 6 / 6 pass
