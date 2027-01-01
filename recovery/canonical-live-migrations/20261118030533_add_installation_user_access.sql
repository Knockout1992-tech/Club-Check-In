
create table if not exists public.installation_user_access (
    installation_id text not null
        references public.installations(installation_id) on delete cascade,
    person_id text not null
        references public.approved_users(person_id) on delete cascade,
    active boolean not null default true,
    linked_at timestamptz not null default now(),
    linked_by text,
    constraint installation_user_access_pkey
        primary key (installation_id, person_id)
);

-- Preserve every existing installation's current owner and active state.
insert into public.installation_user_access
    (installation_id, person_id, active, linked_at, linked_by)
select
    i.installation_id,
    i.person_id,
    i.active and u.active,
    i.created_at,
    'system-migration'
from public.installations i
join public.approved_users u on u.person_id = i.person_id
on conflict (installation_id, person_id) do nothing;

-- The current MAIN-001 installation is also authorised for Karl's own account.
-- This adds a permission link without changing the installation's recorded owner.
insert into public.installation_user_access
    (installation_id, person_id, active, linked_by)
select
    'INSTALL-9bd83c54-f966-4342-879c-30f3a6c44fb4',
    'COACH-f45ba9c9-6235-4acd-b5b4-a423c9c5d9d6',
    true,
    'senior-approved-migration'
where exists (
    select 1
    from public.installations
    where installation_id = 'INSTALL-9bd83c54-f966-4342-879c-30f3a6c44fb4'
      and active = true
)
and exists (
    select 1
    from public.approved_users
    where person_id = 'COACH-f45ba9c9-6235-4acd-b5b4-a423c9c5d9d6'
      and active = true
)
on conflict (installation_id, person_id) do update
set active = true;

alter table public.installation_user_access enable row level security;
revoke all on table public.installation_user_access from anon, authenticated;
