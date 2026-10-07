# Tutorial Island

For people who can't code yet. A **map category of its own**, apart from the campaign region chain (Forest → Spun Vault → …), labelled **"Recommended for beginners"**. Skippable: the Forest is never locked behind it.

Plan: `.hermes/plans/2026-10-06_tutorial-island.md` (Eric, 2026-10-06). Build order: T1 plumbing → T2 the Joust pack (preview) → T3 the scroll scene → T4 questlines 1–3 + the goblin → T5 release (done) → replay scenes for the Dragon, Wobblesworth, Masquerade and Goblin.

## Structure

- Several questlines (one pack each, up to 5 mini quests + 1 boss), played in order: questline N+1 opens after questline N's boss.
- Optional side bosses, not needed to finish the island; each opens after a given questline's boss.
- A pack joins the island with a top-level `island` field (campaign regions have none):
  - `{"kind": "questline", "order": 4, "finale": true}` — questline 4, the island's last one.
  - `{"kind": "side", "after": 1}` — side boss after questline 1.
- Unlocks still live in content (`unlock.requiresQuestIds`; the server enforces them): a questline's first quest requires the previous **existing** questline's boss; a side boss's first quest requires the boss of the questline it follows. `tests/unit/tutorial-island.test.ts` fails when content and order disagree, and when any campaign quest requires an island quest.
- Pure logic: `lib/tutorial-island.ts` (`splitPacks`, `islandLayout`, `requiredBossFor`, `islandEntries`, `visibleIslandPacks`, `shouldAskStart`).

## Economy

| Questline | XP | Gold | Shards |
|---|---|---|---|
| 1 The Picky Dragon | 60 | 20 | 0 |
| 2 Sir Wobblesworth Walks Home | 80 | 27 | 0 |
| 3 The Masquerade Ball | 100 | 33 | 0 |
| 4 The Royal Joust Scorekeeper (finale) | 120 | 40 | 1 (the island's only Shard) |
| Side boss: The Numerology Goblin (optional, after 1) | 80 | 27 | 0 |

30% to the quests (all different, rising with difficulty), 70% to the boss, like every region. `tests/unit/rewards.test.ts`: campaign bosses give ≥1 Shard; on the island only the finale boss gives one (exactly 1), other island bosses 0; island questline totals match `ISLAND_QUESTLINE_REWARDS` and stay below every campaign region.

## Where it shows

- **Map:** an island in the southern sea with its own sign ("Tutorial Island · Recommended for beginners"), a dock and one flag per questline / side boss; clicking opens a card with the questlines and "Open in Campaigns". It clears its own small patch of fog.
- **Campaigns:** its own section under the regions (dashed card for side bosses); the detail panel is the usual questline view with "Tutorial Island · Questline 4 · Finale".
- **Quests:** island quests are listed with the region "Tutorial Island · <questline>".
- Party play stays campaign-only for now (the server's party region list skips island packs).

### Release (T5)

All five island packs are `status: "validated"`: the island shows on the map, Campaigns and Quests, and new players get the first-login choice. Replays: every island pack has its own combat-log scene (the Joust's Royal Scroll, the Dragon's Marigold's Queue, Wobblesworth's Dance Card, the Masquerade Line, the Goblin's Grizzle's Cauldron); quests a scene doesn't fit keep the generic replay. A future island pack can still be added as `preview` and stays hidden until it's flipped.

### Before release (still applies to `preview` packs)

While no island pack is released (`status: "validated"`), the island is **hidden** everywhere (map, Campaigns, Quests) and new players aren't asked to choose: a "coming soon" island would steer beginners to something they can't play. `/?preview=island` shows preview island packs as if released, in that browser tab only (sessionStorage) — for tests, screenshots and Vercel previews. It reveals nothing a direct `/?quest=<id>` link doesn't already open.

## First-login choice

New players only (nothing cleared, no attempts, no XP), once, and only when an island questline is open: a parchment card (boss-finale style) with **Tutorial Island** (recommended for beginners) or **Jump right in** (the Forest). Island → Campaigns on the island's first open questline; Jump right in → stays on the map with the Forest. Existing players are never asked; both paths stay open afterwards.

The answer is server-owned (`startChoice` in the progress blob, set once, ignored in client saves):

- local mode: `LocalProgressStore.chooseStart`;
- Supabase: `quest_coder.quest_coder_choose_start(p_user_id, p_choice)` — migration `supabase/migrations/202610140001_quest_coder_start_choice.sql` (paste it into the Supabase SQL editor before the island is released). Until it's applied the RPC fails, the app remembers the answer in the browser's localStorage instead and doesn't ask again there.

API: `POST /api/progress {"action": "choose_start", "choice": "island" | "forest"}`.

## Questline 1: The Picky Dragon (T4, released in T5)

`content/server/tutorial-island-picky-dragon.json` (throwaway builder with an oracle check, like the Joust). Mockup: `~/.hermes/cache/scratch/qc-dragon/mockup.html` (approved with all recommended decisions). Skill: Loops. Boss = LeetCode 1672 (Richest Customer Wealth). Marigold the dragon takes only the richest chest; `accounts[i]` is villager i's chest, drawn top to bottom like Python's list.

| Quest | Signature | Teaches | Difficulty | XP / Gold |
|---|---|---|---|---|
| 1 How Many Chests? | `chests_wanted() -> int` | `def` + `return` | 1 | 3 / 1 |
| 2 Count One Chest | `chest_total(chest: list[int]) -> int` | running total `total += pouch` | 1 | 4 / 1 |
| 3 Ooh, Shiny | `richest_total(totals: list[int]) -> int` | biggest-so-far with `if` and `>` (two ✏️ lines) | 2 | 5 / 2 |
| 4 The Whole Queue | `chest_totals(accounts: list[list[int]]) -> list[int]` | nested loops, fresh `total = 0` per chest (two ✏️ lines; `append` pre-written) | 2 | 6 / 2 |
| Boss: The Big Pick | `maximum_wealth(accounts: list[list[int]]) -> int` | all of the above | 2 | 42 / 14 |

- Decisions: ties keep the first chest (`>`); empty pouches (0) appear in Quests 2–4, the boss follows LeetCode (1–100 coins).
- Quest 1 takes no input, so it has no hidden cases (its one case is the whole quest).
- Replay case (`pick-queue`): `[[3,2,1],[1,1,2],[4,1,4],[2,7]]` → 9 (the crown moves to the third chest; the last one ties and doesn't take it). Replayed in Marigold's Queue (below).
- Hidden cases: `dragon_hidden_cases` (single pouch/chest, 50×50 boards, richest last, ties; independent oracle). Runner tests: `runner/tests/test_picky_dragon.py` (references pass, hard-coded examples fail Submit, a count that never restarts per chest fails, unfilled starters fail, `>=` / `sum` / `max` pass).
- Unlocks: Questline 1 is open from the start; the Joust's first quest now requires `boss-big-pick` (the previous existing questline's boss).
- Region files: production bakes one `<slug>.json.gz` per region into the runner image, so the old 64 KiB Secret Manager cap on the whole bundle is gone; each region's file is capped at 48 KiB instead (`REGION_LIMIT_BYTES`, `scripts/private_pack.py`).

### Marigold's Queue scene

The Dragon's replay scene in the combat log (`scene.smallInputMode: "queue"`): pure state in `lib/dragon-queue.ts`, renderer `components/replay/dragon-queue.tsx`, sprites `marigold`, `marigoldEye`, `villager`.

- Marigold above two jars (`total`, `richest`), one row per villager (Bertha, Old Tom, Wyn, Gus, …) with the chest's pouches and a `?` total until it's counted.
- Frames come only from the recording (no runner change: `richest`, `total`, `totals`, `chest`, `pouch` were already tracked). A `read` of `accounts[k]` (Quest 3: `totals[k]`) = chest k steps up. The lines that change `total` (other than back to 0) are the adding lines; each time one runs is one pouch, so a pouch of 0 still counts. One frame per pouch ("Pouch 2: 3 + 2 = 5.") and one compare per chest (~17 frames for the example); `total = sum(chest)` counts a chest in one go.
- Compare captions: `x > richest` → "New richest", her eye slides to that chest; a tie gets its own caption (`9 is not MORE than 9… "I'm loyal."`); `<` → she doesn't look up. A `>=` tie moves her eye as the code did and says so.
- Wrong code is drawn as it ran: a `total` never reset shows a dashed ember carry-over chip (`+6`) and an ember total, caption "total still says 6 from before … Your code never set it back to 0."; the end says what the code returned against the richest chest. True sums only mark where it went wrong.
- Big cases (a failed Submit replays its hidden case): more than 8 chests → only the current and richest rows plus a "+N chests" row; more than 40 pouches → one frame per chest; long chests show a window of 8 coins; the film stays under ~45 s at 1×; a recording cut at the event cap says where it stops.
- Before the first Run: the example queue, nothing counted, no answer. Mini quests reuse it: Q2 one chest, Q3 the eye walking over the given totals (no pouches), Q4 rows with no eye (the `totals` list in the vars line); Q1 keeps the generic replay.
- Fixtures: `tests/unit/fixtures/dragon-queue.json` (real `run_submission(..., mode="run", replay_test=case)` recordings: references, never-reset, `>=` tie, `sum`, 12 chests, a pouch of 0).

## Questline 2: Sir Wobblesworth Walks Home (T4, released in T5)

`content/server/tutorial-island-wobblesworth.json` (throwaway builder with an oracle check). Mockup: `~/.hermes/cache/scratch/qc-wobble/mockup.html` (approved, all recommended decisions). Skill: Strings. Boss = LeetCode 657 (Robot Return to Origin). Dizzy Sir Wobblesworth follows his Dance Card from his doormat at (0, 0); U is y + 1, drawn up the page like a maths graph (the statement says screens often count y downward).

| Quest | Signature | Teaches | Difficulty | XP / Gold |
|---|---|---|---|---|
| 1 Read the Dance Card | `count_steps(card: str) -> int` | `for` over a string's letters | 1 | 4 / 1 |
| 2 So Many Lefts | `count_letter(card: str, letter: str) -> int` | `if` + `==` inside a loop (two ✏️ lines) | 2 | 5 / 2 |
| 3 One Wobbly Step | `take_step(x: int, y: int, step: str) -> tuple[int, int]` | `elif`, x/y, returning a pair (four ✏️ lines; U/D written) | 2 | 7 / 2 |
| 4 The Whole Dance | `walk_path(path: str) -> tuple[int, int]` | x/y updated in a loop from (0, 0) (three ✏️ lines) | 3 | 8 / 3 |
| Boss: Is He Home Yet? | `judge_circle(moves: str) -> bool` | walk + `return x == 0 and y == 0` | 3 | 56 / 19 |

- Pairs: the grader compares `(x, y)` and `[x, y]` the same (both become a JSON list).
- The boss solution walks the card; its explanation shows the counting shortcut (`count("U") == count("D") and …`) as "another way".
- Replay case (`home-detour`): `"UURDDLLR"` → True (he passes the doormat mid-way, walks off, comes back). Replay scene: the Dance Card (below).
- Hidden cases: `wobble_hidden_cases` (blank cards, single steps, a 20,000-step boss card, balanced random cards, a card home on x but one tile off on y; oracle counts letters instead of walking). Runner tests: `runner/tests/test_wobblesworth.py` (references pass, hard-coded examples fail Submit, one-axis checks and "home at any point" fail, swapped U/D fails Quest 3, counting/dict/list styles pass).
- Unlocks: Quest 1 requires `boss-big-pick`; the Joust's first quest now requires `boss-home-yet`. The Joust e2e specs clear every earlier island questline (read from content), so adding Questline 3 needs no spec change there.

## Questline 3: The Masquerade Ball (T4, released in T5)

`content/server/tutorial-island-masquerade.json` (throwaway builder with an oracle check). Mockup: `~/.hermes/cache/scratch/qc-island/ql3-masquerade.html` (approved; Eric's calls M1a, M2b, M3a below). Skill: Dictionaries (and returning early). Boss = LeetCode 387 (First Unique Character in a String). Lady Featherwhistle's masquerade has one rule: wear a mask nobody else wears; the Duke wore a golden D and everyone copied him. The tally book is a dictionary: fill it in one pass, then walk the line again and stop at the first tally of 1.

| Quest | Signature | Teaches | Difficulty | XP / Gold |
|---|---|---|---|---|
| 1 The Mirror Spell (LC 2108, plain quest) | `first_palindrome(words: list[str]) -> str` | return the first match and stop; `word[::-1]` (two ✏️ lines) | 1 | 3 / 1 |
| 2 How Many Dukes? | `count_mask(guests: str, mask: str) -> int` | counting one letter; sets up why the tally book is better (one walk instead of one per mask) | 2 | 4 / 2 |
| 3 The Tally Book | `tally(guests: str) -> dict[str, int]` | dictionaries, `book[mask] += 1` | 2 | 6 / 2 |
| 4 The Spell of Every Letter (LC 1832, plain quest) | `check_if_pangram(sentence: str) -> bool` | `set()`: a guest list where each mask is written once; `len(set(sentence)) == 26` | 2 | 8 / 2 |
| 5 One of a Kind? | `one_of_a_kind(guests: str) -> list[int]` | `range(len(...))`, `s[i]`, tally lookup `== 1` (Quest 3's `tally` is pre-written above) | 3 | 9 / 3 |
| Boss: The Prize of Originality | `first_uniq_char(s: str) -> int` | tally (Q3) + lookup (Q5) + stop at the first (Q1), else -1 | 3 | 70 / 23 |

- Decisions (Eric): M1a Quest 5 returns every one-of-a-kind position (`one_of_a_kind("dadbd") → [1, 3]`); M2b Quest 4 introduces `set()`; M3a Quest 2 stays as a warm-up.
- Quest 2 is difficulty 2 (the mockup said 1): `tests/unit/rewards.test.ts` requires a harder quest to pay strictly more Gold, and Quests 2 and 3 both pay 2 Gold. Rewards are unchanged.
- Dictionaries are graded by content, not key order (`{"d": 3, "a": 1}` == `{"a": 1, "d": 3}`).
- Boss length: up to 20,000 guests (LeetCode allows 100,000). At 100,000 a beginner's `s.count(s[i])` per guest runs past the time limit; at 20,000 it passes in about 0.25 s.
- Replay case (`prize-loveleetcode`): `"loveleetcode"` → 2 (48 events with the reference). Replay scene: the Masquerade Line (below).
- Hidden cases: `masq_hidden_cases` (empty lines, one guest, all copied, the unique guest first / last / after copies of earlier guests, 1,000-guest quest lines, 20,000-guest boss lines; oracle uses `Counter`, never the reference loop). Runner tests: `runner/tests/test_masquerade.py` (references pass, hard-coded examples fail Submit, looking only ahead / one pass / no -1 / returning the letter fail the boss, the last palindrome fails Quest 1, `len(sentence) >= 26` fails Quest 4 on Submit, `count` / `get` / comprehension styles pass).
- Unlocks: Quest 1 requires `boss-home-yet`; the Joust's first quest now requires `boss-prize-originality`.

## Side boss: The Numerology Goblin (T4, released in T5)

`content/server/tutorial-island-numerology-goblin.json`, `"island": {"kind": "side", "after": 1}` (throwaway builder with an oracle check). Mockup: `~/.hermes/cache/scratch/qc-island/side-goblin.html` (approved: G1a, G2a, G3a). Skill: Digits (`%` / `//`, while loops). Boss = LeetCode 258 (Add Digits). Grizzle, Numerology Goblin (licensed, sort of), hates numbers with too many digits: `% 10` is his peek claw, `// 10` his snip claw, the stew in his cauldron is the running total.

| Quest | Signature | Teaches | Difficulty | XP / Gold |
|---|---|---|---|---|
| 1 Peek at the Last Coin | `last_digit(n: int) -> int` | `% 10` | 1 | 2 / 1 |
| 2 Snip! | `drop_last_digit(n: int) -> int` | `// 10` | 1 | 3 / 1 |
| 3 The Digit Stew (LC 2535's digit-sum half) | `digit_sum(n: int) -> int` | `while n > 0` + running total (two ✏️ lines) | 2 | 5 / 2 |
| 4 Grizzle's Tax Form (LC 1281) | `subtract_product_and_sum(n: int) -> int` | two running values; a product starts at 1 (two ✏️ lines) | 2 | 6 / 2 |
| 5 Digits That Divide (LC 2520) | `count_digits(num: int) -> int` | snip a copy, keep the original (two ✏️ lines) | 2 | 8 / 2 |
| Boss: The Shrinking Spell | `add_digits(num: int) -> int` | a loop around the digit-stew loop (`while num >= 10`) | 3 | 56 / 19, no Shard |

- Optional: not needed to finish the island. Opens after Questline 1's boss (Quest 1 requires `boss-big-pick`); nothing requires the Goblin's boss. Listed after the questlines (dashed card / side flag).
- Quest 5 is difficulty 2, not the mockup's 3: `tests/unit/rewards.test.ts` wants a harder quest to pay more Gold, and the approved split gives Quests 4 and 5 both 2 Gold.
- The one-line shortcut `1 + (num - 1) % 9` (num > 0) appears only in the boss's Solution explanation, as "Grizzle's secret", after the loop version (with its `0` guard). The runner test checks no other text shows it.
- Replay case (`spell-9875`): `9875` → 29 → 11 → 2 (three rounds), drawn as Grizzle's Cauldron (below). The runner also tracks `num`, `digit`, `product`.
- Hidden cases: `goblin_hidden_cases` (0, one digit, round tens, 2,147,483,647, multiples of 9, random numbers of every length; Quest 5 numbers never contain a 0; oracle reads the decimal string, never `%` / `//`). Runner tests: `runner/tests/test_numerology_goblin.py` (references pass, hard-coded examples fail Submit, adding the digits only once fails, the shortcut without its 0 guard fails, a missing snip hits the loop guard, product = 0 and checking the snipped copy fail, string/recursion/shortcut styles pass).
- `divmod` isn't available in the runner's builtins, so `q, r = divmod(n, 10)` raises a NameError.

### Grizzle's Cauldron scene

The Goblin's replay scene in the combat log (`scene.smallInputMode: "cauldron"`): pure state in `lib/goblin-cauldron.ts`, renderer `components/replay/goblin-cauldron.tsx`, Grizzle sprite `goblin`.

- Grizzle beside a cauldron holding the number as green digit tiles; the stew (the player's `total`) below as chips, **newest first** (the way `% 10` peels digits off the right) with `= sum`; a history line `9875 → 29 → 11 → 2`.
- Frames come only from recorded var changes (vars are values BEFORE a line ran, so the change at event i was made by the line before it): a number var (`num`, or a working copy `n`) becoming itself `// 10` is a snip, `total` going up is an add; one frame per digit = snip + add in either order ("Peek: 5 into the stew (total 5). Snip! 9875 → 987", the snipped digit struck through in gold). `num` jumping to the stew is a pour ("Pour the stew back in: num = 29. Still 2 digits. Again!"). The editor's replay line follows whichever change ran last. Adding a `0` doesn't change `total`, so a 0 digit goes in with its snip.
- Wrong code is drawn as it ran: "Your code added 987 to the stew, but the last digit of 9875 is 5", "Your stew still holds 29 from the last round: total wasn't set back to 0", and `if` instead of `while` ends on 29 in an ember outline: "Your code returned 29: still 2 digits. The spell stopped after one round (9875 → 29); it has to go again while num >= 10."
- Decisions (Eric): 10a Grizzle's secret one-liner (no loop recorded) gets only a start and an end frame, "Grizzle's secret: no stirring needed."; 11a chips newest first; 12a 10-digit hidden cases keep one frame per digit (2,147,483,647 is 19 frames). A stew that never stops folds into the end frame at 30 frames.
- End frame: the lucky digit in gold. Before the first Run: the example's number only (never the answer).
- Mini quests: Quest 1 (peek: the last tile gold), Quest 2 (snip: the last digit struck through), Quest 3 (one round of stew) and Quest 5 (num's digit tiles with ✓ counted / ✗ skipped, ember outline where the code disagrees with `num % digit == 0`) use the same scene, picked by the recorded function name. Quest 4 (tax form) keeps the generic replay.
- Tests: `tests/unit/goblin-cauldron.test.ts` on real recordings (`tests/unit/fixtures/goblin-cauldron.json`), `tests/e2e/goblin-cauldron.spec.ts`.

## Questline 4: The Royal Joust Scorekeeper (T2, released in T5)

`content/server/tutorial-island-royal-joust.json` (built by a throwaway script that checks every public case against an oracle). Skill: Stacks. Boss = LeetCode 682 (Baseball Game).

| Quest | Signature | Teaches | Difficulty | XP / Gold |
|---|---|---|---|---|
| 1 Read the Shout | `read_the_shout(shout: str) -> int` | `int()` | 1 | 4 / 1 |
| 2 Write It Down | `write_it_down(shouts: list[str]) -> list[int]` | `append` in a loop | 1 | 5 / 1 |
| 3 "That Doesn't Count!" | `doesnt_count(scroll: list[int]) -> list[int]` | `pop()` | 2 | 7 / 3 |
| 4 The Crowd Goes Wild | `crowd_goes_wild(scroll) -> list[int]` | `scroll[-1]` | 2 | 9 / 3 |
| 5 COMBO! | `combo(scroll) -> list[int]` | `scroll[-2]` (two ✏️ lines) | 3 | 11 / 4 |
| Boss: The Grand Tournament | `cal_points(operations: list[str]) -> int` | all of the above + sum | 3 | 84 / 28 / 1 Shard |

- No running-total quest: Questline 1 teaches it.
- Replay case (`tournament-day`): `["5","-2","4","C","D","9","+","+"]` → 27 (the mockup's Grand Tournament).
- Hidden cases: `joust_hidden_cases` in `scripts/private_pack.py` (edges, random shouts/scrolls, valid random days up to 1,000 calls; independent oracle). Runner tests: `runner/tests/test_royal_joust.py` (references pass, hard-coded examples fail Submit, a wrong-order combo `scroll[0] + scroll[1]` fails, unfilled starters fail, other correct styles pass).
- Runner change: list inputs (`CountingList`) now support the plain list writes (`append`, `pop`, `+`, `==`, …) so the scroll quests can change the list they're given. **Needs a runner redeploy** before the pack is playable in production.
- XP floor: a first clear used to pay at least 5 XP, which lifted Quest 1 (4 XP) to 5. The floor now never exceeds the quest's own XP (`lib/progress.ts`, Supabase migration `202610150001_quest_coder_xp_floor_small_quests.sql`). Side effect: a help-assisted quest worth under 5 XP still pays its full XP.
- The editor draws a blue bar (and a blue line number) on every line still containing `# ✏️ your line here`; it disappears once the line is rewritten.

## The Royal Scroll scene (T3)

The Joust's replay scene in the combat log (`scene.smallInputMode: "scroll"`): pure state in `lib/joust-scroll.ts`, renderer `components/replay/joust-scroll.tsx`.

- Newest score drawn on TOP; the legend says once that Python keeps the newest at the END of the list (`scroll[-1]`).
- One frame per call, read from the real timeline: the runner records a `read` of `operations[k]` per call plus the player's list (tracked names `scroll`, `stack`, `scores`, `res`, …), so a wrong combo is drawn as the code wrote it and the caption says "But your code wrote 3 on top". A list under an unknown name shows a hint to name it `scroll`.
- C: red OBJECTION stamp on the top line, then it tears off and flutters away (reduced motion: simply removed). D / +: the read line(s) green ("read · was scroll[-1]/[-2]"), the new line inks in on top ("new top · scroll[-1]").
- Call bar (current gold; C ruby, D ember, + emerald; done calls on darker stone, no opacity), story caption, `call` / `scroll` line, the editor's replay line follows the line that changed the scroll. End frame: sunset total.
- Before the first Run: the example day's calls and a blank scroll (never the answer). Scroll quests (Q2–Q5) use the same scene; Q1 has no scroll.

## The Dance Card scene (Wobblesworth)

Wobblesworth's replay scene in the combat log (`scene.smallInputMode: "dance"`): pure state in `lib/wobble-dance.ts`, renderer `components/replay/wobble-dance.tsx`, sprites `wobblesworth` + `turnip`. No runner change: `x`, `y`, `step`, `steps`, `count`, `letter` were already tracked.

- The Dance Card along the top (one tile per letter with its arrow; read ones on darker stone, the current one gold), over a grass grid with axis labels drawn like a maths graph (U = y + 1 goes up the page), his doormat at (0, 0), footprints on trodden tiles.
- One frame per loop pass, read from the real timeline: the loop header is the first line the code runs twice, each visit starts a pass, and his tile is the code's own `x` / `y` after it, so a wrong walk is drawn as the code walked it ("your code took him to (3, 1), but one step left from (2, 1) is (1, 1)"). The editor line is the line that moved him. Rotating one-liners per step ("He salutes a goose."); passing the doormat mid-card: "on his doormat! But the card isn't finished: N more steps".
- End frame reads what the code returned against where he stands: "Card finished on his own doormat, (0, 0). return True."; only x checked → "Your code said True: it only checked x == 0, but y is -1." in the turnips; returning the moment he touches the doormat → "said True after step 6, with "LR" still on the card", unread steps dashed, and a Run that passes this way still gets the ember "Right only by luck" caption. Any final tile that isn't home gets a turnip. Code that never walks (`moves.count(...)`) gets no invented steps.
- Long cards (hidden 20,000 letters on a failed Submit): the card folds into "… N before / … N more" around the current step, the grid caps at 13 × 13 tiles around him with edge arrows (and a note pointing to the doormat when it's off the map), more than 40 passes play as the first 12 steps, ~12 folded skip frames and the last 6; a recording cut at the event cap says how many steps it follows and never puts him in the turnips.
- Mini quests: Q1 `count_steps` and Q2 `count_letter` show the card only with the counted letters lit ("U isn't an L, but your code counted it"); Q3 `take_step` one step from the given tile; Q4 `walk_path` the whole walk ending on the returned tile. Before the first Run: the example card and his start tile (never the answer).

## The Masquerade Line scene

The Masquerade Ball's replay scene in the combat log (`scene.smallInputMode: "tally"`): pure state in `lib/masquerade-line.ts`, renderer `components/replay/masquerade-line.tsx`.

- The guests stand in one line, one coloured letter-mask each (palette colours, stone letters; the Duke's D is gold), index under each; the parchment tally book below is the player's own dict (tracked `book`), with a pass chip on top.
- Strings record no `read` events, so frames come from the code's loops as recorded: a loop header is a line the code jumps back to (same call depth); each iteration starts where the header is followed by the body's first line. Pass 1 = the loop whose iterations change the book, one frame per guest (the changed tally green, the editor on the line that wrote it); pass 2 = the next loop, one frame per guest looked up (`i`, else the iteration number), the read tally sapphire, copied masks grey with a red ✕, a 1 outlined emerald. A loop that ran once (one guest, or a return on the first look) falls back to new values of `i`; a book that fills without a loop (`Counter`, a comprehension) is one "fills in one go" frame.
- Pass 1 plays fast (480 ms a guest), pass 2 slower (1.1 s, 1.5 s on a 1) (Eric 9a). End: the Prize of Originality crown over the guest the code returned ("Guest 2 wins the Prize of Originality.").
- Wrong code is drawn as it ran. No book at all (e.g. looking only ahead, `s[i] not in s[i + 1:]`): chip "One walk · no book", book panel "No tally book in your code.", one frame per guest the code stood at. Only the end frame uses the true tallies, to point at the copy (Eric 7a): the crowned guest red, the nearest copy dashed red, "Your code crowned guest 1 (A), but guest 0 wears A too… Everyone came in pairs, so the answer is -1."
- Long lines (a failed Submit on 1,000-20,000 guests, Eric 8a): past 24 guests the line squashes the stretch already walked (and the stretch still waiting) into boxes, as the Spun Vault row does; a pass with more than 40 guests keeps its first and last 12 as frames and folds the middle into one. A recording cut by the 3,000-event cap still ends on what the code returned and says the line was too long to film.
- Before the first Run: the example line and an empty book (never the answer). Mini quests: Q2 (one walk counting one mask, `count`), Q3 (pass 1 only, ends on the full book), Q5 (pass 2 marks every 1 on `found`) use the scene; Q1 (words) and Q4 (sentence) keep the generic replay.

## Mini quests vs boss

Mini quests open with mostly written code in the normal editor; the lines to write are marked `# ✏️ your line here`. The boss opens with only the `def` line.
