-- Read-only postcondition checks for the two candidate grant-hardening migrations.
-- Run only against the disposable PostgreSQL 17 restore after applying both candidates.
-- This script performs no writes.

DO $$
DECLARE
  v_signature text;
  v_oid oid;
  v_signatures text[] := ARRAY[
    'public.add_manageable_user(text,text)',
    'public.add_manageable_user(text,text,text)',
    'public.add_player_to_attendance_register(bigint,text,text,text)',
    'public.change_access_code(text,text,text)',
    'public.create_player(text,text,text,boolean,text,text)',
    'public.get_attendance_register(bigint,text,text)',
    'public.get_manageable_users(text)',
    'public.get_session_history(text[],text,text)',
    'public.get_today_attendance_dashboard(date,text[],text,text)',
    'public.get_today_register_status(date,text,text,text)',
    'public.initialise_installation(text,text,text)',
    'public.open_attendance_register(date,text,text)',
    'public.rename_manageable_user(text,text,text)',
    'public.set_first_aid_bag_next_check_date(text,bigint,date)',
    'public.update_attendance(bigint,text,boolean,text)',
    'public.update_club_policy_content(text,jsonb)',
    'public.update_first_aid_bag_content(text,bigint,date,text,boolean,uuid)',
    'public.update_parent_retention_review_period(text,integer)',
    'public.update_season_planner_event_group_shared_v2(text,bigint[],bigint[],date,text,text,time without time zone,time without time zone,text,text,text,text)',
    'public.update_season_planner_event_group_shared_v3(text,bigint,bigint[],bigint[],date,text,text,time without time zone,time without time zone,text,text,text,text,boolean)',
    'public.verify_access_code_for_installation(text,text,text)',
    'public.verify_installation_access(text)'
  ];
  v_table text;
BEGIN
  FOREACH v_signature IN ARRAY v_signatures
  LOOP
    v_oid := to_regprocedure(v_signature);
    IF v_oid IS NULL THEN
      RAISE EXCEPTION 'Missing reviewed RPC: %', v_signature;
    END IF;
    IF EXISTS (
      SELECT 1
      FROM pg_proc AS p,
           LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) AS acl
      WHERE p.oid = v_oid
        AND acl.grantee = 0
        AND acl.privilege_type = 'EXECUTE'
    ) THEN
      RAISE EXCEPTION 'PUBLIC still has EXECUTE on %', v_signature;
    END IF;
    IF NOT has_function_privilege('anon', v_oid, 'EXECUTE')
       OR NOT has_function_privilege('authenticated', v_oid, 'EXECUTE')
       OR NOT has_function_privilege('service_role', v_oid, 'EXECUTE')
    THEN
      RAISE EXCEPTION 'An API role lost EXECUTE on %', v_signature;
    END IF;
    IF NOT (SELECT p.prosecdef FROM pg_proc p WHERE p.oid=v_oid) THEN
      RAISE EXCEPTION 'SECURITY DEFINER property changed on %', v_signature;
    END IF;
    IF NOT (SELECT p.proconfig @> ARRAY['search_path=""'] FROM pg_proc p WHERE p.oid=v_oid) THEN
      RAISE EXCEPTION 'Empty search_path setting missing on %', v_signature;
    END IF;
  END LOOP;

  FOREACH v_table IN ARRAY ARRAY['attendance_records','attendance_registers','players']
  LOOP
    IF NOT (SELECT c.relrowsecurity FROM pg_class c
            JOIN pg_namespace n ON n.oid=c.relnamespace
            WHERE n.nspname='public' AND c.relname=v_table) THEN
      RAISE EXCEPTION 'RLS disabled on public.%', v_table;
    END IF;

    IF EXISTS (SELECT 1 FROM pg_policy p
               JOIN pg_class c ON c.oid=p.polrelid
               JOIN pg_namespace n ON n.oid=c.relnamespace
               WHERE n.nspname='public' AND c.relname=v_table) THEN
      RAISE EXCEPTION 'Unexpected RLS policy on public.%', v_table;
    END IF;

    IF has_table_privilege('authenticated', 'public.'||v_table, 'SELECT')
       OR has_table_privilege('authenticated', 'public.'||v_table, 'INSERT')
       OR has_table_privilege('authenticated', 'public.'||v_table, 'UPDATE')
       OR has_table_privilege('authenticated', 'public.'||v_table, 'DELETE') THEN
      RAISE EXCEPTION 'Authenticated retains direct DML on public.%', v_table;
    END IF;

    IF NOT has_table_privilege('service_role', 'public.'||v_table, 'SELECT')
       OR NOT has_table_privilege('service_role', 'public.'||v_table, 'INSERT')
       OR NOT has_table_privilege('service_role', 'public.'||v_table, 'UPDATE')
       OR NOT has_table_privilege('service_role', 'public.'||v_table, 'DELETE') THEN
      RAISE EXCEPTION 'service_role direct access unexpectedly changed on public.%', v_table;
    END IF;
  END LOOP;

  IF NOT has_table_privilege('anon','public.age_groups','SELECT')
     OR NOT has_table_privilege('anon','public.seasons','SELECT')
     OR NOT has_table_privilege('anon','public.season_planner_periods','SELECT')
     OR NOT has_table_privilege('authenticated','public.season_planner_periods','SELECT') THEN
    RAISE EXCEPTION 'Existing reference-data SELECT grants have changed';
  END IF;
END
$$;

SELECT 'PASS: 22 RPC ACLs, three RPC-only table grants, RLS, search_path, service_role, and reference-data grants verified.' AS result;
