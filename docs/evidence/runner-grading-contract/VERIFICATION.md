# Verification of the runner grading change

All results below are from real local execution in the isolated `feat/hashbury-runner` worktree. No deployment or migration was performed. No production pack content changed.

| Command / check | Final result |
| --- | --- |
| `npm ci` | exit 0; 0 reported vulnerabilities |
| `npx tsc --noEmit` | exit 0 |
| `npm run lint` | exit 0 |
| `npm run test:unit` | 381 passed, 0 failed, 0 skipped; includes existing browser-run parity and new real-Pyodide grading parity / explicit Codec fallback |
| `npm run test:runner` with Python 3.11.14 on PATH | 214 passed, 0 failed, 0 skipped (119.257 s) |
| `npm run test:packs` | exit 0 |
| Eight additional pack verifier commands below | all eight exit 0 |
| `npm run build` | exit 0 |
| `npm run test:privacy`, after explicit staging of new files | exit 0; all seven public packs and generated production client chunks checked |
| Focused Playwright run using excluded `e2e-hashbury-runner.config.ts` | 21 passed, 0 failed |
| Additional `party-boss.spec.ts` on the same alternate config | 2 passed, 0 failed |
| Maximum Codec probes: 200 messages, each 200 characters, including emoji / delimiters / NUL / newlines | length-tag and fixed-width formats both passed isolated grading **and** traced replay under the 5.5 s total budget (2 checks, 0 failed) |
| `git diff --cached --check` | exit 0 |

The Python 3.11 runner command used a scratch virtual environment (no package install or dependency change). The local default Python 3.9 suite also passed earlier (211 tests at that stage, two version-specific skips); the final 214-test production-minor-version run has no skips. The only changes after the 381-unit / 21-e2e run were the audit-helper correction, its three Python regression tests, and evidence documentation. The complete Python suite and both engine audits were rerun after that correction.

## Pack verifier commands

Each was invoked with `python3 scripts/<name>.py` and exited 0:

- `verify_forest_teaching`
- `verify_island_festival`
- `verify_island_festival_dragon`
- `verify_island_festival_joust_goblin`
- `verify_island_festival_masquerade`
- `verify_island_festival_wobblesworth`
- `verify_spun_vault_teaching`
- `verify_tutorial_workflow`

## Browser scope

The focused run covered `source-blocked` (2), `browser-run` (5), `editor-errors` (2), `repeated-work` (2), `replay-ints` (3), `wobblesworth` (3), `forest-ladder` (1), and `spun-vault` (3). The additional party-boss run covered shared editing and the full submit/reset/failure/win flow through the real runner, including the new source-check request.

Both source-blocked e2e paths verify no attempt, and the browser path uses real Pyodide with a fixture policy injected at the worker-input boundary, not a mocked verdict. Server Submit and browser Run both underline the actual division operator after astral Unicode. Party unit tests verify no submitted head/activity/grade for blocked sources, both participants' dates on allowed submissions, and fail-closed behavior when the source check is unavailable.

Only ports **3171 / 8789** were used; listeners were checked before startup. The local alternate config, database, output, and source-rule pack copy are not committed. No other processes were killed. `trusted-slice` and cross-browser smoke were not run (they hard-code other ports); this is targeted Chromium e2e verification, not a claim that the full browser matrix ran.

## Existing-pack audit

See `README.md` and the three audit JSON files here. All **36 challenges / seven packs** were covered. References passed **111 public + 386 Submit cases = 497/497** on both engines, and all starter verdicts were unchanged. Of **216 variant/mode rows**, 148 stayed identical and 68 deliberately tightened (459 case verdicts): integer/boolean swaps, integer-to-float, tuple-to-list and list-to-tuple. No reference regression. The two Wobblesworth tuple signatures are preserved rather than changing their packs.

## Rollout

After merge, Eric must redeploy the runner **from main through Cloud Shell** using `scripts/deploy_runner_cloud_run.sh`. Deploy the runner first or coordinate app/runner rollout: the app's party boss uses the new server-only `check` mode, and an older runner causes a fail-closed `check_failed` until redeployed. Hidden packs are regenerated during deployment with their signatures and grading contracts. **No database migration.** Codec Run intentionally uses the server; a shared Pyodide interpreter is not treated as two isolated processes. Dedicated Codec/matrix scenes belong to later pack/UI work.

Full local logs are retained in the task's scratch `hashbury-runner-logs` directory; no private generated cases were committed.
