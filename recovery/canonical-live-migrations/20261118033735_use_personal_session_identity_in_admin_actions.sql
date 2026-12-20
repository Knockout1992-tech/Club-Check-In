
do $block$
declare
    r record;
    v_definition text;
    v_old text := 'v_actor_person_id := public.verify_installation_access(supplied_installation_id);';
    v_new text := 'v_actor_person_id := public.get_authenticated_person_id(current_senior_code, ''senior'', supplied_installation_id);';
begin
    for r in
        select p.oid,p.proname
        from pg_proc p
        join pg_namespace n on n.oid=p.pronamespace
        where n.nspname='public'
          and p.proname in (
              'get_season_rollover_preview_secure',
              'reset_installation',
              'rollover_season_with_coaches_secure',
              'save_user_access_assignments',
              'set_manageable_user_active'
          )
    loop
        v_definition := pg_get_functiondef(r.oid);
        if position(v_old in v_definition)=0 then
            raise exception 'Expected actor identity check not found in %',r.proname;
        end if;
        execute replace(v_definition,v_old,v_new);
    end loop;
end;
$block$;
