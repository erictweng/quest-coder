# Parties (C2)

Second step of party play (plan: `.hermes/plans/2026-10-02_coop-party.md`; friends: `docs/FRIENDS.md`).

## What players see
- **Party rows under your map player card**: a line with your chip (♛ Party leader / ✓ Ready / … Not ready), "Party N of 3" and **Leave party**; then each other member as a player card (avatar, level, XP, ♛ Leader / Ready / Not ready, Offline); invites on the way ("Invite sent to … waiting", Cancel); empty seats ("+ Invite" opens the friends book). A short note says who joined, left, was removed or dropped.
- **Friends book**: online dot per friend, and **Party** to invite (or "In your party" / "Invited" / "Party full").
- **Invite**: the level-up toast (bottom-right), "Party invite! X wants you in their party", region and seats, **Join** / **Not now**. It never takes focus (you may be typing code); screen readers hear it.
- **Red pirate-map mark** (bottom-right of the map): members press **READY?** → **READY ✓** (press again to cancel). The leader sees "Waiting for … to be ready…", then **✕ ALL READY**. START arrives with the party questline (C3).
- **Party region**: the leader opens a region's map card → "♛ Make this the party's region". Any region the leader has discovered (members join the leader's world; see progression below).
- **Co-op** in the nav is live: it opens the map with the friends book.

## Rules (`lib/party.ts`; both stores)
- One party at a time, 3 seats (members + pending invites). Any member can invite an accepted friend, online or not; invites last 10 minutes. Joining another party leaves your current one.
- Leader leaves → the longest-standing member leads. Last one out ends the party. The leader can remove members.
- In the lobby, a member not seen for 2 minutes is dropped, with a note.
- Lineup or region changes clear everyone's READY.
- The browser sees party ids, member/invite row ids and its own inbox key only.

## Progression (decided, built in C3/C4)
- **Campaign party** = the leader's world: clears and unlocks count for the **leader** only; members still get rewards (XP etc.) but their own campaign progress doesn't move.
- **Co-op quests**: everyone unlocks and completes.

## Live updates
- The server stores the party. After each change it sends an **empty** Supabase Realtime broadcast to `party:<id>` and `inbox:<key>`; browsers then `GET /api/party`. Pings carry no data, so a listener learns nothing and nobody can forge state.
- Every `GET /api/party` is a heartbeat: 30 s while Realtime is connected; without it (local dev / e2e, or Realtime down) 3 s in a party or with an invite waiting, 10 s otherwise.
- Online = seen in the last 70 s.

## Deploying
1. Apply `supabase/migrations/202610080001_quest_coder_parties.sql` in the Supabase SQL editor (after `202610070001` from C1).
2. Realtime: Project Settings → Realtime → keep **public channels allowed** (the channels carry empty pings only; names are random). If you only allow private channels, parties still work, just on the 30 s heartbeat.
