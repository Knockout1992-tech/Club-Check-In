CREATE OR REPLACE FUNCTION public.get_system_admin_audit_log(
    supplied_pin text,
    requested_limit integer DEFAULT 100
)
RETURNS TABLE (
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
        RAISE EXCEPTION 'System Administrator access denied';
    END IF;

    safe_limit := LEAST(GREATEST(COALESCE(requested_limit, 100), 1), 200);

    RETURN QUERY
    SELECT
        l.id, l.occurred_at, l.source_system, l.severity,
        l.event_type, l.outcome, l.actor_type, l.actor_reference, l.details
    FROM public.system_admin_audit_log AS l
    ORDER BY l.occurred_at DESC, l.id DESC
    LIMIT safe_limit;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_system_admin_audit_log(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_system_admin_audit_log(text, integer) TO anon, authenticated;