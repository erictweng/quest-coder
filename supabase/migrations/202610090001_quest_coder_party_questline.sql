-- Party questline (C3): START, quest claims, clears in the leader's world. Safe to apply more than once.
-- Needs 202610080001 (parties). Same rules as lib/party-store.ts. service_role only.
--
-- A campaign party plays in the leader's world: a member's clear moves the LEADER's campaign (no rewards for the
-- leader), and the solver gets the rewards once per quest (their own campaign doesn't move).

alter table quest_coder.parties add column if not exists run_region text check (run_region is null or char_length(run_region) <= 120);

create table if not exists quest_coder.party_claims (
  party_id uuid not null references quest_coder.parties(id) on delete cascade,
  quest_id text not null check (char_length(quest_id) <= 120),
  user_id uuid not null references auth.users(id) on delete cascade,
  cleared boolean not null default false,
  claimed_at timestamptz not null default clock_timestamp(),
  primary key (party_id, quest_id)
);

create table if not exists quest_coder.party_rewards (
  user_id uuid not null references auth.users(id) on delete cascade,
  quest_id text not null check (char_length(quest_id) <= 120),
  at timestamptz not null default now(),
  primary key (user_id, quest_id)
);

alter table quest_coder.party_claims enable row level security;
alter table quest_coder.party_rewards enable row level security;
revoke all on quest_coder.party_claims, quest_coder.party_rewards from public, anon, authenticated;
grant all on quest_coder.party_claims, quest_coder.party_rewards to service_role;

-- The run (region + claims) for a party. Claims of players who left only count once cleared.
create or replace function quest_coder.quest_coder_party_run_state(p_party_id uuid, p_user_id uuid)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select case when p.run_region is null then null else jsonb_build_object(
    'region', p.run_region,
    'claims', coalesce((
      select jsonb_agg(jsonb_build_object(
        'quest', c.quest_id, 'memberId', coalesce(m.id::text, ''), 'name', coalesce(pl.display_name, 'Player'),
        'you', c.user_id = p_user_id, 'cleared', c.cleared) order by c.claimed_at, c.quest_id)
      from quest_coder.party_claims c
      left join quest_coder.party_members m on m.party_id = c.party_id and m.user_id = c.user_id
      left join quest_coder.players pl on pl.user_id = c.user_id
      where c.party_id = p.id and (c.cleared or m.id is not null)), '[]'::jsonb)
  ) end
  from quest_coder.parties p where p.id = p_party_id;
$$;

create or replace function quest_coder.quest_coder_party_run(p_user_id uuid, p_display_name text, p_action jsonb, p_allowed text[] default array[]::text[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  act text := coalesce(p_action->>'action', 'state');
  base jsonb;
  outcome text := null;
  mine quest_coder.party_members%rowtype;
  p quest_coder.parties%rowtype;
  quest text := p_action->>'quest';
  claim quest_coder.party_claims%rowtype;
  claim_member boolean;
  my_name text;
  topics text[] := array[]::text[];
begin
  if act in ('start', 'end_run', 'claim', 'unclaim', 'region') then
    -- Heartbeat and tidy first (C2), then the questline action under the party lock.
    base := quest_coder.quest_coder_party(p_user_id, p_display_name, '{"action":"state"}'::jsonb, array[]::text[]);
    select array_agg(t) into topics from jsonb_array_elements_text(base->'topics') t;
    topics := coalesce(topics, array[]::text[]);
    my_name := (select display_name from quest_coder.players where user_id = p_user_id);
    select * into mine from quest_coder.party_members where user_id = p_user_id;
    if not found then outcome := 'not_in_party';
    else
      select * into p from quest_coder.parties where id = mine.party_id for update;
      if act = 'region' then
        if p.run_region is not null and p.leader = p_user_id then outcome := 'run_active'; end if;
      elsif act = 'start' then
        if p.leader <> p_user_id then outcome := 'not_leader';
        elsif p.run_region is not null then outcome := 'run_active';
        elsif p.region is null then outcome := 'no_region';
        elsif not exists (select 1 from quest_coder.party_members m where m.party_id = p.id and m.user_id <> p_user_id)
           or exists (select 1 from quest_coder.party_members m where m.party_id = p.id and m.user_id <> p_user_id and not m.ready) then outcome := 'not_ready';
        else
          delete from quest_coder.party_claims c where c.party_id = p.id;
          update quest_coder.parties set run_region = p.region, notice = left(my_name || ' started the party questline. Claim a quest!', 160), notice_at = now() where id = p.id;
          update quest_coder.party_members set ready = false where party_id = p.id;
          outcome := 'ok';
        end if;
      elsif act = 'end_run' then
        if p.leader <> p_user_id then outcome := 'not_leader';
        elsif p.run_region is null then outcome := 'no_run';
        else
          update quest_coder.parties set run_region = null, notice = left(my_name || ' ended the party questline.', 160), notice_at = now() where id = p.id;
          delete from quest_coder.party_claims c where c.party_id = p.id;
          outcome := 'ok';
        end if;
      else
        if p.run_region is null then outcome := 'no_run';
        else
          select * into claim from quest_coder.party_claims c where c.party_id = p.id and c.quest_id = coalesce(quest, '');
          claim_member := found and exists (select 1 from quest_coder.party_members m where m.party_id = p.id and m.user_id = claim.user_id);
          if act = 'unclaim' then
            if claim.user_id is distinct from p_user_id or claim.cleared then outcome := 'not_found';
            else
              delete from quest_coder.party_claims c where c.party_id = p.id and c.quest_id = quest;
              outcome := 'ok';
            end if;
          elsif not ((p.run_region || '/' || coalesce(quest, '')) = any(p_allowed)) then outcome := 'unknown_quest';
          elsif claim.user_id = p_user_id then outcome := 'ok';
          elsif claim.user_id is not null and (claim.cleared or claim_member) then outcome := 'taken';
          else
            -- A claim left behind by someone who left is free again; one unfinished claim per player.
            delete from quest_coder.party_claims c where c.party_id = p.id and (c.quest_id = quest or (c.user_id = p_user_id and not c.cleared));
            insert into quest_coder.party_claims(party_id, quest_id, user_id) values (p.id, quest, p_user_id);
            outcome := 'ok';
          end if;
        end if;
      end if;
      if outcome = 'ok' then topics := topics || ('party:' || p.id::text); end if;
    end if;
  end if;

  if outcome is null then
    base := quest_coder.quest_coder_party(p_user_id, p_display_name, p_action, p_allowed);
  else
    base := quest_coder.quest_coder_party(p_user_id, p_display_name, '{"action":"state"}'::jsonb, array[]::text[]);
    base := jsonb_set(base, '{result}', to_jsonb(outcome));
    select array_agg(t) into topics from (select unnest(topics) as t union select jsonb_array_elements_text(base->'topics')) x;
    base := jsonb_set(base, '{topics}', coalesce(to_jsonb(topics), '[]'::jsonb));
  end if;
  if jsonb_typeof(base->'state'->'party') = 'object' then
    base := jsonb_set(base, '{state,party,run}', coalesce(quest_coder.quest_coder_party_run_state((base->'state'->'party'->>'id')::uuid, p_user_id), 'null'::jsonb));
  end if;
  return base;
end;
$$;

-- The caller's claim on a quest in a running questline (they must still be a member).
create or replace function quest_coder.quest_coder_party_claim_for(p_user_id uuid, p_quest_id text)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select jsonb_build_object('partyId', p.id::text, 'leader', p.leader::text, 'region', p.run_region, 'cleared', c.cleared)
  from quest_coder.party_claims c
  join quest_coder.parties p on p.id = c.party_id
  join quest_coder.party_members m on m.party_id = c.party_id and m.user_id = c.user_id
  where c.user_id = p_user_id and c.quest_id = p_quest_id and p.run_region is not null;
$$;

-- After a passed Submit on a claimed quest. firstReward: once per player and quest, ever.
create or replace function quest_coder.quest_coder_party_record_clear(p_user_id uuid, p_quest_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  info jsonb := quest_coder.quest_coder_party_claim_for(p_user_id, p_quest_id);
  party uuid;
  first_reward boolean;
  n integer;
begin
  if info is null then return null; end if;
  party := (info->>'partyId')::uuid;
  if not (info->>'cleared')::boolean then
    update quest_coder.party_claims set cleared = true where party_id = party and quest_id = p_quest_id;
    update quest_coder.parties set notice = left(coalesce((select display_name from quest_coder.players where user_id = p_user_id), 'A player') || ' cleared their quest.', 160), notice_at = now() where id = party;
  end if;
  insert into quest_coder.party_rewards(user_id, quest_id) values (p_user_id, p_quest_id) on conflict do nothing;
  get diagnostics n = row_count;
  first_reward := n = 1;
  return info || jsonb_build_object('cleared', true, 'firstReward', first_reward);
end;
$$;

-- Rewards are paid once per player and quest, ever: a party reward blocks a later solo first-clear reward.
create or replace function quest_coder.quest_coder_party_rewarded(p_user_id uuid, p_quest_id text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (select 1 from quest_coder.party_rewards where user_id = p_user_id and quest_id = p_quest_id);
$$;
revoke all on function quest_coder.quest_coder_party_rewarded(uuid, text) from public, anon, authenticated;
grant execute on function quest_coder.quest_coder_party_rewarded(uuid, text) to service_role;

-- The leader's world records a member's clear. No rewards.
create or replace function quest_coder.quest_coder_credit_clear(p_user_id uuid, p_challenge_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  row_payload jsonb;
  row_version bigint;
begin
  perform quest_coder.quest_coder_ensure_progress(p_user_id);
  select payload, version into row_payload, row_version from quest_coder.progress where user_id = p_user_id for update;
  if coalesce((row_payload->'cleared'->>p_challenge_id)::boolean, false) then return; end if;
  row_version := row_version + 1;
  row_payload := jsonb_set(jsonb_set(row_payload, array['cleared', p_challenge_id], 'true'::jsonb, true), '{version}', to_jsonb(row_version), true);
  update quest_coder.progress set payload = row_payload, version = row_version, updated_at = now() where user_id = p_user_id;
end;
$$;

-- The solver's rewards for a party clear (same multipliers as quest_coder_apply_clear); no `cleared`.
create or replace function quest_coder.quest_coder_grant_party_reward(p_user_id uuid, p_clear jsonb, p_now timestamptz default now())
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  row_payload jsonb;
  row_version bigint;
  challenge_id text := p_clear->>'challengeId';
  hint_count integer;
  solution_assisted boolean;
  factor numeric;
  xp integer;
  shards integer := coalesce((p_clear->>'shards')::integer, 0);
  gold integer;
  skill text := nullif(p_clear->>'skill', '');
  reward_grant jsonb;
  grants jsonb;
begin
  if challenge_id is null or challenge_id = '' then raise exception 'challengeId is required'; end if;
  perform quest_coder.quest_coder_ensure_progress(p_user_id);
  select payload, version into row_payload, row_version from quest_coder.progress where user_id = p_user_id for update;
  hint_count := coalesce((row_payload->'hintsOpened'->>challenge_id)::integer, 0);
  solution_assisted := coalesce((row_payload->'solutionOpened'->>challenge_id)::boolean, false);
  factor := case when solution_assisted then coalesce((p_clear->>'solutionMultiplier')::numeric, 0.5)
                 when hint_count > 0 then coalesce((p_clear->>'hintMultiplier')::numeric, 1)
                 else 1 end;
  xp := greatest(5, round(coalesce((p_clear->>'baseXp')::numeric, 0) * factor)::integer);
  gold := round(coalesce((p_clear->>'gold')::numeric, 0) * factor)::integer;
  reward_grant := jsonb_build_object(
    'id', challenge_id || '-party-clear', 'at', to_char(p_now at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'challengeId', challenge_id, 'xp', xp, 'shards', shards, 'gold', gold, 'reason', 'party reward grant');
  if skill is not null then
    reward_grant := reward_grant || jsonb_build_object('skill', skill, 'skillXp', xp);
    if jsonb_typeof(row_payload->'rewards'->'skills') is distinct from 'object' then
      row_payload := jsonb_set(row_payload, '{rewards,skills}', '{}'::jsonb, true);
    end if;
    row_payload := jsonb_set(row_payload, array['rewards', 'skills', skill], to_jsonb(coalesce((row_payload->'rewards'->'skills'->>skill)::integer, 0) + xp), true);
  end if;
  row_payload := jsonb_set(row_payload, '{rewards,xp}', to_jsonb(coalesce((row_payload->'rewards'->>'xp')::integer, 0) + xp), true);
  row_payload := jsonb_set(row_payload, '{rewards,shards}', to_jsonb(coalesce((row_payload->'rewards'->>'shards')::integer, 0) + shards), true);
  row_payload := jsonb_set(row_payload, '{rewards,gold}', to_jsonb(coalesce((row_payload->'rewards'->>'gold')::integer, 0) + gold), true);
  select coalesce(jsonb_agg(value order by ordering), '[]'::jsonb) into grants from (
    select value, ordering from (
      select reward_grant as value, 0::bigint as ordering
      union all
      select value, ordinality from jsonb_array_elements(coalesce(row_payload->'rewards'->'grants', '[]'::jsonb)) with ordinality
    ) all_grants order by ordering limit 20
  ) kept;
  row_payload := jsonb_set(row_payload, '{rewards,grants}', grants, true);
  row_version := row_version + 1;
  row_payload := jsonb_set(row_payload, '{version}', to_jsonb(row_version), true);
  update quest_coder.progress set payload = row_payload, version = row_version, updated_at = now() where user_id = p_user_id;
  return jsonb_build_object('progress', row_payload, 'grant', reward_grant);
end;
$$;

revoke all on function quest_coder.quest_coder_party_run_state(uuid, uuid) from public, anon, authenticated;
revoke all on function quest_coder.quest_coder_party_run(uuid, text, jsonb, text[]) from public, anon, authenticated;
revoke all on function quest_coder.quest_coder_party_claim_for(uuid, text) from public, anon, authenticated;
revoke all on function quest_coder.quest_coder_party_record_clear(uuid, text) from public, anon, authenticated;
revoke all on function quest_coder.quest_coder_credit_clear(uuid, text) from public, anon, authenticated;
revoke all on function quest_coder.quest_coder_grant_party_reward(uuid, jsonb, timestamptz) from public, anon, authenticated;
grant execute on function quest_coder.quest_coder_party_run_state(uuid, uuid) to service_role;
grant execute on function quest_coder.quest_coder_party_run(uuid, text, jsonb, text[]) to service_role;
grant execute on function quest_coder.quest_coder_party_claim_for(uuid, text) to service_role;
grant execute on function quest_coder.quest_coder_party_record_clear(uuid, text) to service_role;
grant execute on function quest_coder.quest_coder_credit_clear(uuid, text) to service_role;
grant execute on function quest_coder.quest_coder_grant_party_reward(uuid, jsonb, timestamptz) to service_role;
