
create or replace function public.authenticate_user_pin(
    supplied_person_id text,
    supplied_pin text,
    supplied_installation_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_person_id text;
    v_name text;
    v_pin_hash text;
    v_attempts public.user_pin_login_attempts%rowtype;
    v_roles text[];
    v_age_group_ids bigint[];
    v_valid boolean := false;
    v_session_token text;
    v_session_expires timestamptz;
begin
    if supplied_person_id is null or btrim(supplied_person_id) = ''
       or supplied_pin is null
       or supplied_installation_id is null
       or btrim(supplied_installation_id) = '' then
        return jsonb_build_object('success',false,'message','Invalid name or PIN.');
    end if;

    -- A device must already have passed the original initial activation gate.
    if not exists (
        select 1
        from public.installations i
        join public.approved_users owner_user
          on owner_user.person_id = i.person_id and owner_user.active = true
        where i.installation_id = btrim(supplied_installation_id)
          and i.active = true
    ) then
        return jsonb_build_object('success',false,'message','Installation access not authorised.');
    end if;

    insert into public.user_pin_login_attempts(installation_id)
    values(btrim(supplied_installation_id))
    on conflict(installation_id) do nothing;

    select * into v_attempts
    from public.user_pin_login_attempts
    where installation_id = btrim(supplied_installation_id)
    for update;

    if v_attempts.locked_until is not null and v_attempts.locked_until > now() then
        return jsonb_build_object('success',false,'message','Login temporarily locked. Please try again later.');
    end if;

    if v_attempts.locked_until is not null and v_attempts.locked_until <= now() then
        update public.user_pin_login_attempts
        set failed_attempts = 0, locked_until = null, updated_at = now()
        where installation_id = btrim(supplied_installation_id);
    end if;

    select u.person_id, u.name, c.pin_hash
      into v_person_id, v_name, v_pin_hash
    from public.approved_users u
    join public.user_pin_credentials c on c.person_id = u.person_id
    where u.active = true
      and u.protected_user = false
      and u.person_id = btrim(supplied_person_id)
    limit 1;

    if v_pin_hash is not null then
        v_valid := extensions.crypt(supplied_pin, v_pin_hash) = v_pin_hash;
    else
        perform extensions.crypt(supplied_pin, extensions.gen_salt('bf', 12));
    end if;

    if v_person_id is null or not v_valid then
        update public.user_pin_login_attempts
        set failed_attempts = failed_attempts + 1,
            locked_until = case when failed_attempts + 1 >= 5
                                then now() + interval '10 minutes'
                                else null end,
            updated_at = now()
        where installation_id = btrim(supplied_installation_id);

        insert into public.system_admin_audit_log
            (source_system,severity,event_type,outcome,actor_type,actor_reference,details)
        values
            ('club_check_in','warning','personal_pin_login','failed',
             'installation',btrim(supplied_installation_id),
             jsonb_build_object('reason','invalid_credentials'));

        return jsonb_build_object('success',false,'message','Invalid name or PIN.');
    end if;

    -- A successful personal PIN proves this approved user may use this
    -- already-activated device; add their own access link.
    insert into public.installation_user_access
        (installation_id, person_id, active, linked_at, linked_by)
    values
        (btrim(supplied_installation_id), v_person_id, true, now(), 'personal_pin_login')
    on conflict (installation_id, person_id)
    do update set active = true, linked_at = now(), linked_by = 'personal_pin_login';

    select coalesce(array_agg(role_key order by role_key),array[]::text[])
      into v_roles
    from public.user_role_assignments
    where person_id = v_person_id;

    select coalesce(array_agg(age_group_id order by age_group_id),array[]::bigint[])
      into v_age_group_ids
    from public.user_age_group_assignments
    where person_id = v_person_id;

    if coalesce(array_length(v_roles,1),0) = 0 then
        return jsonb_build_object('success',false,'message','This account has no assigned access role.');
    end if;

    v_session_token := encode(extensions.gen_random_bytes(32),'hex');
    v_session_expires := now() + interval '12 hours';

    insert into public.user_auth_sessions(person_id,installation_id,token_hash,expires_at)
    values (
        v_person_id,btrim(supplied_installation_id),
        encode(extensions.digest(convert_to(v_session_token,'UTF8'),'sha256'),'hex'),
        v_session_expires
    );

    update public.user_pin_login_attempts
    set failed_attempts = 0, locked_until = null, updated_at = now()
    where installation_id = btrim(supplied_installation_id);

    update public.installations
    set last_seen_at = now()
    where installation_id = btrim(supplied_installation_id);

    insert into public.system_admin_audit_log
        (source_system,severity,event_type,outcome,actor_type,actor_reference,details)
    values
        ('club_check_in','info','personal_pin_login','success',
         'user',v_person_id,
         jsonb_build_object('installation_id',btrim(supplied_installation_id),
                            'session_expires_at',v_session_expires));

    return jsonb_build_object(
        'success',true,
        'person_id',v_person_id,
        'name',v_name,
        'roles',to_jsonb(v_roles),
        'age_group_ids',to_jsonb(v_age_group_ids),
        'session_token',v_session_token,
        'session_expires_at',v_session_expires
    );
end;
$$;
