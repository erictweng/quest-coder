# Masquerade implementation evidence (Worker C)

## Delivered

- `content/teaching/island-festival/masquerade.json`: six approved records, 30 opening scenes. Exact explicit-allowlist projection of approved mock-batches 04–06; `workedConcept` and reference programs are excluded.
- `scripts/verify_island_festival_masquerade.py`: independently executable from any working directory, using only repository files and Python standard library/product runner. It does not require scratch mockups, a running server, npm or sibling workers.
- `tests/unit/island-festival-masquerade.test.ts`: 13 content, privacy, parity and narrative regression tests.
- `manifest.json`: pinned baseline, 12 protected-file SHA-256 hashes, approved canonical projection hash and two three-question verification groups.

## Actual verification

| Check | Result | Evidence |
| --- | --- | --- |
| Product runner on unchanged references | 19 public cases passed across all six challenges; each configured replay retained | `verifier.log` |
| Existing worked examples | 18 real runner executions and independent native Python value/type checks; 140 frames; 21 monotonically matched captured-state checkpoints | `verifier.log` |
| Approved opening content | 30 scenes validated; each primary example equals the unchanged first public Run case | `verifier.log` |
| Source preservation | All 10 island server/public packs and existing tutorial worked-example/card files byte-identical to `2b68effcf5c3de4af30223ebdf50ae3850bee4c2` | `manifest.json`, `verifier.log` |
| Unit content tests | 13 passed, 0 failed/skipped | `unit.log` |
| Existing Masquerade runner regression | 10 passed, including full Submit references, wrong approaches, unchanged replay, rewards and unlocks | `runner-regression.log` |

No source programs or hidden test values are printed in these logs.

## Three-question group checklist

1. **Mirror / Dukes / Tally:** empty palindrome leaves the enchanted door shut; ordinary entrance is explicitly a separate later handoff, not an invented password or opening-example action. The requested mask may be z, and zero is a valid count. Tally returns the whole dictionary, with no cross-question input dependency.
2. **Every Letter / One of a Kind / Originality:** False retains missing letters. True records readiness only; both keep the wand down during afternoon preparation for midnight. Empty shortlist awards no chair. Boss position 0 can win; -1 means no winner and no selected guest. The sunset joust handoff is independent of prize outcome.

## Integration boundary / remaining verification

Worker A owns the React renderer, all shared files, outcome wiring and browser verification. These data/runner checks do **not** establish visual playback, accessibility, reduced motion or Submit-only payoff behavior. Integration must consume the new conditional success/handoff content instead of the source pack's older unconditional prize/magic-door/spell narrative; source packs deliberately remain untouched. Existing worked-example frames and question cards remain unchanged. No build, server, push, PR or deployment was performed by Worker C.
