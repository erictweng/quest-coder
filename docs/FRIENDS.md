# Friends (C1)

The first step of party play (plan: `.hermes/plans/2026-10-02_coop-party.md`). Parties (C2) build on this list.

## What players see
- A **Friends** button at the bottom-right of the map (same style as the Quest Notebook button), with a red count of new requests. **F** opens and closes the book on the map, never while typing; the switch in the book's footer turns the key off (WCAG 2.1.4).
- The **Friends book** is the Quest Notebook's book (`QuestJournal` with `idPrefix="friends-book"`): drag, resize, side tabs, full screen on phones.
  - **Friends:** name, level, "friends since", Remove (asks once more). Below: requests you sent that are still waiting, with Cancel.
  - **Requests:** Accept / Decline.
  - **Add friend:** your code (e.g. `UU77-9NZW`), Copy invite link, Copy code, New code (asks once more; the old code and link stop working), and a box to enter someone's code.
- **Invite link** `/?friend=CODE`: opens the book on Add friend with the code filled in, after sign-in. Sending still takes a click.
- Guests see "Sign in to add friends".

## Rules (both stores, `lib/friends.ts`)
- Codes: 8 symbols from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (no I, O, 0, 1), shown `XXXX-XXXX`; typing is forgiving (case, spaces, missing dash).
- A request only goes out by code, and the other player has to accept. If they had already asked you, your request accepts theirs.
- **10 request attempts per player per hour**, wrong codes included, so codes can't be guessed. **100** friends + outgoing requests at most.
- Declines are silent: the sender keeps seeing "Request sent", and can't cancel and resend it.
- The browser only ever sees link ids, never user ids.

## Storage
- Local/dev/e2e: SQLite tables `friend_players`, `friend_links`, `friend_attempts` (`lib/friends-store.ts`).
- Supabase: migration `supabase/migrations/202610070001_quest_coder_friends.sql`: tables `quest_coder.players`, `friend_links`, `friend_attempts` with RLS on and no browser access; `security definer` functions callable by `service_role` only. Checked in CI (`supabase/tests/migration_checks.sql`).
- API: `GET/POST /api/friends` (`app/api/friends/route.ts`).

## Deploying
Apply the migration in the Supabase SQL editor (paste the file, Run) before or right after merging. Until it's applied, the live friends book shows "Opening…" and requests fail; nothing else is affected.

## Not yet (C2+)
Online dots, parties, invites, READY/START. Friends shows no presence yet.
