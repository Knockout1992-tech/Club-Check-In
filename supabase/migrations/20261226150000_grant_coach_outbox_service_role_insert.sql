-- Persist the service-role permissions required by notification queueing and dispatch.
GRANT INSERT ON TABLE public.coach_notification_outbox TO service_role;
GRANT INSERT, SELECT ON TABLE public.notification_events TO service_role;
GRANT INSERT, SELECT, UPDATE ON TABLE public.notification_deliveries TO service_role;

-- coach_notification_outbox.id is BIGSERIAL; INSERT requires sequence USAGE.
GRANT USAGE, SELECT ON SEQUENCE public.coach_notification_outbox_id_seq TO service_role;
