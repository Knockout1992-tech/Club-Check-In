REVOKE EXECUTE ON FUNCTION public.auto_close_attendance_registers(date) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.create_attendance_history_snapshot(bigint) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.submit_attendance_register(bigint) FROM PUBLIC, anon, authenticated;