
create or replace function public.verify_coach_register_access(
    supplied_credential text,
    requested_register_id bigint
)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
    v_age_group text;
begin
    if supplied_credential is null or requested_register_id is null then
        return false;
    end if;

    if supplied_credential !~ '^[0-9a-f]{64}$' then
        return public.verify_access_code(supplied_credential,'coach');
    end if;

    select age_group into v_age_group
    from public.attendance_registers
    where id=requested_register_id;

    if v_age_group is null then
        return false;
    end if;

    return public.verify_coach_age_group_access(supplied_credential,v_age_group);
end;
$function$;

revoke all on function public.verify_coach_register_access(text,bigint) from public;

do $block$
declare
    r record;
    v_definition text;
    v_replacement text :=
      '((supplied_role NOT IN (''coach'',''senior'')) OR ' ||
      '(supplied_role=''coach'' AND public.verify_coach_register_access(supplied_code,requested_register_id) IS DISTINCT FROM true) OR ' ||
      '(supplied_role=''senior'' AND public.verify_access_code(supplied_code,''senior'') IS DISTINCT FROM true))';
begin
    for r in
        select p.oid,p.proname
        from pg_proc p
        join pg_namespace n on n.oid=p.pronamespace
        where n.nspname='public'
          and (
             (p.proname='get_attendance_register'
              and pg_get_function_identity_arguments(p.oid)='requested_register_id bigint, supplied_code text, supplied_role text')
             or
             (p.proname='add_player_to_attendance_register'
              and pg_get_function_identity_arguments(p.oid)='requested_register_id bigint, requested_player_id text, supplied_code text, supplied_role text')
        )
    loop
        v_definition := pg_get_functiondef(r.oid);
        v_definition := regexp_replace(
            v_definition,
            'public\.verify_access_code\s*\(\s*supplied_code\s*,\s*supplied_role\s*\)\s+IS DISTINCT FROM true',
            v_replacement,
            'g'
        );
        if position('verify_coach_register_access' in v_definition)=0 then
            raise exception 'Could not update register authorisation for %',r.proname;
        end if;
        execute v_definition;
    end loop;
end;
$block$;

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
          and (
             (p.proname='add_player_to_attendance_register'
              and pg_get_function_identity_arguments(p.oid)='requested_register_id bigint, requested_player_id text, supplied_code text')
             or
             (p.proname='update_attendance'
              and pg_get_function_identity_arguments(p.oid)='requested_register_id bigint, requested_player_id text, requested_present boolean, supplied_code text')
        )
    loop
        v_definition := pg_get_functiondef(r.oid);
        v_definition := regexp_replace(
            v_definition,
            'public\.verify_access_code\s*\(\s*supplied_code\s*,\s*''coach''\s*\)\s+IS DISTINCT FROM true',
            'public.verify_coach_register_access(supplied_code,requested_register_id) IS DISTINCT FROM true',
            'g'
        );
        if position('verify_coach_register_access' in v_definition)=0 then
            raise exception 'Could not update Coach register authorisation for %',r.proname;
        end if;
        execute v_definition;
    end loop;
end;
$block$;
