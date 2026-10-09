# Quest Coder Architecture

## Overview

Quest Coder is a Next.js 16 App Router app (`app/`, `components/`, `lib/`) hosted on Vercel (`vercel.json`), plus a separately deployed Python runner (`runner/`) on Google Cloud Run. Content ships as quest packs: two campaign regions (Forest of Patience, Spun Vault) and five Tutorial Island packs (`content/server/*.json`, registered in `lib/public-packs.ts` and `lib/quests.ts`).

```text
Browser
  -> Run basic: Web Worker + Pyodide + the runner's own engine (advisory only)
  -> Next.js UI and API (Vercel)
       -> Supabase Auth identity + Postgres progress, friends, parties (production)
       -> anonymous HttpOnly session + SQLite progress (local fallback)
       -> /api/run: authenticated HTTP runner client
            -> runner service (Cloud Run)
                 -> strict pack/challenge lookup
                 -> CPython grading process
                 -> normalized result and replay timeline
```

## Runtime boundaries

### Browser

The browser owns the editor, Quest Notebook, result presentation, replay rendering, and optimistic UI state. It receives only the public content projections (`content/public/`) and the public teaching data (`content/teaching/`).

It must not:

- receive private Submit fixtures or expected values;
- grant authoritative clears or rewards;
- unlock a stage after `Run basic`.

### Run basic in the browser (Pyodide)

`Run basic` runs the public cases in the player's browser (details: `docs/BROWSER_RUN.md`):

- `scripts/copy_browser_runtime.mjs` (run by `predev`/`prebuild`) copies Pyodide from the pinned `pyodide` package to `public/pyodide/<version>/`, and `runner/quest_runner.py`, `runner/browser_run.py` and `browser-runtime/run-worker.mjs` to `public/engine/`. Both folders are generated and gitignored; cache headers are set in `next.config.ts`.
- `lib/browser-runner.ts` starts one Web Worker per tab. If Python can't load, Run falls back to the server (`/api/run` with `mode: "run"`).
- The result is advisory: it never clears, rewards, or counts toward the streak. The same engine file runs in both places; `tests/unit/browser-run-parity.test.ts` and `runner/tests/test_engine_portable.py` check it.

### Next.js

Next.js owns:

- request validation through `lib/run-contract.ts` (`mode` is `run` or `submit`; unknown fields are rejected);
- authenticated calls to `QUEST_CODER_RUNNER_URL` (`lib/runner-client.ts`), with per-session rate and runner-time limits (`lib/rate-limit.ts`, `app/api/run/route.ts`);
- Supabase SSR cookie authentication (`lib/supabase/server.ts`, `proxy.ts`, `app/auth/*`: email links and Google sign-in) with server-side `auth.getUser()` verification;
- progress, friends and parties (`lib/progress-store.ts`, `lib/friends-store.ts`, `lib/party-*.ts`, `app/api/*`), with Supabase Realtime "something changed" pings (`lib/realtime.ts`);
- authoritative, idempotent clear and reward writes after passing Submit responses;
- public pack delivery (`app/api/packs/`) and runner readiness reporting (`app/api/health/route.ts`).

`app/api/run/route.ts` never spawns Python and has no grading fallback. Runner failure returns a structured unavailable/timeout response and fails closed.

### Runner service and Cloud Run deploy

`runner/service/app.py` is deployed separately from Next.js. It owns:

- bearer authentication (`QUEST_CODER_RUNNER_TOKEN`);
- strict allowlists for pack, challenge, mode, and request fields;
- request, response, concurrency (`QUEST_CODER_RUN_SLOTS`, default 2), and wall-time limits;
- launching the CPython grading process (`runner/quest_runner_cli.py`, `runner/case_worker.py`) with a minimal environment;
- redacting private Submit arguments and expected values (except the first failed case of a failed Submit, which is replayed and returned in full);
- `POST /v1/runs`, `GET /health`, and authenticated `GET /ready`.

Deploy: `scripts/deploy_runner_cloud_run.sh` (run from Cloud Shell) builds `runner/service/Dockerfile` through `runner/service/cloudbuild.yaml`. The first Cloud Build step generates fresh hidden tests (`scripts/private_pack.py generate-cases-dir hidden-packs`); the image bakes them into `/app/packs` (one `<slug>.json.gz` per region, selected with `QUEST_CODER_PACK_DIR`) and runs as a non-root user. Hidden tests never exist in git (`hidden-packs/README.md`, `docs/PRIVATE_RUNNER_PACK.md`). Locally and in tests the runner reads one bundle from `QUEST_CODER_PRIVATE_PACK_PATH` (the committed non-production fixture is `runner/tests/fixtures/non-production-private-pack.json`). Capacity: `docs/RUNNER_CAPACITY.md`; deployment: `docs/DEPLOYMENT.md`.

### Call budget and `repeated_work` (PR #97)

A challenge's `budget` may use the unit `call` (`absoluteLimit`, default 10,000 in `runner/quest_runner.py`). The engine counts calls to the player's own functions per case and stops the case at limit + 1 with status `repeated_work`, reporting `calls`, `limit` and the most repeated call with its count. The same engine runs in Pyodide and on the runner. The Forest boss (`boss-old-bramblehorn`) uses a 10,000-call budget, so naive recursion passes Run basic and fails Submit fast. UI copy comes from `lib/repeated-work.ts`; tests: `runner/tests/test_call_budget.py`, `tests/e2e/repeated-work.spec.ts`.

### Identity and progress repository

Production requires `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and server-only `SUPABASE_SERVICE_ROLE_KEY` (`docs/SUPABASE_SETUP.md`). Display names are presentation only and never progress keys.

The `ProgressStore` facade selects Supabase only when all three variables are present (partial configuration is rejected). Supabase mutations call service-role-only functions in the `quest_coder` schema (`supabase/migrations/`). Each function creates/locks the user's row before applying an atomic mutation. RLS keys browser reads to `auth.uid()` and browser roles receive no write grants. Drafts use per-challenge revisions and attempts merge by attempt ID, so a delayed tab cannot replace a newer save or erase authoritative progress.

Credential-free local mode (`docs/DATABASE_SCHEMA.md`) uses random opaque session tokens, SHA-256 token hashes in SQLite under `.data/`, `HttpOnly`/`SameSite=Lax` cookies, server-owned clears/reviews/rewards, and client-owned drafts merged without letting the client overwrite authoritative fields. It is for tests and local development, not production.

## Content

- `content/server/<slug>.json`: tracked server content with solutions, hint text, and public Run/replay cases. Source of the projections.
- `content/public/<slug>.json`: browser projection with solutions and hint text removed. `npm run build:packs` writes it (`scripts/build_pack_projections.py`); `npm run test:packs` fails if it is out of sync.
- Hidden Submit cases: generated at deploy time (see above), never tracked.
- Adding a region: `docs/ADDING_A_REGION.md`; pack format: `docs/quest-pack-schema.md`; replay timeline: `docs/timeline-format.md`.

### Tutorial Island teaching workflow and question cards (PRs #95, #96, #98)

- `content/teaching/tutorial-island.json`: worked examples and story beats for all 28 Tutorial Island quests (built by `scripts/build_tutorial_workflow.py`, provenance in `docs/tutorial-workflow-provenance.json`). `scripts/verify_tutorial_workflow.py` replays every trace against Python; `tests/unit/tutorial-workflow.test.ts` pins content hashes in `docs/tutorial-workflow-contracts.json`. Integration contract: `docs/TUTORIAL_WORKFLOW_INTEGRATION.md`.
- `content/teaching/tutorial-island-cards.json`: one plain-language question card per quest (`plain`, `steps`, `inputs`, `output`, `why`), built by `scripts/build_tutorial_cards.py` and validated by `lib/tutorial-cards.ts` (`tests/unit/tutorial-cards.test.ts`).
- `lib/tutorial-workflow-content.ts` validates both files at import; `components/solve/question-card.tsx`, `tutorial-worked-example.tsx` and `tutorial-teaching-scene.tsx` render them in the combat log and Notebook. Teaching data is presentation only, never a grader: clear captions appear only for a real passing runner Submit.
- Island structure and the map: `docs/TUTORIAL_ISLAND.md`, `lib/tutorial-island.ts`. Evidence: `docs/evidence/tutorial-workflow/`, `docs/evidence/tutorial-question-card/`, `docs/evidence/tutorial-card-detail/`.

### Privacy check

`npm run test:privacy` (`scripts/privacy_check.py`) fails closed if:

- a `.private` path, a `hidden-packs/` file other than its README, a `.json.gz` pack, or a generated `public/pyodide/` / `public/engine/` file is tracked;
- any tracked private pack exists other than the labelled non-production fixture, or that fixture holds more than public Run cases;
- a public projection exposes a solution, a Submit suite, or hint text;
- a production client chunk in `.next/static` contains a server-only marker (run after `npm run build`).

## Progression contract

1. `Run basic` uses public cases and is feedback-only.
2. Only a passing Submit may clear a stage.
3. A first clear grants the configured reward once.
4. Each clear unlocks exactly the next stage.
5. Completed stages remain replayable.
6. A region's final boss produces campaign completion.
7. Refresh restores the session, clears, attempts, drafts, and rewards.

## Result contract

The UI and runner distinguish:

- `compile_error`
- `runtime_error`
- `wrong_answer`
- `passed`
- `over_budget`
- `loop_guard`
- `off_end_read`
- `repeated_work` (a `call` budget ran out: the player's functions were called too often, e.g. recursion without a memo)
- `internal_error`
- boundary failures such as `runner_unavailable`, `runner_timeout`, and `queue_full`
- `source_blocked`: not a timeline and not an attempt. The code broke the challenge's source rule (`grading.forbid`,
  e.g. no dividing) and nothing ran; the page marks the spot and records no attempt, and `/api/run` returns before the
  streak day, clear and rewards (`lib/grading.ts`, `docs/timeline-format.md`)

Each visible failure provides a diagnosis and one next action without exposing the full solution.

Answers are compared type-exactly (`True` is not `1`, a tuple is not a list) under the challenge's pack-declared
grading contract: exact by default, or any-order groups, distinct answers, index pairs, a group partition checked
against the input, or a Codec round trip graded in two fresh workers. See "Grading contract" in
`docs/quest-pack-schema.md`; `scripts/audit_runner_verdicts.py` replays every pack under two engines to list verdict
changes (evidence: `docs/evidence/runner-grading-contract/`).

## Repository layout

```text
app/                 Next.js pages, API routes, auth routes, global CSS
components/          UI: map/hub, solve screen, replay scenes, profile, friends, party
lib/                 contracts, runner client, browser runner, stores, game logic
browser-runtime/     Web Worker for Run basic (copied to public/engine/ at build)
content/server/      tracked server packs: no hidden Submit tests
content/public/      browser projections: no solutions, hint text or hidden tests
content/teaching/    Tutorial Island worked examples and question cards (public)
runner/              Python grading engine and CLI
runner/service/      HTTP gateway, Dockerfile, Cloud Build config
runner/tests/        engine/boundary tests and the labelled non-production fixture
hidden-packs/        build-time only (README tracked)
supabase/            migrations and SQL checks
scripts/             projections, private packs, privacy check, deploy, smoke, teaching builders
tests/unit/          node --test unit tests
tests/e2e/           Playwright tests against the production build
docs/                current docs; docs/archive/ holds superseded ones (see its README)
```

## Checks (local gate)

GitHub Actions is not used: the workflows in `.github/workflows/` are kept for reference, but the repo's Actions budget is not paid for, so jobs don't run. Local checks are the gate before merging:

```bash
npm run typecheck      # tsc --noEmit
npm run lint           # tsc with unused locals/parameters
npm run test:packs     # public projections match content/server
npm run test:unit      # node --test tests/unit/*.test.ts
npm run test:runner    # Python engine, call budget, trust boundary
python3 scripts/verify_tutorial_workflow.py   # 28 teaching traces against Python
npm run build          # production build (copies the browser runtime first)
npm run test:privacy   # tracked files, projections, client chunks (after build)
npm run test:e2e       # Playwright, chromium-full (plus :smoke / :accessibility)
```

`npm run test:trusted-slice` chains lint, packs, unit, runner, build, privacy and the three e2e suites. After a deploy, `npm run smoke:deployment` (`scripts/deployment_smoke.mjs`) checks the live app and runner.

If code answers “did the submitted program pass?”, it belongs behind the runner boundary. If code answers “how should the run be shown?”, it belongs in the UI.
