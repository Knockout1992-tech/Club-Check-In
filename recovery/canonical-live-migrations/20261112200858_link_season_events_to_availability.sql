
alter table public.season_planner_events
  add column if not exists availability_enabled boolean not null default true;

update public.season_planner_events
set availability_enabled = false
where event_type in ('holiday','cancelled');

alter table public.match_fixtures
  drop constraint if exists match_fixtures_fixture_type_check;

alter table public.match_fixtures
  add constraint match_fixtures_fixture_type_check
  check (fixture_type = any (array['home','away','training','other']::text[]));

create table if not exists public.season_event_fixture_links (
  event_id bigint primary key references public.season_planner_events(id) on delete cascade,
  fixture_id bigint not null references public.match_fixtures(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists season_event_fixture_links_fixture_id_idx
  on public.season_event_fixture_links(fixture_id);

alter table public.season_event_fixture_links enable row level security;

revoke all on public.season_event_fixture_links from anon, authenticated;
