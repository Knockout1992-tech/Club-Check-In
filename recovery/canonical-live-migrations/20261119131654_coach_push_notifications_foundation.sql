
create table if not exists public.coach_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  person_id text not null references public.approved_users(person_id) on delete cascade,
  installation_id text not null references public.installations(installation_id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth_secret text not null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (endpoint)
);

create index if not exists idx_coach_push_subscriptions_person_install
  on public.coach_push_subscriptions(person_id, installation_id)
  where revoked_at is null;

alter table public.coach_push_subscriptions enable row level security;
revoke all on public.coach_push_subscriptions from anon, authenticated;

create table if not exists public.coach_notification_outbox (
  id bigserial primary key,
  event_key text not null,
  dedupe_key text not null unique,
  event_kind text not null check (event_kind in ('published','updated','cancelled')),
  source_type text not null check (source_type in ('season_planner','match_fixture')),
  source_id bigint not null,
  fixture_id bigint,
  age_group_id bigint,
  event_title text not null,
  event_date date,
  event_type text,
  created_at timestamptz not null default now(),
  processed_at timestamptz,
  attempts integer not null default 0,
  last_error text
);

create index if not exists idx_coach_notification_outbox_pending
  on public.coach_notification_outbox(created_at)
  where processed_at is null;

alter table public.coach_notification_outbox enable row level security;
revoke all on public.coach_notification_outbox from anon, authenticated;

create or replace function public.queue_coach_planner_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fixture_id bigint;
  v_event_key text;
  v_fingerprint text;
  v_kind text;
begin
  if TG_OP = 'DELETE' then
    return OLD;
  end if;

  if TG_OP = 'UPDATE' and
     (NEW.event_date, NEW.event_type, NEW.title, NEW.start_time, NEW.end_time,
      NEW.venue, NEW.opposition, NEW.notes, NEW.match_location, NEW.availability_enabled)
     is not distinct from
     (OLD.event_date, OLD.event_type, OLD.title, OLD.start_time, OLD.end_time,
      OLD.venue, OLD.opposition, OLD.notes, OLD.match_location, OLD.availability_enabled) then
    return NEW;
  end if;

  select l.fixture_id into v_fixture_id
  from public.season_event_fixture_links l
  where l.event_id = NEW.id
  limit 1;

  if v_fixture_id is not null then
    v_event_key := 'fixture:' || v_fixture_id::text;
  else
    v_event_key := 'planner:' || NEW.schedule_id::text || ':' ||
      md5(concat_ws('|', NEW.event_date::text, NEW.title, NEW.event_type,
        coalesce(NEW.start_time::text,''), coalesce(NEW.end_time::text,''),
        coalesce(NEW.venue,''), coalesce(NEW.opposition,''),
        coalesce(NEW.match_location,''), coalesce(NEW.notes,'')));
  end if;

  v_kind := case
    when TG_OP = 'INSERT' then 'published'
    when NEW.event_type = 'cancelled' then 'cancelled'
    else 'updated'
  end;

  v_fingerprint := md5(concat_ws('|', v_event_key, v_kind,
    NEW.event_date::text, NEW.event_type, NEW.title,
    coalesce(NEW.start_time::text,''), coalesce(NEW.end_time::text,''),
    coalesce(NEW.venue,''), coalesce(NEW.opposition,''),
    coalesce(NEW.match_location,''), coalesce(NEW.notes,'')));

  insert into public.coach_notification_outbox
    (event_key, dedupe_key, event_kind, source_type, source_id, fixture_id,
     age_group_id, event_title, event_date, event_type)
  values
    (v_event_key, v_fingerprint, v_kind, 'season_planner', NEW.id, v_fixture_id,
     NEW.age_group_id, NEW.title, NEW.event_date, NEW.event_type)
  on conflict (dedupe_key) do nothing;

  return NEW;
end;
$$;

drop trigger if exists trg_queue_coach_planner_notification on public.season_planner_events;
create trigger trg_queue_coach_planner_notification
after insert or update on public.season_planner_events
for each row execute function public.queue_coach_planner_notification();

create or replace function public.queue_coach_fixture_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind text;
  v_fingerprint text;
begin
  if exists (select 1 from public.season_event_fixture_links l where l.fixture_id = NEW.id) then
    return NEW;
  end if;

  if TG_OP = 'INSERT' then
    if NEW.status <> 'open' then return NEW; end if;
    v_kind := 'published';
  elsif OLD.status = 'draft' and NEW.status = 'open' then
    v_kind := 'published';
  elsif OLD.status = 'open' and NEW.status = 'cancelled' then
    v_kind := 'cancelled';
  elsif OLD.status = 'open' and NEW.status = 'open' and
    (NEW.opposition, NEW.fixture_date, NEW.fixture_type, NEW.kick_off_time,
     NEW.venue, NEW.venue_address, NEW.response_deadline)
    is distinct from
    (OLD.opposition, OLD.fixture_date, OLD.fixture_type, OLD.kick_off_time,
     OLD.venue, OLD.venue_address, OLD.response_deadline) then
    v_kind := 'updated';
  else
    return NEW;
  end if;

  v_fingerprint := md5(concat_ws('|', 'fixture:' || NEW.id::text, v_kind,
    NEW.opposition, NEW.fixture_date::text, NEW.fixture_type,
    coalesce(NEW.kick_off_time::text,''), coalesce(NEW.venue,''),
    coalesce(NEW.venue_address,''), coalesce(NEW.response_deadline::text,'')));

  insert into public.coach_notification_outbox
    (event_key, dedupe_key, event_kind, source_type, source_id, fixture_id,
     event_title, event_date, event_type)
  values
    ('fixture:' || NEW.id::text, v_fingerprint, v_kind, 'match_fixture',
     NEW.id, NEW.id, NEW.opposition, NEW.fixture_date, NEW.fixture_type)
  on conflict (dedupe_key) do nothing;

  return NEW;
end;
$$;

drop trigger if exists trg_queue_coach_fixture_notification on public.match_fixtures;
create trigger trg_queue_coach_fixture_notification
after insert or update on public.match_fixtures
for each row execute function public.queue_coach_fixture_notification();

create or replace function public.revoke_coach_push_subscriptions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if TG_TABLE_NAME = 'approved_users' then
    if TG_OP = 'DELETE' or (TG_OP = 'UPDATE' and OLD.active and not NEW.active) then
      update public.coach_push_subscriptions set revoked_at = coalesce(revoked_at, now())
      where person_id = OLD.person_id and revoked_at is null;
    end if;
  elsif TG_TABLE_NAME = 'installations' then
    if TG_OP = 'DELETE' or (TG_OP = 'UPDATE' and OLD.active and not NEW.active) then
      update public.coach_push_subscriptions set revoked_at = coalesce(revoked_at, now())
      where installation_id = OLD.installation_id and revoked_at is null;
    end if;
  elsif TG_TABLE_NAME = 'installation_user_access' then
    if TG_OP = 'DELETE' or (TG_OP = 'UPDATE' and OLD.active and not NEW.active) then
      update public.coach_push_subscriptions set revoked_at = coalesce(revoked_at, now())
      where person_id = OLD.person_id and installation_id = OLD.installation_id and revoked_at is null;
    end if;
  elsif TG_TABLE_NAME = 'user_role_assignments' then
    if TG_OP = 'DELETE' and OLD.role_key = 'coach' then
      update public.coach_push_subscriptions set revoked_at = coalesce(revoked_at, now())
      where person_id = OLD.person_id and revoked_at is null;
    end if;
  end if;
  return coalesce(NEW, OLD);
end;
$$;

drop trigger if exists trg_revoke_coach_push_approved_user on public.approved_users;
create trigger trg_revoke_coach_push_approved_user
after update or delete on public.approved_users
for each row execute function public.revoke_coach_push_subscriptions();

drop trigger if exists trg_revoke_coach_push_installation on public.installations;
create trigger trg_revoke_coach_push_installation
after update or delete on public.installations
for each row execute function public.revoke_coach_push_subscriptions();

drop trigger if exists trg_revoke_coach_push_install_access on public.installation_user_access;
create trigger trg_revoke_coach_push_install_access
after update or delete on public.installation_user_access
for each row execute function public.revoke_coach_push_subscriptions();

drop trigger if exists trg_revoke_coach_push_role on public.user_role_assignments;
create trigger trg_revoke_coach_push_role
after delete on public.user_role_assignments
for each row execute function public.revoke_coach_push_subscriptions();

revoke all on function public.queue_coach_planner_notification() from public, anon, authenticated;
revoke all on function public.queue_coach_fixture_notification() from public, anon, authenticated;
revoke all on function public.revoke_coach_push_subscriptions() from public, anon, authenticated;
