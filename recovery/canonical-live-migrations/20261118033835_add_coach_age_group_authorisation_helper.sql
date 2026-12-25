
create or replace function public.verify_coach_age_group_access(
    supplied_credential text,
    requested_age_group text
)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
    v_client_info text;
    v_installation_id text;
    v_person_id text;
begin
    if supplied_credential is null or requested_age_group is null
       or btrim(requested_age_group)='' then
        return false;
    end if;

    -- Keep the legacy shared Coach PIN available during migration.
    if supplied_credential !~ '^[0-9a-f]{64}$' then
        return public.verify_access_code(supplied_credential,'coach');
    end if;

    begin
        v_client_info := current_setting('request.headers',true)::jsonb ->> 'x-client-info';
        v_installation_id := substring(
            coalesce(v_client_info,'')
            from 'club-check-in-installation=([A-Za-z0-9-]+)'
        );
    exception when others then
        v_installation_id := null;
    end;

    v_person_id := public.get_authenticated_person_id(
        supplied_credential,'coach',v_installation_id
    );

    if v_person_id is null then
        return false;
    end if;

    return exists (
        select 1
        from public.user_age_group_assignments a
        join public.age_groups ag on ag.id=a.age_group_id and ag.active=true
        where a.person_id=v_person_id
          and (
              ag.age_group=btrim(requested_age_group)
              or ag.display_name=btrim(requested_age_group)
              or ag.id::text=btrim(requested_age_group)
          )
    );
end;
$function$;

revoke all on function public.verify_coach_age_group_access(text,text) from public;
