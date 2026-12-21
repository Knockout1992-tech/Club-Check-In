-- Close the database backup and isolated restore work item using verified evidence.
-- The live evidence feed must no longer report this completed work as an accepted gap.

update public.system_admin_ideas
set status = 'completed',
    description = 'Completed and verified: encrypted daily backups of the live Supabase application database are uploaded successfully, integrity is checked through encryption/decryption verification, and artifacts are retained for 30 days. The latest backup run (#31) passed. The latest weekly isolated restore rehearsal (#29) also passed.',
    rationale = 'The live database backup and isolated restore controls have now been exercised successfully. The System Admin evidence feed reports the current backup and restore results as VERIFIED.',
    requirements = 'Completed evidence: backup run #31 succeeded, including database export, encryption/decryption integrity verification and encrypted artifact upload. Artifact retention is 30 days, with the latest artifact expiring 20 January 2027 at 12:16 UTC. Isolated restore rehearsal run #29 succeeded, restoring the tested application database into disposable PostgreSQL 17 and completing the reviewed migration checks.',
    constraints = 'Completion is limited to the tested application-database backup and isolated PostgreSQL restore scope. This does not demonstrate a complete replacement Supabase project rebuild, managed Auth or Storage recovery, Edge Function redeployment, production cutover or measured recovery time. Those remain explicit scope limitations, not a failure of the completed database backup/restore work.',
    dependencies = 'Verified live evidence: backup workflow run #31 (50798166992); isolated restore rehearsal run #29 (50785460210). System Admin Backups & Recovery displayed VERIFIED on 21 December 2026 at 12:16:25 UTC.',
    updated_at = now()
where title = 'Database backup and isolated restore verification';

do $function$
begin
  if not found then
    raise exception 'Expected Database backup and isolated restore verification idea was not found.';
  end if;
end
$function$;

create or replace function public.get_system_admin_assurance(p_system_admin_pin text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_tables jsonb;
  v_missing_rls integer;
  v_definer_unsafe integer;
  v_anon_table_grants integer;
  v_public_tables integer;
  v_anon_callable_definers integer;
  v_ideas jsonb;
  v_last_audit timestamptz;
begin
  if not public._verify_system_admin_pin(p_system_admin_pin) then return null; end if;

  select count(*) into v_public_tables
  from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relkind in ('r','p');

  select count(*) into v_missing_rls
  from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relkind in ('r','p') and not c.relrowsecurity;

  select count(*) into v_anon_table_grants
  from information_schema.role_table_grants g
  where g.grantee='anon' and g.table_schema='public'
    and g.privilege_type in ('SELECT','INSERT','UPDATE','DELETE');

  select count(*) into v_definer_unsafe
  from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.prosecdef
    and coalesce(array_to_string(p.proconfig,','),'') not like '%search_path=%';

  select count(*) into v_anon_callable_definers
  from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.prosecdef
    and has_function_privilege('anon',p.oid,'EXECUTE');

  select coalesce(jsonb_agg(jsonb_build_object(
    'table_name',c.relname,'rls_enabled',c.relrowsecurity,
    'force_rls',c.relforcerowsecurity
  ) order by c.relname),'[]'::jsonb) into v_tables
  from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relkind in ('r','p');

  select coalesce(jsonb_agg(to_jsonb(i) order by
    case i.status when 'in_progress' then 0 when 'ready' then 1 when 'idea' then 2 when 'parked' then 3 else 4 end,
    i.updated_at desc),'[]'::jsonb)
  into v_ideas from public.system_admin_ideas i;

  select max(occurred_at) into v_last_audit from public.system_admin_audit_log;

  insert into public.system_admin_audit_log(source_system,severity,event_type,outcome,actor_type,details)
  values('club_check_in','info','system_admin_assurance_viewed','success','system_admin',
    jsonb_build_object('public_tables',v_public_tables,'tables_without_rls',v_missing_rls,
      'unsafe_definer_search_path',v_definer_unsafe,'anon_table_grants',v_anon_table_grants));

  return jsonb_build_object(
    'checked_at',now(),
    'database',jsonb_build_object('public_tables',v_public_tables,'tables_without_rls',v_missing_rls,
      'anon_table_grants',v_anon_table_grants,'definer_without_explicit_search_path',v_definer_unsafe,
      'anon_executable_definer_functions',v_anon_callable_definers,'tables',v_tables),
    'ideas',v_ideas,
    'last_audit_event_at',v_last_audit,
    'known_gaps',jsonb_build_array(
      jsonb_build_object('key','club_approval','title','Club privacy and operational approval','status','external_dependency','detail','Final club approval remains outstanding.')
    )
  );
end;
$function$;
