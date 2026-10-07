# Hashbury (Region 1 · Arrays & Hashing)

Hashbury is a market town laid out like a hash map. Story, bosses and decisions: `.hermes/plans/2026-10-07_arrays-hashing-region.md`.
Approved map mockup (v2): `~/.hermes/cache/scratch/qc-hashbury/map/mockup.html`.

## Status

The map PR (`feat/hashbury-map`) draws the town and its nine bosses. **No quest packs exist yet**: every boss shows as
locked, "coming soon". Each boss ships later as its own PR (pack as `preview`, then released), starting with
The Forged Tickets.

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

**Unlocking did not change.** `discoveredRegions()` still opens the Spun Vault only after the Forest's boss (Old
Bramblehorn). Until Hashbury's finale ships there is no other way to reach the Vault, so it must stay that way. When
the finale (The Flooded Stepping Stones) is released, switch the Vault's requirement to it and drop the Forest from the
chain (the Forest stays open from the start).

## Next PRs (one per boss)

1. Pack for boss 1 as `status: "preview"` (gradable, hidden), then released: pass
   `hashbury={{ 1: { state: "open", done } }}` (built from real progress in `app/page.tsx`) and `onStartHashbury`.
2. Repeat for bosses 2-9; boss n opens when boss n − 1 is cleared.
3. With the finale released: the Vault's unlock moves to Hashbury's finale.
