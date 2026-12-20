
create or replace function public.revoke_personal_user_session(
    supplied_session_token text,
    supplied_installation_id text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_hash text;
begin
    if supplied_session_token is null
       or supplied_session_token !~ '^[0-9a-f]{64}$'
       or supplied_installation_id is null then
        return false;
    end if;

    v_hash := encode(
        extensions.digest(convert_to(supplied_session_token,'UTF8'),'sha256'),
        'hex'
    );

    update public.user_auth_sessions
       set revoked_at = now()
     where token_hash = v_hash
       and installation_id = btrim(supplied_installation_id)
       and revoked_at is null;

    return found;
end;
$$;

revoke all on function public.issue_user_pin_migration_token(text,text,text) from public;
revoke all on function public.complete_user_pin_migration(text,text,text,text) from public;
revoke all on function public.revoke_personal_user_session(text,text) from public;
grant execute on function public.revoke_personal_user_session(text,text) to anon, authenticated;
