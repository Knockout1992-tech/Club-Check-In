
create or replace function public.run_retention_job(p_mode text default 'scheduled')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_run_id bigint;
  v_mode text := case when p_mode = 'dry_run' then 'dry_run' else 'enforcement' end;
  v_policy jsonb;
  v_checked integer;
  v_affected integer;
  v_second_count integer;
  v_match_months integer;
  v_cancel_months integer;
  v_security_months integer;
  v_completed_seasons integer;
  v_parent_months integer;
  v_archive_seasons integer;
  v_details jsonb;
  v_summary jsonb := '{}'::jsonb;
  v_status text := 'succeeded';
  v_cutoff date;
  v_parent record;
  v_family_id bigint;
  v_remaining bigint;
  v_owner_id bigint;
  v_deleted_parents integer := 0;
  v_anonymised_children integer := 0;
  v_enforce_parent boolean := false;
  v_enforce_archive boolean := false;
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

  select coalesce((select retention_value from public.retention_policies where policy_key='attendance_individual'),2) into v_completed_seasons;
  select coalesce((select retention_value from public.retention_policies where policy_key='match_availability'),12) into v_match_months;
  select coalesce((select retention_value from public.retention_policies where policy_key='cancelled_fixture_responses'),12) into v_cancel_months;
  select coalesce((select retention_value from public.retention_policies where policy_key='security_logs'),12) into v_security_months;
  select coalesce((select retention_value from public.retention_policies where policy_key='parent_family_links'),12) into v_parent_months;
  select coalesce((select retention_value from public.retention_policies where policy_key='archived_players'),2) into v_archive_seasons;
  select coalesce((select enabled and enforcement_enabled from public.retention_policies where policy_key='parent_family_links'),false) into v_enforce_parent;
  select coalesce((select enabled and enforcement_enabled from public.retention_policies where policy_key='archived_players'),false) into v_enforce_archive;

  -- Attendance: current season plus configured completed seasons remain available.
  select min(start_date) into v_cutoff
  from (
    select start_date, row_number() over(order by start_date desc) rn
    from public.seasons
    where not is_current and start_date is not null
  ) s where rn = v_completed_seasons;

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
    case when v_checked=0 then 'skipped' when p_mode='dry_run' then 'would_process'
         when exists(select 1 from public.retention_policies where policy_key='attendance_individual' and enabled and enforcement_enabled) then 'processed'
         else 'enforcement_disabled' end,
    jsonb_build_object('cutoff_before',v_cutoff,'configured_completed_seasons',v_completed_seasons,
      'note','Aggregate attendance_history and register totals retained'));
  v_summary := v_summary || jsonb_build_object('attendance_checked',v_checked,'attendance_deleted',v_affected);

  -- Match availability: fixture date plus the configured number of months.
  select count(*) into v_checked
  from public.match_availability ma
  join public.match_submissions ms on ms.id=ma.submission_id
  join public.match_fixtures mf on mf.id=ms.fixture_id
  where mf.fixture_date <= current_date - make_interval(months => v_match_months)
    and mf.status <> 'cancelled';
  v_affected := 0;
  if v_checked>0 and p_mode<>'dry_run' and exists(select 1 from public.retention_policies where policy_key='match_availability' and enabled and enforcement_enabled) then
    delete from public.match_availability ma using public.match_submissions ms, public.match_fixtures mf
    where ma.submission_id=ms.id and ms.fixture_id=mf.id
      and mf.fixture_date <= current_date - make_interval(months => v_match_months)
      and mf.status <> 'cancelled';
    get diagnostics v_affected = row_count;
    delete from public.match_submissions ms
    where ms.fixture_id in (select id from public.match_fixtures where fixture_date <= current_date - make_interval(months => v_match_months) and status <> 'cancelled')
      and not exists(select 1 from public.match_availability ma where ma.submission_id=ms.id);
  end if;
  insert into public.retention_audit_log(run_id,policy_key,action,records_checked,records_affected,outcome,details)
  values(v_run_id,'match_availability','delete',v_checked,v_affected,
    case when v_checked=0 then 'skipped' when p_mode='dry_run' then 'would_process'
         when exists(select 1 from public.retention_policies where policy_key='match_availability' and enabled and enforcement_enabled) then 'processed'
         else 'enforcement_disabled' end,
    jsonb_build_object('retention_months',v_match_months));
  v_summary := v_summary || jsonb_build_object('match_availability_checked',v_checked,'match_availability_deleted',v_affected);

  -- Cancelled fixture responses: cancellation timestamp plus configured months.
  select count(*) into v_checked
  from public.match_availability ma
  join public.match_submissions ms on ms.id=ma.submission_id
  join public.match_fixtures mf on mf.id=ms.fixture_id
  where mf.status='cancelled' and mf.cancelled_at is not null
    and mf.cancelled_at <= now() - make_interval(months => v_cancel_months);
  v_affected := 0;
  if v_checked>0 and p_mode<>'dry_run' and exists(select 1 from public.retention_policies where policy_key='cancelled_fixture_responses' and enabled and enforcement_enabled) then
    delete from public.match_availability ma using public.match_submissions ms, public.match_fixtures mf
    where ma.submission_id=ms.id and ms.fixture_id=mf.id
      and mf.status='cancelled' and mf.cancelled_at <= now() - make_interval(months => v_cancel_months);
    get diagnostics v_affected = row_count;
    delete from public.match_submissions ms
    where ms.fixture_id in (select id from public.match_fixtures where status='cancelled' and cancelled_at <= now() - make_interval(months => v_cancel_months))
      and not exists(select 1 from public.match_availability ma where ma.submission_id=ms.id);
  end if;
  insert into public.retention_audit_log(run_id,policy_key,action,records_checked,records_affected,outcome,details)
  values(v_run_id,'cancelled_fixture_responses','delete',v_checked,v_affected,
    case when v_checked=0 then 'skipped' when p_mode='dry_run' then 'would_process'
         when exists(select 1 from public.retention_policies where policy_key='cancelled_fixture_responses' and enabled and enforcement_enabled) then 'processed'
         else 'enforcement_disabled' end,
    jsonb_build_object('retention_months',v_cancel_months,'basis','cancelled_at + configured months'));
  v_summary := v_summary || jsonb_build_object('cancelled_responses_checked',v_checked,'cancelled_responses_deleted',v_affected);

  -- Accepted, revoked and expired invitation tokens are removed immediately.
  select
    (select count(*) from public.match_parent_family_invitations where accepted_at is not null or revoked_at is not null or expires_at <= now()) +
    (select count(*) from public.match_parent_family_invites where accepted_at is not null or revoked_at is not null or expires_at <= now())
  into v_checked;
  v_affected := 0;
  if v_checked>0 and p_mode<>'dry_run' and exists(select 1 from public.retention_policies where policy_key='invitation_tokens' and enabled and enforcement_enabled) then
    delete from public.match_parent_family_invitations where accepted_at is not null or revoked_at is not null or expires_at <= now();
    get diagnostics v_affected = row_count;
    delete from public.match_parent_family_invites where accepted_at is not null or revoked_at is not null or expires_at <= now();
    get diagnostics v_second_count = row_count;
    v_affected := v_affected + v_second_count;
  end if;
  insert into public.retention_audit_log(run_id,policy_key,action,records_checked,records_affected,outcome,details)
  values(v_run_id,'invitation_tokens','delete',v_checked,v_affected,
    case when v_checked=0 then 'skipped' when p_mode='dry_run' then 'would_process'
         when exists(select 1 from public.retention_policies where policy_key='invitation_tokens' and enabled and enforcement_enabled) then 'processed'
         else 'enforcement_disabled' end,
    jsonb_build_object('note','Only token-bearing invite rows are removed; family membership remains intact'));
  v_summary := v_summary || jsonb_build_object('invitation_rows_checked',v_checked,'invitation_rows_deleted',v_affected);

  -- Club-controlled access-attempt logs use their own configured retention.
  select count(*) into v_checked from public.installation_access_attempts where updated_at < now() - make_interval(months => v_security_months);
  v_affected := 0;
  if v_checked>0 and p_mode<>'dry_run' and exists(select 1 from public.retention_policies where policy_key='security_logs' and enabled and enforcement_enabled) then
    delete from public.installation_access_attempts where updated_at < now() - make_interval(months => v_security_months);
    get diagnostics v_affected = row_count;
  end if;
  insert into public.retention_audit_log(run_id,policy_key,action,records_checked,records_affected,outcome,details)
  values(v_run_id,'security_logs','delete',v_checked,v_affected,
    case when v_checked=0 then 'skipped' when p_mode='dry_run' then 'would_process'
         when exists(select 1 from public.retention_policies where policy_key='security_logs' and enabled and enforcement_enabled) then 'processed'
         else 'enforcement_disabled' end,
    jsonb_build_object('scope','installation_access_attempts only','retention_months',v_security_months));
  v_summary := v_summary || jsonb_build_object('security_logs_checked',v_checked,'security_logs_deleted',v_affected);

  -- Parent/family account inactivity is based only on meaningful successful actions.
  select count(*) into v_checked
  from public.match_parent_access
  where last_activity_at < now() - make_interval(months => v_parent_months);
  v_affected := 0;
  v_deleted_parents := 0;
  if v_checked>0 and p_mode<>'dry_run' and v_enforce_parent then
    for v_parent in
      select id, family_id
      from public.match_parent_access
      where last_activity_at < now() - make_interval(months => v_parent_months)
      order by id
      for update
    loop
      -- Remove invite rows referencing the account before deleting it.
      delete from public.match_parent_family_invitations
      where invited_by_parent_id=v_parent.id or accepted_by_parent_id=v_parent.id;
      delete from public.match_parent_family_invites
      where invited_by_parent_id=v_parent.id or accepted_by_parent_id=v_parent.id;

      -- Preserve submission history but remove its live account/family references.
      update public.match_submissions
      set last_updated_by_parent_id=null
      where last_updated_by_parent_id=v_parent.id;

      update public.match_parent_family_members
      set linked_by_parent_id=null
      where linked_by_parent_id=v_parent.id;

      if v_parent.family_id is not null then
        v_family_id := v_parent.family_id;
        delete from public.match_parent_family_members
        where parent_access_id=v_parent.id;

        select count(*), min(parent_access_id)
        into v_remaining, v_owner_id
        from public.match_parent_family_members
        where family_id=v_family_id;

        if v_remaining > 0 then
          update public.match_parent_families
          set created_by_parent_id=v_owner_id
          where id=v_family_id and created_by_parent_id=v_parent.id;
        else
          update public.match_submissions set family_id=null where family_id=v_family_id;
          update public.match_parent_access set family_id=null where family_id=v_family_id;
          delete from public.match_parent_family_invitations where family_id=v_family_id;
          delete from public.match_parent_family_invites where family_id=v_family_id;
          delete from public.match_parent_families where id=v_family_id;
        end if;
      end if;

      -- Handle any family created by this parent even if its membership row is missing.
      for v_family_id in
        select id from public.match_parent_families where created_by_parent_id=v_parent.id
      loop
        select count(*), min(parent_access_id)
        into v_remaining, v_owner_id
        from public.match_parent_family_members
        where family_id=v_family_id;
        if v_remaining > 0 then
          update public.match_parent_families set created_by_parent_id=v_owner_id where id=v_family_id;
        else
          update public.match_submissions set family_id=null where family_id=v_family_id;
          update public.match_parent_access set family_id=null where family_id=v_family_id;
          delete from public.match_parent_family_invitations where family_id=v_family_id;
          delete from public.match_parent_family_invites where family_id=v_family_id;
          delete from public.match_parent_families where id=v_family_id;
        end if;
      end loop;

      update public.match_parent_access set family_id=null where id=v_parent.id;
      delete from public.match_parent_access where id=v_parent.id;
      v_deleted_parents := v_deleted_parents + 1;
    end loop;
    v_affected := v_deleted_parents;
  end if;
  insert into public.retention_audit_log(run_id,policy_key,action,records_checked,records_affected,outcome,details)
  values(v_run_id,'parent_family_links','delete',v_checked,v_affected,
    case when v_checked=0 then 'skipped' when p_mode='dry_run' then 'would_process'
         when v_enforce_parent then 'processed' else 'enforcement_disabled' end,
    jsonb_build_object('retention_months',v_parent_months,
      'basis','last_activity_at; failed PIN attempts and sign-in alone do not reset activity',
      'historical submissions and player/attendance records are retained'));
  v_summary := v_summary || jsonb_build_object('inactive_parent_accounts_checked',v_checked,'parent_accounts_deleted',v_deleted_parents);

  -- Archived players are anonymised after the configured number of completed seasons
  -- that began after the recorded archive date. Historical attendance linkage remains.
  select count(*) into v_checked
  from public.players p
  where p.archived=true and p.archived_at is not null
    and (select count(*) from public.seasons se
         where not se.is_current and se.start_date > p.archived_at::date) >= v_archive_seasons
    and p.name <> 'Archived player';
  v_affected := 0;
  v_anonymised_children := 0;
  if v_checked>0 and p_mode<>'dry_run' and v_enforce_archive then
    update public.match_availability ma
    set child_name='Archived player'
    from public.players p
    where ma.player_id=p.player_id
      and p.archived=true and p.archived_at is not null
      and (select count(*) from public.seasons se
           where not se.is_current and se.start_date > p.archived_at::date) >= v_archive_seasons
      and ma.child_name <> 'Archived player';
    get diagnostics v_anonymised_children = row_count;

    update public.players p
    set name='Archived player',
        gms=false,
        coach_gms_suggestion=false,
        last_attendance_date=null
    where p.archived=true and p.archived_at is not null
      and (select count(*) from public.seasons se
           where not se.is_current and se.start_date > p.archived_at::date) >= v_archive_seasons
      and p.name <> 'Archived player';
    get diagnostics v_affected = row_count;
  end if;
  insert into public.retention_audit_log(run_id,policy_key,action,records_checked,records_affected,outcome,details)
  values(v_run_id,'archived_players','anonymise',v_checked,v_affected,
    case when v_checked=0 then 'skipped' when p_mode='dry_run' then 'would_process'
         when v_enforce_archive then 'processed' else 'enforcement_disabled' end,
    jsonb_build_object('completed_seasons',v_archive_seasons,
      'child_availability_names_anonymised',v_anonymised_children,
      'note','Player IDs remain to preserve attendance-history relationships'));
  v_summary := v_summary || jsonb_build_object('archived_players_eligible',v_checked,
    'archived_players_anonymised',v_affected,'availability_child_names_anonymised',v_anonymised_children);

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
$function$;
