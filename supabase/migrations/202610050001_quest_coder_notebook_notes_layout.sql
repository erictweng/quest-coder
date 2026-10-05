-- Pocket notebook: per-quest notes and the notebook's position/size, synced to the account.
-- Adds one function next to quest_coder_merge_client_progress; safe to apply more than once.
--
-- notes:          { "<challengeId>": "text" }, at most 4000 characters each, at most 200 quests.
-- notesVersions:  per-quest revisions (same rule as savedCode): a save is accepted only when the
--                 browser's revision matches, so an old device can't overwrite newer notes.
-- notebookLayout: { "x", "y", "w", "h" } as fractions of the screen, last write wins.

create or replace function quest_coder.quest_coder_merge_notebook(p_user_id uuid, p_client jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  row_payload jsonb;
  row_version bigint;
  next_notes jsonb;
  next_versions jsonb;
  challenge_id text;
  incoming_value jsonb;
  current_revision bigint;
  expected_revision bigint;
  layout jsonb;
  x numeric; y numeric; w numeric; h numeric;
  changed boolean := false;
begin
  perform quest_coder.quest_coder_ensure_progress(p_user_id);
  select payload, version into row_payload, row_version
    from quest_coder.progress where user_id = p_user_id for update;

  next_notes := coalesce(row_payload->'notes', '{}'::jsonb);
  next_versions := coalesce(row_payload->'notesVersions', '{}'::jsonb);
  if jsonb_typeof(next_notes) is distinct from 'object' then next_notes := '{}'::jsonb; end if;
  if jsonb_typeof(next_versions) is distinct from 'object' then next_versions := '{}'::jsonb; end if;

  if jsonb_typeof(p_client->'notes') = 'object' then
    for challenge_id, incoming_value in select key, value from jsonb_each(p_client->'notes') loop
      continue when jsonb_typeof(incoming_value) is distinct from 'string'
        or char_length(incoming_value #>> '{}') > 4000
        or char_length(challenge_id) > 200;
      continue when not (next_notes ? challenge_id) and (select count(*) from jsonb_object_keys(next_notes)) >= 200;
      current_revision := coalesce((next_versions->>challenge_id)::bigint, 0);
      expected_revision := coalesce((p_client->'notesVersions'->>challenge_id)::bigint, 0);
      continue when expected_revision <> current_revision;
      continue when next_notes->challenge_id = incoming_value;
      next_notes := jsonb_set(next_notes, array[challenge_id], incoming_value, true);
      next_versions := jsonb_set(next_versions, array[challenge_id], to_jsonb(current_revision + 1), true);
      changed := true;
    end loop;
  end if;

  layout := p_client->'notebookLayout';
  if jsonb_typeof(layout) = 'object'
     and jsonb_typeof(layout->'x') = 'number' and jsonb_typeof(layout->'y') = 'number'
     and jsonb_typeof(layout->'w') = 'number' and jsonb_typeof(layout->'h') = 'number' then
    x := (layout->>'x')::numeric; y := (layout->>'y')::numeric; w := (layout->>'w')::numeric; h := (layout->>'h')::numeric;
    if x between -1 and 1 and y between 0 and 1 and w > 0 and w <= 1 and h > 0 and h <= 1 then
      -- float8 keeps the JSON short (0.6, not 0.6000).
      layout := jsonb_build_object('x', round(x, 4)::float8, 'y', round(y, 4)::float8, 'w', round(w, 4)::float8, 'h', round(h, 4)::float8);
      if row_payload->'notebookLayout' is distinct from layout then
        row_payload := jsonb_set(row_payload, '{notebookLayout}', layout, true);
        changed := true;
      end if;
    end if;
  end if;

  row_payload := jsonb_set(jsonb_set(row_payload, '{notes}', next_notes, true), '{notesVersions}', next_versions, true);
  if changed then row_version := row_version + 1; end if;
  row_payload := jsonb_set(row_payload, '{version}', to_jsonb(row_version), true);
  update quest_coder.progress set payload = row_payload, version = row_version, updated_at = now() where user_id = p_user_id;
  return row_payload;
end;
$$;

revoke all on function quest_coder.quest_coder_merge_notebook(uuid, jsonb) from public, anon, authenticated;
grant execute on function quest_coder.quest_coder_merge_notebook(uuid, jsonb) to service_role;
