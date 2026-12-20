create or replace function public.get_attendance_insights(
    supplied_code text,
    from_date date default date '2026-11-01'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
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
                from public.attendance_history as h
                where h.register_date >= greatest(
                    coalesce(from_date, date '2026-11-01'),
                    date '2026-11-01'
                )

                union all

                select
                    r.register_date,
                    r.age_group,
                    count(rec.id)::integer as total_players,
                    count(rec.id) filter (where rec.present is true)::integer as present_count,
                    count(rec.id) filter (where rec.present is distinct from true)::integer as absent_count
                from public.attendance_registers as r
                left join public.attendance_records as rec
                    on rec.register_id = r.id
                where r.register_date = current_date
                  and r.register_date >= greatest(
                      coalesce(from_date, date '2026-11-01'),
                      date '2026-11-01'
                  )
                  and not exists (
                      select 1
                      from public.attendance_history as h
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
            from insight_rows as i
        ),
        '[]'::jsonb
    );
end;
$function$;