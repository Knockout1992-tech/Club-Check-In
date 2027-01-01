CREATE OR REPLACE FUNCTION public.get_system_admin_audit_log_page(
    supplied_pin text,
    requested_limit integer DEFAULT 201,
    before_occurred_at timestamptz DEFAULT NULL,
    before_id bigint DEFAULT NULL
)
RETURNS TABLE(
    reference_number text,
    id bigint,
    occurred_at timestamptz,
    source_system text,
    severity text,
    event_type text,
    outcome text,
    actor_type text,
    actor_reference text,
    details jsonb
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    safe_limit integer;
BEGIN
    IF NOT public._verify_system_admin_pin(supplied_pin) THEN
        RETURN;
    END IF;

    IF (before_occurred_at IS NULL) <> (before_id IS NULL) THEN
        RETURN;
    END IF;

    safe_limit := LEAST(GREATEST(COALESCE(requested_limit, 201), 1), 201);

    RETURN QUERY
    SELECT
        'SEC-' || lpad(l.id::text, 8, '0'),
        l.id,
        l.occurred_at,
        l.source_system,
        l.severity,
        l.event_type,
        l.outcome,
        l.actor_type,
        l.actor_reference,
        l.details
    FROM public.system_admin_audit_log AS l
    WHERE before_occurred_at IS NULL
       OR (l.occurred_at, l.id) < (before_occurred_at, before_id)
    ORDER BY l.occurred_at DESC, l.id DESC
    LIMIT safe_limit;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_system_admin_audit_log_page(text, integer, timestamptz, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_system_admin_audit_log_page(text, integer, timestamptz, bigint) TO anon, authenticated;