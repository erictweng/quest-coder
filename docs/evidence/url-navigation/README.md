# URL navigation verification

PR 1 of the approved two-part navigation rollout; see ../../URL_NAVIGATION.md.

## Verified on the rebased branch (base: 7707937)

- Production build: passed.
- TypeScript/lint (`npm run lint`): passed.
- Unit tests: 305 passed.
- Pack projection checks: passed.
- Privacy checks: passed (577 tracked files at check time, 7 public packs).
- Navigation regression suite on desktop Chromium and Pixel 7, repeated twice: 16 passed.
  Covers each screen on refresh, quest draft restoration, Back/Forward between screens/quests without a full
  reload, Continue/fresh-link semantics, old /?quest= compatibility, invalid IDs, sign-in return destination,
  and idle save behavior. The Google test exercises the callback landing contract, not live OAuth.
- Screenshot flows on 1920x1080 desktop and 390x844 phone: 2 passed, four screenshots captured and visually
  inspected. Two representative images are committed here. The editor is intentionally horizontally scrollable
  for long code lines on phones; this change does not alter its layout.

An earlier combined selection (routes, fresh-editor, campaign/quest list, profile, frame) ran on both devices:
31 passed, 1 skipped, 2 timed out waiting for the newly merged Fibonacci victory replay to finish. The routing
spec now clicks the real replay Skip control before Next quest; the corrected suite's 16 repeated runs above
all passed. No animation duration or production code was weakened to pass the test.

Before the Forest merge, 54 targeted desktop browser tests passed (1 skipped), including trusted-slice,
party-lock, draft/save races and Spun Vault; this is prior-base evidence, not a claim about a full final suite.
A wider exploratory run was stopped after finding stale tutorial-preview tests: seven of those failures were
reproduced on an unchanged 1ed8bad checkout. This PR does not claim the whole historical suite is green.

## Regression demonstration

On unchanged 1ed8bad: sign in → Profile → Refresh fails the assertion that profile-settings remains attached.
On this branch: the same flow is covered by the passing navigation and screenshot tests. Refresh remains at
/profile. Quest refresh remains at /quest/<id> and retains the draft, instead of going Home and requiring Continue.

## Reproduction

- `npm run build`
- `node --test tests/unit/route.test.ts`
- `npx playwright test --project=chromium-full --project=mobile-chromium-smoke tests/e2e/url-routes.spec.ts --repeat-each=2`

The actual focused runs used an untracked alternate-port config (3173/8791, isolated database/output) to avoid
other worktrees. Logs and all four screenshots: `~/.hermes/cache/scratch/qc-url-routes/` (`routes-final.log`,
`shots.log`, `rebased-build.log`, `rebased-unit.log`, `rebased-packs.log`, `rebased-privacy.log`).

## Remaining boundary

No runner or database changes. No automatic merge. PR 2 moves solve to a real /quest/[id] page under persistent
shared game state; hub screens and the Quests list stay together. Notebook open/tab state is not persisted in the
URL by PR 1. Deploy the front end after merge; this PR adds no Cloud Run redeploy or SQL migration requirement.
