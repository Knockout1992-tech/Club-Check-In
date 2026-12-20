
create or replace function public.get_authenticated_person_id(
    supplied_credential text,
    required_access_role text,
    supplied_installation_id text
)
returns text
language plpgsql
security definer
set search_path to ''
as $function$
declare
    v_person_id text;
    v_required_role text;
    v_token_hash text;
begin
    if supplied_credential is null
       or required_access_role not in ('coach','senior')
       or supplied_installation_id is null
       or btrim(supplied_installation_id)='' then
        return null;
    end if;

    if supplied_credential ~ '^[0-9a-f]{64}$' then
        v_token_hash := encode(
            extensions.digest(convert_to(supplied_credential,'UTF8'),'sha256'),
            'hex'
        );
        v_required_role := case when required_access_role='senior' then 'admin' else 'coach' end;

        select s.person_id into v_person_id
        from public.user_auth_sessions s
        join public.approved_users u on u.person_id=s.person_id
        join public.installation_user_access a
          on a.person_id=s.person_id
         and a.installation_id=s.installation_id
         and a.active=true
        join public.user_role_assignments r
          on r.person_id=s.person_id and r.role_key=v_required_role
        where s.token_hash=v_token_hash
          and s.installation_id=btrim(supplied_installation_id)
          and s.expires_at>now()
          and s.revoked_at is null
          and u.active=true
        limit 1;

        return v_person_id;
    end if;

    if public.verify_access_code_for_installation(
        supplied_credential, required_access_role, supplied_installation_id
    ) is distinct from true then
        return null;
    end if;

    select i.person_id into v_person_id
    from public.installations i
    join public.approved_users u on u.person_id=i.person_id and u.active=true
    join public.installation_user_access a
      on a.installation_id=i.installation_id
     and a.person_id=i.person_id
     and a.active=true
    where i.installation_id=btrim(supplied_installation_id)
      and i.active=true
    limit 1;

    return v_person_id;
end;
$function$;

revoke all on function public.get_authenticated_person_id(text,text,text) from public;
