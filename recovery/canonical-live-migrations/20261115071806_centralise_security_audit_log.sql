ALTER TABLE public.system_admin_audit_log
  ADD COLUMN IF NOT EXISTS source_system text NOT NULL DEFAULT 'club_check_in',
  ADD COLUMN IF NOT EXISTS severity text NOT NULL DEFAULT 'info',
  ADD COLUMN IF NOT EXISTS actor_type text,
  ADD COLUMN IF NOT EXISTS actor_reference text,
  ADD COLUMN IF NOT EXISTS request_id text;

CREATE INDEX IF NOT EXISTS idx_system_admin_audit_log_occurred_at
  ON public.system_admin_audit_log (occurred_at DESC);

CREATE INDEX IF NOT EXISTS idx_system_admin_audit_log_source_event
  ON public.system_admin_audit_log (source_system, event_type, occurred_at DESC);

-- The audit log remains inaccessible to browser roles. Edge Functions using
-- the service role can write events; the protected System Admin interface
-- will later receive a narrow read-only route.
ALTER TABLE public.system_admin_audit_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.system_admin_audit_log FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.verify_access_code_for_installation(
    supplied_code text,
    code_type text,
    supplied_installation_id text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    stored_hash text;
    v_attempts public.installation_access_attempts%rowtype;
    v_locked boolean := false;
BEGIN
    IF supplied_code IS NULL
       OR code_type IS NULL
       OR code_type NOT IN ('coach', 'senior')
       OR supplied_installation_id IS NULL
       OR btrim(supplied_installation_id) = '' THEN
        RETURN false;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.installations
        WHERE installation_id = supplied_installation_id
          AND active = true
    ) THEN
        RETURN false;
    END IF;

    INSERT INTO public.installation_access_attempts (installation_id)
    VALUES (supplied_installation_id)
    ON CONFLICT (installation_id) DO NOTHING;

    SELECT *
    INTO v_attempts
    FROM public.installation_access_attempts
    WHERE installation_id = supplied_installation_id
    FOR UPDATE;

    IF v_attempts.pin_locked_at IS NOT NULL THEN
        INSERT INTO public.system_admin_audit_log
            (source_system, severity, event_type, outcome, actor_type, actor_reference, details)
        VALUES
            ('club_check_in', 'warning', 'coach_admin_pin_verification',
             'blocked', 'installation', supplied_installation_id,
             jsonb_build_object('role', code_type, 'reason', 'installation_pin_locked'));
        RETURN false;
    END IF;

    IF code_type = 'coach' THEN
        SELECT coach_access_code_hash INTO stored_hash
        FROM public.club_settings WHERE id = 1;
    ELSE
        SELECT senior_access_code_hash INTO stored_hash
        FROM public.club_settings WHERE id = 1;
    END IF;

    IF stored_hash IS NULL THEN
        INSERT INTO public.system_admin_audit_log
            (source_system, severity, event_type, outcome, actor_type, actor_reference, details)
        VALUES
            ('club_check_in', 'error', 'coach_admin_pin_verification',
             'blocked', 'installation', supplied_installation_id,
             jsonb_build_object('role', code_type, 'reason', 'access_code_not_configured'));
        RETURN false;
    END IF;

    IF extensions.crypt(supplied_code, stored_hash) = stored_hash THEN
        UPDATE public.installation_access_attempts
        SET pin_failed_attempts = 0, updated_at = now()
        WHERE installation_id = supplied_installation_id;

        INSERT INTO public.system_admin_audit_log
            (source_system, severity, event_type, outcome, actor_type, actor_reference, details)
        VALUES
            ('club_check_in', 'info', 'coach_admin_pin_verification',
             'success', 'installation', supplied_installation_id,
             jsonb_build_object('role', code_type));
        RETURN true;
    END IF;

    UPDATE public.installation_access_attempts
    SET
        pin_failed_attempts = pin_failed_attempts + 1,
        pin_locked_at = CASE
            WHEN pin_failed_attempts + 1 >= 5 THEN now()
            ELSE NULL
        END,
        updated_at = now()
    WHERE installation_id = supplied_installation_id
    RETURNING pin_locked_at IS NOT NULL INTO v_locked;

    INSERT INTO public.system_admin_audit_log
        (source_system, severity, event_type, outcome, actor_type, actor_reference, details)
    VALUES
        ('club_check_in',
         CASE WHEN v_locked THEN 'critical' ELSE 'warning' END,
         'coach_admin_pin_verification',
         CASE WHEN v_locked THEN 'locked_out' ELSE 'failed' END,
         'installation',
         supplied_installation_id,
         jsonb_build_object(
             'role', code_type,
             'reason', CASE WHEN v_locked THEN 'five_failed_attempts' ELSE 'incorrect_pin' END
         ));

    RETURN false;
END;
$function$;