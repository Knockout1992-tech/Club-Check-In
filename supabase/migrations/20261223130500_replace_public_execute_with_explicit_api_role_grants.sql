-- Replace PUBLIC-wide EXECUTE on the reviewed SECURITY DEFINER RPCs
-- with explicit grants to the three Supabase API roles currently relying on it.
-- No function body, owner, data, schema, or existing app-role capability changes.
-- Apply only after isolated PostgreSQL 17 rehearsal and regression tests.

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
BEGIN
  FOREACH v_signature IN ARRAY v_signatures
  LOOP
    v_oid := to_regprocedure(v_signature);

    IF v_oid IS NULL THEN
      RAISE EXCEPTION 'Expected function % is missing; aborting PUBLIC grant hardening',
        v_signature;
    END IF;

    IF NOT (SELECT p.prosecdef FROM pg_proc p WHERE p.oid = v_oid) THEN
      RAISE EXCEPTION 'Expected SECURITY DEFINER function %, refusing grant change',
        v_signature;
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM pg_proc AS p,
           LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) AS acl
      WHERE p.oid = v_oid
        AND acl.grantee = 0
        AND acl.privilege_type = 'EXECUTE'
    ) THEN
      RAISE EXCEPTION 'Expected PUBLIC EXECUTE on % is absent; review current ACL before proceeding',
        v_signature;
    END IF;
  END LOOP;

  FOREACH v_signature IN ARRAY v_signatures
  LOOP
    v_oid := to_regprocedure(v_signature);
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', v_oid::regprocedure);
    EXECUTE format(
      'GRANT EXECUTE ON FUNCTION %s TO anon, authenticated, service_role',
      v_oid::regprocedure
    );
  END LOOP;

  FOREACH v_signature IN ARRAY v_signatures
  LOOP
    v_oid := to_regprocedure(v_signature);

    IF EXISTS (
      SELECT 1
      FROM pg_proc AS p,
           LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) AS acl
      WHERE p.oid = v_oid
        AND acl.grantee = 0
        AND acl.privilege_type = 'EXECUTE'
    ) THEN
      RAISE EXCEPTION 'PUBLIC still has EXECUTE on % after hardening', v_signature;
    END IF;

    IF NOT has_function_privilege('anon', v_oid, 'EXECUTE')
       OR NOT has_function_privilege('authenticated', v_oid, 'EXECUTE')
       OR NOT has_function_privilege('service_role', v_oid, 'EXECUTE')
    THEN
      RAISE EXCEPTION 'A Supabase API role lost EXECUTE on %', v_signature;
    END IF;
  END LOOP;
END
$$;
