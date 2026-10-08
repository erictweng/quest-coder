# URL navigation: two-PR rollout

## Approved behavior

- Hub screens (Home, Campaigns, Quests list, private Profile) keep one shared client shell, with addresses.
- Only the solve screen moves to a real Next page in PR 2; the Quests list remains on the hub.
- Refresh and browser Back/Forward resume the current quest's saved draft. Choosing a quest from the map,
  Campaigns, Quests, a new deep link, Replay or Next quest still starts a fresh attempt. Continue resumes.
- Browser Back steps through screens and different quests. Filters/selected region replace the current entry,
  rather than creating a history entry on every keystroke.

## PR 1: address and history behavior

`lib/route.ts` owns parsing/formatting, filters, legacy links and safe sign-in return paths.
`next.config.ts` serves these addresses through the existing page:

- `/`
- `/campaigns` or `/campaigns/<pack-slug>`
- `/quests?q=...&status=...&region=...&difficulty=...`
- `/profile`
- `/quest/<challenge-id>`

The page derives the initial screen from the URL before first client paint, and waits for the session/save/party
before opening a quest. The initial save honors the URL quest instead of adopting an unrelated last quest. Late
save/route initialization must not replace code typed while loading. Canonical URL reconciliation follows React's
commit, not a timer. `popstate` applies the history destination without adding a second history entry.

Old `/?quest=<id>` links remain accepted and become `/quest/<id>`. Unknown quest IDs return Home with an error;
unknown campaign IDs fall back to the selected/default campaign. Unmatched unrelated paths retain Next's 404.
Party locks continue to be checked by `selectChallenge`; an address is not authorization to open a locked quest.

Google sign-in records a per-tab return address. Callback success/cancellation returns to that app screen; only
recognized local app paths are accepted. This is not a replacement for OAuth/session authorization.

Notebook tabs/open state, dialogs, replay results and animation playback are transient and are not URL state in
PR 1. Profile Settings remains a section of Profile. Drafts still use the existing account save system; navigation
is not a new draft/version store. Within-tab scroll positions are restored on Back/Forward (best effort once the
screen renders).

## PR 2: actual solve route (after PR 1 merges)

Keep the URLs above unchanged, so deployed links/bookmarks need no migration.

1. Extract session/progress/party ownership out of `app/page.tsx` into a persistent shared game provider/layout.
   A screen transition must not reconnect the party or reload/overwrite an active draft.
2. Move the focused solve workspace into `/quest/[id]/page.tsx`, consuming the shared game model. Keep the
   hub screens in the shared hub entry. Remove the solve rewrite only when the real route handles refresh.
3. Use Next navigation for the hub↔solve boundary; preserve the fresh-open vs restore/Continue distinction.
4. Keep story/replay/runner imports out of the hub render path where practical. Verify emitted bundles rather
   than assuming separate page files automatically split all shared imports.
5. Re-run navigation/draft/party/intro tests across the real page boundary and check direct links plus 404s.

Open PR 2 against main after PR 1 is merged, not as a stacked PR. Neither PR needs a runner deploy or database
migration unless its scope changes. Do not merge automatically.
