
create or replace function public.set_retention_enforcement(
 supplied_code text,
 requested_policy_key text,
 requested_enforcement boolean
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_row public.retention_policies%rowtype;
begin
 if not public.verify_access_code(supplied_code,'senior') then
  raise exception 'Admin authorisation failed';
 end if;
 if not exists(select 1 from public.retention_policies where policy_key=requested_policy_key) then
  raise exception 'Retention policy not found';
 end if;
 update public.retention_policies
 set enforcement_enabled=requested_enforcement,
     policy_version=policy_version+1,
     updated_at=now(),
     updated_by='senior_admin'
 where policy_key=requested_policy_key
 returning * into v_row;
 return to_jsonb(v_row);
end;
$$;
revoke all on function public.set_retention_enforcement(text,text,boolean) from public,anon;
grant execute on function public.set_retention_enforcement(text,text,boolean) to authenticated,service_role;
select cron.unschedule(jobid) from cron.job where jobname='club-retention-daily-dry-run';
select cron.schedule('club-retention-daily','15 3 * * *',$$select public.run_retention_job('scheduled');$$);
