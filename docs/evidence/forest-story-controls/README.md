# Forest opening-story controls

Forest only: Pip, Ulla, Mallow and Old Bramblehorn now offer Back, Next, Play/Pause and a scene counter. Manual navigation pauses at a readable frame. Pause holds the current animation frame. Playback stops on the final scene without dismissing it; Done or Skip closes it. Reduced motion retains still scenes with Back/Next/Done rather than timed animation. Existing automatic intro timing is unchanged until the learner intervenes. Other regions retain their existing behavior.

Verified on main base `7129ae0`:
- 305 unit tests passed.
- 16 desktop/mobile browser tests passed: new Forest controls, full Forest ladder, and applicable existing Bramblehorn intro regressions.
- TypeScript lint, production build, pack projection and privacy checks passed.
- Browser coverage checks all four Forest intros, backward/forward navigation, pause, resumed playback, final-scene hold, Done, Skip, reduced motion, keyboard access, axe WCAG A/AA and horizontal overflow.
- The old `story-intro` test named `a quest without a story` was excluded: it targets a Tutorial Island quest which now has a story; it is unrelated to this Forest-only change.

`pip-chromium-full.png` and `pip-mobile-chromium-smoke.png` show the final scene with Back / Play / Done. Screenshots were captured against the real local app, not mocked UI. No runner change, merge or production deployment performed.
