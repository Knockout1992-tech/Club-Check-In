-- Retain a PIN-verified view of completed monitoring alerts.
create or replace function public.list_privacy_security_alert_history(p_system_admin_pin text)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare v_rows jsonb;
begin
  if not public._verify_system_admin_pin(p_system_admin_pin) then return null; end if;
  select coalesce(
    jsonb_agg(to_jsonb(x) order by x.reviewed_at desc nulls last, x.last_seen_at desc),
    '[]'::jsonb
  )
  into v_rows
  from (
    select id, alert_type, severity, title, summary, status,
           source_system, source_event_type, event_count,
           first_seen_at, last_seen_at, reviewed_by, review_notes, reviewed_at
    from public.privacy_security_alerts
    where status in ('resolved','false_positive')
    order by reviewed_at desc nulls last, last_seen_at desc
    limit 200
  ) x;
  return jsonb_build_object('alerts', v_rows);
end;
$$;

revoke all on function public.list_privacy_security_alert_history(text) from public, anon, authenticated;
grant execute on function public.list_privacy_security_alert_history(text) to anon;