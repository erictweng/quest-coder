-- Parties (C2): presence, parties, members, invites. Safe to apply more than once. Needs 202610070001 (friends).
--
-- Same rules as lib/party.ts and the local store (lib/party-store.ts). Only the app server (service_role) calls
-- quest_coder_party(); browsers never touch these tables. Every call is also a heartbeat.
-- Realtime: the server pings `party:<party id>` / `inbox:<inbox key>` with an empty broadcast after changes;
-- browsers then fetch the state again. Party ids and inbox keys are random and only given to the players concerned.

create table if not exists quest_coder.player_presence (
  user_id uuid primary key references auth.users(id) on delete cascade,
  inbox_key text not null unique default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  last_seen_at timestamptz not null default 'epoch'
);

create table if not exists quest_coder.parties (
  id uuid primary key default gen_random_uuid(),
  leader uuid not null references auth.users(id) on delete cascade,
  region text check (region is null or char_length(region) <= 120),
  notice text check (notice is null or char_length(notice) <= 160),
  notice_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists quest_coder.party_members (
  id bigint generated always as identity primary key,
  party_id uuid not null references quest_coder.parties(id) on delete cascade,
  user_id uuid not null unique references auth.users(id) on delete cascade,
  ready boolean not null default false,
  joined_at timestamptz not null default clock_timestamp()
);
create index if not exists party_members_party on quest_coder.party_members (party_id);

create table if not exists quest_coder.party_invites (
  id bigint generated always as identity primary key,
  party_id uuid not null references quest_coder.parties(id) on delete cascade,
  from_user uuid not null references auth.users(id) on delete cascade,
  to_user uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null,
  unique (party_id, to_user)
);
create index if not exists party_invites_to on quest_coder.party_invites (to_user);

alter table quest_coder.player_presence enable row level security;
alter table quest_coder.parties enable row level security;
alter table quest_coder.party_members enable row level security;
alter table quest_coder.party_invites enable row level security;
revoke all on quest_coder.player_presence, quest_coder.parties, quest_coder.party_members, quest_coder.party_invites from public, anon, authenticated;
grant all on quest_coder.player_presence, quest_coder.parties, quest_coder.party_members, quest_coder.party_invites to service_role;

-- Inbox key for a player (created on first use, never online until they check in).
create or replace function quest_coder.quest_coder_inbox(p_user_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  key text;
begin
  insert into quest_coder.player_presence(user_id) values (p_user_id) on conflict (user_id) do nothing;
  select inbox_key into key from quest_coder.player_presence where user_id = p_user_id;
  return key;
end;
$$;

-- Someone leaves (or is removed / dropped): pass the lead to the longest-standing member, or end the party.
create or replace function quest_coder.quest_coder_party_leave(p_user_id uuid, p_party_id uuid, p_notice text)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  next_leader uuid;
  topics text[] := array[]::text[];
begin
  delete from quest_coder.party_members where user_id = p_user_id and party_id = p_party_id;
  select user_id into next_leader from quest_coder.party_members where party_id = p_party_id order by joined_at, id limit 1;
  if next_leader is null then
    select coalesce(array_agg('inbox:' || quest_coder.quest_coder_inbox(to_user)), array[]::text[]) into topics
      from quest_coder.party_invites where party_id = p_party_id;
    delete from quest_coder.parties where id = p_party_id;
    return topics;
  end if;
  update quest_coder.parties set leader = next_leader where id = p_party_id and leader = p_user_id;
  update quest_coder.party_members set ready = false where party_id = p_party_id;
  update quest_coder.parties set notice = left(p_notice, 160), notice_at = now() where id = p_party_id;
  return topics;
end;
$$;

-- Drop lobby members not seen for 2 minutes.
create or replace function quest_coder.quest_coder_party_tidy(p_party_id uuid)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  gone record;
  topics text[] := array[]::text[];
begin
  for gone in
    select m.user_id, coalesce(pl.display_name, 'A player') as name
    from quest_coder.party_members m
    left join quest_coder.player_presence p on p.user_id = m.user_id
    left join quest_coder.players pl on pl.user_id = m.user_id
    where m.party_id = p_party_id and (p.last_seen_at is null or p.last_seen_at < now() - interval '2 minutes')
  loop
    topics := topics || ('party:' || p_party_id::text) || quest_coder.quest_coder_party_leave(gone.user_id, p_party_id, gone.name || ' was offline for 2 minutes and left the party.');
  end loop;
  return topics;
end;
$$;

create or replace function quest_coder.quest_coder_party_read(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  mine quest_coder.party_members%rowtype;
  p quest_coder.parties%rowtype;
  party jsonb := null;
  incoming jsonb;
begin
  select * into mine from quest_coder.party_members where user_id = p_user_id;
  if found then
    select * into p from quest_coder.parties where id = mine.party_id;
    party := jsonb_build_object(
      'id', p.id::text,
      'region', p.region,
      'notice', case when p.notice_at >= now() - interval '60 seconds' then p.notice else null end,
      'members', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', m.id::text,
          'name', coalesce(pl.display_name, 'Player'),
          'xp', case when jsonb_typeof(pr.payload->'rewards'->'xp') = 'number' then greatest(0, floor((pr.payload->'rewards'->>'xp')::numeric))::bigint else 0 end,
          'leader', m.user_id = p.leader,
          'ready', m.ready,
          'online', coalesce(ps.last_seen_at >= now() - interval '70 seconds', false),
          'you', m.user_id = p_user_id
        ) order by m.joined_at, m.id)
        from quest_coder.party_members m
        left join quest_coder.players pl on pl.user_id = m.user_id
        left join quest_coder.progress pr on pr.user_id = m.user_id
        left join quest_coder.player_presence ps on ps.user_id = m.user_id
        where m.party_id = p.id), '[]'::jsonb),
      'invites', coalesce((
        select jsonb_agg(jsonb_build_object('id', i.id::text, 'name', coalesce(pl.display_name, 'Player'), 'expiresAt', i.expires_at) order by i.id)
        from quest_coder.party_invites i left join quest_coder.players pl on pl.user_id = i.to_user
        where i.party_id = p.id), '[]'::jsonb)
    );
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', i.id::text, 'from', coalesce(pl.display_name, 'A friend'), 'region', pa.region,
      'seats', greatest(0, 3 - (select count(*) from quest_coder.party_members m where m.party_id = i.party_id)),
      'expiresAt', i.expires_at) order by i.id desc), '[]'::jsonb)
    into incoming
    from quest_coder.party_invites i
    join quest_coder.parties pa on pa.id = i.party_id
    left join quest_coder.players pl on pl.user_id = i.from_user
    where i.to_user = p_user_id;
  return jsonb_build_object('inbox', quest_coder.quest_coder_inbox(p_user_id), 'party', party, 'incoming', incoming);
end;
$$;

-- One entry point: p_action = {"action": "state" | "invite" | "cancel_invite" | "join" | "decline" | "leave" | "kick" | "ready" | "region", ...}.
create or replace function quest_coder.quest_coder_party(p_user_id uuid, p_display_name text, p_action jsonb, p_allowed_regions text[] default array[]::text[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  act text := coalesce(p_action->>'action', 'state');
  mine quest_coder.party_members%rowtype;
  p quest_coder.parties%rowtype;
  in_party boolean;
  target uuid;
  inv quest_coder.party_invites%rowtype;
  v_party uuid;
  my_name text;
  target_name text;
  outcome text := 'ok';
  topics text[] := array[]::text[];
  n bigint;
begin
  perform quest_coder.quest_coder_ensure_player(p_user_id, p_display_name);
  my_name := (select display_name from quest_coder.players where user_id = p_user_id);
  -- Heartbeat, expired invites, and the caller's party tidied.
  perform quest_coder.quest_coder_inbox(p_user_id);
  update quest_coder.player_presence set last_seen_at = now() where user_id = p_user_id;
  delete from quest_coder.party_invites where expires_at < now();
  select * into mine from quest_coder.party_members where user_id = p_user_id;
  if found then
    -- Serialise changes to one party.
    perform 1 from quest_coder.parties where id = mine.party_id for update;
    topics := topics || quest_coder.quest_coder_party_tidy(mine.party_id);
  end if;
  select * into mine from quest_coder.party_members where user_id = p_user_id;
  in_party := found;
  if in_party then select * into p from quest_coder.parties where id = mine.party_id; end if;

  if act = 'invite' then
    select case when l.requester = p_user_id then l.addressee else l.requester end into target
      from quest_coder.friend_links l
      where l.id = (case when (p_action->>'friend') ~ '^\d{1,15}$' then (p_action->>'friend')::bigint else -1 end)
        and l.status = 'accepted' and (l.requester = p_user_id or l.addressee = p_user_id);
    if target is null then outcome := 'not_friend';
    elsif in_party and exists (select 1 from quest_coder.party_members where user_id = target and party_id = mine.party_id) then outcome := 'already_member';
    else
      if not in_party then
        insert into quest_coder.parties(leader) values (p_user_id) returning id into v_party;
        insert into quest_coder.party_members(party_id, user_id) values (v_party, p_user_id);
      else
        v_party := mine.party_id;
      end if;
      topics := topics || ('party:' || v_party::text) || ('inbox:' || quest_coder.quest_coder_inbox(target));
      select * into inv from quest_coder.party_invites i where i.party_id = v_party and i.to_user = target;
      if found then
        update quest_coder.party_invites set expires_at = now() + interval '10 minutes', from_user = p_user_id where id = inv.id;
        outcome := 'already_invited';
      elsif (select count(*) from quest_coder.party_members m where m.party_id = v_party) + (select count(*) from quest_coder.party_invites i where i.party_id = v_party) >= 3 then
        outcome := 'full';
      else
        insert into quest_coder.party_invites(party_id, from_user, to_user, expires_at) values (v_party, p_user_id, target, now() + interval '10 minutes');
        outcome := 'invited';
      end if;
    end if;

  elsif act = 'cancel_invite' then
    if not in_party then outcome := 'not_in_party';
    else
      delete from quest_coder.party_invites i
        where i.id = (case when (p_action->>'id') ~ '^\d{1,15}$' then (p_action->>'id')::bigint else -1 end) and i.party_id = mine.party_id
        returning * into inv;
      if inv.id is null then outcome := 'not_found';
      else topics := topics || ('party:' || mine.party_id::text) || ('inbox:' || quest_coder.quest_coder_inbox(inv.to_user));
      end if;
    end if;

  elsif act in ('join', 'decline') then
    delete from quest_coder.party_invites i
      where i.id = (case when (p_action->>'id') ~ '^\d{1,15}$' then (p_action->>'id')::bigint else -1 end) and i.to_user = p_user_id
      returning * into inv;
    if inv.id is null then outcome := 'not_found';
    else
      topics := topics || ('party:' || inv.party_id::text);
      if act = 'decline' then outcome := 'declined';
      elsif inv.expires_at < now() then outcome := 'expired';
      else
        perform 1 from quest_coder.parties where id = inv.party_id for update;
        topics := topics || quest_coder.quest_coder_party_tidy(inv.party_id);
        if not exists (select 1 from quest_coder.parties where id = inv.party_id) then outcome := 'expired';
        elsif in_party and mine.party_id = inv.party_id then outcome := 'joined';
        elsif (select count(*) from quest_coder.party_members m where m.party_id = inv.party_id) >= 3 then outcome := 'full';
        else
          if in_party then
            topics := topics || ('party:' || mine.party_id::text) || quest_coder.quest_coder_party_leave(p_user_id, mine.party_id, my_name || ' joined another party.');
          end if;
          insert into quest_coder.party_members(party_id, user_id) values (inv.party_id, p_user_id);
          update quest_coder.party_members set ready = false where party_id = inv.party_id;
          update quest_coder.parties set notice = left(my_name || ' joined the party.', 160), notice_at = now() where id = inv.party_id;
          outcome := 'joined';
        end if;
      end if;
    end if;

  elsif act = 'leave' then
    if not in_party then outcome := 'not_in_party';
    else topics := topics || ('party:' || mine.party_id::text) || quest_coder.quest_coder_party_leave(p_user_id, mine.party_id, my_name || ' left the party.');
    end if;

  elsif act = 'kick' then
    if not in_party then outcome := 'not_in_party';
    elsif p.leader <> p_user_id then outcome := 'not_leader';
    else
      select m.user_id into target from quest_coder.party_members m
        where m.id = (case when (p_action->>'member') ~ '^\d{1,15}$' then (p_action->>'member')::bigint else -1 end) and m.party_id = mine.party_id and m.user_id <> p_user_id;
      if target is null then outcome := 'not_found';
      else
        target_name := coalesce((select display_name from quest_coder.players where user_id = target), 'A player');
        topics := topics || ('party:' || mine.party_id::text) || ('inbox:' || quest_coder.quest_coder_inbox(target))
          || quest_coder.quest_coder_party_leave(target, mine.party_id, target_name || ' was removed from the party.');
      end if;
    end if;

  elsif act = 'ready' then
    if not in_party then outcome := 'not_in_party';
    else
      update quest_coder.party_members set ready = coalesce((p_action->>'ready')::boolean, false) where id = mine.id;
      topics := topics || ('party:' || mine.party_id::text);
    end if;

  elsif act = 'region' then
    if not in_party then outcome := 'not_in_party';
    elsif p.leader <> p_user_id then outcome := 'not_leader';
    elsif not (coalesce(p_action->>'region', '') = any(p_allowed_regions)) then outcome := 'unknown_region';
    else
      update quest_coder.parties set region = p_action->>'region' where id = p.id;
      update quest_coder.party_members set ready = false where party_id = p.id;
      topics := topics || ('party:' || p.id::text);
      select topics || coalesce(array_agg('inbox:' || quest_coder.quest_coder_inbox(i.to_user)), array[]::text[]) into topics
        from quest_coder.party_invites i where i.party_id = p.id;
    end if;
  end if;

  return jsonb_build_object('result', outcome, 'state', quest_coder.quest_coder_party_read(p_user_id),
    'topics', (select coalesce(jsonb_agg(distinct t), '[]'::jsonb) from unnest(topics) t));
end;
$$;

-- Friends list now carries online dots (same window as party members).
create or replace function quest_coder.quest_coder_friends_state(p_user_id uuid, p_display_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  links jsonb;
begin
  perform quest_coder.quest_coder_ensure_player(p_user_id, p_display_name);
  select coalesce(jsonb_agg(r order by r.id desc), '[]'::jsonb) into links from (
    select l.id, l.requester = p_user_id as mine, l.status, l.created_at, l.responded_at, p.display_name as name,
      case when jsonb_typeof(pr.payload->'rewards'->'xp') = 'number' then greatest(0, floor((pr.payload->'rewards'->>'xp')::numeric))::bigint else 0 end as xp,
      coalesce(ps.last_seen_at >= now() - interval '70 seconds', false) as online
    from quest_coder.friend_links l
    join quest_coder.players p on p.user_id = case when l.requester = p_user_id then l.addressee else l.requester end
    left join quest_coder.progress pr on pr.user_id = p.user_id
    left join quest_coder.player_presence ps on ps.user_id = p.user_id
    where l.requester = p_user_id or l.addressee = p_user_id
    order by l.id desc
    limit 300
  ) r;
  return jsonb_build_object(
    'code', (select friend_code from quest_coder.players where user_id = p_user_id),
    'friends', coalesce((select jsonb_agg(jsonb_build_object('id', x->>'id', 'name', x->>'name', 'xp', x->'xp', 'since', coalesce(x->>'responded_at', x->>'created_at'), 'online', x->'online') order by x->>'name')
      from jsonb_array_elements(links) x where x->>'status' = 'accepted'), '[]'::jsonb),
    'incoming', coalesce((select jsonb_agg(jsonb_build_object('id', x->>'id', 'name', x->>'name', 'xp', x->'xp', 'at', x->>'created_at'))
      from jsonb_array_elements(links) x where x->>'status' = 'pending' and not (x->>'mine')::boolean), '[]'::jsonb),
    'outgoing', coalesce((select jsonb_agg(jsonb_build_object('id', x->>'id', 'name', x->>'name', 'xp', x->'xp', 'at', x->>'created_at'))
      from jsonb_array_elements(links) x where x->>'status' in ('pending', 'declined') and (x->>'mine')::boolean), '[]'::jsonb)
  );
end;
$$;

revoke all on function quest_coder.quest_coder_inbox(uuid) from public, anon, authenticated;
revoke all on function quest_coder.quest_coder_party_leave(uuid, uuid, text) from public, anon, authenticated;
revoke all on function quest_coder.quest_coder_party_tidy(uuid) from public, anon, authenticated;
revoke all on function quest_coder.quest_coder_party_read(uuid) from public, anon, authenticated;
revoke all on function quest_coder.quest_coder_party(uuid, text, jsonb, text[]) from public, anon, authenticated;
revoke all on function quest_coder.quest_coder_friends_state(uuid, text) from public, anon, authenticated;
grant execute on function quest_coder.quest_coder_inbox(uuid) to service_role;
grant execute on function quest_coder.quest_coder_party_leave(uuid, uuid, text) to service_role;
grant execute on function quest_coder.quest_coder_party_tidy(uuid) to service_role;
grant execute on function quest_coder.quest_coder_party_read(uuid) to service_role;
grant execute on function quest_coder.quest_coder_party(uuid, text, jsonb, text[]) to service_role;
grant execute on function quest_coder.quest_coder_friends_state(uuid, text) to service_role;
