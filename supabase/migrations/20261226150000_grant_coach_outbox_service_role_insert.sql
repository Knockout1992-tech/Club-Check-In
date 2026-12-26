-- The Club Check-In manage_club_communications Edge Function and
-- notification dispatchers use the service-role Supabase client.
-- Explicit grants keep all three staff update queues operable.
GRANT INSERT ON TABLE public.coach_notification_outbox TO service_role;
GRANT INSERT, SELECT ON TABLE public.notification_events TO service_role;
GRANT INSERT, SELECT ON TABLE public.notification_deliveries TO service_role;
