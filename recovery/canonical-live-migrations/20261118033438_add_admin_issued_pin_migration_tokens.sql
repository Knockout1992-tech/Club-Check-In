
create or replace function public.issue_user_pin_migration_token(
    current_senior_code text,
    supplied_installation_id text,
    target_person_id text
)
returns text
language plpgsql
security definer
set search_path to ''
as $function$
declare
    v_actor_person_id text;
    v_token text;
begin
    if current_senior_code is null
       or supplied_installation_id is null
       or target_person_id is null then
        return null;
    end if;

    if not public.verify_access_code_for_installation(
        current_senior_code, 'senior', supplied_installation_id
    ) then
        return null;
    end if;

    v_actor_person_id := public.verify_installation_access(supplied_installation_id);

    if v_actor_person_id is null
       or not exists (
           select 1
           from public.approved_users u
           join public.user_role_assignments r on r.person_id=u.person_id
           where u.person_id=v_actor_person_id
             and u.active=true
             and r.role_key='admin'
       ) then
        return null;
    end if;

    if not exists (
        select 1 from public.approved_users
        where person_id=target_person_id and active=true and protected_user=false
    ) or exists (
        select 1 from public.user_pin_credentials where person_id=target_person_id
    ) then
        return null;
    end if;

    v_token := encode(extensions.gen_random_bytes(32), 'hex');

    insert into public.user_pin_migration_tokens
        (person_id, token_hash, issued_by, expires_at, consumed_at)
    values
        (target_person_id,
         extensions.crypt(v_token, extensions.gen_salt('bf', 12)),
         v_actor_person_id, now()+interval '24 hours', null)
    on conflict (person_id) do update
       set token_hash=excluded.token_hash,
           issued_by=excluded.issued_by,
           created_at=now(),
           expires_at=excluded.expires_at,
           consumed_at=null;

    insert into public.system_admin_audit_log
        (source_system,severity,event_type,outcome,actor_type,actor_reference,details)
    values
        ('club_check_in','info','personal_pin_migration_token','issued',
         'user',target_person_id,
         jsonb_build_object('issued_by',v_actor_person_id,'expires_at',now()+interval '24 hours'));

    return v_token;
end;
$function$;

revoke all on function public.issue_user_pin_migration_token(text,text,text) from public;
grant execute on function public.issue_user_pin_migration_token(text,text,text) to anon, authenticated;
