
create or replace function public.verify_access_code_for_installation(
    supplied_code text,
    code_type text,
    supplied_installation_id text
)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
    stored_hash text;
    v_attempts public.installation_access_attempts%rowtype;
    v_locked boolean := false;
    v_session_person_id text;
    v_required_role text;
    v_token_hash text;
begin
    if supplied_code is null
       or code_type is null
       or code_type not in ('coach','senior')
       or supplied_installation_id is null
       or btrim(supplied_installation_id)='' then
        return false;
    end if;

    if not exists (
        select 1
        from public.installations
        where installation_id=btrim(supplied_installation_id)
          and active=true
    ) then
        return false;
    end if;

    -- Personal session tokens are 64-character random hexadecimal values.
    -- They are never treated as legacy shared PIN attempts when invalid.
    if supplied_code ~ '^[0-9a-f]{64}$' then
        v_token_hash := encode(
            extensions.digest(convert_to(supplied_code,'UTF8'),'sha256'),
            'hex'
        );
        v_required_role := case when code_type='senior' then 'admin' else 'coach' end;

        select s.person_id
          into v_session_person_id
        from public.user_auth_sessions s
        join public.approved_users u on u.person_id=s.person_id
        join public.installation_user_access a
          on a.person_id=s.person_id
         and a.installation_id=s.installation_id
         and a.active=true
        join public.user_role_assignments r
          on r.person_id=s.person_id
         and r.role_key=v_required_role
        where s.token_hash=v_token_hash
          and s.installation_id=btrim(supplied_installation_id)
          and s.expires_at>now()
          and s.revoked_at is null
          and u.active=true
        limit 1;

        if v_session_person_id is null then
            return false;
        end if;

        update public.user_auth_sessions
        set last_seen_at=now()
        where token_hash=v_token_hash;

        update public.installations
        set last_seen_at=now()
        where installation_id=btrim(supplied_installation_id);

        return true;
    end if;

    insert into public.installation_access_attempts (installation_id)
    values (btrim(supplied_installation_id))
    on conflict (installation_id) do nothing;

    select *
      into v_attempts
    from public.installation_access_attempts
    where installation_id=btrim(supplied_installation_id)
    for update;

    if v_attempts.pin_locked_at is not null then
        insert into public.system_admin_audit_log
            (source_system,severity,event_type,outcome,actor_type,actor_reference,details)
        values
            ('club_check_in','warning','coach_admin_pin_verification',
             'blocked','installation',btrim(supplied_installation_id),
             jsonb_build_object('role',code_type,'reason','installation_pin_locked'));
        return false;
    end if;

    if code_type='coach' then
        select coach_access_code_hash into stored_hash
        from public.club_settings where id=1;
    else
        select senior_access_code_hash into stored_hash
        from public.club_settings where id=1;
    end if;

    if stored_hash is null then
        insert into public.system_admin_audit_log
            (source_system,severity,event_type,outcome,actor_type,actor_reference,details)
        values
            ('club_check_in','error','coach_admin_pin_verification',
             'blocked','installation',btrim(supplied_installation_id),
             jsonb_build_object('role',code_type,'reason','access_code_not_configured'));
        return false;
    end if;

    if extensions.crypt(supplied_code,stored_hash)=stored_hash then
        update public.installation_access_attempts
        set pin_failed_attempts=0,updated_at=now()
        where installation_id=btrim(supplied_installation_id);

        insert into public.system_admin_audit_log
            (source_system,severity,event_type,outcome,actor_type,actor_reference,details)
        values
            ('club_check_in','info','coach_admin_pin_verification',
             'success','installation',btrim(supplied_installation_id),
             jsonb_build_object('role',code_type));
        return true;
    end if;

    update public.installation_access_attempts
    set pin_failed_attempts=pin_failed_attempts+1,
        pin_locked_at=case when pin_failed_attempts+1>=5 then now() else null end,
        updated_at=now()
    where installation_id=btrim(supplied_installation_id)
    returning pin_locked_at is not null into v_locked;

    insert into public.system_admin_audit_log
        (source_system,severity,event_type,outcome,actor_type,actor_reference,details)
    values
        ('club_check_in',
         case when v_locked then 'critical' else 'warning' end,
         'coach_admin_pin_verification',
         case when v_locked then 'locked_out' else 'failed' end,
         'installation',btrim(supplied_installation_id),
         jsonb_build_object(
            'role',code_type,
            'reason',case when v_locked then 'five_failed_attempts' else 'incorrect_pin' end
         ));

    return false;
end;
$function$;
