
create or replace function public.get_season_rollover_preview_secure(
    supplied_code text,
    supplied_installation_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_actor_person_id text;
    v_result jsonb;
begin
    if public.verify_access_code(supplied_code, 'senior') is distinct from true then
        raise exception 'Senior access verification failed';
    end if;

    v_actor_person_id := public.verify_installation_access(supplied_installation_id);

    if v_actor_person_id is null or not exists (
        select 1
        from public.approved_users u
        where u.person_id = v_actor_person_id
          and u.active = true
          and exists (
              select 1 from public.user_role_assignments r
              where r.person_id = u.person_id and r.role_key = 'admin'
          )
    ) then
        raise exception 'Active Admin access is required';
    end if;

    select jsonb_build_object(
        'current_season', (
            select s.season_name
            from public.seasons s
            where s.is_current = true
            order by s.id desc
            limit 1
        ),
        'age_groups', coalesce((
            select jsonb_agg(
                jsonb_build_object(
                    'id', ag.id,
                    'name', ag.age_group,
                    'display_name', ag.display_name,
                    'sort_order', ag.sort_order,
                    'next_age_group_id', ag.next_age_group_id
                ) order by ag.sort_order
            )
            from public.age_groups ag
            where ag.active = true
        ), '[]'::jsonb),
        'coaches', coalesce((
            select jsonb_agg(
                jsonb_build_object(
                    'person_id', u.person_id,
                    'name', u.name,
                    'current_age_group_ids', coalesce((
                        select jsonb_agg(a.age_group_id order by a.age_group_id)
                        from public.user_age_group_assignments a
                        where a.person_id = u.person_id
                    ), '[]'::jsonb)
                ) order by lower(u.name), u.person_id
            )
            from public.approved_users u
            join public.user_role_assignments r
              on r.person_id = u.person_id
             and r.role_key = 'coach'
            where u.active = true
        ), '[]'::jsonb)
    ) into v_result;

    return v_result;
end;
$function$;

create or replace function public.rollover_season_with_coaches_secure(
    supplied_code text,
    supplied_installation_id text,
    expected_current_season text,
    new_season_name text,
    new_start_date date,
    coach_assignments jsonb
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_actor_person_id text;
    v_actor_name text;
    v_current_season text;
    v_expected jsonb;
    v_final jsonb;
    v_actual_expected jsonb;
    v_coach record;
    v_old_ids bigint[];
    v_new_ids bigint[];
    v_old_json jsonb;
    v_new_json jsonb;
begin
    if public.verify_access_code(supplied_code, 'senior') is distinct from true then
        raise exception 'Senior access verification failed';
    end if;

    v_actor_person_id := public.verify_installation_access(supplied_installation_id);

    if v_actor_person_id is null then
        raise exception 'Installation access could not be verified';
    end if;

    select u.name
      into v_actor_name
      from public.approved_users u
     where u.person_id = v_actor_person_id
       and u.active = true
       and exists (
           select 1
             from public.user_role_assignments r
            where r.person_id = u.person_id
              and r.role_key = 'admin'
       );

    if v_actor_name is null then
        raise exception 'Active Admin access is required';
    end if;

    if jsonb_typeof(coach_assignments) is distinct from 'object'
       or jsonb_typeof(coach_assignments -> 'expected') is distinct from 'array'
       or jsonb_typeof(coach_assignments -> 'final') is distinct from 'array' then
        raise exception 'Coach assignment review data is invalid';
    end if;

    v_expected := coach_assignments -> 'expected';
    v_final := coach_assignments -> 'final';

    select s.season_name
      into v_current_season
      from public.seasons s
     where s.is_current = true
     order by s.id desc
     limit 1
     for update;

    if v_current_season is null
       or v_current_season is distinct from expected_current_season then
        raise exception 'The current season has changed. Reload the rollover review.';
    end if;

    -- Lock the active coach records so their role/active status cannot change mid-rollover.
    perform u.person_id
      from public.approved_users u
      join public.user_role_assignments r
        on r.person_id = u.person_id
       and r.role_key = 'coach'
     where u.active = true
     for update of u;

    select coalesce(jsonb_agg(
        jsonb_build_object(
            'person_id', u.person_id,
            'age_group_ids', coalesce((
                select jsonb_agg(a.age_group_id order by a.age_group_id)
                from public.user_age_group_assignments a
                where a.person_id = u.person_id
            ), '[]'::jsonb)
        ) order by u.person_id
    ), '[]'::jsonb)
      into v_actual_expected
      from public.approved_users u
      join public.user_role_assignments r
        on r.person_id = u.person_id
       and r.role_key = 'coach'
     where u.active = true;

    if v_expected is distinct from v_actual_expected then
        raise exception 'Coach assignments have changed since the review was opened. Reload the review.';
    end if;

    if jsonb_array_length(v_final) <> jsonb_array_length(v_actual_expected) then
        raise exception 'Every active coach must have one reviewed assignment set.';
    end if;

    if exists (
        select 1
        from (
            select item ->> 'person_id' as person_id,
                   count(*) as item_count
            from jsonb_array_elements(v_final) item
            group by item ->> 'person_id'
        ) x
        where x.person_id is null or x.item_count <> 1
    ) then
        raise exception 'Each coach must appear exactly once in the reviewed assignments.';
    end if;

    if exists (
        select 1
        from jsonb_array_elements(v_final) item
        left join public.approved_users u
          on u.person_id = item ->> 'person_id'
         and u.active = true
        where u.person_id is null
           or not exists (
               select 1 from public.user_role_assignments r
               where r.person_id = u.person_id and r.role_key = 'coach'
           )
           or jsonb_typeof(item -> 'age_group_ids') is distinct from 'array'
           or jsonb_array_length(item -> 'age_group_ids') = 0
    ) then
        raise exception 'Every active coach must retain at least one active age-group assignment.';
    end if;

    if exists (
        select 1
        from jsonb_array_elements(v_final) item
        cross join lateral jsonb_array_elements_text(item -> 'age_group_ids') gid(value)
        left join public.age_groups ag
          on ag.id = gid.value::bigint
         and ag.active = true
        where ag.id is null
    ) then
        raise exception 'A proposed coach age group is no longer active or does not exist.';
    end if;

    if exists (
        select 1
        from jsonb_array_elements(v_final) item
        cross join lateral jsonb_array_elements_text(item -> 'age_group_ids') gid(value)
        group by item ->> 'person_id', gid.value
        having count(*) > 1
    ) then
        raise exception 'Duplicate age-group assignments were supplied.';
    end if;

    -- Keep the existing player progression and season creation logic.
    if public.rollover_season(new_season_name, new_start_date) is distinct from true then
        return false;
    end if;

    -- Apply the Senior-approved final age-group set to each active coach.
    for v_coach in
        select item ->> 'person_id' as person_id,
               item -> 'age_group_ids' as age_group_ids
        from jsonb_array_elements(v_final) item
        order by item ->> 'person_id'
    loop
        select coalesce(array_agg(a.age_group_id order by a.age_group_id), array[]::bigint[])
          into v_old_ids
          from public.user_age_group_assignments a
         where a.person_id = v_coach.person_id;

        select coalesce(array_agg(x.value::bigint order by x.value::bigint), array[]::bigint[])
          into v_new_ids
          from jsonb_array_elements_text(v_coach.age_group_ids) x(value);

        if v_old_ids is distinct from v_new_ids then
            v_old_json := to_jsonb(v_old_ids);
            v_new_json := to_jsonb(v_new_ids);

            delete from public.user_age_group_assignments
             where person_id = v_coach.person_id;

            insert into public.user_age_group_assignments(
                person_id, age_group_id, assigned_by
            )
            select v_coach.person_id, x.value::bigint, v_actor_person_id
              from jsonb_array_elements_text(v_coach.age_group_ids) x(value);

            insert into public.user_access_audit_log(
                actor_person_id, target_person_id, action, old_values, new_values
            )
            values (
                v_actor_person_id,
                v_coach.person_id,
                'season_coach_assignments_rolled_over',
                jsonb_build_object(
                    'season', v_current_season,
                    'age_group_ids', v_old_json
                ),
                jsonb_build_object(
                    'season', new_season_name,
                    'age_group_ids', v_new_json
                )
            );
        end if;
    end loop;

    insert into public.system_admin_audit_log(
        source_system, severity, event_type, outcome, actor_type,
        actor_reference, details
    )
    values (
        'club_check_in',
        'info',
        'season_rollover_with_coach_assignments',
        'success',
        'approved_user',
        v_actor_person_id,
        jsonb_build_object(
            'actor_name', v_actor_name,
            'previous_season', v_current_season,
            'new_season', new_season_name,
            'coach_count', jsonb_array_length(v_final)
        )
    );

    return true;
end;
$function$;

revoke execute on function public.get_season_rollover_preview_secure(text, text) from public, authenticated;
revoke execute on function public.rollover_season_with_coaches_secure(text, text, text, text, date, jsonb) from public, authenticated;
grant execute on function public.get_season_rollover_preview_secure(text, text) to anon;
grant execute on function public.rollover_season_with_coaches_secure(text, text, text, text, date, jsonb) to anon;

-- The previous public-facing wrapper would otherwise permit a season rollover
-- without the coach review. Keep the underlying player-only function unchanged.
revoke execute on function public.rollover_season_secure(text, text, date) from public, anon, authenticated;
