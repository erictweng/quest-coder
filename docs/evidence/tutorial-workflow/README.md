# Tutorial Island implementation evidence

This directory contains real execution logs and screenshots from the isolated implementation worktree, not the approved frozen-underlay mockups. No production deploy or merge was performed.

## Scope

- Exact approved inventory: **28 encounters**, reconciled against the original assignment manifest and the five unchanged server packs (`inventory.json`).
- **68 executed teaching cases, 471 visual frames**. The independent verifier checks results and Python types, final-frame placement, 269 monotonic captured-state snapshots and campaign visual invariants.
- Complete programs, private authoring traces and worker reference scripts are **not** included in the browser teaching payload or this evidence directory. The existing Solution gate remains authoritative.
- The alphabet demonstration is explicitly labeled as an executed teaching expansion, not invented internal steps of Python's `set()`.

## Verified results

- Typecheck, lint, production build, pack projection and built-client privacy checks: passed.
- Node unit suite: **277 passed**; final teaching-specific rerun: **7 passed**.
- Python 3.11 runner suite: **135 passed**, no skips; public teaching verifier also passed on Python 3.9 and 3.11.
- Focused browser suite: **39 passed, 1 expected skip, 0 failures**, in 13.3 minutes. All six new desktop/phone all-28 and keyboard tests passed. The skipped existing test requires an unreleased island; this branch has released island questlines, so its opposite released-state test ran and passed.
- Screenshot inventory verifies **112 local screenshots** for 28 encounters × desktop/phone × worked example/real passing Submit, plus contrast scenes and opening stories. Only source-free teaching screenshots are distributed here.

## Reproduce

```sh
npm ci
python3 scripts/verify_tutorial_workflow.py
npm run typecheck
npm run lint
npm run test:unit
npm run test:runner
npm run test:packs
npm run build
npm run test:privacy
npx playwright test --config playwright.tutorial.config.ts
```

The focused Playwright configuration owns ports **3186/8804**, its own SQLite database and result directory. Do not reuse another checkout's server. It runs the all-28 desktop and phone workflows plus relevant existing Forest, runner, editor and five-campaign regression specs.

## What the checks exercise

- Every public worked case stepped through to its exact typed result, all 28 Notebook explanations and closed Solution gates.
- All 28 real passing UI submissions on desktop and phone; failing Submit and passing Run do not clear.
- Teaching playback leaves editor contents, clears and rewards unchanged; real player replay remains separate.
- Keyboard stepping, pause/replay/end/skip, phone focus trap and return, reduced-motion stills, Axe WCAG checks, fresh-vs-Continue drafts and idle zero-save behavior.
- Browser page errors and horizontal overflow; unchanged pack bytes cover grading, starter/reference/hints, rewards/unlocks, budgets and public replay fixtures.
- Independent unit checks for successful `False`, `-1`, empty and zero outcomes, separate mirror onward story, and approved Joust `['5', '2', 'C', 'D', '+'] → 30`.

## Visual review

The contact sheets show all 28 phone worked-example endpoints. Individual full-resolution screenshots cover real desktop integration, phone Joust, Goblin arithmetic, guest positions, and the `False` / `-1` / empty contrasts. These were opened and visually inspected, not inferred from test success. Long phone diagrams deliberately scroll; return values and playback controls stay pinned. Inspect the full-resolution images for reading copy rather than treating contact sheets as text-legibility evidence.

Earlier verification caught a stale prior-loop conversion label, a test incorrectly expecting a draft on fresh reload rather than Continue, a clipped long example selector, and runner rate limiting during repeated test submissions. The projection/selector/test harness were corrected and rerun; runner policies were not relaxed.

## Limits

This is local Chromium desktop/Pixel-7 emulation and local runner evidence, not a production test or a physical-device signoff. The original system Python 3.9 runner pass skipped two expression-column tests; `runner-python311.txt` reruns all 135 tests on Python 3.11 without skips. No claim is made that this focused run replaces every unrelated repository browser suite, hosted Supabase test or remote CI check. Source-containing Submit screenshots stay local and are intentionally excluded from the distributable evidence.
