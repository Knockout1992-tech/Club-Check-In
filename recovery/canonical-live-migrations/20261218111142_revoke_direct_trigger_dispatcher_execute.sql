-- Trigger functions are invoked by PostgreSQL's trigger mechanism, not by
-- direct PostgREST RPC calls. Remove the default PUBLIC EXECUTE grant while
-- preserving the existing trigger binding and SECURITY DEFINER execution.

REVOKE ALL
ON FUNCTION public.dispatch_coach_notification_outbox()
FROM PUBLIC, anon, authenticated;
