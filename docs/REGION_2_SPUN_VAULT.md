# Region 2: The Spun Vault (binary search)

Designed with Eric from his "Timequake Hallway" practice page (VibeWise rounds 7-8). Mockup: interactive HTML shared in Discord (carousel spin, practice run, questline, solve-screen wheel).

## Story
Keeper Odo keeps the Royal Vault's chests on a round carousel in ledger order, starting at the gate. A thief spun it. From the gate you see a row: a sorted list, rotated. Where the last chest meets the first there is one gold **seam** (the only drop). Opening a lid costs a **lockpick**; run out and the guards wake (the quest fails). Chalk crosses chests off for free. A number that isn't in the vault means the ledger was forged (`-1`). The boss, the **Mimic King**, sets the two-chest trap (gate chest = middle chest: `<` vs `<=`).

## Questline (rewards as in the Forest)
1. **The keeper's ledger**: binary search on an unspun row (LeetCode 704).
2. **Find the seam**: lowest chest after a spin (153).
3. **The smooth stretch** (Mimic King storyline): given lo, mid, hi, which half climbs smoothly and could the target be in it.
4. **Boss: The Mimic King**: search in a spun vault in one pass (33).

## Rules
- Lockpick = each distinct chest the code opens (`budget.unit: "array_open"`, `2·⌈log2(n+1)⌉+2` per case); running out fails the quest (`over_budget`).
- The solve screen shows the vault as **one row of chests** in the combat log (Eric replaced the wheel, 2026-10-02: a ring was hard to follow). Before running: the example vault, every lid closed with its number hidden. During the replay: lanterns lo/mid/hi under the chests, opened chests show their number (one lockpick each), chests outside lo..hi chalked with a gold bracket over the live range, the seam drawn only once both chests beside it are open, and the returned chest glows. The row scrolls sideways to keep lo, mid and hi in view; an off-screen lantern gets an edge tag. Vaults over 24 chests draw the lanterns' neighbourhoods (the whole live range once it's 16 or fewer) and squash the rest into "N chalked" / "N unopened" stretches.
- Revealed on the map after Old Bramblehorn (region 2's first quest requires `boss-old-bramblehorn`).

## Milestones
- **V1 (built):** any number of regions in the app and runner; `array_open` lockpick budgets; hidden-case bundle `quest-private-packs.v2`. Steps in `docs/ADDING_A_REGION.md`.
- **V2 (built):** `content/server/spun-vault-binary-search.json` with status `preview` (gradable through the API, hidden from the map, Campaigns and Quests until V4). Quest 3 has 3 lockpicks (`absoluteLimit: 3`). Hidden cases: `vault_hidden_cases` in `scripts/private_pack.py` (1,000-chest vaults, one/two chests, unspun, forged). A scan already runs out on the 12-chest Run examples. Runner redeploy with `ROTATE_PACK=1`.
- **V3 (built):** `components/replay/vault-wheel.tsx` + pure `lib/vault-wheel.ts` (unit-tested). Packs with `scene.smallInputMode: "wheel"` show the example vault (lids closed, target, lockpicks) in the combat log before the first run, and the wheel as the replay scene: lanterns from the `lo`/`mid`/`hi` variables (stacked outside the rim when they share a chest), each distinct chest read opens its lid, chests outside lo..hi are chalked, a gold arc covers lo..hi, a faint seam, the returned chest glows; caption and `aria-label` say the same in words. Vaults over 24 chests draw a ring with ticks. `/?quest=<id>` opens any quest, including preview regions (used by tests until V4). e2e: `tests/e2e/vault-wheel.spec.ts`.
- **Row (built, replaces the wheel):** `components/replay/vault-row.tsx` + pure `lib/vault-row.ts` (`rowLayout`, `revealedSeam`, `vaultStateAt`; unit-tested). Packs use `scene.smallInputMode: "row"` (`renderer: vault-row-v1`); e2e `tests/e2e/vault-row.spec.ts`. The wheel files are deleted.
- **V4 (built):** status `validated`. `lib/region-art.ts`: `discoveredRegions` (a region appears once the previous boss is beaten; until then it stays "??? Peaks" under the fog and out of every count) and per-region looks (chests + Odo's Keep for the vault, a `chest` sprite, vault tile/banner in Campaigns). Map slot 2 re-spaced so labels don't collide. The Bramblehorn finale's last card names the next region and "Return to campaign" opens it.
