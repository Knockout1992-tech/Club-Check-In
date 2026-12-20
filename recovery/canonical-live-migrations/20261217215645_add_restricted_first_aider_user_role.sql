
CREATE OR REPLACE FUNCTION public._verify_first_aider_session(supplied_credential text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_token_hash text;
BEGIN
 IF supplied_credential IS NULL OR supplied_credential !~ '^[0-9a-f]{64}$' THEN RETURN false; END IF;
 v_token_hash := encode(extensions.digest(convert_to(supplied_credential,'UTF8'),'sha256'),'hex');
 RETURN EXISTS (
  SELECT 1 FROM public.user_auth_sessions s
  JOIN public.approved_users u ON u.person_id=s.person_id AND u.active=true
  JOIN public.installations i ON i.installation_id=s.installation_id AND i.active=true
  JOIN public.installation_user_access a ON a.person_id=s.person_id AND a.installation_id=s.installation_id AND a.active=true
  JOIN public.user_role_assignments r ON r.person_id=s.person_id AND r.role_key='first_aider'
  WHERE s.token_hash=v_token_hash AND s.expires_at>now() AND s.revoked_at IS NULL
 );
END;
$function$;

DO $migration$
DECLARE f record; v_definition text;
BEGIN
 SELECT pg_get_functiondef(p.oid) INTO v_definition
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='public' AND p.proname='save_user_access_assignments';
 IF v_definition IS NULL THEN RAISE EXCEPTION 'save_user_access_assignments was not found'; END IF;
 v_definition := replace(v_definition,
   'x not in (''coach'', ''admin'')',
   'x not in (''coach'', ''admin'', ''first_aider'')');
 IF position('first_aider' in v_definition)=0 THEN RAISE EXCEPTION 'Could not safely update allowed role keys'; END IF;
 EXECUTE v_definition;

 FOR f IN SELECT p.oid,p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='public' AND p.proname IN (
 'add_first_aid_bag_content','delete_first_aid_master_content','get_first_aider_admin_data',
 'remove_first_aid_bag_content','save_first_aid_bag','save_first_aid_master_content',
 'save_first_aider','set_first_aid_bag_next_check_date','set_first_aider_active','update_first_aid_bag_content')
 LOOP
  v_definition:=pg_get_functiondef(f.oid);
  IF position('_verify_system_admin_pin(system_admin_pin)' in v_definition)=0 THEN
   RAISE EXCEPTION 'Expected System Admin verifier missing from %',f.proname;
  END IF;
  v_definition:=replace(v_definition,
   'not public._verify_system_admin_pin(system_admin_pin)',
   'not (public._verify_system_admin_pin(system_admin_pin) OR public._verify_first_aider_session(system_admin_pin))');
  v_definition:=replace(v_definition,
   'NOT public._verify_system_admin_pin(system_admin_pin)',
   'NOT (public._verify_system_admin_pin(system_admin_pin) OR public._verify_first_aider_session(system_admin_pin))');
  v_definition:=replace(v_definition,
   'if coalesce(v_must_change, false) then',
   'if coalesce(v_must_change, false) and not public._verify_first_aider_session(system_admin_pin) then');
  v_definition:=replace(v_definition,
   'IF coalesce(v_must_change, false) THEN',
   'IF coalesce(v_must_change, false) AND NOT public._verify_first_aider_session(system_admin_pin) THEN');
  EXECUTE v_definition;
 END LOOP;
END;
$migration$;
