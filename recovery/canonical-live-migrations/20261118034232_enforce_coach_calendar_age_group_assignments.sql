
create or replace function public.verify_coach_age_group_ids_access(
    supplied_credential text,
    requested_age_group_ids bigint[]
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
    if supplied_credential is null or requested_age_group_ids is null
       or cardinality(requested_age_group_ids)=0 then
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

    select count(distinct x) into v_requested_count
    from unnest(requested_age_group_ids) x;

    select count(distinct a.age_group_id) into v_authorised_count
    from unnest(requested_age_group_ids) x
    join public.age_groups ag on ag.id=x and ag.active=true
    join public.user_age_group_assignments a
      on a.age_group_id=ag.id and a.person_id=v_person_id;

    return v_requested_count>0 and v_authorised_count=v_requested_count;
end;
$function$;

revoke all on function public.verify_coach_age_group_ids_access(text,bigint[]) from public;

do $block$
declare
    v_definition text;
begin
    v_definition := pg_get_functiondef(
        'public.get_coach_season_planner(text,text[])'::regprocedure
    );
    v_definition := replace(
        v_definition,
        'public.verify_access_code(supplied_code,''coach'') is distinct from true',
        'public.verify_coach_age_groups_access(supplied_code,requested_age_groups) is distinct from true'
    );
    if position('verify_coach_age_groups_access' in v_definition)=0 then
        raise exception 'Could not update Coach season planner read access';
    end if;
    execute v_definition;
end;
$block$;

do $block$
declare
    v_definition text;
begin
    v_definition := pg_get_functiondef(
        'public.update_coach_season_planner_event_group(text,bigint[],bigint[],date,text,text,time without time zone,time without time zone,text,text,text,text,boolean)'::regprocedure
    );
    v_definition := replace(
        v_definition,
        'public.verify_access_code(supplied_code,''coach'') is distinct from true',
        'public.verify_coach_age_group_ids_access(supplied_code,requested_age_group_ids) is distinct from true'
    );
    if position('verify_coach_age_group_ids_access' in v_definition)=0 then
        raise exception 'Could not update Coach season planner write access';
    end if;
    execute v_definition;
end;
$block$;
