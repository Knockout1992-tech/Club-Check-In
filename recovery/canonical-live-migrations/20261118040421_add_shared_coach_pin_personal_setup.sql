
create or replace function public.get_personal_pin_login_users()
returns table(person_id text, display_name text, pin_setup_required boolean)
language sql
security definer
set search_path = ''
as $$
    select u.person_id, u.name,
           not exists (
               select 1 from public.user_pin_credentials c
               where c.person_id = u.person_id
           ) as pin_setup_required
    from public.approved_users u
    where u.active = true
      and u.protected_user = false
    order by lower(u.name), u.name;
$$;

create or replace function public.complete_personal_pin_setup(
    supplied_name text,
    supplied_shared_pin text,
    supplied_new_pin text,
    supplied_installation_id text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_person_id text;
    v_name text;
    v_key text;
    v_fingerprint text;
begin
    if supplied_name is null or btrim(supplied_name) = ''
       or supplied_shared_pin is null
       or supplied_new_pin !~ '^[0-9]{6,12}$'
       or supplied_installation_id is null
       or btrim(supplied_installation_id) = '' then
        return false;
    end if;

    -- The existing Coach PIN verifier retains its current installation
    -- validation, audit trail and five-failure lockout.
    if not public.verify_access_code_for_installation(
        supplied_shared_pin, 'coach', btrim(supplied_installation_id)
    ) then
        return false;
    end if;

    select u.person_id, u.name
      into v_person_id, v_name
    from public.approved_users u
    where lower(btrim(u.name)) = lower(btrim(supplied_name))
      and u.active = true
      and u.protected_user = false
    limit 1;

    if v_person_id is null then
        return false;
    end if;

    if exists (
        select 1 from public.user_pin_credentials c
        where c.person_id = v_person_id
    ) then
        return false;
    end if;

    select decrypted_secret into v_key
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
        return false;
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
    do update set active = true, linked_at = now(), linked_by = 'personal_pin_setup';

    insert into public.system_admin_audit_log
        (source_system, severity, event_type, outcome, actor_type, actor_reference, details)
    values
        ('club_check_in', 'info', 'personal_pin_setup', 'success',
         'user', v_person_id,
         jsonb_build_object('installation_id', btrim(supplied_installation_id)));

    return true;
end;
$$;

revoke all on function public.get_personal_pin_login_users() from public;
grant execute on function public.get_personal_pin_login_users() to anon, authenticated;

revoke all on function public.complete_personal_pin_setup(text,text,text,text) from public;
grant execute on function public.complete_personal_pin_setup(text,text,text,text) to anon, authenticated;
