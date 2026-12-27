-- Service-role access required by Club Communications update queues.
GRANT INSERT ON TABLE public.coach_notification_outbox TO service_role;
GRANT INSERT, SELECT ON TABLE public.notification_events TO service_role;
GRANT INSERT, SELECT ON TABLE public.notification_deliveries TO service_role;

-- coach_notification_outbox.id is BIGSERIAL; INSERT also needs sequence USAGE.
GRANT USAGE, SELECT ON SEQUENCE public.coach_notification_outbox_id_seq TO service_role;

-- Dispatchers update delivery state after processing push attempts.
GRANT UPDATE ON TABLE public.notification_deliveries TO service_role;
