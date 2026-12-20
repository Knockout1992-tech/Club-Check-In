
create or replace function public.verify_installation_access(requested_installation_id text)
returns text
language plpgsql
security definer
set search_path to ''
as $function$
declare
    v_person_id text;
    v_installation_active boolean := false;
    v_has_active_user boolean := false;
begin
    if requested_installation_id is null or btrim(requested_installation_id) = '' then
        return null;
    end if;

    select i.person_id, i.active,
           exists (
               select 1
               from public.installation_user_access a
               join public.approved_users u on u.person_id = a.person_id
               where a.installation_id = i.installation_id
                 and a.active = true
                 and u.active = true
           )
    into v_person_id, v_installation_active, v_has_active_user
    from public.installations i
    where i.installation_id = btrim(requested_installation_id)
    limit 1;

    if not found then
        return null;
    end if;

    if not coalesce(v_installation_active, false)
       or not coalesce(v_has_active_user, false) then
        insert into public.system_admin_audit_log
            (source_system,severity,event_type,outcome,actor_type,actor_reference,details)
        values
            ('club_check_in','warning','installation_access_verification','denied',
             'installation',btrim(requested_installation_id),
             jsonb_build_object(
                'reason', case
                    when not coalesce(v_installation_active,false) then 'installation_inactive'
                    else 'no_active_user_installation_access'
                end
             ));
        return null;
    end if;

    update public.installations
    set last_seen_at = now()
    where installation_id = btrim(requested_installation_id);

    return v_person_id;
end;
$function$;

create or replace function public.initialise_installation(
    supplied_code text,
    supplied_name text,
    supplied_installation_id text
)
returns text
language plpgsql
security definer
set search_path to ''
as $function$
declare
    stored_hash text;
    matched_person_id text;
    existing_installation boolean;
    v_attempts public.installation_access_attempts%rowtype;
begin
    if supplied_code is null or btrim(supplied_code) = ''
       or supplied_name is null or btrim(supplied_name) = ''
       or supplied_installation_id is null or btrim(supplied_installation_id) = '' then
        return null;
    end if;

    insert into public.installation_access_attempts (installation_id)
    values (supplied_installation_id)
    on conflict (installation_id) do nothing;

    select * into v_attempts
    from public.installation_access_attempts
    where installation_id = supplied_installation_id
    for update;

    if v_attempts.initial_locked_until is not null then
        if v_attempts.initial_locked_until > now() then
            insert into public.system_admin_audit_log
                (source_system,severity,event_type,outcome,actor_type,actor_reference,details)
            values
                ('club_check_in','warning','installation_initialisation','blocked',
                 'installation',supplied_installation_id,
                 jsonb_build_object('reason','initialisation_locked'));
            return 'LOCKED';
        end if;

        update public.installation_access_attempts
        set initial_failed_attempts=0,initial_locked_until=null,updated_at=now()
        where installation_id=supplied_installation_id;
    end if;

    select initial_download_code_hash into stored_hash
    from public.club_settings where id=1;

    if stored_hash is null then
        insert into public.system_admin_audit_log
            (source_system,severity,event_type,outcome,actor_type,actor_reference,details)
        values
            ('club_check_in','error','installation_initialisation','blocked',
             'installation',supplied_installation_id,
             jsonb_build_object('reason','download_code_not_configured'));
        return null;
    end if;

    if extensions.crypt(supplied_code,stored_hash) <> stored_hash then
        update public.installation_access_attempts
        set initial_failed_attempts=initial_failed_attempts+1,
            initial_locked_until=case
                when initial_failed_attempts+1>=5 then now()+interval '10 minutes'
                else null
            end,
            updated_at=now()
        where installation_id=supplied_installation_id
        returning initial_locked_until into v_attempts.initial_locked_until;

        insert into public.system_admin_audit_log
            (source_system,severity,event_type,outcome,actor_type,actor_reference,details)
        values
            ('club_check_in',
             case when v_attempts.initial_locked_until is not null then 'critical' else 'warning' end,
             'installation_initialisation',
             case when v_attempts.initial_locked_until is not null then 'locked_out' else 'failed' end,
             'installation',supplied_installation_id,
             jsonb_build_object('reason',case when v_attempts.initial_locked_until is not null then 'five_failed_download_codes' else 'incorrect_download_code' end));

        if v_attempts.initial_locked_until is not null then
            return 'LOCKED';
        end if;
        return null;
    end if;

    update public.installation_access_attempts
    set initial_failed_attempts=0,initial_locked_until=null,updated_at=now()
    where installation_id=supplied_installation_id;

    select person_id into matched_person_id
    from public.approved_users
    where active=true and lower(btrim(name))=lower(btrim(supplied_name))
    limit 1;

    if matched_person_id is null then
        insert into public.system_admin_audit_log
            (source_system,severity,event_type,outcome,actor_type,actor_reference,details)
        values
            ('club_check_in','warning','installation_initialisation','denied',
             'installation',supplied_installation_id,
             jsonb_build_object('reason','approved_user_not_found'));
        return null;
    end if;

    select exists(
        select 1 from public.installations
        where person_id=matched_person_id and active=true
    ) into existing_installation;

    if existing_installation then
        insert into public.system_admin_audit_log
            (source_system,severity,event_type,outcome,actor_type,actor_reference,details)
        values
            ('club_check_in','warning','installation_initialisation','denied',
             'installation',supplied_installation_id,
             jsonb_build_object('reason','user_already_has_active_installation'));
        return 'ALREADY_INSTALLED';
    end if;

    insert into public.installations(installation_id,person_id,active,last_seen_at)
    values(supplied_installation_id,matched_person_id,true,now());

    insert into public.installation_user_access
        (installation_id,person_id,active,linked_by)
    values
        (supplied_installation_id,matched_person_id,true,'initial-installation')
    on conflict (installation_id,person_id) do update
    set active=true;

    insert into public.system_admin_audit_log
        (source_system,severity,event_type,outcome,actor_type,actor_reference)
    values
        ('club_check_in','info','installation_initialised','success',
         'installation',supplied_installation_id);

    return matched_person_id;
end;
$function$;
