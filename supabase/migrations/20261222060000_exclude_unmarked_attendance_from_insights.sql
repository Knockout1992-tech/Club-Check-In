-- Treat an attendance record as recorded only after a coach changes its default value.
-- open_attendance_register pre-creates false rows for every active player; those rows
-- must not be mistaken for players explicitly marked absent.

begin;

-- Recalculate existing snapshots so previously opened-but-untouched registers
-- do not remain in the club attendance percentages.
update public.attendance_history h
set
    total_players = case when counts.has_any_mark then counts.record_count else 0 end,
    present_count = counts.present_count,
    absent_count = case when counts.has_any_mark then counts.record_count - counts.present_count else 0 end
from (
    select
        r.register_id,
        count(*)::integer as record_count,
        bool_or(r.updated_at > r.created_at) as has_any_mark,
        count(*) filter (where r.present is true)::integer as present_count
    from public.attendance_records r
    group by r.register_id
) counts
where counts.register_id = h.register_id
  and counts.record_count = h.total_players;

create or replace function public.create_attendance_history_snapshot(requested_register_id bigint)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
    v_register public.attendance_registers%rowtype;
    v_total integer;
    v_present integer;
    v_inserted integer;
begin
    if requested_register_id is null then
        return false;
    end if;

    select *
    into v_register
    from public.attendance_registers
    where id = requested_register_id
    for update;

    if not found then
        return false;
    end if;

    if exists (
        select 1
        from public.attendance_history
        where register_id = requested_register_id
    ) then
        return true;
    end if;

    select
        case when coalesce(bool_or(updated_at > created_at), false) then count(*)::integer else 0 end,
        count(*) filter (where present is true)::integer
    into v_total, v_present
    from public.attendance_records
    where register_id = requested_register_id;

    insert into public.attendance_history (
        register_id, season_id, register_date, age_group,
        total_players, present_count, absent_count
    )
    values (
        v_register.id, v_register.season_id, v_register.register_date,
        v_register.age_group, v_total, v_present, v_total - v_present
    )
    on conflict (register_id) do nothing;

    get diagnostics v_inserted = row_count;

    return v_inserted = 1 or exists (
        select 1
        from public.attendance_history
        where register_id = requested_register_id
    );
end;
$function$;

create or replace function public.get_attendance_insights(
    supplied_code text,
    from_date date default '2026-11-01'::date
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
begin
    if public.verify_access_code(supplied_code, 'senior') is distinct from true then
        return null;
    end if;

    return coalesce(
        (
            with insight_rows as (
                select
                    h.register_date,
                    h.age_group,
                    h.total_players,
                    h.present_count,
                    h.absent_count
                from public.attendance_history h
                where h.register_date >= greatest(
                    coalesce(from_date, date '2026-11-01'),
                    date '2026-11-01'
                )

                union all

                select
                    r.register_date,
                    r.age_group,
                    case when coalesce(bool_or(rec.updated_at > rec.created_at), false)
                         then count(rec.id)::integer else 0 end as total_players,
                    count(rec.id) filter (where rec.present is true)::integer as present_count,
                    case when coalesce(bool_or(rec.updated_at > rec.created_at), false)
                         then count(rec.id) filter (where rec.present is distinct from true)::integer
                         else 0 end as absent_count
                from public.attendance_registers r
                left join public.attendance_records rec on rec.register_id = r.id
                where r.register_date = current_date
                  and r.register_date >= greatest(
                      coalesce(from_date, date '2026-11-01'),
                      date '2026-11-01'
                  )
                  and not exists (
                      select 1
                      from public.attendance_history h
                      where h.register_id = r.id
                  )
                group by r.id, r.register_date, r.age_group
            )
            select jsonb_agg(
                jsonb_build_object(
                    'register_date', i.register_date,
                    'age_group', i.age_group,
                    'total_players', i.total_players,
                    'present_count', i.present_count,
                    'absent_count', i.absent_count
                )
                order by i.register_date, i.age_group
            )
            from insight_rows i
        ),
        '[]'::jsonb
    );
end;
$function$;

create or replace function public.get_session_history(
    requested_age_groups text[],
    supplied_code text,
    supplied_role text
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
    v_result jsonb;
begin
    if requested_age_groups is null
       or supplied_role is distinct from 'coach' then
        return '[]'::jsonb;
    end if;

    if public.verify_coach_age_groups_access(supplied_code, requested_age_groups) is distinct from true then
        return '[]'::jsonb;
    end if;

    select coalesce(
        jsonb_agg(
            jsonb_build_object(
                'id', ar.id,
                'register_date', ar.register_date,
                'age_group', ar.age_group,
                'submitted', ar.submitted,
                'closed_automatically', ar.closed_automatically,
                'attendance', coalesce(
                    (
                        select jsonb_agg(
                            jsonb_build_object(
                                'player_id', rec.player_id,
                                'present', rec.present,
                                'marked', rec.updated_at > rec.created_at
                            )
                            order by p.name
                        )
                        from public.attendance_records rec
                        join public.players p on p.player_id = rec.player_id
                        where rec.register_id = ar.id
                    ),
                    '[]'::jsonb
                )
            )
            order by ar.register_date desc, ar.age_group
        ),
        '[]'::jsonb
    )
    into v_result
    from public.attendance_registers ar
    where ar.age_group = any(requested_age_groups);

    return v_result;
end;
$function$;

create or replace function public.get_attendance_register(
    requested_register_id bigint,
    supplied_code text,
    supplied_role text
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
    v_result jsonb;
begin
    if requested_register_id is null
       or supplied_role is null
       or supplied_role not in ('coach', 'senior') then
        return null;
    end if;

    if (
        (supplied_role = 'coach' and public.verify_coach_register_access(supplied_code, requested_register_id) is distinct from true)
        or (supplied_role = 'senior' and public.verify_access_code(supplied_code, 'senior') is distinct from true)
    ) then
        return null;
    end if;

    select jsonb_build_object(
        'id', ar.id,
        'register_date', ar.register_date,
        'age_group', ar.age_group,
        'submitted', ar.submitted,
        'closed_automatically', ar.closed_automatically,
        'attendance', coalesce(
            (
                select jsonb_agg(
                    jsonb_build_object(
                        'player_id', rec.player_id,
                        'present', rec.present,
                        'marked', rec.updated_at > rec.created_at
                    )
                    order by p.name
                )
                from public.attendance_records rec
                join public.players p on p.player_id = rec.player_id
                where rec.register_id = ar.id
            ),
            '[]'::jsonb
        )
    )
    into v_result
    from public.attendance_registers ar
    where ar.id = requested_register_id;

    return v_result;
end;
$function$;

create or replace function public.get_today_attendance_dashboard(
    requested_date date,
    requested_age_groups text[],
    supplied_code text,
    supplied_role text
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
    v_result jsonb;
begin
    if requested_date is null
       or requested_age_groups is null
       or supplied_role is distinct from 'coach' then
        return '[]'::jsonb;
    end if;

    if public.verify_coach_age_groups_access(supplied_code, requested_age_groups) is distinct from true then
        return '[]'::jsonb;
    end if;

    select coalesce(
        jsonb_agg(
            jsonb_build_object(
                'id', ar.id,
                'age_group', ar.age_group,
                'submitted', ar.submitted,
                'closed_automatically', ar.closed_automatically,
                'attendance', coalesce(
                    (
                        select jsonb_agg(
                            jsonb_build_object(
                                'player_id', rec.player_id,
                                'present', rec.present,
                                'marked', rec.updated_at > rec.created_at
                            )
                            order by p.name
                        )
                        from public.attendance_records rec
                        join public.players p on p.player_id = rec.player_id
                        where rec.register_id = ar.id
                    ),
                    '[]'::jsonb
                )
            )
            order by ar.age_group
        ),
        '[]'::jsonb
    )
    into v_result
    from public.attendance_registers ar
    where ar.register_date = requested_date
      and ar.age_group = any(requested_age_groups);

    return v_result;
end;
$function$;

commit;
