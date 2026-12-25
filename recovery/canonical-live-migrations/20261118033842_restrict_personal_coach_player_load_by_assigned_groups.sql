
create or replace function public.load_players(
    supplied_code text,
    supplied_role text
)
returns table(
    player_id text,
    name text,
    age_group text,
    gms boolean,
    coach_gms_suggestion boolean,
    active boolean,
    archived boolean,
    last_attendance_date date
)
language plpgsql
security definer
set search_path to ''
as $function$
declare
    v_client_info text;
    v_installation_id text;
    v_person_id text;
begin
    if supplied_role is null or supplied_role not in ('coach','senior') then
        return;
    end if;

    if public.verify_access_code(supplied_code,supplied_role) is distinct from true then
        return;
    end if;

    if supplied_code ~ '^[0-9a-f]{64}$' then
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
            supplied_code,supplied_role,v_installation_id
        );

        if v_person_id is null then
            return;
        end if;
    end if;

    return query
    select
        p.player_id,
        p.name,
        p.age_group,
        p.gms,
        p.coach_gms_suggestion,
        p.active,
        p.archived,
        p.last_attendance_date
    from public.players p
    where supplied_role='senior'
       or supplied_code !~ '^[0-9a-f]{64}$'
       or exists (
           select 1
           from public.user_age_group_assignments a
           join public.age_groups ag on ag.id=a.age_group_id and ag.active=true
           where a.person_id=v_person_id
             and ag.age_group=p.age_group
       )
    order by p.age_group,p.name;
end;
$function$;
