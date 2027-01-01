
create or replace function public.complete_user_pin_migration(
    target_person_id text,
    supplied_migration_token text,
    supplied_new_pin text,
    supplied_installation_id text
)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
    v_token_hash text;
    v_token_expiry timestamptz;
    v_token_used timestamptz;
    v_key text;
    v_fingerprint text;
begin
    if supplied_new_pin !~ '^[0-9]{6,12}$' then
        return false;
    end if;

    select token_hash, expires_at, consumed_at
      into v_token_hash, v_token_expiry, v_token_used
    from public.user_pin_migration_tokens
    where person_id=target_person_id
    for update;

    if not found or v_token_used is not null or v_token_expiry <= now()
       or extensions.crypt(supplied_migration_token,v_token_hash) <> v_token_hash then
        return false;
    end if;

    if not exists (
        select 1 from public.installations i
        join public.installation_user_access a on a.installation_id=i.installation_id
        join public.approved_users u on u.person_id=a.person_id
        where i.installation_id=btrim(supplied_installation_id)
          and i.active and a.active and u.active
          and a.person_id=target_person_id and not u.protected_user
    ) then
        return false;
    end if;

    select decrypted_secret into v_key
    from vault.decrypted_secrets
    where name='club-check-in-pin-fingerprint-key';

    if v_key is null then
        raise exception 'PIN fingerprint key unavailable';
    end if;

    v_fingerprint := encode(extensions.hmac(
        convert_to(supplied_new_pin,'UTF8'),
        convert_to(v_key,'UTF8'),
        'sha256'
    ),'hex');

    if exists(select 1 from public.user_pin_credentials where pin_fingerprint=v_fingerprint) then
        return false;
    end if;

    insert into public.user_pin_credentials(person_id,pin_hash,pin_fingerprint)
    values(target_person_id,
           extensions.crypt(supplied_new_pin,extensions.gen_salt('bf',12)),
           v_fingerprint);

    update public.user_pin_migration_tokens
    set consumed_at=now()
    where person_id=target_person_id;

    insert into public.system_admin_audit_log
      (source_system,severity,event_type,outcome,actor_type,actor_reference,details)
    values('club_check_in','info','personal_pin_migration','success',
           'user',target_person_id,
           jsonb_build_object('installation_id',btrim(supplied_installation_id)));

    return true;
end;
$function$;

revoke all on function public.complete_user_pin_migration(text,text,text,text) from public;
grant execute on function public.complete_user_pin_migration(text,text,text,text) to anon, authenticated;
