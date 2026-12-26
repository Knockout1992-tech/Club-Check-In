-- The Club Check-In manage_club_communications Edge Function uses the
-- service-role Supabase client to enqueue Coach update notifications.
-- Without INSERT, PostgREST rejects the outbox write with SQLSTATE 42501.
GRANT INSERT ON TABLE public.coach_notification_outbox TO service_role;
