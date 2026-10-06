-- Party START draft: countdown, pick (or shuffle), rock-paper-scissors clashes, then the questline starts.
-- Safe to apply more than once. Needs 202610100001 (party boss: its grants let the server read parties/members).
--
-- The app server reads and writes these tables with the service role (lib/party-draft-store.ts); browsers never do.
-- `data` holds the whole draft (lib/party-draft.ts DraftRow: players, assignments, clashes as user ids);
-- stage + round are columns so a round is closed exactly once (compare-and-set).

create table if not exists quest_coder.party_drafts (
  party_id uuid primary key references quest_coder.parties(id) on delete cascade,
  stage text not null check (stage in ('pick', 'resolving', 'done', 'cancelled')),
  round integer not null check (round between 1 and 20),
  data jsonb not null check (pg_column_size(data) <= 32000)
);

create table if not exists quest_coder.party_draft_picks (
  party_id uuid not null references quest_coder.party_drafts(party_id) on delete cascade,
  round integer not null check (round between 1 and 20),
  user_id uuid not null references auth.users(id) on delete cascade,
  quest_id text not null check (char_length(quest_id) between 1 and 120),
  primary key (party_id, round, user_id)
);

alter table quest_coder.party_drafts enable row level security;
alter table quest_coder.party_draft_picks enable row level security;
revoke all on quest_coder.party_drafts, quest_coder.party_draft_picks from public, anon, authenticated;
grant all on quest_coder.party_drafts, quest_coder.party_draft_picks to service_role;
