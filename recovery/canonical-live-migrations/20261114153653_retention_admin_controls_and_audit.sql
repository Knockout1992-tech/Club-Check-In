
create table if not exists public.retention_policy_change_log (
 id bigint generated always as identity primary key,
 policy_key text not null,
 changed_at timestamptz not null default now(),
 changed_by text not null default 'senior_admin',
 old_values jsonb not null,
 new_values jsonb not null
);
alter table public.retention_policy_change_log enable row level security;
revoke all on public.retention_policy_change_log from anon, authenticated;
grant select,insert on public.retention_policy_change_log to service_role;

create or replace function public.audit_retention_policy_change()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 insert into public.retention_policy_change_log(policy_key,old_values,new_values)
 values(new.policy_key,to_jsonb(old),to_jsonb(new));
 return new;
end;
$$;
drop trigger if exists trg_retention_policy_audit on public.retention_policies;
create trigger trg_retention_policy_audit
after update on public.retention_policies
for each row execute function public.audit_retention_policy_change();

create or replace function public.get_retention_admin_data(supplied_code text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 v_policies jsonb;
 v_runs jsonb;
 v_changes jsonb;
begin
 if not public.verify_access_code(supplied_code,'senior') then
  raise exception 'Admin authorisation failed';
 end if;
 select coalesce(jsonb_agg(to_jsonb(p) order by p.policy_key),'[]'::jsonb)
 into v_policies from public.retention_policies p;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.id desc),'[]'::jsonb)
 into v_runs from (
  select id,started_at,completed_at,run_mode,status,summary,error_message
  from public.retention_runs order by id desc limit 20
 ) x;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.id desc),'[]'::jsonb)
 into v_changes from (
  select id,policy_key,changed_at,old_values,new_values
  from public.retention_policy_change_log order by id desc limit 30
 ) x;
 return jsonb_build_object('policies',v_policies,'runs',v_runs,'changes',v_changes);
end;
$$;

create or replace function public.update_retention_policy(
 supplied_code text,
 requested_policy_key text,
 requested_retention_value integer,
 requested_retention_unit text,
 requested_enabled boolean
)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 v_old public.retention_policies%rowtype;
 v_new public.retention_policies%rowtype;
begin
 if not public.verify_access_code(supplied_code,'senior') then
  raise exception 'Admin authorisation failed';
 end if;
 if requested_retention_value is null or requested_retention_value < 0 or requested_retention_value > 120 then
  raise exception 'Retention value must be between 0 and 120';
 end if;
 if requested_retention_unit is null or length(trim(requested_retention_unit)) < 2 or length(requested_retention_unit)>80 then
  raise exception 'Invalid retention unit';
 end if;
 select * into v_old from public.retention_policies where policy_key=requested_policy_key for update;
 if not found then raise exception 'Retention policy not found'; end if;
 update public.retention_policies
 set retention_value=requested_retention_value,
     retention_unit=trim(requested_retention_unit),
     enabled=requested_enabled,
     policy_version=policy_version+1,
     updated_at=now(),
     updated_by='senior_admin'
 where policy_key=requested_policy_key
 returning * into v_new;
 return to_jsonb(v_new);
end;
$$;

create or replace function public.run_retention_admin_check(supplied_code text)
returns jsonb language plpgsql security definer set search_path=''
as $$
begin
 if not public.verify_access_code(supplied_code,'senior') then
  raise exception 'Admin authorisation failed';
 end if;
 return public.run_retention_job('dry_run');
end;
$$;

revoke all on function public.get_retention_admin_data(text) from public,anon;
revoke all on function public.update_retention_policy(text,text,integer,text,boolean) from public,anon;
revoke all on function public.run_retention_admin_check(text) from public,anon;
grant execute on function public.get_retention_admin_data(text) to authenticated,service_role;
grant execute on function public.update_retention_policy(text,text,integer,text,boolean) to authenticated,service_role;
grant execute on function public.run_retention_admin_check(text) to authenticated,service_role;
