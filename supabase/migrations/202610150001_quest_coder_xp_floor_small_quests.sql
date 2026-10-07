-- Tutorial Island: small quests pay less than 5 XP (Questline 4, Quest 1 pays 4). The 5 XP floor on a clear (meant to
-- keep help-assisted clears worth something) lifted a 4 XP quest to 5, so two quests paid the same and the questline
-- total came out 1 XP high. The floor now never exceeds the quest's own base XP. Same change in both reward functions;
-- everything else is copied unchanged from 202610040001 (apply_clear) and 202610090001 (grant_party_reward).
-- Safe to apply more than once.

create or replace function quest_coder.quest_coder_apply_clear(p_user_id uuid, p_clear jsonb, p_now timestamptz default now())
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
  reward_grant jsonb := null;
  grants jsonb;
  review_input jsonb := p_clear->'review';
  pack_slug text;
  existing_review jsonb;
  schedule jsonb;
  prior_days integer;
  interval_days integer;
  changed boolean := false;
begin
  if challenge_id is null or challenge_id = '' then raise exception 'challengeId is required'; end if;
  perform quest_coder.quest_coder_ensure_progress(p_user_id);
  select payload, version into row_payload, row_version from quest_coder.progress where user_id = p_user_id for update;
  hint_count := coalesce((row_payload->'hintsOpened'->>challenge_id)::integer, 0);
  solution_assisted := coalesce((row_payload->'solutionOpened'->>challenge_id)::boolean, false);

  if not coalesce((row_payload->'cleared'->>challenge_id)::boolean, false) then
    factor := case when solution_assisted then coalesce((p_clear->>'solutionMultiplier')::numeric, 0.5)
                   when hint_count > 0 then coalesce((p_clear->>'hintMultiplier')::numeric, 1)
                   else 1 end;
    xp := greatest(least(5, coalesce((p_clear->>'baseXp')::numeric, 0)::integer), round(coalesce((p_clear->>'baseXp')::numeric, 0) * factor)::integer);
    gold := round(coalesce((p_clear->>'gold')::numeric, 0) * factor)::integer;
    reward_grant := jsonb_build_object(
      'id', challenge_id || '-first-clear', 'at', to_char(p_now at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'challengeId', challenge_id, 'xp', xp, 'shards', shards, 'gold', gold,
      'reason', case when review_input is not null then 'boss reward grant' else 'quest reward grant' end
    );
    if skill is not null then
      reward_grant := reward_grant || jsonb_build_object('skill', skill, 'skillXp', xp);
      if jsonb_typeof(row_payload->'rewards'->'skills') is distinct from 'object' then
        row_payload := jsonb_set(row_payload, '{rewards,skills}', '{}'::jsonb, true);
      end if;
      row_payload := jsonb_set(row_payload, array['rewards', 'skills', skill], to_jsonb(coalesce((row_payload->'rewards'->'skills'->>skill)::integer, 0) + xp), true);
    end if;
    row_payload := jsonb_set(row_payload, array['cleared', challenge_id], 'true'::jsonb, true);
    row_payload := jsonb_set(row_payload, '{rewards,xp}', to_jsonb(coalesce((row_payload->'rewards'->>'xp')::integer, 0) + xp), true);
    row_payload := jsonb_set(row_payload, '{rewards,shards}', to_jsonb(coalesce((row_payload->'rewards'->>'shards')::integer, 0) + shards), true);
    row_payload := jsonb_set(row_payload, '{rewards,gold}', to_jsonb(coalesce((row_payload->'rewards'->>'gold')::integer, 0) + gold), true);
    select coalesce(jsonb_agg(value order by ordering), '[]'::jsonb)
      into grants
      from (
        select value, ordering
          from (
            select reward_grant as value, 0::bigint as ordering
            union all
            select value, ordinality
              from jsonb_array_elements(coalesce(row_payload->'rewards'->'grants', '[]'::jsonb)) with ordinality
          ) all_grants
          order by ordering
          limit 20
      ) values_to_keep;
    row_payload := jsonb_set(row_payload, '{rewards,grants}', grants, true);
    changed := true;
  end if;

  if jsonb_typeof(review_input) = 'object' then
    pack_slug := review_input->>'packSlug';
    existing_review := row_payload->'reviews'->pack_slug;
    if existing_review is null or p_now >= (existing_review->>'nextDueAt')::timestamptz then
      schedule := coalesce(review_input->'schedule', '[1,3,7,14,30]'::jsonb);
      prior_days := coalesce((existing_review->>'intervalDays')::integer, 0);
      if solution_assisted or hint_count > 0 then
        interval_days := greatest(1, least(case when prior_days = 0 then coalesce((schedule->>0)::integer, 1) else prior_days end, case when hint_count >= 2 then 3 else 7 end));
      else
        select coalesce(min(value::integer) filter (where value::integer > prior_days), least(greatest(prior_days * 2, 1), coalesce((schedule->>(jsonb_array_length(schedule)-1))::integer, 30)))
          into interval_days from jsonb_array_elements_text(schedule);
      end if;
      row_payload := jsonb_set(row_payload, array['reviews', pack_slug], jsonb_build_object(
        'packSlug', pack_slug, 'bossId', challenge_id, 'topic', coalesce(review_input->>'topic', ''),
        'intervalDays', interval_days, 'nextDueAt', to_char((p_now + make_interval(days => interval_days)) at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'lastOutcome', 'passed', 'streak', coalesce((existing_review->>'streak')::integer, 0) + 1,
        'rating', greatest(0, least(2400, coalesce((existing_review->>'rating')::integer, 1000) + case when solution_assisted or hint_count > 0 then 20 else 80 end))
      ), true);
      changed := true;
    end if;
  end if;

  if changed then row_version := row_version + 1; end if;
  row_payload := jsonb_set(row_payload, '{version}', to_jsonb(row_version), true);
  update quest_coder.progress set payload = row_payload, version = row_version, updated_at = now() where user_id = p_user_id;
  return jsonb_build_object('progress', row_payload, 'grant', reward_grant);
end;
$$;

revoke all on function quest_coder.quest_coder_apply_clear(uuid, jsonb, timestamptz) from public, anon, authenticated;
grant execute on function quest_coder.quest_coder_apply_clear(uuid, jsonb, timestamptz) to service_role;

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
  xp := greatest(least(5, coalesce((p_clear->>'baseXp')::numeric, 0)::integer), round(coalesce((p_clear->>'baseXp')::numeric, 0) * factor)::integer);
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

revoke all on function quest_coder.quest_coder_grant_party_reward(uuid, jsonb, timestamptz) from public, anon, authenticated;
grant execute on function quest_coder.quest_coder_grant_party_reward(uuid, jsonb, timestamptz) to service_role;
