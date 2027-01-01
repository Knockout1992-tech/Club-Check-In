
create or replace function public.verify_coach_age_groups_access(
    supplied_credential text,
    requested_age_groups text[]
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
    v_requested_count integer;
    v_authorised_count integer;
begin
    if supplied_credential is null or requested_age_groups is null
       or cardinality(requested_age_groups)=0 then
        return false;
    end if;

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

    select count(distinct btrim(x))
      into v_requested_count
    from unnest(requested_age_groups) x
    where x is not null and btrim(x)<>'';

    select count(distinct ag.id)
      into v_authorised_count
    from unnest(requested_age_groups) x
    join public.age_groups ag
      on ag.active=true
     and (ag.age_group=btrim(x) or ag.display_name=btrim(x) or ag.id::text=btrim(x))
    join public.user_age_group_assignments a
      on a.age_group_id=ag.id and a.person_id=v_person_id;

    return v_requested_count>0 and v_authorised_count=v_requested_count;
end;
$function$;

revoke all on function public.verify_coach_age_groups_access(text,text[]) from public;

do $block$
declare
    r record;
    v_definition text;
begin
    for r in
        select p.oid,p.proname
        from pg_proc p
        join pg_namespace n on n.oid=p.pronamespace
        where n.nspname='public'
          and p.proname in ('get_session_history','get_today_attendance_dashboard')
    loop
        v_definition := pg_get_functiondef(r.oid);
        v_definition := regexp_replace(
            v_definition,
            'public\.verify_access_code\s*\(\s*supplied_code\s*,\s*''coach''\s*\)\s+IS DISTINCT FROM true',
            'public.verify_coach_age_groups_access(supplied_code,requested_age_groups) IS DISTINCT FROM true',
            'g'
        );
        if position('verify_coach_age_groups_access' in v_definition)=0 then
            raise exception 'Could not update coach report group authorisation for %',r.proname;
        end if;
        execute v_definition;
    end loop;
end;
$block$;
