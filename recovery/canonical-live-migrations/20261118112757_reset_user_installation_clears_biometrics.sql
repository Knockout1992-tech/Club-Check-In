CREATE OR REPLACE FUNCTION public.reset_installation(
    current_senior_code text,
    requested_person_id text,
    supplied_installation_id text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_actor_person_id text;
    v_actor_name text;
    v_target_name text;
    v_protected boolean;
    v_installation_ids text[];
    v_installation_id text;
BEGIN
    IF current_senior_code IS NULL OR btrim(current_senior_code) = ''
       OR requested_person_id IS NULL OR btrim(requested_person_id) = ''
       OR supplied_installation_id IS NULL OR btrim(supplied_installation_id) = '' THEN
        RETURN false;
    END IF;

    IF NOT public.verify_access_code(current_senior_code, 'senior') THEN
        RETURN false;
    END IF;

    v_actor_person_id := public.get_authenticated_person_id(
        current_senior_code, 'senior', supplied_installation_id
    );

    IF v_actor_person_id IS NULL THEN
        RETURN false;
    END IF;

    SELECT u.name
      INTO v_actor_name
      FROM public.approved_users u
      JOIN public.user_role_assignments r ON r.person_id = u.person_id
     WHERE u.person_id = v_actor_person_id
       AND u.active = true
       AND r.role_key = 'admin'
     LIMIT 1;

    IF v_actor_name IS NULL THEN
        RETURN false;
    END IF;

    SELECT u.name, u.protected_user
      INTO v_target_name, v_protected
      FROM public.approved_users u
     WHERE u.person_id = btrim(requested_person_id)
     FOR UPDATE;

    IF NOT FOUND OR coalesce(v_protected, true) THEN
        RETURN false;
    END IF;

    SELECT coalesce(
        array_agg(i.installation_id ORDER BY i.installation_id),
        ARRAY[]::text[]
    )
      INTO v_installation_ids
      FROM public.installations i
     WHERE i.person_id = btrim(requested_person_id)
       AND i.active = true;

    -- Deactivate all biometrics for this user so none can be reused
    -- after the installation is re-registered.
    UPDATE public.club_checkin_passkeys
       SET active = false
     WHERE person_id = btrim(requested_person_id)
       AND active = true;

    -- Revoke existing authenticated sessions for this user.
    UPDATE public.user_auth_sessions
       SET revoked_at = now()
     WHERE person_id = btrim(requested_person_id)
       AND revoked_at IS NULL;

    -- Remove this user's access links to all their installations.
    UPDATE public.installation_user_access
       SET active = false
     WHERE person_id = btrim(requested_person_id)
       AND active = true;

    UPDATE public.installations
       SET active = false,
           last_seen_at = now()
     WHERE person_id = btrim(requested_person_id)
       AND active = true;

    FOREACH v_installation_id IN ARRAY v_installation_ids LOOP
        INSERT INTO public.system_admin_audit_log (
            source_system, severity, event_type, outcome,
            actor_type, actor_reference, details
        )
        VALUES (
            'club_check_in',
            'info',
            'Set inactive installation',
            'success',
            'approved_user',
            v_actor_person_id,
            jsonb_build_object(
                'action', 'Reset user installation',
                'actor_name', v_actor_name,
                'actor_person_id', v_actor_person_id,
                'actor_installation_id', btrim(supplied_installation_id),
                'target_name', v_target_name,
                'target_person_id', btrim(requested_person_id),
                'installation_id', v_installation_id
            )
        );
    END LOOP;

    INSERT INTO public.system_admin_audit_log (
        source_system, severity, event_type, outcome,
        actor_type, actor_reference, details
    )
    VALUES (
        'club_check_in',
        'info',
        'Reset user installation',
        'success',
        'approved_user',
        v_actor_person_id,
        jsonb_build_object(
            'actor_name', v_actor_name,
            'actor_person_id', v_actor_person_id,
            'actor_installation_id', btrim(supplied_installation_id),
            'target_name', v_target_name,
            'target_person_id', btrim(requested_person_id),
            'deactivated_installation_ids', to_jsonb(v_installation_ids),
            'deactivated_installation_count', cardinality(v_installation_ids),
            'deactivated_passkeys', true,
            'revoked_sessions', true
        )
    );

    DELETE FROM public.installation_access_attempts
     WHERE installation_id IN (
        SELECT i.installation_id
          FROM public.installations i
         WHERE i.person_id = btrim(requested_person_id)
     );

    RETURN true;
END;
$function$;