-- Friends (C1): friend codes, requests, friends list. Safe to apply more than once.
--
-- Only the app server (service_role) touches these tables, through the functions below; browsers never read them
-- directly. Rules match lib/friends.ts and the local store (lib/friends-store.ts):
--   * a request goes out only by friend code and needs the other player to accept;
--   * 10 request attempts per player per hour, wrong codes included (codes can't be guessed);
--   * at most 100 friends + outgoing requests;
--   * a declined request still shows to its sender as "sent" (nobody learns they were declined).

create table if not exists quest_coder.players (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 80),
  friend_code text not null unique check (friend_code ~ '^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists quest_coder.friend_links (
  id bigint generated always as identity primary key,
  requester uuid not null references auth.users(id) on delete cascade,
  addressee uuid not null references auth.users(id) on delete cascade,
  status text not null check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  check (requester <> addressee)
);
create unique index if not exists friend_links_pair on quest_coder.friend_links (least(requester, addressee), greatest(requester, addressee));
create index if not exists friend_links_addressee on quest_coder.friend_links (addressee, status);
create index if not exists friend_links_requester on quest_coder.friend_links (requester, status);

create table if not exists quest_coder.friend_attempts (
  user_id uuid not null references auth.users(id) on delete cascade,
  attempted_at timestamptz not null default now()
);
create index if not exists friend_attempts_user on quest_coder.friend_attempts (user_id, attempted_at);

alter table quest_coder.players enable row level security;
alter table quest_coder.friend_links enable row level security;
alter table quest_coder.friend_attempts enable row level security;
revoke all on quest_coder.players, quest_coder.friend_links, quest_coder.friend_attempts from public, anon, authenticated;
grant all on quest_coder.players, quest_coder.friend_links, quest_coder.friend_attempts to service_role;

-- 8 symbols from 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' using the random bytes of a v4 uuid (bytes 0-5 and 9-10 are
-- fully random; 256 is a multiple of 32, so there's no bias).
create or replace function quest_coder.quest_coder_new_friend_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes bytea;
  picks int[] := array[0, 1, 2, 3, 4, 5, 9, 10];
  raw text;
  i int;
begin
  for attempt in 1..20 loop
    bytes := uuid_send(gen_random_uuid());
    raw := '';
    for i in 1..8 loop
      raw := raw || substr(alphabet, (get_byte(bytes, picks[i]) % 32) + 1, 1);
    end loop;
    raw := substr(raw, 1, 4) || '-' || substr(raw, 5, 4);
    if not exists (select 1 from quest_coder.players where friend_code = raw) then return raw; end if;
  end loop;
  raise exception 'could not allocate a friend code';
end;
$$;

create or replace function quest_coder.quest_coder_ensure_player(p_user_id uuid, p_display_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  name text := left(coalesce(nullif(btrim(p_display_name), ''), 'Coder'), 80);
begin
  insert into quest_coder.players(user_id, display_name, friend_code)
  values (p_user_id, name, quest_coder.quest_coder_new_friend_code())
  on conflict (user_id) do update set display_name = excluded.display_name, updated_at = now()
    where quest_coder.players.display_name is distinct from excluded.display_name;
end;
$$;

create or replace function quest_coder.quest_coder_friend_accepted_count(p_user_id uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select count(*) from quest_coder.friend_links
  where status = 'accepted' and (requester = p_user_id or addressee = p_user_id);
$$;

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
      case when jsonb_typeof(pr.payload->'rewards'->'xp') = 'number' then greatest(0, floor((pr.payload->'rewards'->>'xp')::numeric))::bigint else 0 end as xp
    from quest_coder.friend_links l
    join quest_coder.players p on p.user_id = case when l.requester = p_user_id then l.addressee else l.requester end
    left join quest_coder.progress pr on pr.user_id = p.user_id
    where l.requester = p_user_id or l.addressee = p_user_id
    order by l.id desc
    limit 300
  ) r;
  return jsonb_build_object(
    'code', (select friend_code from quest_coder.players where user_id = p_user_id),
    'friends', coalesce((select jsonb_agg(jsonb_build_object('id', x->>'id', 'name', x->>'name', 'xp', x->'xp', 'since', coalesce(x->>'responded_at', x->>'created_at')) order by x->>'name')
      from jsonb_array_elements(links) x where x->>'status' = 'accepted'), '[]'::jsonb),
    'incoming', coalesce((select jsonb_agg(jsonb_build_object('id', x->>'id', 'name', x->>'name', 'xp', x->'xp', 'at', x->>'created_at'))
      from jsonb_array_elements(links) x where x->>'status' = 'pending' and not (x->>'mine')::boolean), '[]'::jsonb),
    'outgoing', coalesce((select jsonb_agg(jsonb_build_object('id', x->>'id', 'name', x->>'name', 'xp', x->'xp', 'at', x->>'created_at'))
      from jsonb_array_elements(links) x where x->>'status' in ('pending', 'declined') and (x->>'mine')::boolean), '[]'::jsonb)
  );
end;
$$;

create or replace function quest_coder.quest_coder_friend_request(p_user_id uuid, p_display_name text, p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  target uuid;
  link quest_coder.friend_links%rowtype;
  outcome text;
begin
  perform quest_coder.quest_coder_ensure_player(p_user_id, p_display_name);
  -- One player's requests run one at a time, so the hourly count can't be raced.
  perform 1 from quest_coder.players where user_id = p_user_id for update;
  delete from quest_coder.friend_attempts where attempted_at < now() - interval '1 day';

  if (select count(*) from quest_coder.friend_attempts where user_id = p_user_id and attempted_at >= now() - interval '1 hour') >= 10 then
    outcome := 'rate_limited';
  else
    insert into quest_coder.friend_attempts(user_id) values (p_user_id);
    select user_id into target from quest_coder.players where friend_code = upper(coalesce(p_code, ''));
    if target is null then outcome := 'not_found';
    elsif target = p_user_id then outcome := 'self';
    else
      select * into link from quest_coder.friend_links
        where least(requester, addressee) = least(p_user_id, target) and greatest(requester, addressee) = greatest(p_user_id, target)
        for update;
      if found and link.status = 'accepted' then outcome := 'already_friends';
      elsif found and link.requester = p_user_id then outcome := 'already_sent';
      elsif found and link.status = 'pending' then
        -- They already asked you: this is a yes.
        if quest_coder.quest_coder_friend_accepted_count(p_user_id) >= 100 then outcome := 'friend_limit';
        elsif quest_coder.quest_coder_friend_accepted_count(target) >= 100 then outcome := 'their_limit';
        else
          update quest_coder.friend_links set status = 'accepted', responded_at = now() where id = link.id;
          outcome := 'accepted';
        end if;
      elsif (select count(*) from quest_coder.friend_links
               where (status = 'accepted' and (requester = p_user_id or addressee = p_user_id))
                  or (status in ('pending', 'declined') and requester = p_user_id)) >= 100 then outcome := 'friend_limit';
      elsif quest_coder.quest_coder_friend_accepted_count(target) >= 100 then outcome := 'their_limit';
      elsif found then
        -- You had declined them; now you're asking. Turn it around.
        update quest_coder.friend_links set requester = p_user_id, addressee = target, status = 'pending', created_at = now(), responded_at = null where id = link.id;
        outcome := 'sent';
      else
        insert into quest_coder.friend_links(requester, addressee, status) values (p_user_id, target, 'pending');
        outcome := 'sent';
      end if;
    end if;
  end if;
  return jsonb_build_object('result', outcome, 'state', quest_coder.quest_coder_friends_state(p_user_id, p_display_name));
end;
$$;

create or replace function quest_coder.quest_coder_friend_respond(p_user_id uuid, p_display_name text, p_link_id bigint, p_accept boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  link quest_coder.friend_links%rowtype;
  outcome text := 'not_found';
begin
  perform quest_coder.quest_coder_ensure_player(p_user_id, p_display_name);
  select * into link from quest_coder.friend_links where id = p_link_id and addressee = p_user_id and status = 'pending' for update;
  if found and not coalesce(p_accept, false) then
    update quest_coder.friend_links set status = 'declined', responded_at = now() where id = link.id;
    outcome := 'declined';
  elsif found then
    if quest_coder.quest_coder_friend_accepted_count(p_user_id) >= 100 then outcome := 'friend_limit';
    elsif quest_coder.quest_coder_friend_accepted_count(link.requester) >= 100 then outcome := 'their_limit';
    else
      update quest_coder.friend_links set status = 'accepted', responded_at = now() where id = link.id;
      outcome := 'accepted';
    end if;
  end if;
  return jsonb_build_object('result', outcome, 'state', quest_coder.quest_coder_friends_state(p_user_id, p_display_name));
end;
$$;

create or replace function quest_coder.quest_coder_friend_remove(p_user_id uuid, p_display_name text, p_link_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Your friends and your own pending requests. A request someone declined stays (shown to you as sent).
  delete from quest_coder.friend_links
    where id = p_link_id
      and ((status = 'accepted' and (requester = p_user_id or addressee = p_user_id)) or (status = 'pending' and requester = p_user_id));
  return quest_coder.quest_coder_friends_state(p_user_id, p_display_name);
end;
$$;

create or replace function quest_coder.quest_coder_friend_regenerate_code(p_user_id uuid, p_display_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform quest_coder.quest_coder_ensure_player(p_user_id, p_display_name);
  update quest_coder.players set friend_code = quest_coder.quest_coder_new_friend_code(), updated_at = now() where user_id = p_user_id;
  return quest_coder.quest_coder_friends_state(p_user_id, p_display_name);
end;
$$;

revoke all on function quest_coder.quest_coder_new_friend_code() from public, anon, authenticated;
revoke all on function quest_coder.quest_coder_ensure_player(uuid, text) from public, anon, authenticated;
revoke all on function quest_coder.quest_coder_friend_accepted_count(uuid) from public, anon, authenticated;
revoke all on function quest_coder.quest_coder_friends_state(uuid, text) from public, anon, authenticated;
revoke all on function quest_coder.quest_coder_friend_request(uuid, text, text) from public, anon, authenticated;
revoke all on function quest_coder.quest_coder_friend_respond(uuid, text, bigint, boolean) from public, anon, authenticated;
revoke all on function quest_coder.quest_coder_friend_remove(uuid, text, bigint) from public, anon, authenticated;
revoke all on function quest_coder.quest_coder_friend_regenerate_code(uuid, text) from public, anon, authenticated;
grant execute on function quest_coder.quest_coder_new_friend_code() to service_role;
grant execute on function quest_coder.quest_coder_ensure_player(uuid, text) to service_role;
grant execute on function quest_coder.quest_coder_friend_accepted_count(uuid) to service_role;
grant execute on function quest_coder.quest_coder_friends_state(uuid, text) to service_role;
grant execute on function quest_coder.quest_coder_friend_request(uuid, text, text) to service_role;
grant execute on function quest_coder.quest_coder_friend_respond(uuid, text, bigint, boolean) to service_role;
grant execute on function quest_coder.quest_coder_friend_remove(uuid, text, bigint) to service_role;
grant execute on function quest_coder.quest_coder_friend_regenerate_code(uuid, text) to service_role;
