
create or replace function public.get_user_access_management(
    current_senior_code text,
    supplied_installation_id text
)
returns table(
    id bigint,
    person_id text,
    name text,
    active boolean,
    protected_user boolean,
    system_admin_authorised boolean,
    roles text[],
    age_group_ids bigint[]
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_actor_person_id text;
begin
    if not public.verify_access_code(current_senior_code, 'senior') then
        return;
    end if;

    v_actor_person_id := public.verify_installation_access(supplied_installation_id);

    -- Any active Admin may manage ordinary role and age-group assignments.
    -- System Admin authorisation is deliberately not required for this screen.
    if v_actor_person_id is null
       or not exists (
           select 1
           from public.approved_users u
           join public.user_role_assignments r on r.person_id = u.person_id
           where u.person_id = v_actor_person_id
             and u.active = true
             and r.role_key = 'admin'
       )
    then
        return;
    end if;

    return query
    select
        u.id,
        u.person_id,
        u.name,
        u.active,
        u.protected_user,
        u.system_admin_authorised,
        coalesce(
            (select array_agg(r.role_key order by r.role_key)
             from public.user_role_assignments r
             where r.person_id = u.person_id),
            array[]::text[]
        ),
        coalesce(
            (select array_agg(a.age_group_id order by a.age_group_id)
             from public.user_age_group_assignments a
             where a.person_id = u.person_id),
            array[]::bigint[]
        )
    from public.approved_users u
    order by u.protected_user desc, u.name;
end;
$function$;

create or replace function public.save_user_access_assignments(
    current_senior_code text,
    supplied_installation_id text,
    requested_person_id text,
    requested_role_keys text[],
    requested_age_group_ids bigint[],
    requested_system_admin_authorised boolean
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_actor_person_id text;
    v_actor_name text;
    v_target_name text;
    v_existing_system_admin boolean;
    v_old_values jsonb;
    v_new_values jsonb;
    v_roles text[] := coalesce(requested_role_keys, array[]::text[]);
    v_groups bigint[] := coalesce(requested_age_group_ids, array[]::bigint[]);
    v_target_person_id text := btrim(requested_person_id);
begin
    if not public.verify_access_code(current_senior_code, 'senior') then
        return false;
    end if;

    v_actor_person_id := public.verify_installation_access(supplied_installation_id);
    if v_actor_person_id is null then
        return false;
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
        return false;
    end if;

    select u.name, u.system_admin_authorised
      into v_target_name, v_existing_system_admin
      from public.approved_users u
     where u.person_id = v_target_person_id
       and u.protected_user = false
     for update;

    if v_target_name is null then
        return false;
    end if;

    -- The ordinary assignment screen cannot grant or revoke System Admin.
    -- It must pass back the existing value unchanged.
    if coalesce(requested_system_admin_authorised, false)
       is distinct from coalesce(v_existing_system_admin, false)
    then
        return false;
    end if;

    if exists (
           select 1 from unnest(v_roles) x
           where x not in ('coach', 'admin')
       )
       or cardinality(v_roles) <> (
           select count(distinct x) from unnest(v_roles) x
       )
       or cardinality(v_groups) <> (
           select count(distinct x) from unnest(v_groups) x
       )
       or ('coach' = any(v_roles) and cardinality(v_groups) = 0)
       or exists (
           select 1
           from unnest(v_groups) x
           left join public.age_groups ag
             on ag.id = x and ag.active = true
           where ag.id is null
       )
    then
        return false;
    end if;

    select jsonb_build_object(
        'roles',
        coalesce(
            (select jsonb_agg(role_key order by role_key)
             from public.user_role_assignments
             where person_id = v_target_person_id),
            '[]'::jsonb
        ),
        'age_group_ids',
        coalesce(
            (select jsonb_agg(age_group_id order by age_group_id)
             from public.user_age_group_assignments
             where person_id = v_target_person_id),
            '[]'::jsonb
        ),
        'system_admin_authorised', v_existing_system_admin
    )
    into v_old_values;

    delete from public.user_role_assignments
     where person_id = v_target_person_id;

    insert into public.user_role_assignments(person_id, role_key, assigned_by)
    select v_target_person_id, x, v_actor_person_id
      from unnest(v_roles) x;

    delete from public.user_age_group_assignments
     where person_id = v_target_person_id;

    insert into public.user_age_group_assignments(person_id, age_group_id, assigned_by)
    select v_target_person_id, x, v_actor_person_id
      from unnest(v_groups) x;

    v_new_values := jsonb_build_object(
        'roles', to_jsonb(v_roles),
        'age_group_ids', to_jsonb(v_groups),
        'system_admin_authorised', v_existing_system_admin
    );

    insert into public.user_access_audit_log(
        actor_person_id, target_person_id, action, old_values, new_values
    )
    values (
        v_actor_person_id,
        v_target_person_id,
        'access_assignments_updated',
        coalesce(v_old_values, '{}'::jsonb),
        v_new_values
    );

    insert into public.system_admin_audit_log(
        source_system, severity, event_type, outcome, actor_type,
        actor_reference, details
    )
    values (
        'club_check_in',
        'info',
        'user_access_assignments_changed',
        'success',
        'approved_user',
        v_actor_person_id,
        jsonb_build_object(
            'actor_name', v_actor_name,
            'target_person_id', v_target_person_id,
            'target_name', v_target_name,
            'roles', v_roles,
            'age_group_ids', v_groups,
            'system_admin_authorised_unchanged', v_existing_system_admin
        )
    );

    return true;
end;
$function$;

revoke all on function public.get_user_access_management(text, text) from public;
grant execute on function public.get_user_access_management(text, text) to anon, authenticated;

revoke all on function public.save_user_access_assignments(text, text, text, text[], bigint[], boolean) from public;
grant execute on function public.save_user_access_assignments(text, text, text, text[], bigint[], boolean) to anon, authenticated;
