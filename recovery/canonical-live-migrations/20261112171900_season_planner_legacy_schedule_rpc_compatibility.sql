
create or replace function public.create_season_planner_schedule(
  supplied_code text,
  requested_season_id bigint,
  requested_age_group_id bigint,
  requested_schedule_name text,
  requested_start_date date,
  requested_end_date date,
  requested_weekday smallint,
  requested_interval_weeks smallint,
  requested_start_time time without time zone,
  requested_end_time time without time zone,
  requested_venue text
) returns bigint
language sql
security definer
set search_path = ''
as $function$
  select public.create_season_planner_schedule_v2(
    supplied_code,
    requested_season_id,
    array[requested_age_group_id]::bigint[],
    false,
    requested_schedule_name,
    requested_start_date,
    requested_end_date,
    requested_weekday,
    requested_interval_weeks,
    requested_start_time,
    requested_end_time,
    requested_venue
  );
$function$;

revoke all on function public.create_season_planner_schedule(text,bigint,bigint,text,date,date,smallint,smallint,time without time zone,time without time zone,text) from public;
grant execute on function public.create_season_planner_schedule(text,bigint,bigint,text,date,date,smallint,smallint,time without time zone,time without time zone,text) to anon;
