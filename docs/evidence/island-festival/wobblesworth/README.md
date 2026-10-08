# Wobblesworth — Worker B evidence

## Delivered

- Five exact approved entries, projected from mock batches 02–04 through the brief's eight-field allowlist. `workedConcept` is deliberately omitted; no source solutions or grading metadata are distributed.
- 26 opening scenes. Internal verification groups remain three quests, then whole-dance + boss.
- Independent verifier: `python3 scripts/verify_island_festival_wobblesworth.py` (stdlib + existing repo runner, no live server or scratch inputs).
- Unit suite: `node --experimental-strip-types --test tests/unit/island-festival-wobblesworth.test.ts`.
- Existing grading regression: `python3 -m unittest runner.tests.test_wobblesworth -v`.

All three commands exited 0; their actual captured stdout/stderr is adjacent. The verifier passes 16 public cases through the real runner, executes 9 existing worked examples against the unchanged reference with Python type checks, and matches 48 frames monotonically to traced locals. The existing 10-test regression also verifies full Submit references, hard-coded-answer rejection, starter failure, replay selection, axis/home mistakes and economy. Seven new content unit tests pass.

The server/public Wobblesworth packs and shared existing teaching/cards retain SHA-256 equality to pinned main `2b68effcf5c3de4af30223ebdf50ae3850bee4c2`. Hashes and exact approved projection hash are in `manifest.json` and executable checks. This work does not alter grading, rewards, unlocks or source packs.

## Integration requirements for A / parent

The content is a specification for the shared live renderer, not a new competing player. No shared runtime/UI files are edited here. Live visual, coordinate-animation, accessibility and browser verification remains with A/parent; these logs do **not** claim browser coverage.

- Counting quests: keep boots stationary. Read-dance opens with the blank card/0 and explicitly switches to the separate URDL/4 card. So-many-lefts opens with UUDR, target L, result 0; its existing worked example remains LRL/target L.
- One-step opening: supplied origin, R, then (1, 0). Mathematical y increases upward. The existing worked example is separately L from origin to (-1, 0); do not reuse that route for the R opening.
- Whole-dance: blank card stays (0, 0), then reset for separately labelled RRUL. Its ordered route is (0, 0) → (1, 0) → (2, 0) → (2, 1) → (1, 1). Existing RLU worked frames remain unchanged and continue after the intermediate home visit.
- Boss opening: fresh UD starts at home, U goes to (0, 1), D finishes at home before True. Do not inherit the previous quest's tile.
- Correct False is success, not homecoming: the existing UDR/R worked examples finish (1, 0), and public LL finishes away. The shared post-Submit renderer must keep the actual computed tile. Invitation is a **separate story beat**, offered “From where he stands”; never use it to teleport or rewrite the computed result.
- Public story review notes deliberately retain approved offline-preview language. A preview must not award progress. Only authoritative passing Submit may enter real success flow; this local boss does not cause island departure.

## Scope

Only the assigned JSON, worker-specific verifier/unit test and this evidence directory are owned by B. No app build, live server, shared-file edits, source-pack edits, push, PR or deploy were performed.
