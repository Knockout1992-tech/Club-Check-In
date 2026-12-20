-- Exercise the installed migration in a disposable PostgreSQL database.
-- Assertions intentionally target real trigger/function behavior, not source text.

create trigger test_capture_privacy_security_signal
after insert on public.system_admin_audit_log
for each row execute function public.capture_privacy_security_signal();

do $tests$
declare
    v_parent_id bigint;
    v_security_event_id uuid;
    v_critical_security_event_id uuid;
    v_security_alert_id bigint;
    v_parent_event_id uuid;
    v_admin_a_id uuid;
    v_delivery_id uuid;
    v_inbox jsonb;
    v_count integer;
    v_old_key text;
    v_new_key text;
    v_bag_id bigint;
    v_settings jsonb;
begin
    -- Parent-verification adapter: create once, then resolve when source changes.
    insert into public.match_parent_access(parent_name,verification_status)
    values ('Fixture Parent','pending') returning id into v_parent_id;

    select id into v_parent_event_id
      from public.notification_events
     where rule_key='admin_parent_verification'
       and source_type='match_parent_access'
       and source_id=v_parent_id::text;
    if v_parent_event_id is null then
        raise exception 'Pending parent verification did not create a notification event';
    end if;

    update public.match_parent_access
       set verification_status='approved',updated_at=now()
     where id=v_parent_id;
    if (select status from public.notification_events where id=v_parent_event_id) <> 'resolved' then
        raise exception 'Parent verification event was not resolved when source was approved';
    end if;

    -- Three actor-scoped Coach Admin PIN failures must create one security alert
    -- and one protected System Admin notification event.
    insert into public.system_admin_audit_log
        (source_system,severity,event_type,outcome,actor_type,actor_reference)
    values
        ('club_check_in','info','coach_admin_pin_verification','failed','system_admin','fixture-actor'),
        ('club_check_in','info','coach_admin_pin_verification','failed','system_admin','fixture-actor'),
        ('club_check_in','info','coach_admin_pin_verification','failed','system_admin','fixture-actor');

    select count(*) into v_count
      from public.privacy_security_alerts
     where source_event_type='coach_admin_pin_verification'
       and actor_reference='fixture-actor';
    if v_count <> 1 then
        raise exception 'Expected one deduplicated security alert after three failed Coach Admin PIN checks; got %',v_count;
    end if;

    select id into v_security_alert_id
      from public.privacy_security_alerts
     where source_event_type='coach_admin_pin_verification'
       and actor_reference='fixture-actor'
     order by id desc limit 1;

    select id into v_security_event_id
      from public.notification_events
     where rule_key='system_security_incident'
       and source_type='privacy_security_alerts'
       and source_id=v_security_alert_id::text
       and payload->>'severity'='high'
       and status='pending'
     order by created_at desc limit 1;
    if v_security_event_id is null then
        raise exception 'High-severity security alert did not create a notification event';
    end if;

    -- Escalate the same alert to critical. Only this milestone may bypass quiet hours.
    insert into public.system_admin_audit_log
        (source_system,severity,event_type,outcome,actor_type,actor_reference)
    values
        ('club_check_in','info','coach_admin_pin_verification','failed','system_admin','fixture-actor'),
        ('club_check_in','info','coach_admin_pin_verification','failed','system_admin','fixture-actor');

    select id into v_critical_security_event_id
      from public.notification_events
     where rule_key='system_security_incident'
       and source_type='privacy_security_alerts'
       and source_id=v_security_alert_id::text
       and payload->>'severity'='critical'
       and status='pending'
     order by created_at desc limit 1;
    if v_critical_security_event_id is null then
        raise exception 'Critical security escalation did not create its protected notification milestone';
    end if;

    -- Keep global quiet hours active all day. High-severity alerts are deferred;
    -- critical System Admin alerts bypass quiet hours immediately.
    update public.notification_global_settings
       set quiet_hours_enabled=true,
           quiet_hours_start=time '00:00',
           quiet_hours_end=time '23:59'
     where setting_key='quiet_hours';

    insert into public.user_role_assignments(person_id,role_key)
    values ('admin-a','admin'),('admin-b','admin'),('coach-c','coach');

    perform public.materialize_notification_dashboard_deliveries();

    select count(*) into v_count
      from public.notification_deliveries
     where event_id=v_security_event_id
       and recipient_role='system_admin'
       and recipient_id='system_admin'
       and channel='dashboard'
       and scheduled_for>now();
    if v_count <> 1 then
        raise exception 'High-severity System Admin alert was not deferred during quiet hours';
    end if;

    select count(*) into v_count
      from public.notification_deliveries
     where event_id=v_critical_security_event_id
       and recipient_role='system_admin'
       and recipient_id='system_admin'
       and channel='dashboard'
       and scheduled_for<=now();
    if v_count <> 1 then
        raise exception 'Critical System Admin alert did not bypass quiet hours into the protected workspace feed';
    end if;

    -- Disable quiet hours for a new parent event, then verify role-bound inbox
    -- isolation and read ownership across separate personal sessions.
    update public.notification_global_settings
       set quiet_hours_enabled=false
     where setting_key='quiet_hours';

    insert into public.match_parent_access(parent_name,verification_status)
    values ('Inbox Fixture Parent','pending') returning id into v_parent_id;

    select id into v_parent_event_id
      from public.notification_events
     where rule_key='admin_parent_verification'
       and source_type='match_parent_access'
       and source_id=v_parent_id::text;

    perform public.materialize_notification_dashboard_deliveries();

    select count(*) into v_count
      from public.notification_deliveries
     where event_id=v_parent_event_id
       and recipient_role='admin'
       and scheduled_for<=now();
    if v_count <> 2 then
        raise exception 'Expected one Admin delivery for each assigned Admin; got %',v_count;
    end if;

    insert into public.user_auth_sessions
        (person_id,installation_id,token_hash,expires_at)
    values
        ('admin-a','install-a',encode(extensions.digest(convert_to('token-a','UTF8'),'sha256'),'hex'),now()+interval '1 day'),
        ('admin-b','install-b',encode(extensions.digest(convert_to('token-b','UTF8'),'sha256'),'hex'),now()+interval '1 day'),
        ('coach-c','install-c',encode(extensions.digest(convert_to('token-c','UTF8'),'sha256'),'hex'),now()+interval '1 day');

    v_inbox := public.get_personal_notification_inbox('token-a','install-a');
    if jsonb_array_length(v_inbox->'notifications') <> 1 then
        raise exception 'Admin A did not receive exactly their own notification';
    end if;
    select (v_inbox->'notifications'->0->>'delivery_id')::uuid into v_delivery_id;

    v_inbox := public.get_personal_notification_inbox('token-b','install-b');
    if jsonb_array_length(v_inbox->'notifications') <> 1 then
        raise exception 'Admin B did not receive exactly their own notification';
    end if;

    v_inbox := public.get_personal_notification_inbox('token-c','install-c');
    if jsonb_array_length(v_inbox->'notifications') <> 0 then
        raise exception 'Coach received an Admin-only notification';
    end if;

    if not public.mark_personal_notification_read('token-a','install-a',v_delivery_id) then
        raise exception 'The owning Admin could not mark their notification as read';
    end if;
    if public.mark_personal_notification_read('token-b','install-b',v_delivery_id) then
        raise exception 'A different Admin was able to mark another person''s notification as read';
    end if;

    -- Event materialisation is idempotent: repeated runs must not duplicate
    -- an existing recipient/event/channel delivery.
    perform public.materialize_notification_dashboard_deliveries();
    select count(*) into v_count
      from public.notification_deliveries
     where event_id=v_parent_event_id and recipient_role='admin';
    if v_count <> 2 then
        raise exception 'Repeated materialisation duplicated Admin deliveries';
    end if;

    -- First-Aider due-date rescheduling and cancellation.
    insert into public.first_aid_bags(issued,next_check_due_date)
    values (true,(now() at time zone 'Europe/London')::date + 45)
    returning id into v_bag_id;

    perform public.plan_first_aid_notification_events();
    v_old_key := 'first-aid-bag:' || v_bag_id::text || ':due_soon:' ||
        ((now() at time zone 'Europe/London')::date + 45)::text;
    if not exists (select 1 from public.notification_events where event_key=v_old_key and status='scheduled') then
        raise exception 'First-Aider planner did not create the initial due-soon event';
    end if;

    update public.first_aid_bags
       set next_check_due_date=(now() at time zone 'Europe/London')::date + 90
     where id=v_bag_id;
    perform public.plan_first_aid_notification_events();

    v_new_key := 'first-aid-bag:' || v_bag_id::text || ':due_soon:' ||
        ((now() at time zone 'Europe/London')::date + 90)::text;
    if (select status from public.notification_events where event_key=v_old_key) <> 'cancelled' then
        raise exception 'Obsolete First-Aider milestone was not cancelled after rescheduling';
    end if;
    if not exists (select 1 from public.notification_events where event_key=v_new_key and status='scheduled') then
        raise exception 'Rescheduled First-Aider milestone was not created';
    end if;

    update public.first_aid_bags set issued=false where id=v_bag_id;
    perform public.plan_first_aid_notification_events();
    if (select status from public.notification_events where event_key=v_new_key) <> 'cancelled' then
        raise exception 'First-Aider milestone was not cancelled when the bag became inactive';
    end if;

    v_settings := public.get_notification_management_data('4321');
    if v_settings is null or jsonb_array_length(v_settings->'recent_events')=0 then
        raise exception 'PIN-protected System Admin view did not return the event ledger';
    end if;
end;
$tests$;

select 'notification database integration tests passed' as result;
