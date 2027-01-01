
create or replace function public.get_installation_login_users(
    supplied_installation_id text
)
returns table(person_id text, name text, has_personal_pin boolean)
language sql
security definer
set search_path to ''
as $function$
    select u.person_id,
           u.name,
           exists(
               select 1 from public.user_pin_credentials c
               where c.person_id=u.person_id
           ) as has_personal_pin
    from public.installations i
    join public.installation_user_access a
      on a.installation_id=i.installation_id and a.active=true
    join public.approved_users u
      on u.person_id=a.person_id and u.active=true
    where i.installation_id=btrim(supplied_installation_id)
      and i.active=true
      and u.protected_user=false
    order by lower(u.name),u.person_id;
$function$;

create or replace function public.revoke_user_auth_session(
    supplied_session_token text,
    supplied_installation_id text
)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
    v_hash text;
begin
    if supplied_session_token is null
       or supplied_installation_id is null
       or supplied_session_token !~ '^[0-9a-f]{64}$' then
        return false;
    end if;

    v_hash := encode(
        extensions.digest(convert_to(supplied_session_token,'UTF8'),'sha256'),
        'hex'
    );

    update public.user_auth_sessions
    set revoked_at=now()
    where token_hash=v_hash
      and installation_id=btrim(supplied_installation_id)
      and revoked_at is null;

    return found;
end;
$function$;

revoke all on function public.get_installation_login_users(text) from public;
revoke all on function public.revoke_user_auth_session(text,text) from public;
grant execute on function public.get_installation_login_users(text) to anon,authenticated;
grant execute on function public.revoke_user_auth_session(text,text) to anon,authenticated;
