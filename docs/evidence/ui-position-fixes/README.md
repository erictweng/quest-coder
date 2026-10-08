# Map toggle / post-clear centering fix evidence

Baseline: origin/main at 2c8e1cf (Festival PR #106 merged). New regression tests were run against the unchanged production build: 3 failed, 1 passed. Map scroll/wheel changed open state on desktop and phone; the real Submit completion card was 612 px left of viewport center at 1920px. The phone clear card was already centered.

## Changes

- Remove scroll/wheel-triggered shade wind-up; scroll continues painting bulletin position independently. Preserve tab click/Enter/Space, Esc, and existing purposeful map-open actions (Friends/View on map/party lobby). Plain scrolling never changes shade open state or geometry.
- Remove the >=1280px Forest teaching-completion CSS override that pinned all teaching clears to left:12px and removed centering transform. Keep viewport-relative width and horizontal centering with bounded overflow for long text.
- Update the historical map expectation to the explicitly requested button-only scroll behavior; register new regressions in the desktop/mobile default projects.

## Verification

- npm ci: 85 packages, zero vulnerabilities.
- Production build and lint/unused-symbol TypeScript checks passed.
- Full unit suite: 360 passed, no failures/skips.
- Isolated production browser suite: 26 passed, no failures/skips/flakes, desktop 1920x1080 and Pixel 7 390x844. Covers both new bugs plus existing Home map controls, keyboard/reduced motion/courier, accessibility and frame/seam behavior.
- Real Submit progression preserved: centered card stays within viewport and Move to next quest opens the correct fresh starter.
- Screenshot privacy: completion screenshots crop only the card, never the submitted reference program.

No runner, pack, grading, reward, database or campaign-progression changes. No runner redeploy/migration required. Testing was local production-mode Chromium desktop/Pixel 7, not Firefox/WebKit or live-production account mutations. The fix is submitted for review, not merged/deployed by this worker.
