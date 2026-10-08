# Tutorial Island quest-workflow — integration contract

Implementation approval: Eric's Discord message 1557607402440757249. Scope is all 28 assigned encounters, a review PR against main, no merge/deploy. Earlier APPROVED.md authorized mockups only; the later message authorizes this build.

## Base and ownership

- Isolated worktree `/Users/aibert/projects/quest-coder-tutorial-workflow`, branch `feat/tutorial-quest-workflow`, base `c838ea6` (current origin/main). Forest PR #93 is merged into main; #94 is also present. Existing Forest checkout's untracked screenshot config is untouched.
- Parent dispatches batches 01–09 (three IDs each), scratch-only content.json + executable verification evidence. Integrator owns batch 10 (`boss-grand-tournament`), shared app files, normalization, all-28 tests and final PR.
- Workers may retain their semantic authoring schema. The integrator explicitly projects it into the public type below. Do not copy complete authoring objects into browser data.

## Public boundary

`lib/tutorial-workflow.ts` owns typed public presentation data. Browser JSON under `content/teaching/tutorial-island.json` contains only:

- exact ID, hook, everyday goal, rules/limiter, Notebook paragraphs, technique;
- campaign scene kind (`dragon`, `goblin`, `wobble`, `masquerade`, `joust`);
- short story beats (total stays within 10–35 seconds, separate from worked playback);
- public worked cases: explicit arguments, call label, exact typed result, executed-state frames;
- success-only neutral dialogue, plus separately labeled onward story (mirror fresh password is not a computed result).

Never include complete source, hidden test cases, internal trace events with source text, hint text, solutions or client grading. The existing Solution endpoint, confirmation, assistance and reward policy remain authoritative. Public operation descriptions and data values are allowed. Python booleans/tuples/empty collections keep explicit display/type labels instead of JS truthiness or JSON-only formatting.

## Trace contract

Public `TeachingCase`: `{label, input, call, result, resultText, resultType, frames}`.
`TeachingFrame`: `{caption, state, visual, final, resultText?}`.
`state` is a small allowlisted snapshot from real Python execution, not hand-invented runtime locals. `visual` is a typed diagram projection with public objects, labels and optional focus/position/result; explanatory arithmetic must not masquerade as a captured variable.

Each private verifier executes the unchanged current pack reference on public tiny inputs, checks value AND Python return type, captures `deepcopy(dict(frame.f_locals))`, and relates every exported computational frame to a real before-line or return event. Input snapshots are deep-copied before mutating functions run. Expanded teaching programs must be explicitly identified and checked independently against the reference. No synthetic runtime events for builtins. Integrator reruns all batch verifiers and checks exact IDs, trace/visual consistency and unchanged pack contracts.

## Production integration

Use actual Tutorial Island solve surface and shared stone/oak controls, not frozen Forest screenshots or copied batch HTML. Optional Worked example replaces the combat-log content; phone uses the existing story overlay pattern with focus trap/return. Story, Worked example, and Your run are distinct. Playback has Back, Next, Play/Pause, Replay, End and Skip; reduced motion retains every still and never auto-advances. Controls only alter local teaching state and a seen marker, never progress/rewards/editor text/player replay.

Existing replay scenes/art remain authoritative for real executed player runs. New teaching diagrams reuse production sprites and campaign metaphors: Marigold and pouch/chest tally, Grizzle's digit tiles/cauldron, Wobblesworth's home grid/card, Featherwhistle's mirror/guest line/book/alphabet, Pip's newest-first scroll. Do not flatten them into generic state tables.

Success dialogue is rendered only after verified passing Submit, never Run/example or truthiness. Actual displayed replay result determines any payoff illustration: False stays away, -1 awards nobody, empty remains visibly empty. Mirror fresh password is a separate story beat after the computed empty result. Goblin stays optional.

## Verification and evidence

Required before PR: all 28 inventory reconciliation; untouched grading/starter/reference/hints/rewards/unlocks/runtime/public Run/replay; independent Python traces; typecheck/lint/unit/runner/pack/privacy/build; all-28 desktop+phone browser behavior plus affected existing specs; keyboard/reduced motion, focus return, idle zero-PUT persistence, exact negative/empty payoffs, source gate, no console errors/overflow. Capture real screenshots and inspect them. Use isolated app/runner ports 3186/8804, `.data/tutorial-workflow-e2e` database and `.data/tutorial-workflow-results`; do not touch other workers' servers. Real logs/screenshots live in `.data/tutorial-workflow-evidence` (not shared Playwright-cleared results).

No partial catalog may be reported complete, pushed as the finished feature, or submitted for review. Record blockers and staged progress explicitly.
