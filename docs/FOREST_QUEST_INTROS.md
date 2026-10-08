# Forest quest opening encounters

The three Forest mini quests now introduce their problem through a physical encounter, a citizen's request, and an illustrated input/rule/base/output sequence. These are **intro illustrations**, not recordings of a reference solution. The submitted-program replay is unchanged: generic code replay for the mini quests; the staircase belongs only to Old Bramblehorn.

## Encounters

- **Grandmother Pip**: the player approaches three acorn-clutching squirrels; overlapping chatter makes the youngest cover their ears. Pip steps in front of the children, asks for one voice, then asks for help counting winter stores. The question travels down `[2, 5, 1]`, the empty tail answers `0`, and answers return `1`, `6`, `8`. Recursion is encouraged, not enforced.
- **Archivist Ulla**: swoops toward Mallow's cave, turns while speaking and bonks a low branch, settles on a stump, adjusts spectacles, and consults the player's sign and her notebook. The lattice counts ways **to a fork**, not a route. Two parents, edge counts of `1`, and a reused `(2, 1)` entry lead to `(4, 2) = 3 + 3 = 6`. No feather toll.
- **Old Mallow**: Ulla's proud, blind former teacher unveils a chalk map, catches a falling stone without looking, then loose earth erases the lower rows. After the pause, Mallow brushes the surviving `[1]` and hands over chalk. Rebuild downward from row 0 with edge values `1` and adjacent previous-row sums; return the whole row `[1, 5, 10, 10, 5, 1]`.

## Implementation decisions

- Ten beats per encounter, within the existing 35-second bound: Pip 34.4s, Ulla 35s, Mallow 34.2s. Dialogue stays in accessible captions, not crowded SVG speech balloons; no forced taunt/thought styles. Pause/Skip and reduced-motion Next remain the existing controls.
- `lib/forest-story.ts` is the deterministic pose layer; `components/solve/forest-story-scene.tsx` draws original placeholder pixel sprites and diagrams at the existing 160×100 size. Art can be replaced without changing the timeline. Falling stone/earth and Ulla's descent accelerate with squared progress.
- `lib/story-scenes.ts` registers the Forest scene family alongside, not instead of, Bramblehorn. His picture IDs, pose functions and drawing remain unchanged.
- Story playback still appears in the combat log on desktop and in the existing phone overlay, plays once per browser/quest, and can be reopened with the Story button. Four still panels remain in the empty combat log after the intro.
- Updated the old no-story regression to an actually unillustrated quest. `forest-story.spec.ts` is registered in both Chromium-full and mobile-Chromium-smoke.

## Verification / deployment

Unit tests cover registered content and duration/readability bounds, deterministic poses, accelerating falls, erasure, returned acorn totals and the illustrated root recurrence. Browser coverage exercises each encounter, pause, skip, seen persistence, manual story replay, every reduced-motion beat, phone fit, axe, and the unaffected generic code replay. Existing story-intro, fresh-editor and trusted-slice regressions remain required.

No grading, reference program, signature, public case, replay-case selection, reward, unlock, runner or boss-content changes. **Frontend/content only: no runner redeploy or migration required.**
