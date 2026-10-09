# Hashbury scene data (schema v1)

One JSON file per Hashbury question: `content/teaching/hashbury/<challengeId>.json`. The file name is the quest's
challenge ID. `lib/hashbury-scenes.ts` validates it (fail closed) and `components/solve/hashbury-scene.tsx` plays it
on the real solve screen: story → coding → worked example → payoff → handoff.

The approved model is the Wave B scaffold (`hashbury-mock/scaffold/schema.json`, `data/hashbury-bramble-771.json`).
All 33 approved errand bundles' data files pass this validator unchanged.

## Adding a question (errand PR, UI side)

1. Copy the approved bundle's `data/<challengeId>.json` here, byte for byte.
2. In `index.ts` add one import and one `SCENES` entry.
3. `npm run test:unit` (`tests/unit/hashbury-scenes.test.ts` validates every file here and checks it is registered
   exactly once).

Nothing else on the UI side: the map, Quests page, payoff and handoff read the pack and this file.

## Contract (what the validator enforces)

- Top level, exactly: `id` (`[a-z0-9-]+`, = file name), `lc`, `title`, `errand`, `card`, `story`, `worked`, `payoff`,
  `handoff`. Unknown keys fail at every level.
- `card`: `flavour`, `plain`, `signature`, `steps` (3–4), `inputs` (≥ 1), `output`, `example: {input, output}`, `why`.
  The card feeds the combat log, the Notebook Question tab and the phone Question strip (one source).
- `story`: frames `{title, caption, ms (1000–8000), drawing, result?}`.
- `worked: {input, expected, frames}`: the card's own example (`input`/`expected` equal `card.example`); every frame is
  5200 ms (Forest pacing); the last frame's `result` equals `expected` exactly (False is not 0).
- `payoff: {caption, drawing?}` (360×130 stage), shown only after a real passing Submit. The app adds the tick
  (teaching quest) or the stamp + brass plate n of 9 (boss) and the Town Key (finale) from progress.
- `handoff: {caption, nextId}`: Continue opens `nextId` when it is released and open, otherwise returns to the map.
- `drawing`: primitives `{tag, attrs, text?, key?, children?, motion?}` on a 360×300 stage. Tags: `rect path text g
  circle line polyline polygon`. Attributes: `x y width height fill stroke stroke-width d points cx cy r x1 y1 x2 y2
  font-size text-anchor opacity transform`. No urls, scripts, markup. `key` → `data-object`. `motion: {from, to}` is a
  translate driven by the player's clock, complete at 90 % of the frame; never on a node that also has `transform`.

Never put program source, references, hidden tests or solutions here: this folder is shipped to the browser.

Test-only fixture scenes live in `tests/fixtures/hashbury-scenes/` and are injected by the UI e2e (never bundled).
