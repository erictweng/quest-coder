# Adding a region

Before writing a pack, follow the [Quest authoring and execution guide](QUEST_AUTHORING_GUIDE.md): campaign continuity, shared question cards, verified worked examples and comprehension approval come before registration.

A region is one quest pack: 3 quests and a boss. Since V1 the app and the runner handle any number of regions.

1. **Content:** write `content/server/<slug>.json` (same shape as the Forest), then `npm run build:packs` to write `content/public/<slug>.json`. Challenge ids must be unique across regions (progress is keyed by challenge id).
2. **Register it in four places** (`tests/unit/pack-registry.test.ts` and `runner/tests/test_pack_registry.py` fail until all match `content/`):
   - `lib/public-packs.ts`: import the public pack and add it to `PUBLIC_PACKS` (order = map order).
   - `lib/quests.ts`: import the server pack and add it to `SERVER_PACKS`.
   - `lib/run-contract.ts`: `PACK_CHALLENGE_IDS`.
   - `runner/private_pack.py`: `ALLOWED_PACKS`.
3. **Hidden cases:** add a generator to `HIDDEN_CASE_GENERATORS` in `scripts/private_pack.py`, or drop a `scripts/hidden_cases/<slug_underscored>.py` exporting `hidden_cases(challenge_id, public_inputs, rng)` (no registry edit; see `scripts/hidden_cases/README.md`) (independent oracle, edges first), and add the region to the CI fixture `runner/tests/fixtures/non-production-private-pack.json` (public Run cases only).
4. **Hidden until ready:** `"status": "preview"` keeps a region off the map, Campaigns and Quests (`RELEASED_PACKS`) while it can still be run through the API and tested. Set it to `"validated"` to release it.
5. **Unlock:** the region's first quest lists the previous region's boss in `unlock.requiresQuestIds`. The map shows the lock; the server computes it. A locked question is still gradable from the Quests page as **practice**: `/api/run` returns the real verdict with `practice: true` + `missing` and writes no clear, reward, review, streak day or unlock; hints and the solution are free in practice (stored separately in `practiceRevealed`, no later penalty) (`lib/progress-practice.ts`, rule in `docs/HASHBURY.md` § Practice mode). Nothing to add per region.
6. **Budgets:** binary-search regions use `"budget": {"enabled": true, "unit": "array_open", "failureMode": "hard_fail"}` (lockpicks; see `docs/quest-pack-schema.md`).
7. **Tutorial Island packs** are registered the same way, plus a top-level `"island"` field (`{"kind": "questline", "order": N}` or `{"kind": "side", "after": N}`); they stay off the region chain. Their first quest requires the previous island questline's boss, rewards follow the island scale, and only the island finale gives a Shard. See `docs/TUTORIAL_ISLAND.md`.
8. **Production:** after merging, redeploy the runner (`scripts/deploy_runner_cloud_run.sh`). Cloud Build draws the new region's hidden tests and bakes them in; the deploy smoke fails if `/ready` doesn't list every region.

## Problem sets

A problem set is LeetCode problems shown word for word (no story, no boss), listed only on the Quests page. The first is
`content/server/problems-graphs.json` (LeetCode 200, Number of Islands). Schema: `docs/quest-pack-schema.md` § Problem set
marker and § LeetCode text.

1. **Content:** `content/server/problems-<category>.json` with `"problemSet": {"category": "Graphs"}`, `quests: [...]` and
   no `boss`. Each quest carries `"presentation": "interactive"` plus the structured `leetcode` text, its LeetCode
   signature (`class Solution:` …, `List` works in signatures), open unlocks (`"requiresQuestIds": []`) and its own
   rewards (Medium: 40 XP / 15 Gold, no Shard). Public Run cases: LeetCode's examples plus one small case of your own,
   last (it is the replay case: keep it under ~120 replay events).
2. **Register it** like a region: `lib/public-packs.ts` `PROBLEM_SET_PACKS` (not `PUBLIC_PACKS`: a problem set is not a
   region), `lib/quests.ts` `PROBLEM_SET_PACKS`, `lib/run-contract.ts`, `runner/private_pack.py` `ALLOWED_PACKS`, and the
   CI fixture (public Run cases only). The category's place in the Category filter is `CATEGORY_ORDER` in
   `lib/quest-list.ts`.
3. **Hidden cases:** `scripts/hidden_cases/problems_<category>.py` with an independent oracle, edges first, inside
   LeetCode's constraints. Each case runs in its own worker process: keep a Submit to about 15 cases in total, and prove
   the reference (and a plain recursive solution, when recursion is the common answer) passes on the real runner path
   within the 5.5 s budget (`runner/tests/test_problems_graphs.py` is the model).
4. **Production:** after merging, redeploy the runner, as for a region.

### Importing problems from pylearn

roycekim99/pylearn (MIT, Royce Kim) has the Blind 75 and the rest of the NeetCode 150 with Royce's own wording, named edge
cases and worked solutions. `scripts/pylearn_import/import_pylearn.py` turns one pylearn `Pattern:` into one problem set:

```bash
git clone https://github.com/roycekim99/pylearn ~/src/pylearn && git -C ~/src/pylearn checkout <overrides.PYLEARN_SHA>
uv run --no-project --python 3.13 scripts/pylearn_import/import_pylearn.py --src ~/src/pylearn   # pylearn needs 3.12+
npm run build:packs
PYLEARN_SRC=~/src/pylearn python3 -m unittest runner.tests.test_pylearn_problem_sets   # also proves a re-import is a no-op
```

It writes the server pack, the hidden-case module (pylearn's checks and hand-written expected values), the CI fixture
entry and the two id allowlists. Register a new pattern by hand once (step 2 above) and add it to
`overrides.PATTERNS`. Everything it cannot read from pylearn (LeetCode's method line and difficulty, the comparator,
inputs too big for the runner's 1 MB result, a `too_slow` answer that the large case must fail) is one reviewed entry
per problem in `scripts/pylearn_import/overrides.py`: `skip` with a reason (the importer prints every skip; a
problem another region already teaches is skipped, the game never teaches one twice), `oracle` (a brute force) where
pylearn checks a property rather than a value, `split` for a sweep check (one call per expected item), `drop` for a
check that cannot be one case, `examples: "checks"` when the docstring's examples are multi-line, `cast: "float"`,
and `rewrite` for a line the runner refuses (every rewrite says why). The importer stops on any problem without an entry, and on any
check the worked solution does not pass under the declared grading, and on any worked solution the runner would
refuse (an import, or a builtin outside the runner's namespace). Large cases must fit the runner's 150 KB input cap and 1 MB result
cap (a failed Submit echoes the input, the answer and the player's answer), and the pack its gzipped cap: 64 KiB per
problem for a problem set (48 KiB for a region). Submit's cases run untraced, so a large case needs about 10,000
items before an O(n²) `too_slow` fails on time; the test proves each one does. Plan and progress:
`.hermes/plans/2026-12-25_220000-pylearn-problem-import.md` (local).

