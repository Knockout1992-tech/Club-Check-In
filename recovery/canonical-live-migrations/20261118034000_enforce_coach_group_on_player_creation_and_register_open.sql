
do $block$
declare
    r record;
    v_definition text;
    v_replacement text :=
      '((supplied_role NOT IN (''coach'',''senior'')) OR ' ||
      '(supplied_role=''coach'' AND public.verify_coach_age_group_access(supplied_code,requested_age_group) IS DISTINCT FROM true) OR ' ||
      '(supplied_role=''senior'' AND public.verify_access_code(supplied_code,''senior'') IS DISTINCT FROM true))';
begin
    for r in
        select p.oid,p.proname
        from pg_proc p
        join pg_namespace n on n.oid=p.pronamespace
        where n.nspname='public'
          and p.proname in ('create_player','get_today_register_status','manage_player')
    loop
        v_definition := pg_get_functiondef(r.oid);
        v_definition := regexp_replace(
            v_definition,
            'public\.verify_access_code\s*\(\s*supplied_code\s*,\s*supplied_role\s*\)\s+IS DISTINCT FROM true',
            v_replacement,
            'g'
        );

        if position('verify_coach_age_group_access' in v_definition)=0 then
            raise exception 'Could not add coach age-group authorisation to %',r.proname;
        end if;

        execute v_definition;
    end loop;
end;
$block$;

do $block$
declare
    v_definition text;
begin
    select pg_get_functiondef(p.oid) into v_definition
    from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public'
      and p.proname='open_attendance_register'
      and pg_get_function_identity_arguments(p.oid)='requested_date date, requested_age_group text, supplied_code text';

    if v_definition is null then
        raise exception 'Authenticated open_attendance_register overload not found';
    end if;

    v_definition := regexp_replace(
        v_definition,
        'public\.verify_access_code\s*\(\s*supplied_code\s*,\s*''coach''\s*\)\s+IS DISTINCT FROM true',
        'public.verify_coach_age_group_access(supplied_code,requested_age_group) IS DISTINCT FROM true',
        'g'
    );

    if position('verify_coach_age_group_access' in v_definition)=0 then
        raise exception 'Could not add coach age-group authorisation to open_attendance_register';
    end if;

    execute v_definition;
end;
$block$;
