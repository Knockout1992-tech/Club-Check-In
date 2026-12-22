-- Allow the Coach push dispatcher (service_role) to read the live
-- notification rule so it can honour Admin enable/disable settings.
grant select on table public.notification_rules to service_role;
