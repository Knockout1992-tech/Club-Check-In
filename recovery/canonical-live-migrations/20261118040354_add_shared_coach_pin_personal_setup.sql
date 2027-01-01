create or replace function public.setup_user_personal_pin(
    supplied_name text,
    supplied_coach_pin text,
    supplied_new_pin text,
    supplied_installation_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_person_id text;
    v_name text;
    v_key text;
    v_fingerprint text;
    v_match_count integer;
begin
    if supplied_name is null
       or btrim(supplied_name) = ''
       or supplied_coach_pin is null
       or supplied_installation_id is null
       or btrim(supplied_installation_id) = ''
       or supplied_new_pin !~ '^[0-9]{6,12}$' then
        return jsonb_build_object('success', false, 'message', 'Please check the details entered.');
    end if;

    if not exists (
        select 1
        from public.installations i
        where i.installation_id = btrim(supplied_installation_id)
          and i.active = true
    ) then
        return jsonb_build_object('success', false, 'message', 'This installation is not authorised.');
    end if;

    -- Reuse the existing Coach PIN verification and its installation-level lockout.
    if not public.verify_access_code_for_installation(
        supplied_coach_pin, 'coach', btrim(supplied_installation_id)
    ) then
        return jsonb_build_object('success', false, 'message', 'The Coach PIN is incorrect or this installation is locked.');
    end if;

    select count(*)
      into v_match_count
    from public.approved_users u
    where lower(btrim(u.name)) = lower(btrim(supplied_name))
      and u.active = true
      and u.protected_user = false;

    if v_match_count <> 1 then
        return jsonb_build_object('success', false, 'message', 'Name not recognised. Ask an Admin to check your approved account.');
    end if;

    select u.person_id, u.name
      into v_person_id, v_name
    from public.approved_users u
    where lower(btrim(u.name)) = lower(btrim(supplied_name))
      and u.active = true
      and u.protected_user = false
    for update;

    if not exists (
        select 1
        from public.user_role_assignments r
        where r.person_id = v_person_id
          and r.role_key in ('coach', 'admin')
    ) then
        return jsonb_build_object('success', false, 'message', 'This account has no login role assigned. Contact an Admin.');
    end if;

    if exists (
        select 1 from public.user_pin_credentials c
        where c.person_id = v_person_id
    ) then
        return jsonb_build_object('success', false, 'message', 'A personal PIN is already set for this account. Please log in instead.');
    end if;

    select decrypted_secret
      into v_key
    from vault.decrypted_secrets
    where name = 'club-check-in-pin-fingerprint-key';

    if v_key is null then
        raise exception 'PIN fingerprint key unavailable';
    end if;

    v_fingerprint := encode(
        extensions.hmac(
            convert_to(supplied_new_pin, 'UTF8'),
            convert_to(v_key, 'UTF8'),
            'sha256'
        ),
        'hex'
    );

    if exists (
        select 1 from public.user_pin_credentials c
        where c.pin_fingerprint = v_fingerprint
    ) then
        return jsonb_build_object('success', false, 'message', 'That PIN is already in use. Please choose another.');
    end if;

    insert into public.user_pin_credentials(person_id, pin_hash, pin_fingerprint)
    values (
        v_person_id,
        extensions.crypt(supplied_new_pin, extensions.gen_salt('bf', 12)),
        v_fingerprint
    );

    insert into public.installation_user_access(
        installation_id, person_id, active, linked_at, linked_by
    )
    values (
        btrim(supplied_installation_id), v_person_id, true, now(), 'personal_pin_setup'
    )
    on conflict (installation_id, person_id)
    do update set active = true;

    insert into public.system_admin_audit_log
        (source_system, severity, event_type, outcome, actor_type, actor_reference, details)
    values (
        'club_check_in', 'info', 'personal_pin_setup', 'success',
        'user', v_person_id,
        jsonb_build_object('installation_id', btrim(supplied_installation_id))
    );

    return jsonb_build_object(
        'success', true,
        'person_id', v_person_id,
        'name', v_name,
        'message', 'Personal PIN created. You can now log in.'
    );

exception
    when unique_violation then
        return jsonb_build_object('success', false, 'message', 'That PIN is already in use. Please choose another.');
end;
$function$;

revoke all on function public.setup_user_personal_pin(text, text, text, text) from public;
grant execute on function public.setup_user_personal_pin(text, text, text, text) to anon, authenticated;