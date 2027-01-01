
CREATE OR REPLACE FUNCTION public._verify_system_admin_pin(p_pin text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v public.system_admin_credentials%rowtype;
    v_will_lock boolean := false;
BEGIN
    -- First-aider sessions use 64-character session tokens. These are
    -- verified by _verify_first_aider_session in the calling RPC's OR
    -- condition and must never count as failed System Admin PIN attempts.
    IF p_pin IS NOT NULL
       AND p_pin ~ '^[0-9a-f]{64}$'
       AND public._verify_first_aider_session(p_pin) THEN
        RETURN false;
    END IF;

    SELECT * INTO v
    FROM public.system_admin_credentials
    WHERE singleton = true
    FOR UPDATE;

    IF NOT FOUND OR (v.locked_until IS NOT NULL AND v.locked_until > now()) THEN
        INSERT INTO public.system_admin_audit_log
            (source_system, severity, event_type, outcome, actor_type, details)
        VALUES
            ('club_check_in', 'warning', 'pin_verification', 'blocked', 'system_admin',
             jsonb_build_object('reason', 'locked_or_unconfigured'));
        RETURN false;
    END IF;

    IF p_pin IS NOT NULL AND extensions.crypt(p_pin, v.pin_hash) = v.pin_hash THEN
        UPDATE public.system_admin_credentials
        SET failed_attempts = 0, locked_until = NULL
        WHERE singleton = true;

        INSERT INTO public.system_admin_audit_log
            (source_system, severity, event_type, outcome, actor_type)
        VALUES
            ('club_check_in', 'info', 'pin_verification', 'success', 'system_admin');
        RETURN true;
    END IF;

    v_will_lock := (v.failed_attempts + 1) >= 5;

    UPDATE public.system_admin_credentials
    SET failed_attempts = failed_attempts + 1,
        locked_until = CASE
            WHEN failed_attempts + 1 >= 5 THEN now() + interval '15 minutes'
            ELSE locked_until
        END
    WHERE singleton = true;

    INSERT INTO public.system_admin_audit_log
        (source_system, severity, event_type, outcome, actor_type, details)
    VALUES
        ('club_check_in',
         CASE WHEN v_will_lock THEN 'critical' ELSE 'warning' END,
         'pin_verification', 'failed', 'system_admin',
         jsonb_build_object('reason', CASE WHEN v_will_lock THEN 'five_failed_attempts' ELSE 'incorrect_pin' END));

    RETURN false;
END;
$function$;

-- Clear only the lockout caused by the confirmed session-token/PIN mix-up.
UPDATE public.system_admin_credentials
SET failed_attempts = 0,
    locked_until = NULL
WHERE singleton = true
  AND locked_until IS NOT NULL;

INSERT INTO public.system_admin_audit_log
    (source_system, severity, event_type, outcome, actor_type, details)
VALUES
    ('club_check_in', 'warning', 'system_admin_lockout_cleared', 'success', 'system_admin',
     jsonb_build_object('reason', 'first_aider_session_tokens_were_counted_as_failed_admin_pins'));
