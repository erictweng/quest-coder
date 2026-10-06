-- Picking or changing the party region keeps everyone's READY (only START needs everyone READY).
-- Safe to apply more than once. Needs 202610090001 (it replaces quest_coder_party_run, the wrapper the app calls).
--
-- The base function (202610080001) still clears READY on a region change; the wrapper saves each member's READY
-- before it runs the region action and puts it back afterwards, with a "<leader> changed the party region." notice.
-- Lineup changes (join, leave, kick, offline drop) still clear READY.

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
  kept jsonb := null;
  region_party uuid := null;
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
        -- READY stays when the region changes (202610120001): remember it, put it back after the base action.
        if outcome is null then
          region_party := p.id;
          kept := (select jsonb_object_agg(m.user_id::text, m.ready) from quest_coder.party_members m where m.party_id = p.id);
        end if;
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
    if region_party is not null and base->>'result' = 'ok' and kept is not null then
      update quest_coder.party_members m set ready = coalesce((kept->>m.user_id::text)::boolean, false)
        where m.party_id = region_party and m.user_id::text in (select jsonb_object_keys(kept));
      update quest_coder.parties set notice = left(coalesce(my_name, 'The leader') || ' changed the party region.', 160), notice_at = now() where id = region_party;
      topics := array(select jsonb_array_elements_text(base->'topics'));
      base := quest_coder.quest_coder_party(p_user_id, p_display_name, '{"action":"state"}'::jsonb, array[]::text[]);
      select array_agg(t) into topics from (select unnest(topics) as t union select jsonb_array_elements_text(base->'topics')) x;
      base := jsonb_set(jsonb_set(base, '{result}', '"ok"'::jsonb), '{topics}', coalesce(to_jsonb(topics), '[]'::jsonb));
    end if;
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


revoke all on function quest_coder.quest_coder_party_run(uuid, text, jsonb, text[]) from public, anon, authenticated;
grant execute on function quest_coder.quest_coder_party_run(uuid, text, jsonb, text[]) to service_role;
