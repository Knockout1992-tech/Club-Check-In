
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
    when NEW.event_type = 'cancelled' then 'cancelled'
    when TG_OP = 'INSERT' then 'published'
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
