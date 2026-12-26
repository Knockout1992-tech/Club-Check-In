-- Service-role access required by the Club Communications update queues
-- and their Coach/Admin dispatch pipelines.
GRANT INSERT ON TABLE public.coach_notification_outbox TO service_role;
GRANT INSERT, SELECT ON TABLE public.notification_events TO service_role;
GRANT INSERT, SELECT ON TABLE public.notification_deliveries TO service_role;
