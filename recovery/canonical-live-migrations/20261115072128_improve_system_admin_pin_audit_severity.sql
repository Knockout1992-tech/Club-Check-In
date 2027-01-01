CREATE OR REPLACE FUNCTION public._verify_system_admin_pin(p_pin text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v public.system_admin_credentials%rowtype;
    v_will_lock boolean := false;
BEGIN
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