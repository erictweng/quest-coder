# Spun Vault teaching — evidence

Branch `feat/spun-vault-teaching`, baseline `main` = `f2382b63ee1017abf763d1b2624fc6cded297708`.
Scope: native implementation + review PR (no merge/deploy). See `REVIEW.md` for the independent review findings and their fixes.

## Final acceptance (release head)

| Check | Command | Result |
| --- | --- | --- |
| Type/lint | `npm run lint` | exit 0 (`lint.log`) |
| Unit | `npm run test:unit` | 369 passed, 0 failed (`unit.log`) |
| Teaching verifier (CI) | `python3 scripts/verify_spun_vault_teaching.py` | 4 IDs, 12 public cases, 203 worked frames, 86 reads; values + Python types, chronological states, read cost/budget, source scan (`content-verifier.log`) |
| Packs / privacy / runner | `npm run test:packs`, `npm run test:privacy`, `python3.11 -m unittest discover -s runner/tests` | exit 0; runner 162 tests OK (`packs.log`, `privacy.log`, `runner.log`) |
| Build | `npm run build` | exit 0 (`build.log`) |
| Browser | `npx playwright test --config playwright.spun-vault.config.ts --project=vault-teaching-desktop --project=vault-teaching-phone --project=vault-neighbours` | **43 passed, 0 failed, 0 flaky, 0 skipped** (`browser.log`, `browser-results.json`) |

`inventory.json` reconciles the four exact IDs against the assignment manifest and lists the 16 screenshots (every ID × desktop 1920×1080 × Pixel 7 × story/worked). Screenshots are taken before any solution is typed; the editor shows starter code only.

Frozen grading contract: `content/server`, `content/public`, `runner/` and `lib/vault-row.ts` are byte-identical to the baseline (46 files hash-checked; pack SHA-256 pinned in `tests/unit/spun-vault-teaching.test.ts` and the verifier).

## Baselines and historical runs

- `baseline-stale-failure-before-fix.log`: the "editing after a failed Submit hides the failing case" regression failing on the pre-fix production build (desktop + phone).
- `main-baseline-forest-continuity.log`: `forest-continuity` "Forest quest transitions…" failing identically on unchanged `main` (`Expected: < 820, Received: 976`) — it still asserted the pre-#107 left-pinned Continue panel. The spec now asserts the centred panel.
- Earlier runs with failures (notebook card lookup, Notebook-toggle occlusion, phone story card horizontal scroll) were fixed and superseded by the final run above; they are not release evidence.

## Not covered

Firefox/WebKit smoke not run locally; hosted CI may be billing-blocked. Public Run cases don't exercise the seam quest's n=1 boundary or Smooth Stretch's right-ordered-half branch, so no worked example shows them (no inputs were invented).
