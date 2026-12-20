
CREATE OR REPLACE FUNCTION public.verify_installation_access(requested_installation_id text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_person_id text;
    v_known_installation boolean := false;
    v_installation_active boolean := false;
    v_user_active boolean := false;
BEGIN
    IF requested_installation_id IS NULL OR btrim(requested_installation_id) = '' THEN
        RETURN NULL;
    END IF;

    SELECT i.person_id, i.active, u.active
    INTO v_person_id, v_installation_active, v_user_active
    FROM public.installations i
    LEFT JOIN public.approved_users u ON u.person_id = i.person_id
    WHERE i.installation_id = btrim(requested_installation_id)
    LIMIT 1;

    v_known_installation := FOUND;

    IF NOT v_known_installation THEN
        RETURN NULL;
    END IF;

    IF NOT coalesce(v_installation_active,false) OR NOT coalesce(v_user_active,false) THEN
        INSERT INTO public.system_admin_audit_log
            (source_system,severity,event_type,outcome,actor_type,actor_reference,details)
        VALUES
            ('club_check_in','warning','installation_access_verification','denied',
             'installation',btrim(requested_installation_id),
             jsonb_build_object(
                'reason', CASE
                    WHEN NOT coalesce(v_installation_active,false) THEN 'installation_inactive'
                    ELSE 'approved_user_inactive'
                END
             ));
        RETURN NULL;
    END IF;

    UPDATE public.installations
    SET last_seen_at = now()
    WHERE installation_id = btrim(requested_installation_id);

    RETURN v_person_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.initialise_installation(
    supplied_code text,
    supplied_name text,
    supplied_installation_id text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    stored_hash text;
    matched_person_id text;
    existing_installation boolean;
    v_attempts public.installation_access_attempts%rowtype;
BEGIN
    IF supplied_code IS NULL OR btrim(supplied_code) = ''
       OR supplied_name IS NULL OR btrim(supplied_name) = ''
       OR supplied_installation_id IS NULL OR btrim(supplied_installation_id) = '' THEN
        RETURN NULL;
    END IF;

    INSERT INTO public.installation_access_attempts (installation_id)
    VALUES (supplied_installation_id)
    ON CONFLICT (installation_id) DO NOTHING;

    SELECT * INTO v_attempts
    FROM public.installation_access_attempts
    WHERE installation_id = supplied_installation_id
    FOR UPDATE;

    IF v_attempts.initial_locked_until IS NOT NULL THEN
        IF v_attempts.initial_locked_until > now() THEN
            INSERT INTO public.system_admin_audit_log
                (source_system,severity,event_type,outcome,actor_type,actor_reference,details)
            VALUES
                ('club_check_in','warning','installation_initialisation','blocked',
                 'installation',supplied_installation_id,
                 jsonb_build_object('reason','initialisation_locked'));
            RETURN 'LOCKED';
        END IF;

        UPDATE public.installation_access_attempts
        SET initial_failed_attempts=0,initial_locked_until=NULL,updated_at=now()
        WHERE installation_id=supplied_installation_id;
    END IF;

    SELECT initial_download_code_hash INTO stored_hash
    FROM public.club_settings WHERE id=1;

    IF stored_hash IS NULL THEN
        INSERT INTO public.system_admin_audit_log
            (source_system,severity,event_type,outcome,actor_type,actor_reference,details)
        VALUES
            ('club_check_in','error','installation_initialisation','blocked',
             'installation',supplied_installation_id,
             jsonb_build_object('reason','download_code_not_configured'));
        RETURN NULL;
    END IF;

    IF extensions.crypt(supplied_code,stored_hash) <> stored_hash THEN
        UPDATE public.installation_access_attempts
        SET initial_failed_attempts=initial_failed_attempts+1,
            initial_locked_until=CASE
                WHEN initial_failed_attempts+1>=5 THEN now()+interval '10 minutes'
                ELSE NULL
            END,
            updated_at=now()
        WHERE installation_id=supplied_installation_id
        RETURNING initial_locked_until INTO v_attempts.initial_locked_until;

        INSERT INTO public.system_admin_audit_log
            (source_system,severity,event_type,outcome,actor_type,actor_reference,details)
        VALUES
            ('club_check_in',
             CASE WHEN v_attempts.initial_locked_until IS NOT NULL THEN 'critical' ELSE 'warning' END,
             'installation_initialisation',
             CASE WHEN v_attempts.initial_locked_until IS NOT NULL THEN 'locked_out' ELSE 'failed' END,
             'installation',supplied_installation_id,
             jsonb_build_object('reason',CASE WHEN v_attempts.initial_locked_until IS NOT NULL THEN 'five_failed_download_codes' ELSE 'incorrect_download_code' END));

        IF v_attempts.initial_locked_until IS NOT NULL THEN
            RETURN 'LOCKED';
        END IF;
        RETURN NULL;
    END IF;

    UPDATE public.installation_access_attempts
    SET initial_failed_attempts=0,initial_locked_until=NULL,updated_at=now()
    WHERE installation_id=supplied_installation_id;

    SELECT person_id INTO matched_person_id
    FROM public.approved_users
    WHERE active=true AND lower(btrim(name))=lower(btrim(supplied_name))
    LIMIT 1;

    IF matched_person_id IS NULL THEN
        INSERT INTO public.system_admin_audit_log
            (source_system,severity,event_type,outcome,actor_type,actor_reference,details)
        VALUES
            ('club_check_in','warning','installation_initialisation','denied',
             'installation',supplied_installation_id,
             jsonb_build_object('reason','approved_user_not_found'));
        RETURN NULL;
    END IF;

    SELECT EXISTS(
        SELECT 1 FROM public.installations
        WHERE person_id=matched_person_id AND active=true
    ) INTO existing_installation;

    IF existing_installation THEN
        INSERT INTO public.system_admin_audit_log
            (source_system,severity,event_type,outcome,actor_type,actor_reference,details)
        VALUES
            ('club_check_in','warning','installation_initialisation','denied',
             'installation',supplied_installation_id,
             jsonb_build_object('reason','user_already_has_active_installation'));
        RETURN 'ALREADY_INSTALLED';
    END IF;

    INSERT INTO public.installations(installation_id,person_id,active,last_seen_at)
    VALUES(supplied_installation_id,matched_person_id,true,now());

    INSERT INTO public.system_admin_audit_log
        (source_system,severity,event_type,outcome,actor_type,actor_reference)
    VALUES
        ('club_check_in','info','installation_initialised','success',
         'installation',supplied_installation_id);

    RETURN matched_person_id;
END;
$function$;
