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
- Lineup changes clear everyone's READY. Picking or changing the region keeps it (members see "<leader> changed the party region." and the new region on the READY mark); only START needs everyone READY.
- The browser sees party ids, member/invite row ids and its own inbox key only.

## Progression
- **Campaign party** = the leader's world: clears and unlocks count for the **leader** only; members still get rewards (XP etc.) but their own campaign progress doesn't move.
- **Co-op quests** (C5): everyone unlocks and completes.

## Party questline (C3)
- When a region is set and every member is READY, the leader sees a red **✕ START**. START clears READY and opens the questline card (bottom-right of the map; folded on phones).
- Each member **claims** one quest at a time (Claim / Open my quest / Release); claiming another releases your unfinished one. Quest order doesn't matter inside a party, and a claimed quest is playable even if it's locked in your own campaign. Bosses can't be claimed.
- Member rows show "✎ Solving Q2" and "✓ Cleared N". The solve screen says "⚔ Party quest" and whose world it counts in.
- A passed **Submit** on your claim: the clear goes to the **current leader's** campaign (no XP for the leader); the solver gets the quest's XP / gold / skill XP (`party reward grant`), and their own campaign doesn't move.
- **Replays are allowed, rewards are paid once per player and quest, ever.** Already cleared solo → a party clear pays nothing. Already rewarded in a party → a later solo first clear counts in your campaign but pays nothing. If the leader solves their own claim, it's a normal clear.
- Leaving releases unfinished claims; cleared ones stay. The region can't change during a questline; the leader can **End questline**.
- The boss row shows "Clear all 3", then "Gate open · fight together soon" (C4).

## START: countdown, pick, clash (P1)

- **Map:** in a party, the left column starts with **PARTY n of 3 · ♛ You lead / ♛ X leads · Leave party**, then your own player card and the others' cards as one list (phones: one line per member). The friends book has a **Party** section (members, Remove from party for the leader, Leave party, pending invites) above **Friends**, where the button now reads **Remove friend** (unfriending doesn't touch the party).
- **START** (leader, everyone READY, region set) with **☝ Pick** (default) or **⇄ Shuffle**. Everyone sees **3 → 2 → 1**.
- **Pick:** three quest cards; your pixel hand bobs over the card you hover and locks on when you click; everyone sees everyone's hands and a roster (… choosing / ✓ chosen). You can move your hand until everyone has chosen or the 10 s are up; no choice = a random quest nobody pointed at. Picks are accepted during the countdown too.
- **Clash:** two or three players on one quest → the server throws rock-paper-scissors for them (ties throw again) and every screen replays the same throws (1.5 s each). The winner gets the quest; if one player and one quest are left, the loser gets it; otherwise the losers pick again among what's left (5 s). With 2 players one quest stays **Open** (first to finish claims it).
- **Shuffle:** the cards shuffle face-down and are dealt at random.
- **Deal:** each card shows its owner ("Yours", a name, or "Open"), then your quest opens by itself.
- Server: `lib/party-draft.ts` (pure rules + timeline), `lib/party-draft-service.ts`, `lib/party-draft-store.ts` (migration `202610110001`). A round closes exactly once (compare-and-set on stage + round), on the first request after the deadline or the moment everyone has chosen; then the C3 questline STARTs and each player's quest is claimed for them. While a pick runs, READY, region and claim changes are refused; End questline cancels it. A lineup change that breaks READY cancels the pick with a note on the map mark.

## Boss fight together (C4)
- **Ready room:** when the party has cleared every quest of the questline, every member gets a centred card ("⚔ The boss gate is open", on the map or while solving) with each member's state and **⚔ Ready** / **Not yet**. When everyone is Ready, every screen shows the same 3-2-1 and the whole party lands in the fight. The leader can **Start anyway** (card or questline row): everyone enters, ready or not. **Not yet** folds the card into a "⚔ Gate open · Ready" chip at the top. A member not seen for **30 s** (open cards beat every 5 s) doesn't block: once everyone still here is Ready, they get **Go in without X**, and the fight starts when all of them agree; X can join later from the toast (**Join** / Not now) or the questline card. Ready resets on a lineup change or a new questline. Anyone can **Leave fight** and rejoin until the boss falls.
- **Shared editor:** CodeMirror 6 + Yjs (`y-codemirror.next`), loaded only for the party fight. Everyone types in one document; each cursor carries its owner's name and colour. Run basic stays personal (your browser runs the shared code).
- **Server relay:** every 250 ms while typing, the browser sends its Yjs updates and its cursor (awareness) to `POST /api/party/boss`; the server checks them (valid update, at most 20,000 characters), appends them to the fight's log, compacts the log past 200 rows, and pings `party:<id>`. Others fetch what's new (1 s polling without Realtime, 5 s heartbeat with it). The server keeps the document, so the code it grades is exactly what everyone sees. A refused edit makes that browser rebuild its copy from the server's.
- **Pings:** 👀 Look here / ✅ Done / ❓ Help pin to the sender's cursor line (gutter flag + note) for 10 s.
- **Shared Submit (C4b):** the Submit button reads "Submit Boss · 1 of 3". Each Submit is tied to the server's current version (`head`) of the code; any edit makes earlier Submits not count (the banner names who changed it). You can take your Submit back. When every fighter still in the fight has submitted the current version, the server grades **its own copy** once on the runner (status `grading`, then `won` or back to `fighting` with "9 of 12 tests passed" and every Submit reset). Each Submit counts toward that player's streak.
- **Disconnects:** a fighter not seen for 12 s shows "⚠ connection lost m:ss"; after 30 s the others get **Continue without X?** Everyone still connected must agree (**Keep waiting** takes your vote back). Voted-out or departed fighters can rejoin until the boss falls; reconnecting cancels votes against you. A player who isn't in the fight at the end gets no boss rewards.
- **The win:** the clear counts in the leader's world (if the leader had already been rewarded for this boss in someone else's party, it clears without paying again). Every fighter gets the boss XP, gold and Shard **once per player and boss, ever**: already cleared solo or rewarded in an earlier party → nothing more. Hint/solution penalties apply only to whoever opened them. Every fighter gets the same three finale cards as a solo clear (Boss cleared → your spoils for the region plus **Party spoils**, one line per fighter → next region for the leader / "counts in X's world" for members; "Rewards already earned" when you'd been paid before), with subtle fireworks themed by region (forest leaves + fireflies, vault coins + gem sparks; none under reduced motion; solo boss clears get them too). The questline card then shows "✓ Boss defeated".
- Fights belong to the running questline: a new or ended questline ends the fight. Storage: `party_boss*` tables (local SQLite, Supabase migration `202610100001`, service role only).

## Assist
- **Who:** during a running questline, once your own quest is done, a ✚ chip per teammate still solving (their colour + initial, a bobbing green ✚, "Ben · Q2") sits in the solve top bar and on their party card on the map; a click opens a small **Hop in** card (Not now closes it). Also, (you have no unfinished claim), the questline card shows **✚ Assist** on every row a teammate is still solving (aria-label "Assist <name>"), with the note "Your quest is done. Assist a teammate: you join their editor, they keep the Submit and the rewards." At most **2 helpers** per quest ("Full · 2 helping"); you help on one quest at a time (assisting another moves you), and claiming a quest of your own takes you out of the room.
- **Shared editor:** the boss fight's engine (CodeMirror 6 + Yjs, same server relay, names on cursors, 👀 / ✅ / ❓ pings) in its own room per quest (`POST /api/party/assist`: `join` { quest }, `leave`, `sync`). The room starts from the owner's saved draft on the server, else the quest's starter code. The owner's solve screen switches to the shared editor as soon as the room exists.
- **Owner:** banner "✚ <name> is helping", their names on the map card chip ("✎ Solving Q2 · <name> helping") and the questline row. Their **Submit** sends the shared text through the normal `/api/run` (the clear, XP and gold are theirs, as for any party claim). **Stop sharing** ends the room; the owner keeps the shared code as their draft. Release is hidden while sharing.
- **Helpers:** "Assisting <owner> · only <owner> can submit"; Submit is disabled and reads "Only <owner> can submit". Run basic stays personal (your browser runs the shared code; locked quests are runnable while you assist). The notebook's **Hints** and **Solution** tabs are locked ("🔒", reason in the tab's panel), so a helper can't cost the owner a hint penalty. Helpers get **no rewards** for that quest and the shared code never becomes their own draft; **Leave** takes you back to your own copy.
- **The room ends** when the owner clears the quest, stops sharing or releases it, the questline ends, or the party's lineup changes (it remembers the owner's claim and the member list it opened with). Helpers' editors close with "<owner>'s shared editor closed." Ended rooms are tidied on the next read and the party is pinged.
- Server: `lib/party-assist.ts` (types, limits), `lib/party-assist-service.ts` (rules), `lib/party-assist-store.ts` (local SQLite + Supabase tables `party_assist`, `party_assist_people`, `party_assist_updates`, migration `202610130001`, service role only). The Yjs log helpers are shared with the boss fight in `lib/shared-doc.ts`; the browser side is `useSharedRoom` in `components/party/shared-editor.tsx` (the boss hook is a thin wrapper) and `components/party/assist-together.tsx`.

## Live updates
- The server stores the party. After each change it sends an **empty** Supabase Realtime broadcast to `party:<id>` and `inbox:<key>`; browsers then `GET /api/party`. Pings carry no data, so a listener learns nothing and nobody can forge state.
- Every `GET /api/party` is a heartbeat: 30 s while Realtime is connected; without it (local dev / e2e, or Realtime down) 3 s in a party or with an invite waiting, 10 s otherwise.
- Online = seen in the last 70 s.

## Deploying
1. Apply `supabase/migrations/202610080001_quest_coder_parties.sql` in the Supabase SQL editor (after `202610070001` from C1), then `202610090001_quest_coder_party_questline.sql` (C3). The app calls `quest_coder_party_run`, so C3 needs both.
2. Region keeps READY: apply `supabase/migrations/202610120001_quest_coder_party_region_keeps_ready.sql` (replaces `quest_coder_party_run`). Until then, production keeps the old behaviour (a region pick clears READY); nothing breaks.
3. Realtime: Project Settings → Realtime → keep **public channels allowed** (the channels carry empty pings only; names are random). If you only allow private channels, parties still work, just on the 30 s heartbeat.
4. Boss ready room: apply `supabase/migrations/202610160001_quest_coder_party_boss_gate.sql` (after the boss migration). Until it's applied, the ready card can't save Ready (the gate request errors) and the leader's Start anyway is the only way in.
5. Assist: apply `supabase/migrations/202610130001_quest_coder_party_assist.sql` (after the boss `202610100001` and draft `202610110001` migrations). Until it's applied, the Assist button answers with an error and the party state shows no rooms.
