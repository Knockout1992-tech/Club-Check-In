alter table public.match_parent_saved_children
  add column if not exists age_group_advanced_year integer not null default 0;

create or replace function public.advance_parent_saved_children_age_groups(
  p_effective_date date default ((now() at time zone 'Europe/London')::date)
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_season_year integer;
  v_moved integer := 0;
  v_deactivated integer := 0;
begin
  if p_effective_date is null
     or (extract(month from p_effective_date)::integer, extract(day from p_effective_date)::integer) < (8, 1) then
    return 0;
  end if;

  v_season_year := extract(year from p_effective_date)::integer;

  update public.match_parent_saved_children saved
     set age_group_id = next_group.id,
         age_group_advanced_year = v_season_year,
         updated_at = now()
    from public.age_groups current_group
    join public.age_groups next_group
      on next_group.id = current_group.next_age_group_id
     and next_group.active = true
   where saved.age_group_id = current_group.id
     and saved.active = true
     and saved.age_group_advanced_year < v_season_year;
  get diagnostics v_moved = row_count;

  update public.match_parent_saved_children saved
     set active = false,
         age_group_advanced_year = v_season_year,
         updated_at = now()
    from public.age_groups current_group
    left join public.age_groups next_group
      on next_group.id = current_group.next_age_group_id
   where saved.age_group_id = current_group.id
     and saved.active = true
     and saved.age_group_advanced_year < v_season_year
     and (next_group.id is null or next_group.active = false);
  get diagnostics v_deactivated = row_count;

  return v_moved + v_deactivated;
end;
$$;

revoke all on function public.advance_parent_saved_children_age_groups(date) from public, anon, authenticated;
grant execute on function public.advance_parent_saved_children_age_groups(date) to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if not exists (select 1 from cron.job where jobname = 'parent-saved-child-age-progression') then
      perform cron.schedule(
        'parent-saved-child-age-progression',
        '5 0 * * *',
        $job$select public.advance_parent_saved_children_age_groups();$job$
      );
    end if;
  end if;
end;
$$;