
CREATE OR REPLACE FUNCTION public.get_retention_admin_data(system_admin_pin text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE p jsonb; r jsonb; c jsonb; a jsonb; m boolean; pc jsonb;
BEGIN
    IF NOT public._verify_system_admin_pin(system_admin_pin) THEN
        RETURN NULL;
    END IF;
    SELECT must_change_pin INTO m FROM public.system_admin_credentials WHERE singleton=true;
    SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.policy_key),'[]'::jsonb) INTO p FROM public.retention_policies x;
    SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.id DESC),'[]'::jsonb) INTO r FROM
      (SELECT id,started_at,completed_at,run_mode,status,summary,error_message FROM public.retention_runs ORDER BY id DESC LIMIT 20) x;
    SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.id DESC),'[]'::jsonb) INTO c FROM
      (SELECT id,policy_key,changed_at,old_values,new_values FROM public.retention_policy_change_log ORDER BY id DESC LIMIT 30) x;
    SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.id DESC),'[]'::jsonb) INTO a FROM
      (SELECT id,occurred_at,event_type,outcome,details FROM public.system_admin_audit_log ORDER BY id DESC LIMIT 50) x;
    SELECT content INTO pc FROM public.club_policy_content WHERE singleton=true;
    INSERT INTO public.system_admin_audit_log(source_system,severity,event_type,outcome,actor_type)
    VALUES('club_check_in','info','retention_admin_opened','success','system_admin');
    RETURN jsonb_build_object('policies',p,'runs',r,'changes',c,'audit',a,'must_change_pin',m,'policy_content',pc);
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_system_admin_audit_log(supplied_pin text, requested_limit integer DEFAULT 100)
RETURNS TABLE(id bigint, occurred_at timestamptz, source_system text, severity text, event_type text, outcome text, actor_type text, actor_reference text, details jsonb)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE safe_limit integer;
BEGIN
    IF NOT public._verify_system_admin_pin(supplied_pin) THEN
        RETURN;
    END IF;
    safe_limit := LEAST(GREATEST(COALESCE(requested_limit,100),1),200);
    RETURN QUERY
    SELECT l.id,l.occurred_at,l.source_system,l.severity,l.event_type,l.outcome,l.actor_type,l.actor_reference,l.details
    FROM public.system_admin_audit_log l
    ORDER BY l.occurred_at DESC,l.id DESC
    LIMIT safe_limit;
END;
$function$;

CREATE OR REPLACE FUNCTION public.change_system_admin_pin(current_system_admin_pin text, new_system_admin_pin text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    IF NOT public._verify_system_admin_pin(current_system_admin_pin) THEN
        RETURN false;
    END IF;
    IF new_system_admin_pin IS NULL
       OR new_system_admin_pin !~ '^[0-9]{4}$'
       OR new_system_admin_pin IN ('1111','1234','0000','2222','3333','4444','5555','6666','7777','8888','9999') THEN
        RAISE EXCEPTION 'Choose a new four-digit PIN. Avoid obvious sequences or repeated digits.';
    END IF;
    UPDATE public.system_admin_credentials
    SET pin_hash=extensions.crypt(new_system_admin_pin,extensions.gen_salt('bf',12)),
        must_change_pin=false,failed_attempts=0,locked_until=NULL,updated_at=now()
    WHERE singleton=true;
    INSERT INTO public.system_admin_audit_log(source_system,severity,event_type,outcome,actor_type)
    VALUES('club_check_in','info','system_admin_pin_changed','success','system_admin');
    RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.run_retention_admin_check(system_admin_pin text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE m boolean; result jsonb;
BEGIN
    IF NOT public._verify_system_admin_pin(system_admin_pin) THEN
        RETURN NULL;
    END IF;
    SELECT must_change_pin INTO m FROM public.system_admin_credentials WHERE singleton=true;
    IF m THEN RAISE EXCEPTION 'Change the temporary System Admin PIN before running checks'; END IF;
    result:=public.run_retention_job('dry_run');
    INSERT INTO public.system_admin_audit_log(source_system,severity,event_type,outcome,actor_type,details)
    VALUES('club_check_in','info','retention_dry_run','success','system_admin',jsonb_build_object('result',result));
    RETURN result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_retention_enforcement(system_admin_pin text, requested_policy_key text, requested_enforcement boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE v public.retention_policies%rowtype; m boolean;
BEGIN
    IF NOT public._verify_system_admin_pin(system_admin_pin) THEN
        RETURN NULL;
    END IF;
    SELECT must_change_pin INTO m FROM public.system_admin_credentials WHERE singleton=true;
    IF m THEN RAISE EXCEPTION 'Change the temporary System Admin PIN before changing enforcement settings'; END IF;
    UPDATE public.retention_policies
    SET enforcement_enabled=requested_enforcement,policy_version=policy_version+1,updated_at=now(),updated_by='system_admin'
    WHERE policy_key=requested_policy_key RETURNING * INTO v;
    IF NOT FOUND THEN RAISE EXCEPTION 'Retention policy not found'; END IF;
    INSERT INTO public.system_admin_audit_log(source_system,severity,event_type,outcome,actor_type,details)
    VALUES('club_check_in','info','retention_enforcement_changed','success','system_admin',
           jsonb_build_object('policy_key',requested_policy_key,'enabled',requested_enforcement));
    RETURN to_jsonb(v);
END;
$function$;

CREATE OR REPLACE FUNCTION public.update_club_policy_content(system_admin_pin text, requested_content jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE new_content jsonb;
BEGIN
    IF NOT public._verify_system_admin_pin(system_admin_pin) THEN
        RETURN NULL;
    END IF;
    IF jsonb_typeof(requested_content)<>'object' THEN RAISE EXCEPTION 'Policy content must be an object'; END IF;
    IF length(coalesce(requested_content->>'document_owner',''))>200
       OR length(coalesce(requested_content->>'approval_status',''))>200
       OR length(coalesce(requested_content->>'draft_notice',''))>1000
       OR length(coalesce(requested_content->>'privacy_contact',''))>1000
       OR length(coalesce(requested_content->>'review_frequency',''))>500
       OR length(coalesce(requested_content->>'next_review',''))>300
       OR length(coalesce(requested_content->>'controller_description',''))>1000
       OR length(coalesce(requested_content->>'rights_contact_instruction',''))>500
       OR length(coalesce(requested_content->>'incident_contact_instruction',''))>500 THEN
       RAISE EXCEPTION 'One or more policy fields exceed the permitted length';
    END IF;
    IF jsonb_typeof(requested_content->'roles')<>'array' OR jsonb_array_length(requested_content->'roles')>12 THEN
       RAISE EXCEPTION 'Enter up to 12 responsibility rows';
    END IF;
    IF EXISTS(SELECT 1 FROM jsonb_array_elements(requested_content->'roles') x
       WHERE jsonb_typeof(x)<>'object' OR length(coalesce(x->>'role',''))=0
       OR length(coalesce(x->>'role',''))>100 OR length(coalesce(x->>'responsibility',''))>600) THEN
       RAISE EXCEPTION 'Check the role names and responsibility wording';
    END IF;
    IF jsonb_typeof(requested_content->'access_roles')<>'array' OR jsonb_array_length(requested_content->'access_roles')>10 THEN
       RAISE EXCEPTION 'Enter up to 10 access-role descriptions';
    END IF;
    IF EXISTS(SELECT 1 FROM jsonb_array_elements(requested_content->'access_roles') x
       WHERE jsonb_typeof(x)<>'object' OR length(coalesce(x->>'role',''))=0
       OR length(coalesce(x->>'role',''))>100 OR length(coalesce(x->>'description',''))>500) THEN
       RAISE EXCEPTION 'Check the access-role names and descriptions';
    END IF;
    UPDATE public.club_policy_content SET content=requested_content,updated_at=now(),updated_by='system_admin'
    WHERE singleton=true RETURNING content INTO new_content;
    INSERT INTO public.system_admin_audit_log(source_system,severity,event_type,outcome,actor_type,details)
    VALUES('club_check_in','info','club_policy_content_updated','success','system_admin',jsonb_build_object('updated_at',now()));
    RETURN jsonb_build_object('content',new_content,'updated_at',now());
END;
$function$;

CREATE OR REPLACE FUNCTION public.update_retention_policy(system_admin_pin text, requested_policy_key text, requested_retention_value integer, requested_retention_unit text, requested_enabled boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE oldrow public.retention_policies%rowtype; newrow public.retention_policies%rowtype;
BEGIN
    IF NOT public._verify_system_admin_pin(system_admin_pin) THEN
        RETURN NULL;
    END IF;
    IF requested_retention_value IS NULL OR requested_retention_value<0 OR requested_retention_value>120 THEN
       RAISE EXCEPTION 'Retention value must be between 0 and 120';
    END IF;
    IF requested_retention_unit IS NULL OR length(trim(requested_retention_unit))<2 OR length(trim(requested_retention_unit))>80 THEN
       RAISE EXCEPTION 'Invalid retention unit';
    END IF;
    SELECT * INTO oldrow FROM public.retention_policies WHERE policy_key=requested_policy_key FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Retention policy not found'; END IF;
    UPDATE public.retention_policies
    SET retention_value=requested_retention_value,retention_unit=trim(requested_retention_unit),enabled=requested_enabled,
        policy_version=policy_version+1,updated_at=now(),updated_by='system_admin'
    WHERE policy_key=requested_policy_key RETURNING * INTO newrow;
    INSERT INTO public.system_admin_audit_log(source_system,severity,event_type,outcome,actor_type,details)
    VALUES('club_check_in','info','retention_policy_updated','success','system_admin',jsonb_build_object('policy_key',requested_policy_key));
    RETURN to_jsonb(newrow);
END;
$function$;
