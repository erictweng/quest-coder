# Run basic in the browser (B1)

**Run basic** grades the public cases in the player's own browser. **Submit** is graded by the runner on the server and is the only thing that grants rewards or counts toward the streak.

## How it works

1. **At build time**, `scripts/copy_browser_runtime.mjs` (run by `predev` / `prebuild`) copies:
   - Python for the browser, from the pinned `pyodide` npm package, to `public/pyodide/<version>/`;
   - the grading engine, `runner/quest_runner.py` + `runner/browser_run.py`, plus the worker `browser-runtime/run-worker.mjs`, to `public/engine/`.

   Both folders are gitignored, and the privacy check fails if anything under them is committed. Cache headers (`next.config.ts`): `/pyodide/*` is immutable (the folder is versioned); `/engine/*` revalidates on every load.
2. **When a signed-in player opens a quest**, `lib/browser-runner.ts` starts one Web Worker per tab. It loads Python and the engine in the background, so the page never freezes.
3. **Run basic** sends the code plus the quest's public data (`entrypoint`, `budget`, `tests.run`, `replayCaseId`, the pack's `runtime`) to the worker. `runner/browser_run.py` calls `run_challenge`, the same function the runner CLI uses, and returns the same result JSON (cases, lockpicks, replay).
4. **While Python is still loading**, the Run button says "Readying the training dummy…" (also announced to screen readers), and the run starts as soon as Python is ready.
5. **Fallback:** if Python can't load (old browser, blocked download, more than 60 s), Run uses `POST /api/run` with `mode: "run"`, as before. The server's Run path stays for this reason.
6. **Runaway code:**
   - Python's own deadline stops loops: without SIGALRM, a tracer checks the clock every 256 events and raises the same `loop_guard`.
   - Code stuck inside one built-in call (for example `sum(range(10**12))`) emits no events. The page then terminates the worker after 7 s, shows "The training dummy stopped your code: it didn't finish in time", and starts a fresh worker.

## One engine, two places

`runner/quest_runner.py` runs unchanged on the server (CPython 3.11, isolated worker processes, rlimits, SIGALRM) and in the browser (Pyodide, Python 3.14). The optional pieces are `resource`, `subprocess`/`bounded_subprocess` and the alarm; the browser path skips them. In-process results go through the same `_sanitize_execution` as worker results, so the shapes match.

`tests/unit/browser-run-parity.test.ts` runs every public quest through both, in real Pyodide (Node) and in `runner/quest_runner_cli.py`, with:
- the reference solution,
- a hard-coded answer,
- a runtime error,
- a syntax error,
- blocked code,
- a full scan (vault),
- an infinite loop (bosses).

It asserts identical results (statuses, answers, lockpicks, replay events), ignoring only timing and the wording of syntax errors, which Python changes between versions.

**Known version difference:** a bare `while True: pass` replays its line numbers differently on 3.11 and 3.14 (bytecode changes). Realistic loops match. Moving the runner image to Python 3.14 would remove the difference.

### Grading contract parity

`browserRunInputs` sends the challenge's `grading` contract and `signature` to the worker, so Run basic applies the
same comparators, exact return types and source rules as the runner. `tests/unit/browser-grading-parity.test.ts`
grades every source in `runner/tests/grading_fixtures.py` (invented, non-production challenges: any-order groups,
distinct answers, index pairs, LC 1282 partitions, the no-division rule incl. emoji before the operator, exact types,
a 100x100 column walk) in Pyodide and in isolated CPython workers and asserts the same verdicts, notes and blocks; for
the Codec round trip it asserts the browser refuses (below) and the runner's verdict. The one allowed difference: for
a division inside an f-string, Python before 3.12 has no operator token there, so the runner underlines the whole
expression instead of the operator (same line, same rule).

**Round trips run only on the runner.** The runner grades encode and decode in two fresh worker processes. The browser
has one interpreter and no subprocesses, so it never grades a round trip: `browserRunInputs` returns null for a
`grading.roundTrip` challenge (Run basic goes to the server, like when Python can't load), `BrowserRunner.run` refuses
one without starting a worker, and the engine itself backstops it (`run_challenge(isolate=False)` raises
`RoundTripNeedsServer`; `browser_run.run_public` answers `{kind: "server_required"}` before running anything, which
the page treats as "use the server"). Tests: `tests/unit/grading.test.ts`, the Codec rows of
`tests/unit/browser-grading-parity.test.ts`, and `RoundTrip` in `runner/tests/test_grading_contract.py`.

**Blocked code** comes back from the worker as `source_blocked`; the page shows it, marks the spot and records no
attempt (`lib/browser-runner.ts` `browserOutcome`). `tests/e2e/source-blocked.spec.ts` checks it in a real browser,
both in Pyodide and through the server fallback.

## What players can see (trust model)

- The engine source, including the list of blocked names, is public now: anything a browser downloads, its owner can read.
- Hidden tests, answers and the runner token never reach the browser. Only the public Run cases are used, and they were already public.
- A player can fake their own Run result. That only fools themselves: rewards, clears and the streak come only from Submit, graded on the runner.

## Streak

`/api/run` records the training day only for `mode: "submit"` (a failed Submit still counts). Run basic, in the browser or through the fallback, doesn't count.

## Measurements (2026-10-02, local production build, Chromium, empty cache, throttled with CDP)

Time from pressing Run basic until the results show:

| Connection | Run right after opening the quest | Run after 20 s of reading | Later Runs |
|---|---|---|---|
| Wi-Fi 50 Mbps / 20 ms | 3.4 s | 0.08 s | ~0.2 s |
| Phone 10 Mbps / 60 ms | 7.5 s | 0.3 s | ~0.2 s |
| Weak 3 Mbps / 150 ms | 21 s | 0.3 s | ~0.2 s |

- Python starts loading when the quest opens, so on most visits it's ready before the first Run.
- These were measured on `next start`, which served the 9.6 MB wasm uncompressed. Vercel serves it brotli-compressed (about 2.8 MB), so real first loads should be the same or faster.
- After the first visit the browser caches `/pyodide/<version>/` (immutable), so only Python's start-up (about 1–2 s) remains.
- Measurement script: `~/.hermes/cache/scratch/b1-measure/measure.mjs` (not committed).
