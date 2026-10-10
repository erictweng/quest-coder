-- Behavioral checks for the Quest Coder migration against real Postgres.
-- Run after supabase_stubs.sql and the migration (applied twice for idempotency).
\set ON_ERROR_STOP on

insert into auth.users(id) values
  ('00000000-0000-0000-0000-00000000000a'),
  ('00000000-0000-0000-0000-00000000000b'),
  ('00000000-0000-0000-0000-00000000000c')
on conflict do nothing;

do $$
declare
  a uuid := '00000000-0000-0000-0000-00000000000a';
  b uuid := '00000000-0000-0000-0000-00000000000b';
  clear jsonb := '{"challengeId":"patience-last-jump","baseXp":25,"shards":0}';
  boss jsonb := '{"challengeId":"boss-old-bramblehorn","baseXp":125,"shards":1,"review":{"packSlug":"forest-of-patience-climbing-stairs","topic":"1-DP","schedule":[1,3,7,14,30]}}';
  result jsonb;
  p jsonb;
begin
  -- First clear grants a reward; a repeat clear grants nothing and does not double XP.
  result := quest_coder.quest_coder_apply_clear(a, clear);
  assert result->'grant'->>'xp' = '25', format('first clear grant: %s', result);
  assert result->'progress'->'cleared'->>'patience-last-jump' = 'true', 'clear recorded';
  result := quest_coder.quest_coder_apply_clear(a, clear);
  assert result->'grant' = 'null'::jsonb, format('repeat clear must not grant: %s', result->'grant');
  assert (result->'progress'->'rewards'->>'xp')::int = 25, 'xp granted once';
  assert jsonb_array_length(result->'progress'->'rewards'->'grants') = 1, 'one grant recorded';

  -- Gold and skill XP: granted once, scaled like XP, and the skill total accumulates.
  result := quest_coder.quest_coder_apply_clear(b, '{"challengeId":"patience-last-jump","baseXp":15,"gold":5,"shards":0,"skill":"dynamic-programming"}');
  assert result->'grant'->>'gold' = '5' and result->'grant'->>'skill' = 'dynamic-programming' and result->'grant'->>'skillXp' = '15', format('gold/skill grant: %s', result->'grant');
  result := quest_coder.quest_coder_apply_clear(b, '{"challengeId":"patience-last-jump","baseXp":15,"gold":5,"shards":0,"skill":"dynamic-programming"}');
  assert result->'grant' = 'null'::jsonb, 'repeat clear grants no gold';
  perform quest_coder.quest_coder_record_solution(b, 'patience-route-scroll');
  result := quest_coder.quest_coder_apply_clear(b, '{"challengeId":"patience-route-scroll","baseXp":30,"gold":10,"shards":0,"skill":"dynamic-programming","solutionMultiplier":0.5}');
  assert (result->'progress'->'rewards'->>'gold')::int = 10, format('gold total: %s', result->'progress'->'rewards');
  assert (result->'progress'->'rewards'->'skills'->>'dynamic-programming')::int = 30, format('skill total: %s', result->'progress'->'rewards');
  -- Client saves cannot write gold or skills.
  p := quest_coder.quest_coder_merge_client_progress(b, '{"rewards":{"gold":99999,"skills":{"dynamic-programming":99999}}}');
  assert (p->'rewards'->>'gold')::int = 10 and (p->'rewards'->'skills'->>'dynamic-programming')::int = 30, 'client cannot set gold/skills';

  -- Solution-assisted clear is scaled by the multiplier.
  perform quest_coder.quest_coder_record_solution(a, 'patience-route-scroll');
  result := quest_coder.quest_coder_apply_clear(a, '{"challengeId":"patience-route-scroll","baseXp":30,"shards":0,"solutionMultiplier":0.5}');
  assert result->'grant'->>'xp' = '15', format('solution-assisted xp: %s', result->'grant');

  -- Boss clear grants a shard and schedules a review; the shard can be spent once.
  result := quest_coder.quest_coder_apply_clear(a, boss);
  assert (result->'progress'->'rewards'->>'shards')::int = 1, 'boss shard';
  assert result->'progress'->'reviews'->'forest-of-patience-climbing-stairs'->>'bossId' = 'boss-old-bramblehorn', 'review scheduled';
  p := quest_coder.quest_coder_unlock_shop_preview(a);
  assert (p->'rewards'->>'shopPreviewUnlocked')::boolean, 'shop unlocked';
  p := quest_coder.quest_coder_unlock_shop_preview(a);
  assert (p->'rewards'->>'shards')::int = 0, 'shard spent once';

  -- Hints are capped by the pack's hint total.
  perform quest_coder.quest_coder_record_hint(a, 'patience-two-slot-pouch', 2);
  perform quest_coder.quest_coder_record_hint(a, 'patience-two-slot-pouch', 2);
  p := quest_coder.quest_coder_record_hint(a, 'patience-two-slot-pouch', 2);
  assert (p->'hintsOpened'->>'patience-two-slot-pouch')::int = 2, 'hints capped';

  -- Client saves merge drafts but can never write clears or rewards.
  p := quest_coder.quest_coder_merge_client_progress(a, '{"savedCode":{"patience-last-jump":"# draft"},"savedCodeVersions":{"patience-last-jump":0},"cleared":{"boss-old-bramblehorn":false},"rewards":{"xp":999999}}');
  assert p->'savedCode'->>'patience-last-jump' = '# draft', 'draft saved';
  assert p->'cleared'->>'boss-old-bramblehorn' = 'true', 'client cannot erase clears';
  assert (p->'rewards'->>'xp')::int = 165, format('client cannot set xp: %s', p->'rewards'->>'xp');
  -- A stale tab (old revision) cannot overwrite the newer draft.
  p := quest_coder.quest_coder_merge_client_progress(a, '{"savedCode":{"patience-last-jump":"# stale"},"savedCodeVersions":{"patience-last-jump":0}}');
  assert p->'savedCode'->>'patience-last-jump' = '# draft', 'stale draft rejected';

  -- Notebook: notes save with revisions (stale devices can't overwrite), size limits hold, layout syncs.
  p := quest_coder.quest_coder_merge_notebook(a, '{"notes":{"patience-last-jump":"base case first"},"notesVersions":{"patience-last-jump":0},"notebookLayout":{"x":0.6,"y":0.1,"w":0.3,"h":0.7}}');
  assert p->'notes'->>'patience-last-jump' = 'base case first', format('note saved: %s', p->'notes');
  assert (p->'notesVersions'->>'patience-last-jump')::int = 1, 'note revision';
  assert p->'notebookLayout' = '{"x":0.6,"y":0.1,"w":0.3,"h":0.7}'::jsonb, format('layout saved: %s', p->'notebookLayout');
  p := quest_coder.quest_coder_merge_notebook(a, '{"notes":{"patience-last-jump":"stale"},"notesVersions":{"patience-last-jump":0}}');
  assert p->'notes'->>'patience-last-jump' = 'base case first', 'stale note rejected';
  p := quest_coder.quest_coder_merge_notebook(a, jsonb_build_object('notes', jsonb_build_object('patience-route-scroll', repeat('x', 4001)), 'notebookLayout', '{"x":5,"y":0,"w":0.3,"h":0.5}'::jsonb));
  assert not (p->'notes' ? 'patience-route-scroll'), 'oversized note rejected';
  assert (p->'notebookLayout'->>'x')::numeric = 0.6, format('out-of-range layout rejected: %s', p->'notebookLayout');
  p := quest_coder.quest_coder_merge_notebook(a, '{"rewards":{"xp":999999},"cleared":{"boss-old-bramblehorn":false}}');
  assert (p->'rewards'->>'xp')::int = 165 and p->'cleared'->>'boss-old-bramblehorn' = 'true', 'notebook merge cannot touch rewards or clears';
  p := quest_coder.quest_coder_read_progress(b);
  assert not (p ? 'notes') or not (p->'notes' ? 'patience-last-jump'), 'notes are per user';

  -- Training activity: one count per run on the given day, far-off dates fall back to today, browsers can't write it.
  p := quest_coder.quest_coder_record_activity(a, current_date);
  p := quest_coder.quest_coder_record_activity(a, current_date);
  assert (p->'activeDays'->>to_char(current_date, 'YYYY-MM-DD'))::int = 2, format('two runs today: %s', p->'activeDays');
  p := quest_coder.quest_coder_record_activity(a, current_date - 1);
  assert (p->'activeDays'->>to_char(current_date - 1, 'YYYY-MM-DD'))::int = 1, 'yesterday (another time zone) accepted';
  p := quest_coder.quest_coder_record_activity(a, date '2001-01-01');
  assert not (p->'activeDays' ? '2001-01-01') and (p->'activeDays'->>to_char(current_date, 'YYYY-MM-DD'))::int = 3, format('far-off date counts as today: %s', p->'activeDays');
  assert (p->'rewards'->>'xp')::int = 165, 'activity does not touch rewards';
  p := quest_coder.quest_coder_merge_client_progress(a, '{"activeDays":{"2026-01-01":99}}');
  assert not (p->'activeDays' ? '2026-01-01'), 'client merge cannot write activity';
  p := quest_coder.quest_coder_read_progress(b);
  assert not (p ? 'activeDays') or p->'activeDays' = '{}'::jsonb, 'activity is per user';

  -- Users are isolated.
  p := quest_coder.quest_coder_read_progress('00000000-0000-0000-0000-00000000000c');
  assert (p->'rewards'->>'xp')::int = 0 and (p->'rewards'->>'gold')::int = 0 and p->'cleared' = '{}'::jsonb, 'new user starts empty';
end
$$;

-- RLS: an authenticated user reads only their own row; browser roles cannot write or call RPCs.

-- Friends (202610070001): codes, requests, accept/decline, limits.
do $$
declare
  a uuid := '00000000-0000-0000-0000-00000000000a';
  b uuid := '00000000-0000-0000-0000-00000000000b';
  c uuid := '00000000-0000-0000-0000-00000000000c';
  sa jsonb; sb jsonb; sc jsonb; r jsonb; link text; old_code text;
begin
  sa := quest_coder.quest_coder_friends_state(a, 'Ada');
  sb := quest_coder.quest_coder_friends_state(b, 'Bo');
  sc := quest_coder.quest_coder_friends_state(c, 'Cy');
  assert sa->>'code' ~ '^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$', format('code shape: %s', sa->>'code');
  assert sa->>'code' <> sb->>'code', 'codes are unique';

  r := quest_coder.quest_coder_friend_request(a, 'Ada', sa->>'code');
  assert r->>'result' = 'self', format('own code: %s', r);
  r := quest_coder.quest_coder_friend_request(a, 'Ada', 'ZZZZ-ZZZZ');
  assert r->>'result' = 'not_found', format('unknown code: %s', r);
  r := quest_coder.quest_coder_friend_request(a, 'Ada', sb->>'code');
  assert r->>'result' = 'sent', format('send: %s', r);
  assert jsonb_array_length(r->'state'->'outgoing') = 1, 'outgoing listed';
  r := quest_coder.quest_coder_friend_request(a, 'Ada', sb->>'code');
  assert r->>'result' = 'already_sent', format('resend: %s', r);

  sb := quest_coder.quest_coder_friends_state(b, 'Bo');
  assert jsonb_array_length(sb->'incoming') = 1 and sb->'incoming'->0->>'name' = 'Ada', format('incoming: %s', sb);
  link := sb->'incoming'->0->>'id';
  r := quest_coder.quest_coder_friend_respond(a, 'Ada', link::bigint, true);
  assert r->>'result' = 'not_found', 'only the addressee can accept';
  r := quest_coder.quest_coder_friend_respond(b, 'Bo', link::bigint, true);
  assert r->>'result' = 'accepted' and jsonb_array_length(r->'state'->'friends') = 1, format('accept: %s', r);
  assert (quest_coder.quest_coder_friends_state(a, 'Ada')->'friends'->0->>'name') = 'Bo', 'both see the friendship';
  r := quest_coder.quest_coder_friend_request(b, 'Bo', sa->>'code');
  assert r->>'result' = 'already_friends', format('already friends: %s', r);

  -- Declines are silent: the sender still sees "sent", and asking again says already sent.
  r := quest_coder.quest_coder_friend_request(c, 'Cy', sa->>'code');
  assert r->>'result' = 'sent', 'c asks a';
  link := quest_coder.quest_coder_friends_state(a, 'Ada')->'incoming'->0->>'id';
  r := quest_coder.quest_coder_friend_respond(a, 'Ada', link::bigint, false);
  assert r->>'result' = 'declined' and jsonb_array_length(r->'state'->'incoming') = 0, format('decline: %s', r);
  sc := quest_coder.quest_coder_friends_state(c, 'Cy');
  assert jsonb_array_length(sc->'outgoing') = 1, 'declined still shows as sent';
  r := quest_coder.quest_coder_friend_request(c, 'Cy', sa->>'code');
  assert r->>'result' = 'already_sent', format('no resend after decline: %s', r);
  r := quest_coder.quest_coder_friend_remove(c, 'Cy', link::bigint);
  assert jsonb_array_length(r->'outgoing') = 1, 'cancelling a declined request changes nothing';
  -- a changes her mind and asks c: the link turns around.
  r := quest_coder.quest_coder_friend_request(a, 'Ada', sc->>'code');
  assert r->>'result' = 'sent', format('turn around: %s', r);
  r := quest_coder.quest_coder_friend_request(c, 'Cy', sa->>'code');
  assert r->>'result' = 'accepted', format('mutual request accepts: %s', r);

  -- Remove, regenerate.
  link := quest_coder.quest_coder_friends_state(a, 'Ada')->'friends'->0->>'id';
  r := quest_coder.quest_coder_friend_remove(a, 'Ada', link::bigint);
  assert jsonb_array_length(r->'friends') = 1, format('removed one friend: %s', r);
  old_code := sa->>'code';
  r := quest_coder.quest_coder_friend_regenerate_code(a, 'Ada Renamed');
  assert r->>'code' <> old_code, 'new code';
  assert (select display_name from quest_coder.players where user_id = a) = 'Ada Renamed', 'name follows the session';
  r := quest_coder.quest_coder_friend_request(b, 'Bo', old_code);
  assert r->>'result' = 'not_found', 'old code stops working';

  -- Ten attempts an hour, wrong codes included.
  for i in 1..12 loop r := quest_coder.quest_coder_friend_request(b, 'Bo', 'ZZZZ-ZZZZ'); end loop;
  assert r->>'result' = 'rate_limited', format('rate limit: %s', r);
  assert (select count(*) from quest_coder.friend_attempts where user_id = b) = 10, 'limited attempts are not recorded';
end
$$;


-- Parties (202610080001): invites, join, ready, region, leave/lead hand-over, kick, offline drop, online dots.
insert into auth.users(id) values ('00000000-0000-0000-0000-00000000000d') on conflict do nothing;
do $$
declare
  a uuid := '00000000-0000-0000-0000-00000000000a';
  b uuid := '00000000-0000-0000-0000-00000000000b';
  c uuid := '00000000-0000-0000-0000-00000000000c';
  d uuid := '00000000-0000-0000-0000-00000000000d';
  r jsonb; link_ab text; link_ac text; link_ad text; inv text; pid text; member text;
  regions text[] := array['forest-of-patience-climbing-stairs', 'spun-vault-binary-search'];
begin
  -- Fresh friendships for a with b, c, d.
  delete from quest_coder.friend_links where a in (requester, addressee);
  insert into quest_coder.friend_links(requester, addressee, status, responded_at) values (a, b, 'accepted', now()), (a, c, 'accepted', now()), (a, d, 'accepted', now());
  perform quest_coder.quest_coder_friends_state(d, 'Dee');
  link_ab := (select id::text from quest_coder.friend_links where requester = a and addressee = b);
  link_ac := (select id::text from quest_coder.friend_links where requester = a and addressee = c);
  link_ad := (select id::text from quest_coder.friend_links where requester = a and addressee = d);

  r := quest_coder.quest_coder_party(a, 'Ada', '{"action":"state"}');
  assert r->'state'->'party' = 'null'::jsonb and length(r->'state'->>'inbox') >= 32, format('no party yet: %s', r);
  r := quest_coder.quest_coder_party(b, 'Bo', jsonb_build_object('action', 'invite', 'friend', link_ac));
  assert r->>'result' = 'not_friend', format('b is not friends with c: %s', r);

  r := quest_coder.quest_coder_party(a, 'Ada', jsonb_build_object('action', 'invite', 'friend', link_ab));
  assert r->>'result' = 'invited', format('invite b: %s', r);
  pid := r->'state'->'party'->>'id';
  assert (r->'state'->'party'->'members'->0->>'leader')::boolean, 'inviter leads';
  assert r->'topics' ? ('party:' || pid), format('topics: %s', r->'topics');
  r := quest_coder.quest_coder_party(a, 'Ada', jsonb_build_object('action', 'invite', 'friend', link_ab));
  assert r->>'result' = 'already_invited', 'renew';
  r := quest_coder.quest_coder_party(a, 'Ada', jsonb_build_object('action', 'invite', 'friend', link_ac));
  assert r->>'result' = 'invited', 'invite c';
  r := quest_coder.quest_coder_party(a, 'Ada', jsonb_build_object('action', 'invite', 'friend', link_ad));
  assert r->>'result' = 'full', format('2 invites + leader fill 3 seats: %s', r);

  r := quest_coder.quest_coder_party(b, 'Bo', '{"action":"state"}');
  assert jsonb_array_length(r->'state'->'incoming') = 1 and r->'state'->'incoming'->0->>'from' = 'Ada', format('b sees invite: %s', r);
  inv := r->'state'->'incoming'->0->>'id';
  r := quest_coder.quest_coder_party(c, 'Cy', jsonb_build_object('action', 'join', 'id', inv));
  assert r->>'result' = 'not_found', 'only the invitee can join';
  r := quest_coder.quest_coder_party(b, 'Bo', jsonb_build_object('action', 'join', 'id', inv));
  assert r->>'result' = 'joined' and jsonb_array_length(r->'state'->'party'->'members') = 2, format('b joins: %s', r);
  assert r->'state'->'party'->>'notice' = 'Bo joined the party.', 'join notice';

  r := quest_coder.quest_coder_party(b, 'Bo', '{"action":"ready","ready":true}');
  assert (r->'state'->'party'->'members'->1->>'ready')::boolean, 'b ready';
  r := quest_coder.quest_coder_party(b, 'Bo', '{"action":"region","region":"spun-vault-binary-search"}', regions);
  assert r->>'result' = 'not_leader', 'only the leader picks';
  r := quest_coder.quest_coder_party(a, 'Ada', '{"action":"region","region":"nowhere"}', regions);
  assert r->>'result' = 'unknown_region', 'region must be allowed';
  r := quest_coder.quest_coder_party(a, 'Ada', '{"action":"region","region":"spun-vault-binary-search"}', regions);
  assert r->'state'->'party'->>'region' = 'spun-vault-binary-search', 'region set';
  assert not (r->'state'->'party'->'members'->1->>'ready')::boolean, 'the base function still clears ready (the app calls the wrapper, 202610120001)';

  -- The leader leaves: Bo (longest-standing) leads.
  r := quest_coder.quest_coder_party(a, 'Ada', '{"action":"leave"}');
  assert r->'state'->'party' = 'null'::jsonb, 'a left';
  r := quest_coder.quest_coder_party(b, 'Bo', '{"action":"state"}');
  assert (r->'state'->'party'->'members'->0->>'leader')::boolean and r->'state'->'party'->'members'->0->>'name' = 'Bo', format('lead passes: %s', r);

  -- c accepts the still-open invite; Bo removes c.
  inv := (quest_coder.quest_coder_party(c, 'Cy', '{"action":"state"}'))->'state'->'incoming'->0->>'id';
  r := quest_coder.quest_coder_party(c, 'Cy', jsonb_build_object('action', 'join', 'id', inv));
  assert r->>'result' = 'joined', format('c joins: %s', r);
  member := r->'state'->'party'->'members'->1->>'id';
  r := quest_coder.quest_coder_party(c, 'Cy', jsonb_build_object('action', 'kick', 'member', member));
  assert r->>'result' = 'not_leader', 'members cannot kick';
  r := quest_coder.quest_coder_party(b, 'Bo', jsonb_build_object('action', 'kick', 'member', member));
  assert jsonb_array_length(r->'state'->'party'->'members') = 1 and r->'state'->'party'->>'notice' = 'Cy was removed from the party.', format('kick: %s', r);

  -- Offline for 2 minutes in the lobby: dropped on the next call by anyone in the party.
  inv := null;
  update quest_coder.friend_links set status = 'accepted' where requester = a and addressee = b;
  r := quest_coder.quest_coder_party(a, 'Ada', jsonb_build_object('action', 'invite', 'friend', link_ab));
  inv := (quest_coder.quest_coder_party(b, 'Bo', '{"action":"state"}'))->'state'->'incoming'->0->>'id';
  r := quest_coder.quest_coder_party(b, 'Bo', jsonb_build_object('action', 'join', 'id', inv));
  assert r->>'result' = 'joined' and jsonb_array_length(r->'state'->'party'->'members') = 2, format('b switches parties: %s', r);
  update quest_coder.player_presence set last_seen_at = now() - interval '3 minutes' where user_id = a;
  r := quest_coder.quest_coder_party(b, 'Bo', '{"action":"state"}');
  assert jsonb_array_length(r->'state'->'party'->'members') = 1 and (r->'state'->'party'->'members'->0->>'leader')::boolean, format('offline leader dropped: %s', r);

  -- Online dots in the friends list.
  r := quest_coder.quest_coder_friends_state(a, 'Ada');
  assert (select bool_or((x->>'online')::boolean) from jsonb_array_elements(r->'friends') x where x->>'name' = 'Bo'), format('Bo online: %s', r);
  assert not (select bool_or((x->>'online')::boolean) from jsonb_array_elements(r->'friends') x where x->>'name' = 'Dee'), 'Dee never checked in';
end
$$;

-- Party questline (202610090001): START, claims, clears in the leader's world, rewards once.
do $$
declare
  a uuid := '00000000-0000-0000-0000-00000000000a';
  b uuid := '00000000-0000-0000-0000-00000000000b';
  c uuid := '00000000-0000-0000-0000-00000000000c';
  r jsonb; inv text;
  vault text := 'spun-vault-binary-search';
  quests text[] := array['spun-vault-binary-search/vault-keepers-ledger', 'spun-vault-binary-search/vault-find-the-seam', 'spun-vault-binary-search/vault-smooth-stretch'];
  link_ab text := (select id::text from quest_coder.friend_links where requester = a and addressee = b);
  link_ac text := (select id::text from quest_coder.friend_links where requester = a and addressee = c);
  xp_before integer;
begin
  perform quest_coder.quest_coder_party_run(b, 'Bo', '{"action":"leave"}');
  r := quest_coder.quest_coder_party_run(a, 'Ada', jsonb_build_object('action', 'invite', 'friend', link_ab));
  assert r->>'result' = 'invited' and r->'state'->'party'->'run' = 'null'::jsonb, format('invite via run wrapper: %s', r);
  inv := (quest_coder.quest_coder_party_run(b, 'Bo', '{"action":"state"}'))->'state'->'incoming'->0->>'id';
  perform quest_coder.quest_coder_party_run(b, 'Bo', jsonb_build_object('action', 'join', 'id', inv));
  r := quest_coder.quest_coder_party_run(a, 'Ada', '{"action":"start"}');
  assert r->>'result' = 'no_region', format('start without region: %s', r);
  perform quest_coder.quest_coder_party_run(b, 'Bo', '{"action":"ready","ready":true}');
  r := quest_coder.quest_coder_party_run(a, 'Ada', jsonb_build_object('action', 'region', 'region', vault), array[vault]);
  assert r->>'result' = 'ok' and r->'state'->'party'->>'region' = vault, format('region via wrapper: %s', r);
  assert (r->'state'->'party'->'members'->1->>'ready')::boolean, format('picking the region keeps READY (202610120001): %s', r);
  assert r->'state'->'party'->>'notice' = 'Ada changed the party region.', format('region notice: %s', r);
  assert r->'topics' ? ('party:' || (r->'state'->'party'->>'id')), 'region change pings the party';
  perform quest_coder.quest_coder_party_run(b, 'Bo', '{"action":"ready","ready":false}');
  assert (quest_coder.quest_coder_party_run(a, 'Ada', '{"action":"start"}'))->>'result' = 'not_ready', 'start needs READY';
  perform quest_coder.quest_coder_party_run(b, 'Bo', '{"action":"ready","ready":true}');
  assert (quest_coder.quest_coder_party_run(b, 'Bo', '{"action":"start"}'))->>'result' = 'not_leader', 'only the leader starts';
  r := quest_coder.quest_coder_party_run(a, 'Ada', '{"action":"start"}');
  assert r->>'result' = 'ok' and r->'state'->'party'->'run' = jsonb_build_object('region', vault, 'claims', '[]'::jsonb), format('started: %s', r);
  assert not (r->'state'->'party'->'members'->1->>'ready')::boolean, 'START resets READY';
  assert r->'topics' ? ('party:' || (r->'state'->'party'->>'id')), format('start pings: %s', r->'topics');
  assert (quest_coder.quest_coder_party_run(a, 'Ada', jsonb_build_object('action', 'region', 'region', vault), array[vault]))->>'result' = 'run_active', 'region locked during run';

  assert (quest_coder.quest_coder_party_run(b, 'Bo', '{"action":"claim","quest":"boss-mimic-king"}', quests))->>'result' = 'unknown_quest', 'boss not claimable';
  assert (quest_coder.quest_coder_party_run(b, 'Bo', '{"action":"claim","quest":"vault-find-the-seam"}', quests))->>'result' = 'ok', 'b claims seam';
  assert (quest_coder.quest_coder_party_run(a, 'Ada', '{"action":"claim","quest":"vault-find-the-seam"}', quests))->>'result' = 'taken', 'taken';
  r := quest_coder.quest_coder_party_run(b, 'Bo', '{"action":"claim","quest":"vault-smooth-stretch"}', quests);
  assert jsonb_array_length(r->'state'->'party'->'run'->'claims') = 1 and r->'state'->'party'->'run'->'claims'->0->>'quest' = 'vault-smooth-stretch'
    and (r->'state'->'party'->'run'->'claims'->0->>'you')::boolean, format('one claim at a time: %s', r);

  assert quest_coder.quest_coder_party_claim_for(b, 'vault-find-the-seam') is null, 'released claim';
  assert quest_coder.quest_coder_party_claim_for(b, 'vault-smooth-stretch')->>'leader' = a::text, 'claim in the leader''s world';
  r := quest_coder.quest_coder_party_record_clear(b, 'vault-smooth-stretch');
  assert (r->>'firstReward')::boolean and (r->>'cleared')::boolean, format('first clear: %s', r);
  assert not (quest_coder.quest_coder_party_record_clear(b, 'vault-smooth-stretch')->>'firstReward')::boolean, 'rewards once';
  assert quest_coder.quest_coder_party_rewarded(b, 'vault-smooth-stretch') and not quest_coder.quest_coder_party_rewarded(c, 'vault-smooth-stretch'), 'rewarded lookup';
  assert (quest_coder.quest_coder_party_run(a, 'Ada', '{"action":"state"}'))->'state'->'party'->>'notice' = 'Bo cleared their quest.', 'clear notice';
  assert (quest_coder.quest_coder_party_run(b, 'Bo', '{"action":"unclaim","quest":"vault-smooth-stretch"}'))->>'result' = 'not_found', 'cleared claims stay';

  perform quest_coder.quest_coder_credit_clear(a, 'vault-smooth-stretch');
  perform quest_coder.quest_coder_credit_clear(a, 'vault-smooth-stretch');
  assert (select (payload->'cleared'->>'vault-smooth-stretch')::boolean from quest_coder.progress where user_id = a), 'leader world cleared';
  xp_before := coalesce((select (payload->'rewards'->>'xp')::integer from quest_coder.progress where user_id = b), 0);
  r := quest_coder.quest_coder_grant_party_reward(b, '{"challengeId":"vault-smooth-stretch","baseXp":40,"shards":0,"gold":10,"skill":"binary-search"}');
  assert r->'grant'->>'reason' = 'party reward grant' and (r->'progress'->'rewards'->>'xp')::integer = xp_before + 40, format('solver reward: %s', r);
  assert r->'progress'->'cleared'->'vault-smooth-stretch' is null, 'solver''s own campaign does not move';

  -- Cy joins mid-run, claims, leaves: the claim is free again; Bo's cleared one stays.
  perform quest_coder.quest_coder_party_run(a, 'Ada', jsonb_build_object('action', 'invite', 'friend', link_ac));
  inv := (quest_coder.quest_coder_party_run(c, 'Cy', '{"action":"state"}'))->'state'->'incoming'->0->>'id';
  perform quest_coder.quest_coder_party_run(c, 'Cy', jsonb_build_object('action', 'join', 'id', inv));
  perform quest_coder.quest_coder_party_run(c, 'Cy', '{"action":"claim","quest":"vault-keepers-ledger"}', quests);
  perform quest_coder.quest_coder_party_run(c, 'Cy', '{"action":"leave"}');
  r := quest_coder.quest_coder_party_run(a, 'Ada', '{"action":"state"}');
  assert jsonb_array_length(r->'state'->'party'->'run'->'claims') = 1, format('left claim released: %s', r);
  assert quest_coder.quest_coder_party_claim_for(c, 'vault-keepers-ledger') is null, 'no claim after leaving';
  assert (quest_coder.quest_coder_party_run(a, 'Ada', '{"action":"claim","quest":"vault-keepers-ledger"}', quests))->>'result' = 'ok', 'claim free again';

  assert (quest_coder.quest_coder_party_run(b, 'Bo', '{"action":"end_run"}'))->>'result' = 'not_leader', 'only the leader ends';
  r := quest_coder.quest_coder_party_run(a, 'Ada', '{"action":"end_run"}');
  assert r->'state'->'party'->'run' = 'null'::jsonb and not exists (select 1 from quest_coder.party_claims), format('ended: %s', r);
end
$$;

-- Party boss fight tables (202610100001): log order, cascades from the party.
do $$
declare
  a uuid := '00000000-0000-0000-0000-00000000000a';
  pid uuid := (select party_id from quest_coder.party_members where user_id = '00000000-0000-0000-0000-00000000000a');
  s1 bigint; s2 bigint;
begin
  assert pid is not null, 'Ada still has a party';
  insert into quest_coder.party_boss(party_id, boss_id, region) values (pid, 'boss-mimic-king', 'spun-vault-binary-search');
  insert into quest_coder.party_boss_fighters(party_id, user_id, state, last_seen) values (pid, a, 'joined', now());
  insert into quest_coder.party_boss_updates(party_id, user_id, data) values (pid, a, 'AAAA') returning seq into s1;
  insert into quest_coder.party_boss_updates(party_id, user_id, data) values (pid, a, 'AAAA') returning seq into s2;
  assert s2 > s1, 'updates are ordered';
  insert into quest_coder.party_boss_votes(party_id, target, voter) values (pid, a, a);
  begin
    insert into quest_coder.party_boss_fighters(party_id, user_id, state) values (pid, '00000000-0000-0000-0000-00000000000b', 'sleeping');
    raise exception 'bad fighter state unexpectedly allowed';
  exception when check_violation then null;
  end;
  update quest_coder.party_boss set status = 'grading' where party_id = pid and status = 'fighting';
  assert (select status from quest_coder.party_boss where party_id = pid) = 'grading', 'status compare-and-set';
  delete from quest_coder.parties where id = pid;
  assert not exists (select 1 from quest_coder.party_boss_updates where party_id = pid)
     and not exists (select 1 from quest_coder.party_boss_fighters where party_id = pid)
     and not exists (select 1 from quest_coder.party_boss_votes where party_id = pid), 'the fight goes with the party';
end
$$;

-- Party START draft (202610110001): stage/round compare-and-set, picks cascade with the party.
do $$
declare
  a uuid := '00000000-0000-0000-0000-00000000000a';
  pid uuid;
  n integer;
begin
  insert into quest_coder.parties(leader) values (a) returning id into pid;
  insert into quest_coder.party_drafts(party_id, stage, round, data) values (pid, 'pick', 1, '{"mode":"pick"}');
  insert into quest_coder.party_draft_picks(party_id, round, user_id, quest_id) values (pid, 1, a, 'vault-find-the-seam');
  insert into quest_coder.party_draft_picks(party_id, round, user_id, quest_id) values (pid, 1, a, 'vault-keepers-ledger')
    on conflict (party_id, round, user_id) do update set quest_id = excluded.quest_id;
  assert (select quest_id from quest_coder.party_draft_picks where party_id = pid) = 'vault-keepers-ledger', 'moving your hand replaces the pick';
  update quest_coder.party_drafts set stage = 'resolving' where party_id = pid and stage = 'pick' and round = 1;
  get diagnostics n = row_count;
  assert n = 1, 'first close wins';
  update quest_coder.party_drafts set stage = 'resolving' where party_id = pid and stage = 'pick' and round = 1;
  get diagnostics n = row_count;
  assert n = 0, 'second close loses';
  begin
    insert into quest_coder.party_drafts(party_id, stage, round, data) values (pid, 'dancing', 1, '{}');
    raise exception 'bad draft stage unexpectedly allowed';
  exception when check_violation or unique_violation then null;
  end;
  delete from quest_coder.parties where id = pid;
  assert not exists (select 1 from quest_coder.party_draft_picks where party_id = pid)
     and not exists (select 1 from quest_coder.party_drafts where party_id = pid), 'the draft goes with the party';
end
$$;

-- Party Assist rooms (202610130001): one room per quest, log order, owner/helper roles, cascades from the party.
do $$
declare
  a uuid := '00000000-0000-0000-0000-00000000000a';
  b uuid := '00000000-0000-0000-0000-00000000000b';
  pid uuid;
  s1 bigint; s2 bigint;
  n integer;
begin
  insert into quest_coder.parties(leader) values (a) returning id into pid;
  insert into quest_coder.party_assist(party_id, quest_id, owner, region, claimed_at, lineup)
    values (pid, 'vault-find-the-seam', a, 'spun-vault-binary-search', '2026-10-12T10:00:00Z', '1,2')
    on conflict (party_id, quest_id) do nothing;
  get diagnostics n = row_count;
  assert n = 1, 'room opens';
  insert into quest_coder.party_assist(party_id, quest_id, owner, region, claimed_at, lineup)
    values (pid, 'vault-find-the-seam', b, 'spun-vault-binary-search', 'x', '1,2')
    on conflict (party_id, quest_id) do nothing;
  get diagnostics n = row_count;
  assert n = 0 and (select owner from quest_coder.party_assist where party_id = pid) = a, 'one room per quest: the first opener keeps it';
  insert into quest_coder.party_assist_people(party_id, quest_id, user_id, role) values (pid, 'vault-find-the-seam', a, 'owner');
  insert into quest_coder.party_assist_people(party_id, quest_id, user_id, role, last_seen) values (pid, 'vault-find-the-seam', b, 'helper', now());
  begin
    insert into quest_coder.party_assist_people(party_id, quest_id, user_id, role) values (pid, 'vault-smooth-stretch', b, 'helper');
    raise exception 'helper in a room that does not exist unexpectedly allowed';
  exception when foreign_key_violation then null;
  end;
  begin
    insert into quest_coder.party_assist_people(party_id, quest_id, user_id, role) values (pid, 'vault-find-the-seam', '00000000-0000-0000-0000-00000000000c', 'boss');
    raise exception 'bad assist role unexpectedly allowed';
  exception when check_violation or foreign_key_violation then null;
  end;
  insert into quest_coder.party_assist_updates(party_id, quest_id, user_id, data) values (pid, 'vault-find-the-seam', a, 'AAAA') returning seq into s1;
  insert into quest_coder.party_assist_updates(party_id, quest_id, user_id, data) values (pid, 'vault-find-the-seam', b, 'AAAA') returning seq into s2;
  assert s2 > s1, 'assist updates are ordered';
  delete from quest_coder.party_assist_people where party_id = pid and user_id = b and role = 'helper';
  assert (select count(*) from quest_coder.party_assist_people where party_id = pid) = 1, 'a helper leaves, the owner stays';
  delete from quest_coder.party_assist where party_id = pid and quest_id = 'vault-find-the-seam';
  assert not exists (select 1 from quest_coder.party_assist_updates where party_id = pid)
     and not exists (select 1 from quest_coder.party_assist_people where party_id = pid), 'stop sharing ends the room';
  insert into quest_coder.party_assist(party_id, quest_id, owner, region, claimed_at, lineup) values (pid, 'vault-smooth-stretch', a, 'spun-vault-binary-search', 'x', '1');
  insert into quest_coder.party_assist_updates(party_id, quest_id, user_id, data) values (pid, 'vault-smooth-stretch', a, 'AAAA');
  delete from quest_coder.parties where id = pid;
  assert not exists (select 1 from quest_coder.party_assist where party_id = pid)
     and not exists (select 1 from quest_coder.party_assist_updates where party_id = pid), 'rooms go with the party';
end
$$;

-- Party boss ready room (202610160001): one row per member, upsert by (party, user), goes with the party.
do $$
declare
  a uuid := '00000000-0000-0000-0000-00000000000a';
  pid uuid;
begin
  insert into quest_coder.parties(leader) values (a) returning id into pid;
  insert into quest_coder.party_boss_gate(party_id, user_id, region, lineup) values (pid, a, 'spun-vault-binary-search', a::text);
  insert into quest_coder.party_boss_gate(party_id, user_id, region, lineup, ready) values (pid, a, 'spun-vault-binary-search', a::text, true)
    on conflict (party_id, user_id) do update set ready = excluded.ready, last_seen = now();
  assert (select count(*) from quest_coder.party_boss_gate where party_id = pid) = 1, 'one gate row per member';
  assert (select ready and not skip from quest_coder.party_boss_gate where party_id = pid), 'ready set, no vote yet';
  delete from quest_coder.parties where id = pid;
  assert not exists (select 1 from quest_coder.party_boss_gate where party_id = pid), 'the ready room goes with the party';
end
$$;
-- Practice help (202610170001): free and remembered in practiceRevealed, never a multiplier input; every other write
-- keeps it; after the unlock the next recorded hint is one past what practice already showed.
insert into auth.users(id) values ('00000000-0000-0000-0000-00000000000e') on conflict do nothing;
do $$
declare
  e uuid := '00000000-0000-0000-0000-00000000000e';
  p jsonb;
  v bigint;
  result jsonb;
begin
  p := quest_coder.quest_coder_read_progress(e);
  assert not (p ? 'practiceRevealed'), format('absent until first used (old saves, pruning): %s', p);
  p := quest_coder.quest_coder_record_practice_hint(e, 'vault-find-the-seam', 3);
  p := quest_coder.quest_coder_record_practice_hint(e, 'vault-find-the-seam', 3);
  assert (p->'practiceRevealed'->'hints'->>'vault-find-the-seam')::int = 2, format('two practice hints: %s', p->'practiceRevealed');
  assert not (p->'hintsOpened' ? 'vault-find-the-seam'), 'practice hints are not a multiplier input';
  p := quest_coder.quest_coder_record_practice_solution(e, 'vault-find-the-seam');
  assert (p->'practiceRevealed'->'solutions'->>'vault-find-the-seam')::boolean and not (p->'solutionOpened' ? 'vault-find-the-seam'), format('practice solution: %s', p);
  v := (p->>'version')::bigint;
  p := quest_coder.quest_coder_record_practice_solution(e, 'vault-find-the-seam');
  assert (p->>'version')::bigint = v, 'a repeat practice solution changes nothing';

  -- Other writes keep it; a browser save can't write it.
  p := quest_coder.quest_coder_merge_client_progress(e, '{"practiceRevealed":{"hints":{"vault-smooth-stretch":3},"solutions":{"boss-mimic-king":true}},"savedCode":{}}');
  assert (p->'practiceRevealed'->'hints'->>'vault-find-the-seam')::int = 2 and not (p->'practiceRevealed'->'hints' ? 'vault-smooth-stretch')
     and not (p->'practiceRevealed'->'solutions' ? 'boss-mimic-king'), format('client merge keeps it and cannot write it: %s', p->'practiceRevealed');
  p := quest_coder.quest_coder_merge_notebook(e, '{"notes":{"vault-find-the-seam":"n"},"notesVersions":{"vault-find-the-seam":0}}');
  assert p->'practiceRevealed'->'solutions' ? 'vault-find-the-seam', 'notebook merge keeps it';
  p := quest_coder.quest_coder_record_activity(e, current_date);
  assert p->'practiceRevealed'->'hints' ? 'vault-find-the-seam', 'activity keeps it';

  -- Unlocked later: the clear pays in full (no hint or solution multiplier) and keeps the practice help.
  result := quest_coder.quest_coder_apply_clear(e, '{"challengeId":"vault-find-the-seam","baseXp":30,"gold":10,"shards":0,"hintMultiplier":0.8,"solutionMultiplier":0.5}');
  assert result->'grant'->>'xp' = '30' and result->'grant'->>'gold' = '10', format('full reward after practice help: %s', result->'grant');
  assert result->'progress'->'practiceRevealed'->'hints' ? 'vault-find-the-seam', 'apply_clear keeps it';

  -- After the unlock, a new hint is one past what practice showed (3, not 1); nothing new left changes nothing.
  p := quest_coder.quest_coder_record_hint(e, 'vault-find-the-seam', 3);
  assert (p->'hintsOpened'->>'vault-find-the-seam')::int = 3, format('next recorded hint after 2 practice hints: %s', p->'hintsOpened');
  v := (p->>'version')::bigint;
  p := quest_coder.quest_coder_record_hint(e, 'vault-find-the-seam', 3);
  assert (p->'hintsOpened'->>'vault-find-the-seam')::int = 3 and (p->>'version')::bigint = v, 'every hint shown: no change, no version bump';
  p := quest_coder.quest_coder_record_practice_hint(e, 'vault-find-the-seam', 3);
  assert (p->'practiceRevealed'->'hints'->>'vault-find-the-seam')::int = 2 and (p->>'version')::bigint = v, 'practice hint with nothing new left: no change';

  -- A practice solution never lowers a party reward either.
  perform quest_coder.quest_coder_record_practice_solution(e, 'vault-smooth-stretch');
  result := quest_coder.quest_coder_grant_party_reward(e, '{"challengeId":"vault-smooth-stretch","baseXp":40,"gold":10,"shards":0,"solutionMultiplier":0.5}');
  assert result->'grant'->>'xp' = '40', format('party reward ignores practice help: %s', result->'grant');
  -- A solution opened for real still halves (control).
  perform quest_coder.quest_coder_record_solution(e, 'vault-keepers-ledger');
  result := quest_coder.quest_coder_apply_clear(e, '{"challengeId":"vault-keepers-ledger","baseXp":30,"gold":10,"shards":0,"solutionMultiplier":0.5}');
  assert result->'grant'->>'xp' = '15', format('recorded solution still halves: %s', result->'grant');
end
$$;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
do $$
begin
  assert (select count(*) from quest_coder.progress) = 1, 'authenticated sees only own row';
  assert (select user_id from quest_coder.progress) = '00000000-0000-0000-0000-00000000000b', 'own row only';
  begin
    update quest_coder.progress set version = 999;
    raise exception 'authenticated update unexpectedly allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    perform quest_coder.quest_coder_apply_clear('00000000-0000-0000-0000-00000000000b', '{"challengeId":"x","baseXp":1}');
    raise exception 'authenticated RPC unexpectedly allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    perform quest_coder.quest_coder_merge_notebook('00000000-0000-0000-0000-00000000000b', '{"notes":{"x":"y"}}');
    raise exception 'authenticated notebook RPC unexpectedly allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    perform quest_coder.quest_coder_record_activity('00000000-0000-0000-0000-00000000000b', current_date);
    raise exception 'authenticated activity RPC unexpectedly allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    perform quest_coder.quest_coder_friends_state('00000000-0000-0000-0000-00000000000b', 'x');
    raise exception 'authenticated friends RPC unexpectedly allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from quest_coder.friend_links;
    raise exception 'authenticated friend_links read unexpectedly allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from quest_coder.party_boss_gate;
    raise exception 'authenticated party_boss_gate read unexpectedly allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    perform quest_coder.quest_coder_party('00000000-0000-0000-0000-00000000000b', 'x', '{"action":"state"}');
    raise exception 'authenticated party RPC unexpectedly allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    perform quest_coder.quest_coder_credit_clear('00000000-0000-0000-0000-00000000000b', 'x');
    raise exception 'authenticated credit_clear unexpectedly allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from quest_coder.party_boss_updates;
    raise exception 'authenticated party_boss_updates read unexpectedly allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from quest_coder.party_assist_updates;
    raise exception 'authenticated party_assist_updates read unexpectedly allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into quest_coder.party_assist_people(party_id, quest_id, user_id, role) values (gen_random_uuid(), 'x', '00000000-0000-0000-0000-00000000000b', 'helper');
    raise exception 'authenticated party_assist_people write unexpectedly allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from quest_coder.party_claims;
    raise exception 'authenticated party_claims read unexpectedly allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from quest_coder.party_members;
    raise exception 'authenticated party_members read unexpectedly allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    perform quest_coder.quest_coder_record_practice_hint('00000000-0000-0000-0000-00000000000b', 'x', 1);
    raise exception 'authenticated practice hint RPC unexpectedly allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    perform quest_coder.quest_coder_record_practice_solution('00000000-0000-0000-0000-00000000000b', 'x');
    raise exception 'authenticated practice solution RPC unexpectedly allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from quest_coder.players;
    raise exception 'authenticated players read unexpectedly allowed';
  exception when insufficient_privilege then null;
  end;
end
$$;
reset role;

set role anon;
do $$
begin
  begin
    perform 1 from quest_coder.progress;
    raise exception 'anon read unexpectedly allowed';
  exception when insufficient_privilege then null;
  end;
end
$$;
reset role;

-- Tutorial Island first-login choice (202610140001): set once, bumps the version once, clients can't write it.
do $$
declare
  c uuid := '00000000-0000-0000-0000-00000000000c';
  p jsonb;
  v bigint;
begin
  p := quest_coder.quest_coder_merge_client_progress(c, '{"startChoice":"island"}');
  assert p->'startChoice' is null, format('client save must not set startChoice: %s', p->'startChoice');
  p := quest_coder.quest_coder_choose_start(c, 'forest');
  assert p->>'startChoice' = 'forest', format('choice saved: %s', p->'startChoice');
  v := (p->>'version')::bigint;
  p := quest_coder.quest_coder_choose_start(c, 'island');
  assert p->>'startChoice' = 'forest' and (p->>'version')::bigint = v, format('second choice ignored: %s', p);
  begin
    perform quest_coder.quest_coder_choose_start(c, 'volcano');
    raise exception 'invalid start choice unexpectedly accepted';
  exception when raise_exception then
    if sqlerrm <> 'invalid start choice' then raise; end if;
  end;
end
$$;

-- Small quests (202610150001): the 5 XP floor never lifts a quest above its own base XP.
do $$
declare
  c uuid := '00000000-0000-0000-0000-00000000000c';
  result jsonb;
begin
  result := quest_coder.quest_coder_apply_clear(c, '{"challengeId":"joust-read-the-shout","baseXp":4,"gold":1,"shards":0}');
  assert (result->'grant'->>'xp')::int = 4, format('a 4 XP quest pays 4: %s', result->'grant');
  perform quest_coder.quest_coder_record_solution(c, 'joust-write-it-down');
  result := quest_coder.quest_coder_apply_clear(c, '{"challengeId":"joust-write-it-down","baseXp":15,"gold":5,"shards":0,"solutionMultiplier":0.2}');
  assert (result->'grant'->>'xp')::int = 5, format('the floor still applies to bigger quests: %s', result->'grant');
end
$$;

\echo 'quest_coder migration checks passed'
