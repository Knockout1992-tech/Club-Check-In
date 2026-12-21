-- Read-only, PIN-gated notification health summary for the System Admin Overview.
-- Deliberately separate from get_notification_management_data(): opening the overview
-- must not write a "notification management opened" audit event.
create or replace function public.get_system_admin_notification_health(p_system_admin_pin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_result jsonb;
begin
    if not public._verify_system_admin_pin(p_system_admin_pin) then
        return null;
    end if;

    select jsonb_build_object(
        'checked_at', now(),
        'queued_count', (select count(*) from public.notification_deliveries where status='queued'),
        'failed_count', (select count(*) from public.notification_deliveries where status='failed'),
        'overdue_count', (select count(*) from public.notification_deliveries
                          where status='queued' and scheduled_for < now() - interval '15 minutes'),
        'sent_last_24h', (select count(*) from public.notification_deliveries
                          where status='sent' and sent_at >= now() - interval '24 hours'),
        'failed_last_24h', (select count(*) from public.notification_deliveries
                            where status='failed' and updated_at >= now() - interval '24 hours'),
        'pending_event_count', (select count(*) from public.notification_events
                                where status in ('pending','scheduled')),
        'overdue_event_count', (select count(*) from public.notification_events
                                where status in ('pending','scheduled')
                                  and scheduled_for < now() - interval '15 minutes'),
        'oldest_queued_at', (select min(scheduled_for) from public.notification_deliveries where status='queued'),
        'latest_delivery_at', (select max(coalesce(sent_at,updated_at)) from public.notification_deliveries)
    ) into v_result;

    return v_result;
end;
$function$;

revoke all on function public.get_system_admin_notification_health(text) from public;
grant execute on function public.get_system_admin_notification_health(text) to anon, authenticated;
