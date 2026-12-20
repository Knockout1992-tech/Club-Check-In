
insert into public.user_role_assignments (person_id, role_key, assigned_at, assigned_by)
values ('MAIN-001','coach',now(),'system_admin_configuration')
on conflict (person_id, role_key) do nothing;

insert into public.user_age_group_assignments (person_id, age_group_id, assigned_at, assigned_by)
select 'MAIN-001', ag.id, now(), 'system_admin_configuration'
from public.age_groups ag
where ag.active = true
on conflict (person_id, age_group_id) do nothing;
