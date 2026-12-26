-- The Club Check-In manage_club_communications Edge Function uses the
-- service-role Supabase client to enqueue Coach, Coach dashboard and Admin
-- dashboard updates. These tables must be writable by service_role.
GRANT INSERT ON TABLE public.coach_notification_outbox TO service_role;
GRANT INSERT, SELECT ON TABLE public.notification_events TO service_role;
GRANT INSERT ON TABLE public.notification_deliveries TO service_role;
