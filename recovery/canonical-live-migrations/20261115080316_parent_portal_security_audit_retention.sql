
insert into public.retention_policies
(policy_key,record_type,retention_value,retention_unit,action,enabled,enforcement_enabled,notes)
values
('parent_portal_security_audit','Parent Portal Security & Access Audit',24,'months','delete',true,true,
 'Retain club-controlled Parent Portal security and access audit events for the configured number of months. Never record PIN values, PIN hashes or authentication tokens.')
on conflict (policy_key) do update
set record_type=excluded.record_type,
    retention_unit=excluded.retention_unit,
    action=excluded.action,
    notes=excluded.notes,
    updated_at=now();

do $migration$
declare
  v_def text;
  v_old text;
  v_new text;
begin
  v_def := pg_get_functiondef('public.run_retention_job(text)'::regprocedure);

  v_old := '  v_security_months integer;';
  v_new := '  v_security_months integer;
  v_parent_portal_months integer;
  v_parent_portal_checked integer;
  v_parent_portal_deleted integer;';
  if position(v_old in v_def)=0 then raise exception 'Could not locate retention variable declaration'; end if;
  v_def := replace(v_def,v_old,v_new);

  v_old := '  select coalesce((select retention_value from public.retention_policies where policy_key=''security_logs''),12) into v_security_months;';
  v_new := v_old || '
  select coalesce((select retention_value from public.retention_policies where policy_key=''parent_portal_security_audit''),24) into v_parent_portal_months;';
  if position(v_old in v_def)=0 then raise exception 'Could not locate security retention setting'; end if;
  v_def := replace(v_def,v_old,v_new);

  v_old := '  v_summary := v_summary || jsonb_build_object(''security_logs_checked'',v_checked,''security_logs_deleted'',v_affected);';
  v_new := v_old || '

  -- Parent Portal security and access audit events have their own configurable retention period.
  select count(*) into v_parent_portal_checked
  from public.system_admin_audit_log
  where source_system=''match_availability_parent_portal''
    and occurred_at < now() - make_interval(months => v_parent_portal_months);
  v_parent_portal_deleted := 0;
  if v_parent_portal_checked>0 and p_mode<>''dry_run'' and exists(
    select 1 from public.retention_policies
    where policy_key=''parent_portal_security_audit'' and enabled and enforcement_enabled
  ) then
    delete from public.system_admin_audit_log
    where source_system=''match_availability_parent_portal''
      and occurred_at < now() - make_interval(months => v_parent_portal_months);
    get diagnostics v_parent_portal_deleted = row_count;
  end if;
  insert into public.retention_audit_log(run_id,policy_key,action,records_checked,records_affected,outcome,details)
  values(v_run_id,''parent_portal_security_audit'',''delete'',v_parent_portal_checked,v_parent_portal_deleted,
    case when v_parent_portal_checked=0 then ''skipped''
         when p_mode=''dry_run'' then ''would_process''
         when exists(select 1 from public.retention_policies where policy_key=''parent_portal_security_audit'' and enabled and enforcement_enabled) then ''processed''
         else ''enforcement_disabled'' end,
    jsonb_build_object(''source_system'',''match_availability_parent_portal'',''retention_months'',v_parent_portal_months,
      ''scope'',''Parent Portal security and access audit events only''));
  v_summary := v_summary || jsonb_build_object(
    ''parent_portal_security_audit_checked'',v_parent_portal_checked,
    ''parent_portal_security_audit_deleted'',v_parent_portal_deleted
  );';
  if position(v_old in v_def)=0 then raise exception 'Could not locate security retention summary insertion point'; end if;
  v_def := replace(v_def,v_old,v_new);

  execute v_def;
end
$migration$;
