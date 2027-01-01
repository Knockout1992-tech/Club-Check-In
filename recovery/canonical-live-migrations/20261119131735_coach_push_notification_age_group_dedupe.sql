
alter table public.coach_notification_outbox
  add column if not exists age_group_ids bigint[] not null default '{}';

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
  if TG_OP = 'DELETE' then return OLD; end if;
  if TG_OP = 'UPDATE' and
     (NEW.event_date, NEW.event_type, NEW.title, NEW.start_time, NEW.end_time,
      NEW.venue, NEW.opposition, NEW.notes, NEW.match_location, NEW.availability_enabled)
     is not distinct from
     (OLD.event_date, OLD.event_type, OLD.title, OLD.start_time, OLD.end_time,
      OLD.venue, OLD.opposition, OLD.notes, OLD.match_location, OLD.availability_enabled)
  then return NEW; end if;

  select l.fixture_id into v_fixture_id
  from public.season_event_fixture_links l
  where l.event_id = NEW.id
  order by l.created_at desc limit 1;

  v_event_key := case when v_fixture_id is not null
    then 'fixture:' || v_fixture_id::text
    else 'planner:' || NEW.schedule_id::text || ':' || NEW.event_date::text || ':' || NEW.title || ':' || NEW.event_type
  end;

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
     age_group_id, age_group_ids, event_title, event_date, event_type)
  values
    (v_event_key, v_fingerprint, v_kind, 'season_planner', NEW.id, v_fixture_id,
     NEW.age_group_id, array[NEW.age_group_id], NEW.title, NEW.event_date, NEW.event_type)
  on conflict (dedupe_key) do update
    set age_group_ids = (
      select array_agg(distinct x order by x)
      from unnest(public.coach_notification_outbox.age_group_ids || excluded.age_group_ids) x
    );

  return NEW;
end;
$$;

create or replace function public.queue_coach_fixture_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind text;
  v_fingerprint text;
  v_group_ids bigint[];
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
  else return NEW;
  end if;

  select coalesce(array_agg(age_group_id order by age_group_id), '{}')
    into v_group_ids
  from public.match_fixture_age_groups where fixture_id = NEW.id;

  v_fingerprint := md5(concat_ws('|', 'fixture:' || NEW.id::text, v_kind,
    NEW.opposition, NEW.fixture_date::text, NEW.fixture_type,
    coalesce(NEW.kick_off_time::text,''), coalesce(NEW.venue,''),
    coalesce(NEW.venue_address,''), coalesce(NEW.response_deadline::text,'')));

  insert into public.coach_notification_outbox
    (event_key, dedupe_key, event_kind, source_type, source_id, fixture_id,
     age_group_ids, event_title, event_date, event_type)
  values
    ('fixture:' || NEW.id::text, v_fingerprint, v_kind, 'match_fixture',
     NEW.id, NEW.id, v_group_ids, NEW.opposition, NEW.fixture_date, NEW.fixture_type)
  on conflict (dedupe_key) do nothing;

  return NEW;
end;
$$;
