-- Dedicated System Admin inbox. The PIN-authenticated RPC is intentionally
-- separate from personal-user sessions so recipient_id='system_admin' is reachable.
create or replace function public.get_system_admin_notification_inbox(p_system_admin_pin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_notifications jsonb;
begin
    if not public._verify_system_admin_pin(p_system_admin_pin) then
        return jsonb_build_object('success',false,'message','A valid System Admin session is required.');
    end if;

    select coalesce(jsonb_agg(jsonb_build_object(
        'delivery_id', recent.id,
        'event_id', recent.event_id,
        'rule_key', recent.rule_key,
        'title', recent.title,
        'body', recent.body,
        'severity', coalesce(recent.payload->>'severity','info'),
        'is_test', coalesce(recent.payload->>'fingerprint','') like '%:club_check_in_test:%',
        'delivery_status', recent.delivery_status,
        'event_status', recent.event_status,
        'read_at', recent.read_at,
        'created_at', recent.created_at,
        'occurred_at', recent.occurred_at
    ) order by recent.occurred_at desc), '[]'::jsonb)
      into v_notifications
      from (
        select d.id, d.event_id, d.status as delivery_status, d.read_at,
               e.rule_key, e.title, e.body, e.payload, e.status as event_status,
               e.created_at, e.occurred_at
          from public.notification_deliveries d
          join public.notification_events e on e.id=d.event_id
         where d.recipient_id='system_admin'
           and d.recipient_role='system_admin'
           and d.channel='dashboard'
           and d.status in ('queued','sent','failed','skipped')
         order by e.occurred_at desc
         limit 200
      ) recent;

    insert into public.system_admin_audit_log
        (source_system,severity,event_type,outcome,actor_type)
    values ('club_check_in','info','system_admin_notification_inbox_opened','success','system_admin');

    return jsonb_build_object('success',true,'notifications',v_notifications);
end;
$function$;

create or replace function public.mark_system_admin_notifications_read(
    p_system_admin_pin text,
    p_delivery_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_updated integer := 0;
begin
    if not public._verify_system_admin_pin(p_system_admin_pin) then
        return jsonb_build_object('success',false,'message','A valid System Admin session is required.');
    end if;
    if p_delivery_ids is null or cardinality(p_delivery_ids)=0 then
        return jsonb_build_object('success',true,'updated',0);
    end if;
    update public.notification_deliveries d
       set read_at=coalesce(d.read_at,now()), updated_at=now()
     where d.id=any(p_delivery_ids)
       and d.recipient_id='system_admin'
       and d.recipient_role='system_admin'
       and d.channel='dashboard'
       and d.status in ('queued','sent','failed','skipped');
    get diagnostics v_updated = row_count;
    return jsonb_build_object('success',true,'updated',v_updated);
end;
$function$;

revoke all on function public.get_system_admin_notification_inbox(text) from public;
revoke all on function public.mark_system_admin_notifications_read(text,uuid[]) from public;
grant execute on function public.get_system_admin_notification_inbox(text) to anon, authenticated;
grant execute on function public.mark_system_admin_notifications_read(text,uuid[]) to anon, authenticated;
