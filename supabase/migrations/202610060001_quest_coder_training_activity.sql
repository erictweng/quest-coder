-- Training activity: runs per day for the profile's streak and training calendar.
-- Adds one function; safe to apply more than once. No new tables.
--
-- activeDays: { "YYYY-MM-DD": <runs that day> } in the player's local date. The app checks the date is within a day
--             of the server's date; this function also refuses anything further than two days from today.
--             Only the newest 400 days are kept. Browsers can't write it (it is not part of the client merge).

create or replace function quest_coder.quest_coder_record_activity(p_user_id uuid, p_day date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  row_payload jsonb;
  row_version bigint;
  days jsonb;
  day_key text;
  runs bigint;
begin
  if p_day is null or p_day < current_date - 2 or p_day > current_date + 2 then
    p_day := current_date;
  end if;
  day_key := to_char(p_day, 'YYYY-MM-DD');

  perform quest_coder.quest_coder_ensure_progress(p_user_id);
  select payload, version into row_payload, row_version
    from quest_coder.progress where user_id = p_user_id for update;

  days := coalesce(row_payload->'activeDays', '{}'::jsonb);
  if jsonb_typeof(days) is distinct from 'object' then days := '{}'::jsonb; end if;
  runs := case when jsonb_typeof(days->day_key) = 'number' then (days->>day_key)::numeric::bigint else 0 end;
  days := jsonb_set(days, array[day_key], to_jsonb(least(runs + 1, 10000)), true);

  -- Keep valid entries for the newest 400 days.
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) into days
    from (
      select key, value from jsonb_each(days)
      where key ~ '^\d{4}-\d{2}-\d{2}$' and jsonb_typeof(value) = 'number'
      order by key desc
      limit 400
    ) kept;

  row_version := row_version + 1;
  row_payload := jsonb_set(row_payload, '{activeDays}', days, true);
  row_payload := jsonb_set(row_payload, '{version}', to_jsonb(row_version), true);
  update quest_coder.progress set payload = row_payload, version = row_version, updated_at = now() where user_id = p_user_id;
  return row_payload;
end;
$$;

revoke all on function quest_coder.quest_coder_record_activity(uuid, date) from public, anon, authenticated;
grant execute on function quest_coder.quest_coder_record_activity(uuid, date) to service_role;
