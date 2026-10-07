-- Tutorial Island: the first-login choice for new players ("island" = Tutorial Island, "forest" = jump right in).
-- Adds one function; safe to apply more than once. No new tables, no new columns.
--
-- startChoice lives in the progress payload next to the other server-owned fields. It is set once: a second call
-- (another tab, a replayed request) returns the save unchanged. Browsers can't write it through
-- quest_coder_merge_client_progress (that function only copies the fields it knows).

create or replace function quest_coder.quest_coder_choose_start(p_user_id uuid, p_choice text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  row_payload jsonb;
  row_version bigint;
begin
  if p_choice is null or p_choice not in ('island', 'forest') then
    raise exception 'invalid start choice';
  end if;

  perform quest_coder.quest_coder_ensure_progress(p_user_id);
  select payload, version into row_payload, row_version
    from quest_coder.progress where user_id = p_user_id for update;

  if row_payload->>'startChoice' in ('island', 'forest') then
    return row_payload;
  end if;

  row_version := row_version + 1;
  row_payload := jsonb_set(row_payload, '{startChoice}', to_jsonb(p_choice), true);
  row_payload := jsonb_set(row_payload, '{version}', to_jsonb(row_version), true);
  update quest_coder.progress set payload = row_payload, version = row_version, updated_at = now() where user_id = p_user_id;
  return row_payload;
end;
$$;

revoke all on function quest_coder.quest_coder_choose_start(uuid, text) from public, anon, authenticated;
grant execute on function quest_coder.quest_coder_choose_start(uuid, text) to service_role;
