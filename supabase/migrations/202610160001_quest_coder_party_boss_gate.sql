-- Party boss ready room: who has seen the open boss gate, who pressed Ready, who voted to go in without a member
-- who's gone. Safe to apply more than once. Needs 202610100001 (party boss fight).
--
-- The app server reads and writes this table with the service role (lib/party-boss-store.ts); browsers never do.
-- A row only counts for the lineup + region it was written for and only after the run's latest claim
-- (the server checks that on every read), so a new questline or a lineup change starts everyone at "not ready".
-- Rows are deleted when the fight starts.

create table if not exists quest_coder.party_boss_gate (
  party_id uuid not null references quest_coder.parties(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  region text not null check (char_length(region) <= 120),
  lineup text not null check (char_length(lineup) <= 400),
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  ready boolean not null default false,
  skip boolean not null default false,
  primary key (party_id, user_id)
);

alter table quest_coder.party_boss_gate enable row level security;
revoke all on quest_coder.party_boss_gate from public, anon, authenticated;
grant all on quest_coder.party_boss_gate to service_role;
