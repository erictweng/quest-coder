# Quest authoring and execution guide

**The reusable standard for every new or revised quest and boss.** Write the problem so a child/non-coder can explain it from the picture; verify the algorithm with real execution; let the learner control the pace.

This guide defines the authoring process, player-facing format and acceptance gates. It does not authorize a catalog rewrite, change existing grading contracts, or automatically merge/deploy anything. Use the current pack and validators for exact JSON fields; the older [schema draft](quest-pack-schema.md) is background, not a substitute for executable validation.

## 1. Start with the campaign, not an isolated question

Write one continuous journey:

**Shared purpose → first encounter → next encounter → boss arrival → resolved purpose.**

For each quest, name both its narrative role and the one concept it teaches. Preserve carried objects, locations, relationships and motivations across handoffs. The boss should acknowledge the player's arrival briefly and resolve the original purpose after a successful Submit.

Mini quests need not be smaller copies of the boss. Prefer real, approachable problems that teach different tools needed by it. When using a LeetCode problem, keep its compatible function/class signature, show its LC number as a reference, and write our own wording and artwork. Document approved departures from its bounds. Do not copy third-party statements or editorial text.

Forest example:

- Pip / LC 509: smaller subproblems and base cases; count nests, one squirrel pair per nest.
- Ulla / LC 1137: reuse already computed answers; count this night's arrivals, not all moths ever born.
- Mallow / LC 746: choose the cheaper of two incoming moves; return a cost, not a route.
- Bramblehorn / LC 70: combine the lessons to count climbs to the shrine.

The Heartwood Seed connects the encounters; it does not change the mathematical tasks.

## 2. The player-facing sequence

### A. Opening story — understand the problem

1. **Hook:** show the character doing something interesting or facing a predicament.
2. **Request:** one everyday sentence saying what the player must return.
3. **Rules:** show starting objects, allowed actions, what counts, and what does not.
4. **Limiter:** explain where the input ends, when movement stops, or what bounds the possibilities.
5. **Tiny example:** visible input, allowed actions, exact output and why it is correct.
6. **Handoff:** make the coding task clear; leave implementation vocabulary until the task is understood.

Keep character personality; remove unnecessary complexity from the task. If the plain question cannot stand without the story, rewrite it. A recurrence is not a substitute for explaining what the numbers mean.

**Opening-story controls:** Forest intros currently support Back / Next / Play / Pause, a scene counter, Skip and final-scene Done. Manual navigation pauses on a readable still; Pause holds the current frame; the last scene remains available for review rather than closing automatically. Reduced motion uses still scenes and manual navigation. Other regions have not automatically been migrated to this control set. Reuse this learner-paced pattern when an opening-story rollout is in scope; preserve existing intro timing unless a timing change is approved.

### B. Question card — the coding contract while solving

One data source must feed the combat log, Notebook Question tab and phone Question strip. Do not write three slightly different explanations.

Required card format, in order:

1. **Flavour:** at most one short character line.
2. **In plain words:** what to compute/return in everyday language.
3. **Write:** exact function or `class Solution` method signature.
4. **How it works:** normally 3–4 numbered plain-language rules, including the reason each rule holds, the stopping condition and what to return.
5. **Input:** names, types, bounds and everyday meanings in full sentences.
6. **Output:** exact type and meaning. Disambiguate count versus route, pairs versus individuals, index versus value, new arrivals versus total population.
7. **Example:** an easy public Run case as `call → result`.
8. **Why:** walk that same input's actual numbers to that exact result.

For newly authored content, align the card, `problem.examples[0]` and the first public Run case. A separately approved worked example may use a different input (Ulla's card uses night 4, while her worked example uses night 5); label it clearly and verify both. Do not silently change an existing approved example to enforce this convention.

Explain the task, not the full code solution. A recurrence or tool already explicitly taught by the statement may be named, but do not reveal a one-operation answer as an instruction. Keep code tokens in monospace; do not rely on pixel-font brackets to distinguish lists from calls. Store step text without hardcoded numbering; the renderer numbers it.

Before Run/Submit, the card remains available while coding. Results replace it after execution. If the code changes, show the card above stale results; do not hide the failing case the player is fixing. The phone Question strip keeps the same task reachable above the editor.

### C. Worked example — understand the algorithm

Label it **Worked example**, explicitly separate from the story and **Your run**. It demonstrates a correct algorithm on a small public input, not the learner's current editor contents.

Each scene needs:

- Scene title and short explanation of the operation.
- Relevant input and state before/after the operation.
- A visible change: compare, move, count, store, reuse, return, etc.
- A caption explaining why the operation is valid.
- Exact values with stable labels and an unambiguous final result/type.

Show the concept being taught. A final answer alone does not demonstrate memoization; a memoization example must visibly store and reuse an answer. A loop example must show iterations and state updates, not simply reveal the total.

**Controls are mandatory:** backward and forward scene navigation, Play/Pause where motion is enabled, restart/replay, and a clear way to finish/close. A learner can stop and revisit steps without being forced through autoplay. Reduced motion must retain all information in stills. Preserve keyboard access, focus restoration and readable phone layouts.

Opening or completing a worked example must not overwrite the editor, clear the quest, grant rewards or bypass the Solution gate. Public operations/state are allowed; a complete reference program is not public teaching data.

### D. Your run — understand the learner's actual program

Run/Submit feedback and replay must come from the submitted program. Draw its recorded state, including wrong values, missing marks, early returns, errors and budget stops. Never substitute a reference trace when the learner's code cannot be rendered by a specialized scene; use truthful generic trace feedback instead.

Example: Mallow's replay draws the player's actual `dp` or `memo` marks. A wrong mark stays wrong. Code using two scalar variables need not produce a marks list.

### E. Clear and transition — reward verified correctness

Only a passing authoritative **Submit all** clears a quest and grants configured rewards/unlocks. Run basic and teaching animations never clear it.

Correct `False`, `0`, `-1`, empty strings and empty collections may all pass. Drive success from grading, not truthiness. Pictures must still show the real computed outcome: no invented winner for `-1`, no invented contents for an empty list. If the story needs an additional action to continue, show it as a separate narrative beat after success, not as the function's result.

Mini-quest payoffs lead naturally onward. Boss victory resolves the campaign purpose. Do not change existing rewards, penalties, unlocks or boss content without scoped approval.

## 3. Execution and grading contract

There are three separate execution contexts:

### Authoring execution

Execute the correct reference on public teaching inputs using real Python. Trace meaningful operations and necessary state; independently check the result and its Python type. Where useful, verify with a second simple oracle/enumeration. Save actual verifier stdout.

Do not invent trace events or intermediate values. Python line events describe state before the upcoming line: do not present them as completed operations. Do not associate a new loop input with a stale local from the prior iteration. Snapshot frame locals safely (`copy.deepcopy(dict(frame.f_locals))`) when tracing.

### Run basic

Runs the learner's code on public cases for feedback. The current app uses browser Python when ready, with runner fallback; see [Browser Run](BROWSER_RUN.md). It is not an authoritative clear. Check server/browser parity for execution changes.

The example's input/output must match the actual callable, including class-method entrypoints and return types. Keep a deliberately chosen public replay case; it need not be the first card example.

### Submit all

The app sends the learner's source and challenge identity to the authenticated runner. The server/runner enforces prerequisites, executes the full grading suite, and decides progression. Private cases must remain outside public teaching assets and production client bundles. See [Private runner pack](PRIVATE_RUNNER_PACK.md).

Test references, alternative correct approaches, plausible wrong answers, hardcoded public answers, boundaries and intended slow approaches. Enforce results and declared resource budgets, not a required source-code pattern. A loop is valid when it meets the contract even if the teaching example uses recursion.

If optimization is the lesson, measure it on the real runner:

- Reference and reasonable alternatives pass with margin.
- The naive version passes/fails exactly where the lesson says it will.
- Feedback identifies the real failure (e.g. counted repeated work versus wrong answer).
- Performance requirements and any constraint deviations appear in the statement.

Forest: Pip's plain recursion passes through n=30; Ulla/Mallow's naive recursion passes small Run cases but stops on larger Submit cases with repeated-work feedback. Mallow's approved length cap is 500 to support recursive memoization within the Python stack limit. These are Forest decisions, not universal budget values.

## 4. End-to-end production process

### Gate 1 — inventory and contract

- Read current authoritative main and pin its commit.
- Inventory exact question IDs, campaign order, prerequisites and public examples.
- Record what may change and what must stay unchanged (grading, source, rewards, boss, etc.).
- For new IDs, explicitly document existing-account behavior. Never silently map old clears to a different problem.

### Gate 2 — authoring draft and comprehension

Fill the template below for each question. Review the whole campaign, not just each encounter separately. A non-coder should be able to answer:

1. What am I trying to do?
2. What am I given?
3. What can I do, and what limits me?
4. What exactly must my program return?
5. Why does the small example give that answer?

If these are unclear, fix the goal/rules before adding more lore, jargon or diagrams. Obtain approval of the draft and the next phase.

### Gate 3 — executable teaching design

Run references/oracles, capture real traces, and create story/worked-example scene specifications. Verify values, ordering, types and visual meanings. Keep full source/internal trace metadata in authoring tools, not public artifacts.

### Gate 4 — interactive mockup and comprehension approval

Build a working mockup in actual solve-screen context. Show the story, coding card, worked example, Notebook and payoff separately on desktop and phone. Test the controls and inspect screenshots. A static screenshot or a valid trace alone does not prove a usable animation.

For distributed offline mockups, use allowlisted public data, package local assets only, extract the delivered archive into a fresh directory and test every entry/link. A hidden HTML panel is not a Solution gate if its source is shipped. Seek comprehension approval before app implementation.

### Gate 5 — implementation

- Use the shared card and teaching player, not a separate per-quest interface.
- Modify authoritative server content, then regenerate client projections; do not hand-edit generated packs.
- Register new IDs/regions in every app and runner registry; update private-case generators and non-production fixtures.
- Keep Story, Worked example and Your run as separate states.
- Add independent teaching verification, grading tests and browser regressions.
- When preserving a boss, compare its object against the base and list allowed exceptions rather than claiming byte identity after changing links/hints.

### Gate 6 — verification and evidence

Run the acceptance checklist below against the actual final build. Rerun affected checks after rebasing onto new main. Regenerate recordings after runner-recorder changes. Record executed commands, SHA, versions, pass/fail/skip counts and unresolved limits honestly. Never claim a full suite passed because targeted tests passed or a wrapper command exited successfully.

### Gate 7 — review PR, then separately authorized release

Open a review PR with scope, evidence, compatibility changes and deployment requirements. Approval to build/open a PR does not authorize merge or deployment. New quest IDs, private packs or runner changes generally require the runner release procedure after merge; a front-end-only player change does not. SQL changes require their own migration instructions. Follow [Deployment](DEPLOYMENT.md) and [Adding a region](ADDING_A_REGION.md), not an improvised deployment.

## 5. Copyable authoring template

This is a planning form, not importable pack JSON.

```text
Identity
  Question ID / title:
  Campaign / position / quest or boss:
  Source reference (e.g. LC number) / compatible signature:
  One concept taught / contribution to boss:
  Allowed scope / contracts to preserve:

Story
  Shared campaign purpose / destination:
  Previous encounter → this encounter → next encounter:
  Character / hook / request:
  Starting objects / allowed actions / forbidden actions:
  Limiter / stopping condition:
  Tiny visible example and exact result:
  Opening scenes (picture + caption + duration each):
  Controls / reduced-motion behavior:

Question card (shared on every surface)
  Flavour:
  In plain words:
  Write:
  How it works (3–4 steps):
  Input (names, types, bounds, meanings):
  Output (type, meaning, not-this):
  Example (first public Run case):
  Why (these exact numbers → this answer):

Worked example
  Public input / expected value / Python type:
  Why this input teaches the concept:
  Scene-by-scene operations / state / picture / caption:
  Reference trace and independent verification evidence:
  Controls / final result / no-clear and source-gate checks:

Execution and progression
  Starter / callable / runtime constraints:
  Public Run cases / chosen player replay case:
  Private-case generator / independent oracle:
  Boundary, near-miss and hardcoded-answer tests:
  Correct alternatives / naive behavior / measured budget margin:
  Wrong/error/budget-stop feedback and replay:
  Prerequisites / rewards / assisted-clear rules:
  Success-only transition / boss payoff:
  Existing-account behavior if IDs change:

Review
  Draft approval / mockup approval / implementation scope:
  Changed files / verifier commands / actual results:
  Desktop + phone screenshots / keyboard + accessibility results:
  Known limitations / release requirements / review PR:
```

## 6. Definition of done

- [ ] Campaign continuity and plain-language comprehension approved.
- [ ] Story, card, Notebook, hints, examples and visuals describe the same task.
- [ ] Card example and Why match the first public Run case; distinct worked examples are explicit.
- [ ] Public examples executed and checked for value AND type.
- [ ] Animation operations/state checked against fresh execution; public payloads contain no full reference source/private cases.
- [ ] Forward/backward, pause/play, completion/skip and reduced-motion behavior tested where applicable.
- [ ] Teaching neither edits code nor grants progress; only authoritative passing Submit clears.
- [ ] Correct negative/empty answers and wrong/error replays remain semantically honest.
- [ ] Reference, alternative, naive, boundary and hardcoded-answer grading tests pass as specified.
- [ ] Pack generation, lint/typecheck, unit/runner tests, build and privacy checks run for changed scope.
- [ ] Desktop/phone real browser journey, keyboard/focus, accessibility, captions, overflow and page errors checked.
- [ ] Screenshots inspected; no complete solution exposed in review evidence.
- [ ] Existing-account effects, unverified items and skipped/failed checks recorded.
- [ ] Review PR opened; merge/deploy handled only with separate authorization.

Typical repository checks (add the campaign's own verifier and browser specs):

```sh
npm run build:packs
npm run test:packs
npm run lint
npm run test:unit
npm run test:runner
npm run build
npm run test:privacy
python3 scripts/verify_forest_teaching.py
python3 scripts/verify_tutorial_workflow.py
```

A docs-only update need not rerun application suites; validate links, referenced commands/files and the documentation diff instead. Do not present that as an application test pass.

## 7. Implementation reference map

- Server content and client projections: `content/server/`, `content/public/`, `scripts/build_pack_projections.py`.
- Card renderer/source: `components/solve/question-card.tsx`, `components/solve/question-source.ts`, `components/solve/phone-question-strip.tsx`.
- Shared teaching data/types: `content/teaching/`, `lib/tutorial-workflow.ts`, `lib/tutorial-workflow-content.ts`, `lib/tutorial-cards.ts`.
- Intro player: `components/solve/story-strip.tsx`; Forest-only controls opt in through `sceneControls` in `app/page.tsx`.
- Worked-example player: `components/solve/tutorial-worked-example.tsx`; Bramblehorn also has its existing specialized example.
- Forest drawings/replay: `lib/forest-teaching.ts`, `lib/thorn-replay.ts` and their components.
- Execution: `lib/browser-runner.ts`, `app/api/run/route.ts`, `runner/quest_runner.py`, `runner/private_pack.py`.
- Forest teaching verification: `scripts/build_forest_teaching.py`, `scripts/verify_forest_teaching.py`, `tests/unit/forest-ladder.test.ts`, `tests/e2e/forest-ladder.spec.ts`, `tests/e2e/forest-story-controls.spec.ts`.
- Concrete example and evidence: [Forest ladder](FOREST_LEETCODE_LADDER.md), [Forest evidence](evidence/forest-ladder/README.md), [opening controls](evidence/forest-story-controls/README.md).

These files show current implementations, not permission to broaden an approved change. Prefer extending shared contracts over copying a whole quest-specific player.

## 8. Scaling to many questions

For catalog work, use batches of **three questions per agent**, with a smaller remainder, including bosses and optional questions. Give every batch the same full campaign context, pinned snapshot, schema and source/privacy rules. Use isolated outputs and one owner for shared UI/scaffolding. Carry the same split through drafting, mockups and approved implementation.

The integration owner reruns every verifier, reconciles unique IDs/counts programmatically, checks cross-batch story handoffs and packages one coherent review index. Agent summaries are not execution evidence. Separate approval of the next phase from permission to merge/deploy.
