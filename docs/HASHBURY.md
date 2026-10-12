# Hashbury (Region 1 · Arrays & Hashing)

Hashbury is a market town laid out like a hash map. Story, bosses and decisions: `.hermes/plans/2026-10-07_arrays-hashing-region.md`.
Approved map mockup (v2): `~/.hermes/cache/scratch/qc-hashbury/map/mockup.html`.

## Status

All nine errand packs are **released** (`"validated"`, `content/server/hashbury-<npc>.json`, n = 1-9: 24 teaching
quests + 9 bosses, challenge ids and order as in the approved scene files). Releasing errand 9 switched the Spun Vault:
it now opens from the Hashbury finale (Old Ned's boss), and the Forest of Patience is a side quest. Errand 9's boss card
reads "Next in Hashbury: The keeper's ledger." (Eric's call, 2026-10-11).

- Editors open blank (the def line only). Fill-in lines (`# ✏️ your line here`) are Tutorial Island only: Hashbury has
  no fill-in help (DECISIONS.md, 2026-10-12).
- The player card's "bosses defeated" counts Hashbury's 9 bosses with the discovered regions' bosses.

- Each challenge's first public Run case is the scene card's example (= the worked example) and is the replay
  (`replayCaseId`); `scripts/private_pack.py` copies the pack's replay choice into the private pack.
- Grading proof per errand: `runner/tests/test_hashbury_<npc>.py` on the shared harness
  `runner/tests/hashbury_grading.py` (fresh hidden cases, isolated workers: the reference passes Run and Submit,
  plausible wrong answers fail, every case stays within the card's `inputs`).
- Any-order answers use the grading comparators (Teams for the Mail Run `group_partition`, The Scrambled Mail
  `unordered_groups`, The Tavern Menu Board `unordered_distinct`, Exact Change `unordered_pair`); Sir Coo's boss is a
  Codec round trip; Chef Pepperpot's boss forbids division.
- On a test server (`QUEST_CODER_TEST_PACKS_DIR`), a test errand stands in for the registered errand with the same n
  (`lib/quests.ts`), so the fixture errands (n = 1, 2) keep their own chain.

## The map

- **The world is 1,120 px wider, to the west.** `lib/world-map.ts`: `GRID_W` 330 → 470 (`WORLD_W` 3760 × 1600). Every
  existing slot (`REGION_SLOTS`, `ISLAND_SLOT`, `FOG_SIGNS`) moved by `SHIFT` = +1120, and the old terrain formulas run on
  `x - SHIFT_CELLS`, so the Forest, the peaks, the bay and Tutorial Island look as they did. New in the west: a thin sea
  strip, a river arm (off the old river, down between Hashbury and the woods, along the south wall, a flood pool at
  Old Ned's Ferry) and the `??? Fens` fog sign. Terrain stays seeded and deterministic.
- **Hashbury always clears its own patch of fog** (it is drawn whether or not the player has started it).
- **Town geometry** (`lib/hashbury.ts`, world px): walls x 456-1304, y 496-1144 with towers; east gatehouse facing a
  bridge to Haven Town; the main avenue (y 808-840) is the array; Lane k sits at x = 1120 − 72k, even lanes run north,
  odd lanes south; Lane 5 is "full" (houses on both sides) and its boss, Old Ned's Ferry, is outside the south gate by
  the flood pool.
- **Lanes = buckets.** `laneFor(key)` = (alphabet number of the key's first letter, A = 1 … Z = 26) mod 9:

  | Lane | Key | Boss | Building |
  | --- | --- | --- | --- |
  | 0 | Rosalind | 8 | Queen's Garden |
  | 1 | Sir Coo | 6 | Pigeon Loft |
  | 2 | Bramble | 1 | Bramble's Ticket Booth |
  | 3 | Chef Pepperpot (C) | 7 | The Gilded Ladle |
  | 4 | Marta | 5 | The Hungry Hog |
  | 5 | Ned | 9 (finale) | Old Ned's Ferry |
  | 6 | Fizzwick | 2 | Fizzwick's Alchemy |
  | 7 | Pennywhistle | 3 | Pennywhistle's Shop |
  | 8 | Quill | 4 | Post Office |

- **Addresses** (`Lane 4, No. 2`): the houses down a lane are numbered like a linked list (`4·1`), and the boss's door
  is the next number. `lib/hashbury-town.ts` plans the town (seeded; a unit test checks the data's `house` numbers
  against the plan).
- **By the east gate:** the Address Office hashing machine, the signpost (Bramble → Lane 2, Fizzwick → Lane 6) and the
  **Town Directory** board (a real button; its card lists name → lane in quest order and the rule).
- **The Cubby Wall** on the avenue: 9 columns, plates 0-8 (the town in miniature).
- **Detail by zoom** (`lodFor` in `home-view.tsx`, `data-lod` on the world): below 0.6 only buildings; 0.6-1.1 adds lane
  plates, the signpost and townsfolk; from 1.1 house numbers and the notes ("Lane 5 is full…", the joke sign).
- **Rendering:** the static town is one SVG (`.hb-town`; each sprite defined once as a `<symbol>`, placed with `<use>`),
  boss buildings and the directory are `<button>`s. Chimney smoke drifts (`.hb-smoke`) unless the player prefers
  reduced motion.
- **States** are shown by colour and a padlock / number / green flag, never by opacity. `HomeView` takes an optional
  `hashbury` map `{ [bossNumber]: { state: "soon" | "locked" | "open" | "cleared", done } }`; missing bosses are
  "soon". The gold "walk straight there" route (east gate → avenue → lane → door) only draws to an **open** boss.
- **Keyboard:** focusing an off-screen stop (Tab) moves the camera to it instead of scrolling the clipped viewport.
  Hashbury cards are `role="dialog"` with `aria-labelledby`; they take focus on open, and Escape or ✕ returns focus to
  the building that opened them.

## Forest of Patience = side quest, Spun Vault = Region 2 (labels only)

`lib/region-art.ts` `regionLabel()`: the Forest's sign, map card and Campaigns row say **Side quest**; the Spun Vault
says **Region 2** (Hashbury is Region 1; numbered packs start at 2).

**The Spun Vault switch is code, keyed on one fact: is errand 9's pack released?** (`hashburyFinaleBossId` in
`lib/region-art.ts`). While it isn't, nothing changes: `discoveredRegions()` opens the Vault only after Old
Bramblehorn, and the server requires Old Bramblehorn for the Vault's first quest. Once it is, the Forest is always open
(side quest), the Vault is discovered after the finale's boss, and the server (`requiredQuestIds` in
`lib/hashbury-errands.ts`) swaps the Vault's Bramblehorn requirement for the finale's boss. Content stays as it is. A
player who already cleared something in the Vault keeps it. The Ned PR needs no logic change.

## Next PRs (one per errand)

Each errand PR only adds data: follow **Add an errand** below. Boss n opens when boss n − 1 is cleared (server-enforced);
with the finale released the Vault's unlock moves to it (already coded, see above).

## Add an errand (backend checklist)

One errand = one quest pack: its teaching quests (2 or 3, per the manifest) then its boss. Nothing else in the engine,
progress, unlock or map code changes. Numbers below are the approved split (DECISIONS #4, B12 `rewards.md`).

**1. Server pack** `content/server/hashbury-<npc>.json` (shape of any region pack, e.g. the Forest):
- `"slug"` / `"id"`: `hashbury-<npc>` (e.g. `hashbury-bramble`). Challenge ids are the manifest's
  (`hashbury-bramble-771`, …, `boss-bramble-217`) and must be unique across all packs.
- `"hashbury": { "n": <1-9> }`: exactly this, the errand = boss number in `lib/hashbury.ts` `HASHBURY_BOSSES`. Never
  together with `"island"`.
- `"status": "preview"` first (gradable through the API, hidden from players), `"validated"` to release.
- `unlock.requiresQuestIds`: **in-errand only**. Quest 1 → `[]`; quest k → `[quest k−1]`; boss → all its quests.
  Never name another errand's boss: the server adds "errand n's quest 1 needs errand n−1's boss" itself, and a
  cross-pack id fails the registry test.
- `rewards` per challenge (Shard on the boss only; `registryProblems` checks it):

  | Errand class | Quest 1 | Quest 2 | Quest 3 | Boss |
  | --- | --- | --- | --- | --- |
  | Easy, 3 quests (Bramble, Fizzwick, Pennywhistle) | 12 XP / 4 Gold | 15 / 5 | 18 / 6 | 105 / 35 / 1 Shard |
  | Medium, 3 quests (Marta, Pepperpot, Rosalind) | 25 / 8 | 30 / 10 | 35 / 12 | 210 / 70 / 1 Shard |
  | Medium, 2 quests (Quill, Sir Coo, Ned) | 40 / 13 | 50 / 17 | — | 210 / 70 / 1 Shard |

- `tests.run` (public, also the replay) and `replayCaseId`; never `submit` (hidden cases live only in the runner).
- `grading` where the problem needs it (any-order, Codec round trip, source rules): see `docs/quest-pack-schema.md`.

**2. Projection:** `npm run build:packs` writes `content/public/hashbury-<npc>.json`.

**3. Registry lines** (in errand order, after every other region; `tests/unit/pack-registry.test.ts` and
`runner/tests/test_pack_registry.py` fail until all agree with `content/`):
- `lib/public-packs.ts`: import the public pack, append to `PUBLIC_PACKS`.
- `lib/quests.ts`: import the server pack, append to `SERVER_PACKS`.
- `lib/run-contract.ts`: `PACK_CHALLENGE_IDS["hashbury-<npc>"] = [quest ids…, boss id]`.
- `runner/private_pack.py`: `ALLOWED_PACKS["hashbury-<npc>"] = frozenset({…same ids…})`.

**4. Hidden cases:** add `scripts/hidden_cases/hashbury_<npc>.py` defining
`hidden_cases(challenge_id, public_inputs, rng) -> list[(input, expected)]` (independent oracle, edges first, within the
stated constraints; see `scripts/hidden_cases/README.md`). No edit to `scripts/private_pack.py`. Add the pack's public
Run cases (run = submit) to `runner/tests/fixtures/non-production-private-pack.json` for CI.

**5. Scenes:** the UI side (see "Scene player").

**6. Verify** (all must pass):
`npx tsc --noEmit`, `npm run lint`, `npm run test:unit` (registry, `registryProblems`, rewards),
`npm run test:packs`, `npm run test:runner` (Python 3.11), `npm run build`, `npm run test:privacy`, the pack's own
grading tests (reference passes, wrong answers fail), and the hashbury/forest/vault e2e.

**What you get for free:** map state (`hashburyStates`), Start/Continue target (`hashburyStartTarget`), plates and the
Town Key (`hashburyKeys`: plates = cleared errand bosses, Town Key = errand 8's boss, per the B12 spine; errand 9 adds the 9th plate), Quests-page rows
(`hashburyQuestRows`), server-computed locks (`/api/run` grades a locked question as practice, see below), rewards from
the pack (no DB change), and for errand 9 the Spun Vault switch.

**Practice mode (Eric, 2026-10-09).** The campaign map keeps its locks, but every question in every region (Hashbury,
Forest, Vault, Tutorial Island) can be opened from the Quests page. A question the player's campaign still has locked is
graded normally by `/api/run` (real runner, real verdict) and the response carries `practice: true` plus `missing` (the
unmet requirement ids, computed on the server from its own `cleared`). A practice Run/Submit writes nothing: no clear,
no XP / gold / shards / skill XP, no plate or Town Key, no review schedule, no activity or streak day, and so no unlock
of later questions or errands. Once the question unlocks it is still uncleared and has to be solved again for credit.
Hints and Show solution stay open in practice (`/api/progress` `open_hint` / `open_solution`), are FREE, and are
REMEMBERED (Eric, rounds 3 + 4). The server decides at the moment of the reveal from its own stored progress
(`practiceState` in `lib/progress-practice-server.ts`, the same answer `/api/run` uses, plus `helpAction` in
`lib/progress-practice.ts`). Practice help is stored in a separate optional `practiceRevealed`
(`{ hints: {id: n}, solutions: {id: true} }`). It is never a multiplier input: `applyClear`, `applyPartyReward`,
`nextReview` and the Supabase reward SQL read only `hintsOpened` / `solutionOpened`. `revealedContent` shows both, so
the text survives reload, autosave and the unlock. After the unlock, help already seen stays free. Only a NEW hint
(index max(recorded, practice) + 1) or a first-time solution is recorded and keeps today's multipliers. The browser
never sends a hint count. The party's boss (the region the player's party is running) is never practice for help,
because the party payout applies the multipliers. Migration `202610170001_quest_coder_practice_revealed.sql` adds
`quest_coder_record_practice_hint` / `quest_coder_record_practice_solution` and replaces `quest_coder_record_hint`
(same signature) with the max(recorded, practice) + 1 rule. Saved
code, notes and the attempt log are the player's own (client-owned) and credit nothing. A party claim is not practice
(party C3: a member's claimed quest counts in the leader's world). The decision lives in one pure function,
`creditPlan` in `lib/progress-practice.ts`, which the run route asks before every write; `isPractice(pack, challenge,
packs, cleared)` in `lib/hashbury-progress.ts` gives the browser the same answer for labels. The run contract rejects
any extra request field, so a browser can't send `practice: false`. The old `409 prerequisite_locked` is gone for
Run/Submit and for help.

**Test-only fixture** (never registered or bundled): `tests/fixtures/hashbury/hashbury-fixture.json` (n = 1, preview,
`hashbury-fixture-a`, `hashbury-fixture-b`, `boss-hashbury-fixture`) and `tests/fixtures/hashbury-chain/` (n = 2, for
the errand chain). Their private packs sit in the CI bundle and are ignored unless the runner runs with
`QUEST_CODER_TEST_PACKS=1`; the app serves them only with `QUEST_CODER_TEST_PACKS_DIR=<abs dir>[:<abs dir>]`
(read at runtime; refused when `VERCEL_ENV=production`). `tests/api/hashbury-fixture.spec.ts` grades them through the
real runner.

## Scene player

Each Hashbury question plays the approved Wave B scene model on the real solve screen:
**story → coding → worked example → payoff → handoff**.

- **Data:** `content/teaching/hashbury/<challengeId>.json` (schema v1; the contract is in that folder's README and in
  `lib/hashbury-scenes.ts`), registered in `content/teaching/hashbury/index.ts`. The validator is fail closed (explicit
  key allowlists at every level, SVG tag/attribute allowlist, no urls/scripts/markup, worked frames 5200 ms, final
  `result` equal to `expected`, the worked example = the card's example). All 33 approved errand files pass it.
- **Rendering:** `components/solve/hashbury-scene.tsx` turns drawings into React SVG elements (text as text nodes);
  nothing from the data is parsed as markup. Moving objects follow the player's clock and are complete at 90 % of a
  frame, so Pause/Back/Next stills are complete. Reduced motion: no Play, every frame a still.
- **Story** uses the shared `StoryStrip` (scene controls, phone overlay, Escape/arrow keys) and plays once per quest per
  browser; ▶ Story replays it. **Coding**: the scene `card` is the question card in the combat log, the Notebook and the
  phone Question strip (`components/solve/question-source.ts`). **Worked example**: opt-in, public example only, never
  clears anything; phone = dialog over the editor (focus trapped).
- **Payoff** (`hashburyPayoff`): only for the runner's passing, non-practice Submit of that quest. Teaching quest →
  tick; boss → stamp + brass plate n of 9 (`hashburyKeys`, after the clear). The Town Key shows on the clear that flips
  `hashburyKeys().townKey` (errand 8, never hard-coded in the UI); the finale (errand 9) shows the 9th plate. A boss's first
  clear shows the finale cards first (card 3 is the town: plate and next errand), then the payoff.
- **Handoff** (`hashburyHandoff`): Continue opens `handoff.nextId` when that quest is released (or previewed) and open;
  otherwise it returns to the map.
- **Map:** `app/page.tsx` builds `hashbury` states, the errand list (pack titles, LC labels, step rewards) and the
  plates/Town Key from real progress (`lib/hashbury-progress.ts`); the card's Start goes to `hashburyStartTarget`.
  Errand packs never join the region chain (`PACKS`). Locks everywhere use the server's rule (`missingRequirements`).
- **Quests page:** Hashbury rows first, as Region 1, in campaign order (`hashburyQuestRows`).
- **Previews:** `/?preview=hashbury` shows preview errands in that tab (like `/?preview=island`).
- **Fixture e2e** (`tests/e2e/hashbury-scenes.spec.ts`, not in the default projects): build with
  `NEXT_PUBLIC_QUEST_CODER_E2E_FIXTURES=1`, start the app with `QUEST_CODER_TEST_PACKS_DIR=<abs>/tests/fixtures/hashbury`
  and the runner with `QUEST_CODER_TEST_PACKS=1`. The spec injects the server's public fixture pack and
  `tests/fixtures/hashbury-scenes/*.json` with `addInitScript`; only that build reads them (Turbopack bundles a `require`
  even behind a dead env check, so fixtures are never imported). Rebuild without the flag before shipping.
- **Practice mode (browser side, addendum 1):** the Quests page lists every released region and opens every question;
  a locked row has a Practice button and says why, in words (`components/solve/practice.ts`). On the solve screen a
  locked question shows "Practice: no rewards or campaign progress until … is cleared on the map." Run/Submit work;
  the response's `practice`/`missing` (server truth) decide the result: a passing practice Submit shows "Practice · not
  counted" and no payoff, tick, plate, key, toasts, finale or handoff, and the browser records no attempt. The map keeps
  its locks (a locked errand's card can't Start). Hints, notes, saved code and the worked example work as usual.
