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
