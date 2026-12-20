
begin;

alter table public.season_planner_schedules
  add column if not exists applies_to_all boolean not null default false;

create table if not exists public.season_planner_schedule_age_groups (
  schedule_id bigint not null references public.season_planner_schedules(id) on delete cascade,
  age_group_id bigint not null references public.age_groups(id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (schedule_id, age_group_id)
);
alter table public.season_planner_schedule_age_groups enable row level security;
revoke all on public.season_planner_schedule_age_groups from anon, authenticated, public;

insert into public.season_planner_schedule_age_groups(schedule_id, age_group_id)
select id, age_group_id from public.season_planner_schedules
on conflict do nothing;

alter table public.season_planner_events
  drop constraint if exists season_planner_events_schedule_date_unique;
create unique index if not exists season_planner_events_schedule_age_date_unique
  on public.season_planner_events(schedule_id, age_group_id, event_date);

create or replace function public.create_season_planner_schedule_v2(
  supplied_code text,
  requested_season_id bigint,
  requested_age_group_ids bigint[],
  requested_applies_to_all boolean,
  requested_schedule_name text,
  requested_start_date date,
  requested_end_date date,
  requested_weekday smallint,
  requested_interval_weeks smallint,
  requested_start_time time,
  requested_end_time time,
  requested_venue text
) returns bigint
language plpgsql security definer set search_path = ''
as $function$
declare
  v_period_start date;
  v_period_end date;
  v_first_date date;
  v_schedule_id bigint;
  v_group_ids bigint[];
  v_primary_group_id bigint;
begin
  if public.verify_access_code(supplied_code, 'senior') is distinct from true then
    return null;
  end if;

  select start_date, end_date into v_period_start, v_period_end
  from public.season_planner_periods where season_id = requested_season_id;

  if not found
     or requested_schedule_name is null
     or length(trim(requested_schedule_name)) = 0
     or requested_start_date is null or requested_end_date is null
     or requested_start_date < v_period_start or requested_end_date > v_period_end
     or requested_end_date < requested_start_date
     or requested_weekday not between 0 and 6
     or requested_interval_weeks not between 1 and 4
     or requested_start_time is null or requested_end_time is null
     or requested_end_time <= requested_start_time then
    return null;
  end if;

  if coalesce(requested_applies_to_all, false) then
    select array_agg(id order by sort_order, id) into v_group_ids
    from public.age_groups where active = true;
  else
    select array_agg(id order by sort_order, id) into v_group_ids
    from public.age_groups
    where active = true
      and id = any(coalesce(requested_age_group_ids, array[]::bigint[]));
  end if;

  if coalesce(array_length(v_group_ids, 1), 0) = 0 then return null; end if;

  v_primary_group_id := v_group_ids[1];
  v_first_date := requested_start_date
    + ((requested_weekday - extract(dow from requested_start_date)::integer + 7) % 7);
  if v_first_date > requested_end_date then return null; end if;

  insert into public.season_planner_schedules(
    season_id, age_group_id, schedule_name, schedule_start_date, schedule_end_date,
    weekday, recurrence_interval_weeks, start_time, end_time, venue, applies_to_all
  ) values (
    requested_season_id, v_primary_group_id, trim(requested_schedule_name),
    requested_start_date, requested_end_date, requested_weekday,
    requested_interval_weeks, requested_start_time, requested_end_time,
    nullif(trim(coalesce(requested_venue, '')), ''), coalesce(requested_applies_to_all, false)
  ) returning id into v_schedule_id;

  insert into public.season_planner_schedule_age_groups(schedule_id, age_group_id)
  select v_schedule_id, unnest(v_group_ids);

  insert into public.season_planner_events(
    schedule_id, season_id, age_group_id, event_date, event_type, title,
    start_time, end_time, venue, holiday_break_id
  )
  select v_schedule_id, requested_season_id, g.age_group_id, d.event_date,
    case when br.id is null then 'training' else 'holiday' end,
    case when br.id is null then trim(requested_schedule_name) else br.label end,
    requested_start_time, requested_end_time,
    nullif(trim(coalesce(requested_venue, '')), ''), br.id
  from unnest(v_group_ids) as g(age_group_id)
  cross join lateral (
    select gs::date event_date
    from generate_series(v_first_date::timestamp, requested_end_date::timestamp, interval '1 day') gs
    where extract(dow from gs)::integer = requested_weekday
      and mod(((gs::date - v_first_date) / 7), requested_interval_weeks) = 0
  ) d
  left join lateral (
    select b.id, b.label from public.season_planner_breaks b
    where b.season_id = requested_season_id
      and (b.age_group_id is null or b.age_group_id = g.age_group_id)
      and d.event_date between b.start_date and b.end_date
    order by (b.age_group_id is not null) desc, b.id desc limit 1
  ) br on true
  on conflict (schedule_id, age_group_id, event_date) do nothing;

  return v_schedule_id;
end;
$function$;

revoke all on function public.create_season_planner_schedule_v2(text,bigint,bigint[],boolean,text,date,date,smallint,smallint,time,time,text) from public;
grant execute on function public.create_season_planner_schedule_v2(text,bigint,bigint[],boolean,text,date,date,smallint,smallint,time,time,text) to anon;

create or replace function public.sync_all_age_group_season_schedules()
returns trigger language plpgsql security definer set search_path = ''
as $function$
declare
  sc record;
  v_first_date date;
begin
  if new.active is distinct from true or (tg_op = 'UPDATE' and old.active = true) then
    return new;
  end if;

  for sc in
    select s.* from public.season_planner_schedules s
    where s.applies_to_all = true and s.active = true
      and current_date <= s.schedule_end_date
  loop
    insert into public.season_planner_schedule_age_groups(schedule_id, age_group_id)
    values (sc.id, new.id) on conflict do nothing;

    v_first_date := sc.schedule_start_date
      + ((sc.weekday - extract(dow from sc.schedule_start_date)::integer + 7) % 7);

    insert into public.season_planner_events(
      schedule_id, season_id, age_group_id, event_date, event_type, title,
      start_time, end_time, venue, holiday_break_id
    )
    select sc.id, sc.season_id, new.id, d.event_date,
      case when br.id is null then 'training' else 'holiday' end,
      case when br.id is null then sc.schedule_name else br.label end,
      sc.start_time, sc.end_time, sc.venue, br.id
    from (
      select gs::date event_date
      from generate_series(v_first_date::timestamp, sc.schedule_end_date::timestamp, interval '1 day') gs
      where extract(dow from gs)::integer = sc.weekday
        and mod(((gs::date - v_first_date) / 7), sc.recurrence_interval_weeks) = 0
        and gs::date > current_date
    ) d
    left join lateral (
      select b.id, b.label from public.season_planner_breaks b
      where b.season_id = sc.season_id
        and (b.age_group_id is null or b.age_group_id = new.id)
        and d.event_date between b.start_date and b.end_date
      order by (b.age_group_id is not null) desc, b.id desc limit 1
    ) br on true
    on conflict (schedule_id, age_group_id, event_date) do nothing;
  end loop;
  return new;
end;
$function$;

revoke all on function public.sync_all_age_group_season_schedules() from public, anon, authenticated;
drop trigger if exists sync_all_age_group_season_schedules on public.age_groups;
create trigger sync_all_age_group_season_schedules
after insert or update of active on public.age_groups
for each row execute function public.sync_all_age_group_season_schedules();

create or replace function public.get_season_planner(
  supplied_code text,
  requested_season_id bigint default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $function$
declare
  v_season_id bigint;
  v_season jsonb;
  v_age_groups jsonb;
  v_schedules jsonb;
  v_events jsonb;
  v_breaks jsonb;
begin
  if public.verify_access_code(supplied_code, 'senior') is distinct from true then return null; end if;

  if requested_season_id is null then
    select s.id into v_season_id from public.seasons s where s.is_current = true limit 1;
  else
    v_season_id := requested_season_id;
  end if;
  if v_season_id is null then return null; end if;

  select jsonb_build_object(
    'id',s.id,'season_name',s.season_name,
    'start_date',coalesce(p.start_date,s.start_date),'end_date',p.end_date
  ) into v_season
  from public.seasons s left join public.season_planner_periods p on p.season_id=s.id
  where s.id=v_season_id;
  if v_season is null then return null; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',ag.id,'age_group',ag.age_group,'display_name',ag.display_name,'sort_order',ag.sort_order
  ) order by ag.sort_order),'[]'::jsonb)
  into v_age_groups from public.age_groups ag where ag.active=true;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',sc.id,'age_group_id',sc.age_group_id,
    'age_group_ids',coalesce((
      select jsonb_agg(jsonb_build_object('id',ag2.id,'age_group',ag2.age_group,'display_name',ag2.display_name)
        order by ag2.sort_order)
      from public.season_planner_schedule_age_groups sag
      join public.age_groups ag2 on ag2.id=sag.age_group_id
      where sag.schedule_id=sc.id
    ),'[]'::jsonb),
    'applies_to_all',sc.applies_to_all,
    'age_group',ag.age_group,'display_name',ag.display_name,
    'schedule_name',sc.schedule_name,'schedule_start_date',sc.schedule_start_date,
    'schedule_end_date',sc.schedule_end_date,'weekday',sc.weekday,
    'recurrence_interval_weeks',sc.recurrence_interval_weeks,
    'start_time',sc.start_time,'end_time',sc.end_time,'venue',sc.venue,'active',sc.active
  ) order by sc.schedule_start_date,sc.weekday,sc.start_time),'[]'::jsonb)
  into v_schedules
  from public.season_planner_schedules sc
  join public.age_groups ag on ag.id=sc.age_group_id
  where sc.season_id=v_season_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',ev.id,'schedule_id',ev.schedule_id,'age_group_id',ev.age_group_id,
    'age_group',ag.age_group,'display_name',ag.display_name,'event_date',ev.event_date,
    'event_type',ev.event_type,'title',ev.title,'start_time',ev.start_time,
    'end_time',ev.end_time,'venue',ev.venue,'opposition',ev.opposition,
    'notes',ev.notes,'holiday_break_id',ev.holiday_break_id
  ) order by ev.event_date,ev.start_time,ag.sort_order),'[]'::jsonb)
  into v_events from public.season_planner_events ev
  join public.age_groups ag on ag.id=ev.age_group_id
  where ev.season_id=v_season_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',br.id,'age_group_id',br.age_group_id,'age_group',ag.age_group,
    'display_name',ag.display_name,'start_date',br.start_date,'end_date',br.end_date,'label',br.label
  ) order by br.start_date,br.id),'[]'::jsonb)
  into v_breaks from public.season_planner_breaks br
  left join public.age_groups ag on ag.id=br.age_group_id
  where br.season_id=v_season_id;

  return jsonb_build_object('season',v_season,'age_groups',v_age_groups,
    'schedules',v_schedules,'events',v_events,'breaks',v_breaks);
end;
$function$;

revoke all on function public.get_season_planner(text,bigint) from public;
grant execute on function public.get_season_planner(text,bigint) to anon;

commit;
