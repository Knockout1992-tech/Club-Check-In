
do $block$
declare
    v_definition text;
begin
    v_definition := pg_get_functiondef(
        'public.manage_player(text,text,text,text,text,text,boolean)'::regprocedure
    );

    v_definition := regexp_replace(
        v_definition,
        '\(\(supplied_role NOT IN \(''coach'',''senior''\)\) OR \(supplied_role=''coach'' AND public\.verify_coach_age_group_access\(supplied_code,requested_age_group\) IS DISTINCT FROM true\) OR \(supplied_role=''senior'' AND public\.verify_access_code\(supplied_code,''senior''\) IS DISTINCT FROM true\)\)',
        'public.verify_access_code(supplied_code,supplied_role) IS DISTINCT FROM true',
        'g'
    );

    v_definition := regexp_replace(
        v_definition,
        'IF NOT FOUND THEN\s*RETURN;\s*END IF;',
        'IF NOT FOUND THEN RETURN; END IF; ' ||
        'IF supplied_role=''coach'' AND (' ||
        'public.verify_coach_age_group_access(supplied_code,current_player.age_group) IS DISTINCT FROM true ' ||
        'OR (requested_age_group IS NOT NULL AND btrim(requested_age_group)<>'''' ' ||
        'AND public.verify_coach_age_group_access(supplied_code,requested_age_group) IS DISTINCT FROM true)' ||
        ') THEN RETURN; END IF;',
        'i'
    );

    if position('current_player.age_group' in v_definition)=0 then
        raise exception 'Could not add current player group check';
    end if;

    execute v_definition;
end;
$block$;
