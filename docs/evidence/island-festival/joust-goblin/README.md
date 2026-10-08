# Worker D — Joust + optional Grizzle

## Delivered

- `content/teaching/island-festival/joust-goblin.json`: 12 exact inventory IDs, projected from approved mock batches 06–10.
- `scripts/verify_island_festival_joust_goblin.py`: independent, stdlib-only verifier plus the repository's actual runner; runnable from any working directory. No service, npm install, scratch authoring files, or network required.
- `tests/unit/island-festival-joust-goblin.test.ts`: 19 content/schema/privacy/continuity tests.
- This evidence directory: pinned inventory/protected-byte manifest and actual execution logs.

Explicit projection allowlists strip `workedConcept`, scene `understanding`, and extra example authoring metadata. The only prose change to approved projected fields is the final tournament handoff: it explicitly repeats authoritative passing final Submit gating, the exact approved farewell, boarding/sailing, and the provisional destination label. Original opening actions/captions/timing/props remain intact.

## Executed checks

`python3 scripts/verify_island_festival_joust_goblin.py --json` — exit 0:

- 12 IDs reconciled against the two unchanged packs and pinned inventory manifest, four groups of three.
- 38 public Run cases and 36 existing Worked examples executed with unchanged references via `runner.quest_runner.run_challenge`; value and recursive Python-type equality checked.
- 213 existing visual frames checked; 162 nonempty state frames matched monotonically against independently captured real Python line/return locals.
- 5 additional valid-domain signed/zero guards executed (negative tournament, canceled record, doubling zero, signed tax difference, no qualifying digits). These are verifier-only inputs, not new grading/public cases.
- 12 protected files SHA-256 checked: all five server packs, all five public packs, existing teaching and question cards. At projection time these bytes were compared directly with pinned main `2b68effcf5c3de4af30223ebdf50ae3850bee4c2`. Entire-pack equality covers contracts, signatures, solutions, hints, tests, rewards, and unlocks.
- Strict schema and solution-source leakage scans passed.

`node --test tests/unit/island-festival-joust-goblin.test.ts tests/unit/joust-scroll.test.ts tests/unit/goblin-cauldron.test.ts` — **37 passed, 0 failed, 0 skipped**, including 19 new content tests and existing replay neighbors.

`python3 scripts/build_pack_projections.py --check` — exit 0; generated pack projections unchanged.

Actual stdout is in `reference-verification.txt`, `unit-tests.txt`, and `pack-check.txt`. Reference evidence includes results/types and event counts, not reference source or hidden cases.

## Three-question review groups

| Group | IDs | Content invariants |
| --- | --- | --- |
| 1 | joust-read-the-shout; joust-write-it-down; joust-doesnt-count | Preserve minus signs and text/integer distinction; horizontal list oldest-left/newest-right; vertical scroll is explicitly newest-top; quiet/removal outputs stay empty. |
| 2 | joust-crowd-goes-wild; joust-combo; boss-grand-tournament | Fresh independent scrolls; retain original scores when appending; sum only surviving final scores; zero/negative totals are honest successful reports, not inferred champions. |
| 3 | goblin-peek-last-coin; goblin-snip; goblin-digit-stew | Supplied fresh input, not wallet/prior result; one snip; empty copy means integer zero; single-pass stew does not shrink its total again. |
| 4 | goblin-tax-form; goblin-digits-divide; boss-shrinking-spell | Signed product-minus-sum; original number for every divisor test; count positions including repeats; fresh total per complete shrink round; zero needs no fake stirring. |

## Integration boundary / remaining verification

The content is not an executable progression rule. A owns the shared React tableau/player, runtime success gate, route restoration, actual departure cinematic, and browser verification. This worker did **not** claim UI, keyboard, reduced-motion, screenshot, or actual server Submit verification.

Only `boss-grand-tournament` may hand off to graduation after an authoritative successful final Submit and the real success flow. Story/Worked example/Run must never sail or grant progress. The exact farewell is **“You are ready now. It’s time to set you off.”** followed by boarding/sailing/harbour reveal. `First campaign city` remains provisional; no city identity or new progression gate is introduced.

Every Grizzle entry remains optional. `boss-shrinking-spell` returns to the saved prior main journey, including late visits; it never triggers departure, rewinds the main journey, or gates the tournament. Existing configured rewards/unlocks remain untouched. Runtime guarantees require A's integration tests, not these prose assertions.

No shared UI/runtime source, server pack, public pack, existing teaching/card data, push, PR, or deployment was changed by Worker D.
