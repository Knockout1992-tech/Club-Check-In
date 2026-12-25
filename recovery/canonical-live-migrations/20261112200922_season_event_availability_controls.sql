
create or replace function public.set_season_event_availability(
  supplied_code text,
  requested_event_ids bigint[],
  requested_enabled boolean
) returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if public.verify_access_code(supplied_code, 'senior') is distinct from true then
    return false;
  end if;
  if requested_event_ids is null or cardinality(requested_event_ids)=0 then
    return false;
  end if;
  if requested_enabled and exists (
    select 1 from public.season_planner_events
    where id = any(requested_event_ids) and event_type in ('holiday','cancelled')
  ) then
    return false;
  end if;
  update public.season_planner_events
  set availability_enabled = requested_enabled,
      updated_at = now()
  where id = any(requested_event_ids)
    and event_date >= current_date;
  return found;
end;
$function$;

revoke all on function public.set_season_event_availability(text,bigint[],boolean) from public;
grant execute on function public.set_season_event_availability(text,bigint[],boolean) to anon, authenticated;

create or replace function public.get_season_planner(supplied_code text, requested_season_id bigint default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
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

  select jsonb_build_object('id',s.id,'season_name',s.season_name,
    'start_date',coalesce(p.start_date,s.start_date),'end_date',p.end_date)
  into v_season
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
      join public.age_groups ag2 on ag2.id=sag.age_group_id where sag.schedule_id=sc.id
    ),'[]'::jsonb),
    'applies_to_all',sc.applies_to_all,'age_group',ag.age_group,'display_name',ag.display_name,
    'schedule_name',sc.schedule_name,'schedule_start_date',sc.schedule_start_date,
    'schedule_end_date',sc.schedule_end_date,'weekday',sc.weekday,
    'recurrence_interval_weeks',sc.recurrence_interval_weeks,
    'start_time',sc.start_time,'end_time',sc.end_time,'venue',sc.venue,'active',sc.active
  ) order by sc.schedule_start_date,sc.weekday,sc.start_time),'[]'::jsonb)
  into v_schedules
  from public.season_planner_schedules sc join public.age_groups ag on ag.id=sc.age_group_id
  where sc.season_id=v_season_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',ev.id,'schedule_id',ev.schedule_id,'age_group_id',ev.age_group_id,
    'age_group',ag.age_group,'display_name',ag.display_name,'event_date',ev.event_date,
    'event_type',ev.event_type,'title',ev.title,'start_time',ev.start_time,
    'end_time',ev.end_time,'venue',ev.venue,'match_location',ev.match_location,'opposition',ev.opposition,
    'notes',ev.notes,'holiday_break_id',ev.holiday_break_id,
    'availability_enabled',ev.availability_enabled
  ) order by ev.event_date,ev.start_time,ag.sort_order),'[]'::jsonb)
  into v_events from public.season_planner_events ev
  join public.age_groups ag on ag.id=ev.age_group_id where ev.season_id=v_season_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',br.id,'age_group_id',br.age_group_id,'age_group',ag.age_group,
    'display_name',ag.display_name,'start_date',br.start_date,'end_date',br.end_date,'label',br.label
  ) order by br.start_date,br.id),'[]'::jsonb)
  into v_breaks from public.season_planner_breaks br
  left join public.age_groups ag on ag.id=br.age_group_id where br.season_id=v_season_id;

  return jsonb_build_object('season',v_season,'age_groups',v_age_groups,
    'schedules',v_schedules,'events',v_events,'breaks',v_breaks);
end;
$function$;
