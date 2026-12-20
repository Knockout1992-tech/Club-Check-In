
create table public.user_role_assignments (
    person_id text not null
        references public.approved_users(person_id) on delete cascade,
    role_key text not null
        check (role_key in ('coach', 'admin')),
    assigned_at timestamptz not null default now(),
    assigned_by text,
    constraint user_role_assignments_pkey primary key (person_id, role_key)
);

create table public.user_age_group_assignments (
    person_id text not null
        references public.approved_users(person_id) on delete cascade,
    age_group_id bigint not null
        references public.age_groups(id) on delete restrict,
    assigned_at timestamptz not null default now(),
    assigned_by text,
    constraint user_age_group_assignments_pkey primary key (person_id, age_group_id)
);

alter table public.approved_users
    add column system_admin_authorised boolean not null default false;

alter table public.user_role_assignments enable row level security;
alter table public.user_age_group_assignments enable row level security;

revoke all on table public.user_role_assignments from anon, authenticated;
revoke all on table public.user_age_group_assignments from anon, authenticated;

create or replace function public.get_user_access_assignments(
    current_senior_code text
)
returns table (
    person_id text,
    role_keys text[],
    age_group_ids bigint[],
    system_admin_authorised boolean
)
language plpgsql
security definer
set search_path = ''
as $function$
begin
    if current_senior_code is null
       or btrim(current_senior_code) = ''
       or not public.verify_access_code(current_senior_code, 'senior') then
        return;
    end if;

    return query
    select
        u.person_id,
        coalesce(
            (
                select array_agg(r.role_key order by r.role_key)
                from public.user_role_assignments r
                where r.person_id = u.person_id
            ),
            array[]::text[]
        ),
        coalesce(
            (
                select array_agg(a.age_group_id order by a.age_group_id)
                from public.user_age_group_assignments a
                where a.person_id = u.person_id
            ),
            array[]::bigint[]
        ),
        u.system_admin_authorised
    from public.approved_users u
    where u.protected_user = false
    order by u.name;
end;
$function$;

create or replace function public.save_user_access_assignments(
    current_senior_code text,
    supplied_installation_id text,
    requested_person_id text,
    requested_role_keys text[],
    requested_age_group_ids bigint[],
    requested_system_admin_authorised boolean
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_actor_person_id text;
    v_actor_name text;
    v_target_name text;
    v_roles text[] := coalesce(requested_role_keys, array[]::text[]);
    v_groups bigint[] := coalesce(requested_age_group_ids, array[]::bigint[]);
    v_distinct_role_count integer;
    v_distinct_group_count integer;
begin
    if current_senior_code is null
       or btrim(current_senior_code) = ''
       or supplied_installation_id is null
       or btrim(supplied_installation_id) = ''
       or requested_person_id is null
       or btrim(requested_person_id) = ''
       or requested_system_admin_authorised is null then
        return false;
    end if;

    if not public.verify_access_code(current_senior_code, 'senior') then
        return false;
    end if;

    select i.person_id, u.name
      into v_actor_person_id, v_actor_name
    from public.installations i
    join public.approved_users u
      on u.person_id = i.person_id
    where i.installation_id = btrim(supplied_installation_id)
      and i.active = true
      and u.active = true
    limit 1;

    if v_actor_person_id is null then
        return false;
    end if;

    select u.name
      into v_target_name
    from public.approved_users u
    where u.person_id = btrim(requested_person_id)
      and u.protected_user = false
    limit 1;

    if v_target_name is null then
        return false;
    end if;

    select count(distinct x)
      into v_distinct_role_count
    from unnest(v_roles) as x;

    if v_distinct_role_count <> cardinality(v_roles)
       or exists (
            select 1
            from unnest(v_roles) as x
            where x not in ('coach', 'admin')
       ) then
        return false;
    end if;

    select count(distinct x)
      into v_distinct_group_count
    from unnest(v_groups) as x;

    if v_distinct_group_count <> cardinality(v_groups) then
        return false;
    end if;

    if exists (
        select 1
        from unnest(v_groups) as requested_group_id
        left join public.age_groups ag
          on ag.id = requested_group_id
         and ag.active = true
        where ag.id is null
    ) then
        return false;
    end if;

    if 'coach' = any(v_roles) and cardinality(v_groups) = 0 then
        return false;
    end if;

    if requested_system_admin_authorised
       and not ('admin' = any(v_roles)) then
        return false;
    end if;

    delete from public.user_role_assignments
    where person_id = btrim(requested_person_id);

    insert into public.user_role_assignments (
        person_id, role_key, assigned_by
    )
    select
        btrim(requested_person_id), x, v_actor_person_id
    from unnest(v_roles) as x;

    delete from public.user_age_group_assignments
    where person_id = btrim(requested_person_id);

    insert into public.user_age_group_assignments (
        person_id, age_group_id, assigned_by
    )
    select
        btrim(requested_person_id), x, v_actor_person_id
    from unnest(v_groups) as x;

    update public.approved_users
    set system_admin_authorised = requested_system_admin_authorised,
        updated_at = now()
    where person_id = btrim(requested_person_id)
      and protected_user = false;

    insert into public.system_admin_audit_log (
        source_system,
        severity,
        event_type,
        outcome,
        actor_type,
        actor_reference,
        details
    )
    values (
        'club_check_in',
        'info',
        'user_access_assignments_changed',
        'success',
        'approved_user',
        v_actor_person_id,
        jsonb_build_object(
            'actor_name', v_actor_name,
            'target_person_id', btrim(requested_person_id),
            'target_name', v_target_name,
            'roles', v_roles,
            'age_group_ids', v_groups,
            'system_admin_authorised', requested_system_admin_authorised
        )
    );

    return true;
end;
$function$;

revoke all on function public.get_user_access_assignments(text) from public;
revoke all on function public.get_user_access_assignments(text) from anon;
grant execute on function public.get_user_access_assignments(text) to anon, authenticated;

revoke all on function public.save_user_access_assignments(text, text, text, text[], bigint[], boolean) from public;
revoke all on function public.save_user_access_assignments(text, text, text, text[], bigint[], boolean) from anon;
grant execute on function public.save_user_access_assignments(text, text, text, text[], bigint[], boolean) to anon, authenticated;
