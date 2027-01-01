
alter table public.match_fixtures
  add column if not exists cancelled_at timestamptz;
alter table public.players
  add column if not exists archived_at timestamptz;
alter table public.match_parent_access
  add column if not exists disabled_at timestamptz,
  add column if not exists retention_review_after timestamptz;

create or replace function public.set_match_fixture_cancelled_at()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
  if new.status = 'cancelled' and (tg_op = 'INSERT' or old.status is distinct from 'cancelled') then
    new.cancelled_at := coalesce(new.cancelled_at, now());
  elsif new.status <> 'cancelled' then
    new.cancelled_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_match_fixture_cancelled_at on public.match_fixtures;
create trigger trg_match_fixture_cancelled_at
before insert or update of status on public.match_fixtures
for each row execute function public.set_match_fixture_cancelled_at();

create or replace function public.run_retention_job(p_mode text default 'scheduled')
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_run_id bigint;
  v_mode text := case when p_mode = 'dry_run' then 'dry_run' else 'enforcement' end;
  v_policy jsonb;
  v_checked integer;
  v_affected integer;
  v_details jsonb;
  v_summary jsonb := '{}'::jsonb;
  v_status text := 'succeeded';
  v_cutoff date;
begin
  if p_mode not in ('dry_run','scheduled','enforcement') then
    raise exception 'Invalid retention mode';
  end if;

  select coalesce(jsonb_object_agg(policy_key,
    jsonb_build_object('enabled',enabled,'enforcement_enabled',enforcement_enabled,
      'retention_value',retention_value,'retention_unit',retention_unit,'action',action,
      'policy_version',policy_version)), '{}'::jsonb)
  into v_policy from public.retention_policies;

  insert into public.retention_runs(run_mode,policy_snapshot)
  values (v_mode,v_policy) returning id into v_run_id;

  -- Attendance: preserve current season and two most recent completed seasons.
  select min(start_date) into v_cutoff
  from (
    select start_date, row_number() over(order by start_date desc) rn
    from public.seasons
    where not is_current and start_date is not null
  ) s where rn = 2;

  select count(*) into v_checked
  from public.attendance_records ar
  join public.attendance_registers rg on rg.id=ar.register_id
  join public.seasons se on se.id=rg.season_id
  where v_cutoff is not null and se.start_date < v_cutoff;
  v_affected := 0;
  if v_checked > 0 and p_mode <> 'dry_run' and exists(
    select 1 from public.retention_policies
    where policy_key='attendance_individual' and enabled and enforcement_enabled
  ) then
    delete from public.attendance_records ar using public.attendance_registers rg, public.seasons se
    where ar.register_id=rg.id and rg.season_id=se.id and se.start_date < v_cutoff;
    get diagnostics v_affected = row_count;
  end if;
  insert into public.retention_audit_log(run_id,policy_key,action,records_checked,records_affected,outcome,details)
  values(v_run_id,'attendance_individual','delete',v_checked,v_affected,
    case when v_checked=0 then 'skipped' when v_affected>0 then 'processed'
         when p_mode='dry_run' then 'would_process' else 'review_required' end,
    jsonb_build_object('cutoff_before',v_cutoff,'note','Aggregate attendance_history and register totals retained'));
  v_summary := v_summary || jsonb_build_object('attendance_checked',v_checked,'attendance_deleted',v_affected);

  -- Match availability: completed fixture date + 12 months.
  select count(*) into v_checked
  from public.match_availability ma
  join public.match_submissions ms on ms.id=ma.submission_id
  join public.match_fixtures mf on mf.id=ms.fixture_id
  where mf.fixture_date <= current_date - interval '12 months'
    and mf.status <> 'cancelled';
  v_affected := 0;
  if v_checked>0 and p_mode<>'dry_run' and exists(select 1 from public.retention_policies where policy_key='match_availability' and enabled and enforcement_enabled) then
    delete from public.match_availability ma using public.match_submissions ms, public.match_fixtures mf
    where ma.submission_id=ms.id and ms.fixture_id=mf.id
      and mf.fixture_date <= current_date - interval '12 months'
      and mf.status <> 'cancelled';
    get diagnostics v_affected = row_count;
    delete from public.match_submissions ms
    where ms.fixture_id in (select id from public.match_fixtures where fixture_date <= current_date - interval '12 months' and status <> 'cancelled')
      and not exists(select 1 from public.match_availability ma where ma.submission_id=ms.id);
  end if;
  insert into public.retention_audit_log(run_id,policy_key,action,records_checked,records_affected,outcome,details)
  values(v_run_id,'match_availability','delete',v_checked,v_affected,
    case when v_checked=0 then 'skipped' when v_affected>0 then 'processed'
         when p_mode='dry_run' then 'would_process' else 'review_required' end,
    jsonb_build_object('retention_months',12));
  v_summary := v_summary || jsonb_build_object('match_availability_checked',v_checked,'match_availability_deleted',v_affected);

  -- Cancelled fixture responses: cancellation timestamp + 12 months.
  select count(*) into v_checked
  from public.match_availability ma
  join public.match_submissions ms on ms.id=ma.submission_id
  join public.match_fixtures mf on mf.id=ms.fixture_id
  where mf.status='cancelled' and mf.cancelled_at is not null
    and mf.cancelled_at <= now() - interval '12 months';
  v_affected := 0;
  if v_checked>0 and p_mode<>'dry_run' and exists(select 1 from public.retention_policies where policy_key='cancelled_fixture_responses' and enabled and enforcement_enabled) then
    delete from public.match_availability ma using public.match_submissions ms, public.match_fixtures mf
    where ma.submission_id=ms.id and ms.fixture_id=mf.id
      and mf.status='cancelled' and mf.cancelled_at <= now() - interval '12 months';
    get diagnostics v_affected = row_count;
    delete from public.match_submissions ms
    where ms.fixture_id in (select id from public.match_fixtures where status='cancelled' and cancelled_at <= now() - interval '12 months')
      and not exists(select 1 from public.match_availability ma where ma.submission_id=ms.id);
  end if;
  insert into public.retention_audit_log(run_id,policy_key,action,records_checked,records_affected,outcome,details)
  values(v_run_id,'cancelled_fixture_responses','delete',v_checked,v_affected,
    case when v_checked=0 then 'skipped' when v_affected>0 then 'processed'
         when p_mode='dry_run' then 'would_process' else 'review_required' end,
    jsonb_build_object('basis','cancelled_at + 12 months'));
  v_summary := v_summary || jsonb_build_object('cancelled_responses_checked',v_checked,'cancelled_responses_deleted',v_affected);

  -- Expired, accepted or revoked invitation rows in both legacy/current invite tables.
  select
    (select count(*) from public.match_parent_family_invitations where accepted_at is not null or revoked_at is not null or expires_at <= now()) +
    (select count(*) from public.match_parent_family_invites where accepted_at is not null or revoked_at is not null or expires_at <= now())
  into v_checked;
  v_affected := 0;
  if v_checked>0 and p_mode<>'dry_run' and exists(select 1 from public.retention_policies where policy_key='invitation_tokens' and enabled and enforcement_enabled) then
    delete from public.match_parent_family_invitations where accepted_at is not null or revoked_at is not null or expires_at <= now();
    get diagnostics v_affected = row_count;
    delete from public.match_parent_family_invites where accepted_at is not null or revoked_at is not null or expires_at <= now();
    v_affected := v_affected + (select count(*)::integer from public.match_parent_family_invites where false);
  end if;
  insert into public.retention_audit_log(run_id,policy_key,action,records_checked,records_affected,outcome,details)
  values(v_run_id,'invitation_tokens','delete',v_checked,v_affected,
    case when v_checked=0 then 'skipped' when v_affected>0 then 'processed'
         when p_mode='dry_run' then 'would_process' else 'review_required' end,
    jsonb_build_object('note','Only token-bearing invite rows are removed; family membership remains intact'));
  v_summary := v_summary || jsonb_build_object('invitation_rows_checked',v_checked,'invitation_rows_deleted',v_affected);

  -- Club-controlled access-attempt records only. Supplier logs are outside database control.
  select count(*) into v_checked from public.installation_access_attempts where updated_at < now() - interval '12 months';
  v_affected := 0;
  if v_checked>0 and p_mode<>'dry_run' and exists(select 1 from public.retention_policies where policy_key='security_logs' and enabled and enforcement_enabled) then
    delete from public.installation_access_attempts where updated_at < now() - interval '12 months';
    get diagnostics v_affected = row_count;
  end if;
  insert into public.retention_audit_log(run_id,policy_key,action,records_checked,records_affected,outcome,details)
  values(v_run_id,'security_logs','delete',v_checked,v_affected,
    case when v_checked=0 then 'skipped' when v_affected>0 then 'processed'
         when p_mode='dry_run' then 'would_process' else 'review_required' end,
    jsonb_build_object('scope','installation_access_attempts only'));
  v_summary := v_summary || jsonb_build_object('security_logs_checked',v_checked,'security_logs_deleted',v_affected);

  -- Parent accounts require an explicit disable event. Do not infer inactivity from last login.
  select count(*) into v_checked from public.match_parent_access
  where disabled_at is not null and retention_review_after <= now();
  insert into public.retention_audit_log(run_id,policy_key,action,records_checked,records_affected,outcome,details)
  values(v_run_id,'parent_family_links','review',v_checked,0,
    case when v_checked=0 then 'skipped' else 'review_required' end,
    jsonb_build_object('note','No parent/family links are deleted automatically until account disable workflow is formally wired'));
  v_summary := v_summary || jsonb_build_object('parent_links_due_for_review',v_checked);

  -- Archived players are flagged for review; no automatic anonymisation until completed-season metadata exists.
  select count(*) into v_checked from public.players where archived=true and archived_at is not null;
  insert into public.retention_audit_log(run_id,policy_key,action,records_checked,records_affected,outcome,details)
  values(v_run_id,'archived_players','review',v_checked,0,
    case when v_checked=0 then 'skipped' else 'review_required' end,
    jsonb_build_object('note','Automatic anonymisation held pending two completed-season history and linked-child data review'));
  v_summary := v_summary || jsonb_build_object('archived_players_reviewed',v_checked);

  update public.retention_runs
  set completed_at=now(),status=v_status,summary=v_summary
  where id=v_run_id;
  return jsonb_build_object('run_id',v_run_id,'mode',v_mode,'status',v_status,'summary',v_summary);
exception when others then
  if v_run_id is not null then
    update public.retention_runs set completed_at=now(),status='failed',error_message=sqlerrm where id=v_run_id;
  end if;
  raise;
end;
$$;

revoke all on function public.run_retention_job(text) from public, anon, authenticated;
grant execute on function public.run_retention_job(text) to service_role;
