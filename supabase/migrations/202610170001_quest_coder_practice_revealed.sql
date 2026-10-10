-- Practice help (Hashbury plumbing, Eric 2026-10-09, fix A): hints and Show solution opened while a question is in
-- practice (locked on the player's map) are FREE and REMEMBERED.
--
-- practiceRevealed: { "hints": { "<challengeId>": n }, "solutions": { "<challengeId>": true } } in the progress payload.
--   - Optional top-level key, absent until first used (no table or column change; every RPC edits the payload with
--     jsonb_set, so the key survives all other writes).
--   - The reward SQL (quest_coder_apply_clear, quest_coder_grant_party_reward) and the review schedule read only
--     hintsOpened / solutionOpened, so practice help never lowers a reward. They are NOT changed here.
--   - The app decides practice on the server (lib/progress-practice-server.ts) and calls these functions only then.
--
-- quest_coder_record_hint is replaced with the SAME signature: the next recorded hint is one past everything already
-- shown (recorded or free in practice), and nothing changes when every hint has been shown. Without practice data it
-- behaves as before, except that a call with nothing new left no longer bumps the version.
-- Mirrors lib/progress.ts recordHint / recordPracticeHint / recordPracticeSolution. Safe to apply more than once.

create or replace function quest_coder.quest_coder_record_practice_hint(p_user_id uuid, p_challenge_id text, p_hint_total integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  row_payload jsonb;
  row_version bigint;
  seen integer;
begin
  perform quest_coder.quest_coder_ensure_progress(p_user_id);
  select payload, version into row_payload, row_version from quest_coder.progress where user_id = p_user_id for update;
  seen := greatest(coalesce((row_payload->'hintsOpened'->>p_challenge_id)::integer, 0),
                   coalesce((row_payload->'practiceRevealed'->'hints'->>p_challenge_id)::integer, 0));
  if seen >= greatest(p_hint_total, 0) then return row_payload || jsonb_build_object('version', row_version); end if;
  if jsonb_typeof(row_payload->'practiceRevealed') is distinct from 'object' then
    row_payload := jsonb_set(row_payload, '{practiceRevealed}', '{"hints":{},"solutions":{}}'::jsonb, true);
  end if;
  if jsonb_typeof(row_payload->'practiceRevealed'->'hints') is distinct from 'object' then
    row_payload := jsonb_set(row_payload, '{practiceRevealed,hints}', '{}'::jsonb, true);
  end if;
  row_version := row_version + 1;
  row_payload := jsonb_set(row_payload, array['practiceRevealed', 'hints', p_challenge_id], to_jsonb(seen + 1), true);
  row_payload := jsonb_set(row_payload, '{version}', to_jsonb(row_version), true);
  update quest_coder.progress set payload = row_payload, version = row_version, updated_at = now() where user_id = p_user_id;
  return row_payload;
end;
$$;

create or replace function quest_coder.quest_coder_record_practice_solution(p_user_id uuid, p_challenge_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare row_payload jsonb; row_version bigint;
begin
  perform quest_coder.quest_coder_ensure_progress(p_user_id);
  select payload, version into row_payload, row_version from quest_coder.progress where user_id = p_user_id for update;
  if coalesce((row_payload->'solutionOpened'->>p_challenge_id)::boolean, false)
     or coalesce((row_payload->'practiceRevealed'->'solutions'->>p_challenge_id)::boolean, false) then
    return row_payload || jsonb_build_object('version', row_version);
  end if;
  if jsonb_typeof(row_payload->'practiceRevealed') is distinct from 'object' then
    row_payload := jsonb_set(row_payload, '{practiceRevealed}', '{"hints":{},"solutions":{}}'::jsonb, true);
  end if;
  if jsonb_typeof(row_payload->'practiceRevealed'->'solutions') is distinct from 'object' then
    row_payload := jsonb_set(row_payload, '{practiceRevealed,solutions}', '{}'::jsonb, true);
  end if;
  row_version := row_version + 1;
  row_payload := jsonb_set(row_payload, array['practiceRevealed', 'solutions', p_challenge_id], 'true'::jsonb, true);
  row_payload := jsonb_set(row_payload, '{version}', to_jsonb(row_version), true);
  update quest_coder.progress set payload = row_payload, version = row_version, updated_at = now() where user_id = p_user_id;
  return row_payload;
end;
$$;

-- Same signature as 202610020001 (callers and grants unchanged); see the header for the new rule.
create or replace function quest_coder.quest_coder_record_hint(p_user_id uuid, p_challenge_id text, p_hint_total integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  row_payload jsonb;
  row_version bigint;
  seen integer;
begin
  perform quest_coder.quest_coder_ensure_progress(p_user_id);
  select payload, version into row_payload, row_version from quest_coder.progress where user_id = p_user_id for update;
  seen := greatest(coalesce((row_payload->'hintsOpened'->>p_challenge_id)::integer, 0),
                   coalesce((row_payload->'practiceRevealed'->'hints'->>p_challenge_id)::integer, 0));
  if seen >= greatest(p_hint_total, 0) then return row_payload || jsonb_build_object('version', row_version); end if;
  row_version := row_version + 1;
  row_payload := jsonb_set(row_payload, array['hintsOpened', p_challenge_id], to_jsonb(seen + 1), true);
  row_payload := jsonb_set(row_payload, '{version}', to_jsonb(row_version), true);
  update quest_coder.progress set payload = row_payload, version = row_version, updated_at = now() where user_id = p_user_id;
  return row_payload;
end;
$$;

revoke all on function quest_coder.quest_coder_record_practice_hint(uuid, text, integer) from public, anon, authenticated;
revoke all on function quest_coder.quest_coder_record_practice_solution(uuid, text) from public, anon, authenticated;
revoke all on function quest_coder.quest_coder_record_hint(uuid, text, integer) from public, anon, authenticated;
grant execute on function quest_coder.quest_coder_record_practice_hint(uuid, text, integer) to service_role;
grant execute on function quest_coder.quest_coder_record_practice_solution(uuid, text) to service_role;
grant execute on function quest_coder.quest_coder_record_hint(uuid, text, integer) to service_role;
