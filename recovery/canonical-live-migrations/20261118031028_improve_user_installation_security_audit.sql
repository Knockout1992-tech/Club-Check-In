
drop function if exists public.set_manageable_user_active(text, text, boolean);
drop function if exists public.reset_installation(text, text);

create function public.set_manageable_user_active(
    current_senior_code text,
    requested_person_id text,
    requested_active boolean,
    supplied_installation_id text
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
    v_previous_active boolean;
    v_protected boolean;
begin
    if current_senior_code is null or btrim(current_senior_code) = ''
       or requested_person_id is null or btrim(requested_person_id) = ''
       or requested_active is null
       or supplied_installation_id is null or btrim(supplied_installation_id) = '' then
        return false;
    end if;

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
      join public.user_role_assignments r on r.person_id = u.person_id
     where u.person_id = v_actor_person_id
       and u.active = true
       and r.role_key = 'admin'
     limit 1;

    if v_actor_name is null then
        return false;
    end if;

    select u.name, u.active, u.protected_user
      into v_target_name, v_previous_active, v_protected
      from public.approved_users u
     where u.person_id = btrim(requested_person_id)
     for update;

    if not found or coalesce(v_protected, true) then
        return false;
    end if;

    if v_previous_active is not distinct from requested_active then
        return true;
    end if;

    update public.approved_users
       set active = requested_active,
           updated_at = now()
     where person_id = btrim(requested_person_id)
       and protected_user = false;

    insert into public.system_admin_audit_log (
        source_system, severity, event_type, outcome,
        actor_type, actor_reference, details
    )
    values (
        'club_check_in',
        'info',
        case when requested_active then 'Set user active' else 'Set user inactive' end,
        'success',
        'approved_user',
        v_actor_person_id,
        jsonb_build_object(
            'actor_name', v_actor_name,
            'actor_person_id', v_actor_person_id,
            'actor_installation_id', btrim(supplied_installation_id),
            'target_name', v_target_name,
            'target_person_id', btrim(requested_person_id),
            'previous_active', v_previous_active,
            'new_active', requested_active
        )
    );

    return true;
end;
$function$;

create function public.reset_installation(
    current_senior_code text,
    requested_person_id text,
    supplied_installation_id text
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
    v_protected boolean;
    v_installation_ids text[];
    v_installation_id text;
begin
    if current_senior_code is null or btrim(current_senior_code) = ''
       or requested_person_id is null or btrim(requested_person_id) = ''
       or supplied_installation_id is null or btrim(supplied_installation_id) = '' then
        return false;
    end if;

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
      join public.user_role_assignments r on r.person_id = u.person_id
     where u.person_id = v_actor_person_id
       and u.active = true
       and r.role_key = 'admin'
     limit 1;

    if v_actor_name is null then
        return false;
    end if;

    select u.name, u.protected_user
      into v_target_name, v_protected
      from public.approved_users u
     where u.person_id = btrim(requested_person_id)
     for update;

    if not found or coalesce(v_protected, true) then
        return false;
    end if;

    select coalesce(array_agg(i.installation_id order by i.installation_id), array[]::text[])
      into v_installation_ids
      from public.installations i
     where i.person_id = btrim(requested_person_id)
       and i.active = true;

    update public.installations
       set active = false,
           last_seen_at = now()
     where person_id = btrim(requested_person_id)
       and active = true;

    foreach v_installation_id in array v_installation_ids loop
        insert into public.system_admin_audit_log (
            source_system, severity, event_type, outcome,
            actor_type, actor_reference, details
        )
        values (
            'club_check_in',
            'info',
            'Set installation inactive',
            'success',
            'approved_user',
            v_actor_person_id,
            jsonb_build_object(
                'action', 'Reset user installation',
                'actor_name', v_actor_name,
                'actor_person_id', v_actor_person_id,
                'actor_installation_id', btrim(supplied_installation_id),
                'target_name', v_target_name,
                'target_person_id', btrim(requested_person_id),
                'installation_id', v_installation_id
            )
        );
    end loop;

    insert into public.system_admin_audit_log (
        source_system, severity, event_type, outcome,
        actor_type, actor_reference, details
    )
    values (
        'club_check_in',
        'info',
        'Reset user installation',
        'success',
        'approved_user',
        v_actor_person_id,
        jsonb_build_object(
            'actor_name', v_actor_name,
            'actor_person_id', v_actor_person_id,
            'actor_installation_id', btrim(supplied_installation_id),
            'target_name', v_target_name,
            'target_person_id', btrim(requested_person_id),
            'deactivated_installation_ids', to_jsonb(v_installation_ids),
            'deactivated_installation_count', cardinality(v_installation_ids)
        )
    );

    delete from public.installation_access_attempts
     where installation_id in (
        select i.installation_id
          from public.installations i
         where i.person_id = btrim(requested_person_id)
     );

    return true;
end;
$function$;

create or replace function public.verify_installation_access(requested_installation_id text)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_person_id text;
    v_installation_active boolean := false;
    v_active_user_access_count integer := 0;
    v_inactive_user_access_count integer := 0;
    v_has_active_user boolean := false;
    v_reason text;
begin
    if requested_installation_id is null or btrim(requested_installation_id) = '' then
        return null;
    end if;

    select
        i.person_id,
        i.active,
        count(*) filter (where a.active = true and u.active = true)::integer,
        count(*) filter (where a.active = true and u.active = false)::integer
    into
        v_person_id,
        v_installation_active,
        v_active_user_access_count,
        v_inactive_user_access_count
    from public.installations i
    left join public.installation_user_access a
      on a.installation_id = i.installation_id
    left join public.approved_users u
      on u.person_id = a.person_id
    where i.installation_id = btrim(requested_installation_id)
    group by i.person_id, i.active
    limit 1;

    if not found then
        return null;
    end if;

    v_has_active_user := coalesce(v_active_user_access_count, 0) > 0;

    if not coalesce(v_installation_active, false) or not v_has_active_user then
        v_reason := case
            when not coalesce(v_installation_active, false)
                then 'installation_inactive'
            when coalesce(v_inactive_user_access_count, 0) > 0
                then 'user_inactive'
            else 'user_installation_access_inactive'
        end;

        insert into public.system_admin_audit_log (
            source_system, severity, event_type, outcome,
            actor_type, actor_reference, details
        )
        values (
            'club_check_in',
            'warning',
            case v_reason
                when 'installation_inactive'
                    then 'Installation access denied - installation inactive'
                when 'user_inactive'
                    then 'Installation access denied - user inactive'
                else 'Installation access denied - user installation access inactive'
            end,
            'denied',
            'installation',
            btrim(requested_installation_id),
            jsonb_build_object(
                'reason', v_reason,
                'installation_active', coalesce(v_installation_active, false),
                'active_user_access_count', coalesce(v_active_user_access_count, 0),
                'inactive_user_access_count', coalesce(v_inactive_user_access_count, 0),
                'has_active_user', v_has_active_user
            )
        );

        return null;
    end if;

    update public.installations
       set last_seen_at = now()
     where installation_id = btrim(requested_installation_id);

    return v_person_id;
end;
$function$;

revoke all on function public.set_manageable_user_active(text, text, boolean, text) from public;
revoke all on function public.reset_installation(text, text, text) from public;
grant execute on function public.set_manageable_user_active(text, text, boolean, text) to anon, authenticated, service_role;
grant execute on function public.reset_installation(text, text, text) to anon, authenticated, service_role;
