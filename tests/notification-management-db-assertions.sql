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
    v_queued_event_id uuid;
    v_queued_delivery_id uuid;
    v_future_event_id uuid;
    v_future_delivery_id uuid;
    v_inbox jsonb;
    v_system_admin_inbox jsonb;
    v_system_admin_delivery_id uuid;
    v_count integer;
    v_old_key text;
    v_new_key text;
    v_bag_id bigint;
    v_bag_due_soon bigint;
    v_settings jsonb;
    v_health jsonb;
    v_health_event uuid;
    v_health_queued uuid;
    v_health_failed uuid;
    v_item_approaching bigint;
    v_item_expired bigint;
    v_item_remains_expired bigint;
    v_item_no_date bigint;
    v_item_damaged bigint;
    v_item_missing bigint;
    v_item_approaching_late bigint;
    v_privacy_pdr bigint;
    v_privacy_compliance bigint;
    v_privacy_inventory bigint;
    v_retry_id uuid;
    v_outbox_count integer;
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

    -- Demonstration audit sources must not create production security alerts.
    insert into public.system_admin_audit_log
        (source_system,severity,event_type,outcome,actor_type,actor_reference)
    values
        ('club_check_in_test','info','coach_admin_pin_verification','failed','system_admin','test-only-actor'),
        ('club_check_in_test','info','coach_admin_pin_verification','failed','system_admin','test-only-actor'),
        ('club_check_in_test','info','coach_admin_pin_verification','failed','system_admin','test-only-actor');
    if exists (select 1 from public.privacy_security_alerts where source_system='club_check_in_test') then
        raise exception 'Test-origin audit events created production security alerts';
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

    -- System Admin must have a separate PIN-authenticated inbox for the protected stream.
    v_system_admin_inbox := public.get_system_admin_notification_inbox('4321');
    if coalesce((v_system_admin_inbox->>'success')::boolean,false) is not true
       or jsonb_array_length(v_system_admin_inbox->'notifications') < 1 then
        raise exception 'System Admin inbox did not return the protected dashboard notifications';
    end if;
    select (item->>'delivery_id')::uuid into v_system_admin_delivery_id
      from jsonb_array_elements(v_system_admin_inbox->'notifications') item
     where item->>'rule_key'='system_security_incident' limit 1;
    if v_system_admin_delivery_id is null then
        raise exception 'System Admin inbox did not include a security notification delivery';
    end if;
    if not coalesce((public.mark_system_admin_notifications_read('4321',array[v_system_admin_delivery_id])->>'success')::boolean,false) then
        raise exception 'System Admin could not mark their own notification as read';
    end if;
    if coalesce((public.get_system_admin_notification_inbox('wrong-pin')->>'success')::boolean,true) then
        raise exception 'System Admin inbox accepted an invalid PIN';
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

    insert into public.approved_users(person_id,active)
    values ('admin-a',true),('admin-b',true),('coach-c',true);
    insert into public.installations(installation_id,person_id,active)
    values ('install-a','admin-a',true),('install-b','admin-b',true),('install-c','coach-c',true);
    insert into public.installation_user_access(person_id,installation_id,active)
    values ('admin-a','install-a',true),('admin-b','install-b',true),('coach-c','install-c',true);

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

    -- A second approved person can use an installation they are explicitly
    -- linked to, even when another person owns that installation.
    insert into public.installation_user_access(person_id,installation_id,active)
    values ('admin-b','install-a',true);
    insert into public.user_auth_sessions
        (person_id,installation_id,token_hash,expires_at)
    values ('admin-b','install-a',encode(extensions.digest(convert_to('token-b-shared','UTF8'),'sha256'),'hex'),now()+interval '1 day');

    v_inbox := public.get_personal_notification_inbox('token-b-shared','install-a');
    if jsonb_array_length(v_inbox->'notifications') <> 1 then
        raise exception 'Linked Admin could not access their own inbox on an installation owned by another person';
    end if;
    if v_inbox->'notifications'->0->>'delivery_id' = v_delivery_id::text then
        raise exception 'Linked Admin was shown the installation owner''s notification';
    end if;
    if not public.mark_personal_notification_read(
        'token-b-shared','install-a',(v_inbox->'notifications'->0->>'delivery_id')::uuid
    ) then
        raise exception 'Linked Admin could not mark their own notification read on a shared installation';
    end if;

    if not public.mark_personal_notification_read('token-a','install-a',v_delivery_id) then
        raise exception 'The owning Admin could not mark their notification as read';
    end if;
    if public.mark_personal_notification_read('token-b','install-b',v_delivery_id) then
        raise exception 'A different Admin was able to mark another person''s notification as read';
    end if;

    -- A queued, unsent personal notification is hidden while its rule is off,
    -- but becomes visible again if the rule is re-enabled.
    insert into public.notification_events
        (rule_key,source_type,source_id,event_key,milestone_key,title,body,payload,status,scheduled_for,group_key)
    values
        ('admin_parent_verification','test_queued_parent','queued-parent','test-queued-parent','pending',
         'Queued parent verification','Queued test notification','{}'::jsonb,'pending',now(),'parent-verification')
    returning id into v_queued_event_id;
    insert into public.notification_deliveries
        (event_id,recipient_role,recipient_id,installation_id,channel,status,scheduled_for,dedupe_key)
    values
        (v_queued_event_id,'admin','admin-a','install-a','dashboard','queued',now(),'test-queued-parent-admin-a')
    returning id into v_queued_delivery_id;

    update public.notification_rules set enabled=false
     where rule_key='admin_parent_verification';
    -- The scheduled worker must not turn a held delivery into a sent one
    -- after its rule has been disabled.
    perform public.materialize_notification_dashboard_deliveries();
    if (select status from public.notification_deliveries where id=v_queued_delivery_id) <> 'queued' then
        raise exception 'The delivery worker released a queued notification while its rule was disabled';
    end if;
    v_inbox := public.get_personal_notification_inbox('token-a','install-a');
    if jsonb_array_length(v_inbox->'notifications') <> 0 then
        raise exception 'Unsent queued notifications remained visible while their rule was disabled';
    end if;
    if public.mark_personal_notification_read('token-a','install-a',v_queued_delivery_id) then
        raise exception 'A queued notification could be marked read while its rule was disabled';
    end if;
    update public.notification_rules set enabled=true
     where rule_key='admin_parent_verification';
    perform public.materialize_notification_dashboard_deliveries();
    if (select status from public.notification_deliveries where id=v_queued_delivery_id) <> 'sent' then
        raise exception 'A valid queued notification was not released after its rule was re-enabled';
    end if;
    v_inbox := public.get_personal_notification_inbox('token-a','install-a');
    if jsonb_array_length(v_inbox->'notifications') <> 2 then
        raise exception 'Re-enabling a rule did not restore its still-valid queued notification';
    end if;

    -- Disabled parent registrations disappear from the actionable inbox.
    update public.match_parent_access set disabled_at=now()
     where id=(select source_id::bigint from public.notification_events where id=v_parent_event_id);
    v_inbox := public.get_personal_notification_inbox('token-a','install-a');
    if jsonb_array_length(v_inbox->'notifications') <> 1 then
        raise exception 'Disabled parent registration remained in the actionable Admin inbox';
    end if;

    -- A future queued delivery is not yet visible and cannot be marked read.
    insert into public.notification_events
        (rule_key,source_type,source_id,event_key,milestone_key,title,body,payload,status,scheduled_for,group_key)
    values
        ('admin_parent_verification','test_future_parent','future-parent','test-future-parent','pending',
         'Future parent verification','Future test notification','{}'::jsonb,'scheduled',now()+interval '1 day','parent-verification')
    returning id into v_future_event_id;
    insert into public.notification_deliveries
        (event_id,recipient_role,recipient_id,installation_id,channel,status,scheduled_for,dedupe_key)
    values
        (v_future_event_id,'admin','admin-a','install-a','dashboard','queued',now()+interval '1 day','test-future-parent-admin-a')
    returning id into v_future_delivery_id;
    if public.mark_personal_notification_read('token-a','install-a',v_future_delivery_id) then
        raise exception 'A future queued notification could be marked read before it became visible';
    end if;

    -- Session tokens must stop working immediately when the user, installation
    -- or person-to-installation access is deactivated.
    update public.installation_user_access set active=false
     where person_id='admin-b' and installation_id='install-b';
    v_inbox := public.get_personal_notification_inbox('token-b','install-b');
    if coalesce((v_inbox->>'success')::boolean,true) then
        raise exception 'Inbox remained available after installation access was revoked';
    end if;
    update public.installation_user_access set active=true
     where person_id='admin-b' and installation_id='install-b';

    update public.approved_users set active=false where person_id='admin-a';
    v_inbox := public.get_personal_notification_inbox('token-a','install-a');
    if coalesce((v_inbox->>'success')::boolean,true) then
        raise exception 'Inbox remained available after the user account was deactivated';
    end if;
    update public.approved_users set active=true where person_id='admin-a';

    update public.installations set active=false where installation_id='install-b';
    v_inbox := public.get_personal_notification_inbox('token-b','install-b');
    if coalesce((v_inbox->>'success')::boolean,true) then
        raise exception 'Inbox remained available after the installation was deactivated';
    end if;
    update public.installations set active=true where installation_id='install-b';

    delete from public.user_role_assignments
     where person_id='admin-b' and role_key='admin';
    v_inbox := public.get_personal_notification_inbox('token-b','install-b');
    if jsonb_array_length(v_inbox->'notifications') <> 0 then
        raise exception 'Inbox returned Admin notifications after the Admin role was removed';
    end if;
    insert into public.user_role_assignments(person_id,role_key)
    values ('admin-b','admin');

    -- Event materialisation is idempotent: repeated runs must not duplicate
    -- an existing recipient/event/channel delivery.
    perform public.materialize_notification_dashboard_deliveries();
    select count(*) into v_count
      from public.notification_deliveries
     where event_id=v_parent_event_id and recipient_role='admin';
    if v_count <> 2 then
        raise exception 'Repeated materialisation duplicated Admin deliveries';
    end if;

    -- A newly recorded check date already inside the 30-day window must
    -- generate its reminder immediately rather than missing the milestone.
    insert into public.first_aid_bags(issued,next_check_due_date)
    values (true,(now() at time zone 'Europe/London')::date + 10)
    returning id into v_bag_due_soon;
    perform public.plan_first_aid_notification_events();
    if not exists (
      select 1 from public.notification_events
       where source_type='first_aid_bag' and source_id=v_bag_due_soon::text
         and rule_key='first_aid_check_due_soon' and status='pending'
    ) then raise exception 'A bag entering the 30-day due window did not receive an immediate reminder'; end if;

    update public.notification_rules set enabled=false
     where rule_key='first_aid_check_due_soon';
    perform public.plan_first_aid_notification_events();
    if (select status from public.notification_events
         where source_type='first_aid_bag' and source_id=v_bag_due_soon::text
           and rule_key='first_aid_check_due_soon') <> 'cancelled' then
      raise exception 'Disabling a First-Aider rule did not cancel its pending event';
    end if;
    update public.notification_rules set enabled=true
     where rule_key='first_aid_check_due_soon';
    perform public.plan_first_aid_notification_events();
    if (select status from public.notification_events
         where source_type='first_aid_bag' and source_id=v_bag_due_soon::text
           and rule_key='first_aid_check_due_soon') <> 'pending' then
      raise exception 'Re-enabling a First-Aider rule did not restore its still-valid event';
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

    -- First-Aider item expiry milestones: approaching, expired, remains expired,
    -- and missing expiry dates. Removed items must cancel pending milestones.
    insert into public.first_aid_bags(issued)
    values (true) returning id into v_bag_id;

    insert into public.first_aid_bag_contents(bag_id,master_content_id,condition_status,expiry_date)
    values (v_bag_id,1,'serviceable',(now() at time zone 'Europe/London')::date + 45)
    returning id into v_item_approaching;
    insert into public.first_aid_bag_contents(bag_id,master_content_id,condition_status,expiry_date)
    values (v_bag_id,1,'serviceable',(now() at time zone 'Europe/London')::date + 10)
    returning id into v_item_approaching_late;
    insert into public.first_aid_bag_contents(bag_id,master_content_id,condition_status,expiry_date)
    values (v_bag_id,1,'serviceable',(now() at time zone 'Europe/London')::date - 1)
    returning id into v_item_expired;
    insert into public.first_aid_bag_contents(bag_id,master_content_id,condition_status,expiry_date)
    values (v_bag_id,1,'serviceable',(now() at time zone 'Europe/London')::date - 45)
    returning id into v_item_remains_expired;
    insert into public.first_aid_bag_contents(bag_id,master_content_id,condition_status,expiry_date)
    values (v_bag_id,1,'serviceable',null)
    returning id into v_item_no_date;
    insert into public.first_aid_bag_contents(bag_id,master_content_id,condition_status,expiry_date)
    values (v_bag_id,1,'damaged',(now() at time zone 'Europe/London')::date + 10)
    returning id into v_item_damaged;
    insert into public.first_aid_bag_contents(bag_id,master_content_id,condition_status,expiry_date)
    values (v_bag_id,1,'missing',(now() at time zone 'Europe/London')::date + 10)
    returning id into v_item_missing;

    perform public.plan_first_aid_notification_events();
    if not exists (
      select 1 from public.notification_events
       where event_key='first-aid-item:' || v_item_approaching::text || ':expiry_approaching:' ||
         ((now() at time zone 'Europe/London')::date + 45)::text
         and status='scheduled'
    ) then raise exception 'First-Aider approaching-expiry milestone was not scheduled'; end if;
    if not exists (
      select 1 from public.notification_events
       where source_type='first_aid_item' and source_id=v_item_approaching_late::text
         and rule_key='first_aid_expiry_approaching' and status='pending'
    ) then raise exception 'An item entering the 30-day expiry window did not receive an immediate reminder'; end if;
    if not exists (
      select 1 from public.notification_events
       where event_key='first-aid-item:' || v_item_expired::text || ':expired:' ||
         ((now() at time zone 'Europe/London')::date - 1)::text
         and status='pending'
    ) then raise exception 'First-Aider expired-item milestone was not created'; end if;
    if exists (
      select 1 from public.notification_events
       where source_type='first_aid_item' and source_id=v_item_remains_expired::text
         and rule_key='first_aid_item_expired'
    ) then raise exception 'A late-recorded item generated both expired and remains-expired notifications'; end if;
    if not exists (
      select 1 from public.notification_events
       where event_key='first-aid-item:' || v_item_remains_expired::text || ':remains_expired:' ||
         ((now() at time zone 'Europe/London')::date - 45)::text
         and status='pending'
    ) then raise exception 'First-Aider remains-expired milestone was not created'; end if;
    if exists (
      select 1 from public.notification_events
       where source_type='first_aid_item' and source_id=v_item_no_date::text
    ) then raise exception 'An item without an expiry date incorrectly generated a notification'; end if;
    if exists (
      select 1 from public.notification_events
       where source_type='first_aid_item' and source_id=v_item_damaged::text
    ) then raise exception 'A damaged item incorrectly generated an expiry notification'; end if;
    if exists (
      select 1 from public.notification_events
       where source_type='first_aid_item' and source_id=v_item_missing::text
    ) then raise exception 'A missing item incorrectly generated an expiry notification'; end if;

    update public.first_aid_bag_contents set removed_at=now() where id=v_item_approaching;
    perform public.plan_first_aid_notification_events();
    if (select status from public.notification_events
         where source_type='first_aid_item' and source_id=v_item_approaching::text
           and rule_key='first_aid_expiry_approaching') <> 'cancelled' then
      raise exception 'Removed First-Aider item did not cancel its pending expiry notification';
    end if;

    -- Overdue privacy planners cover all three existing registers and resolve
    -- notifications as soon as the source item is no longer outstanding.
    insert into public.personal_data_requests(request_ref,request_type,subject_type,status,due_at)
    values ('PDR-FIXTURE','access','parent','awaiting_identity',now()-interval '1 day') returning id into v_privacy_pdr;
    insert into public.privacy_compliance_register(control_key,area,title,description,status,due_at)
    values ('CONTROL-FIXTURE','governance','Fixture control','Test overdue control','action_required',now()-interval '1 day') returning id into v_privacy_compliance;
    insert into public.privacy_processing_inventory(processing_key,purpose,status,review_due_at)
    values ('PROCESSING-FIXTURE','Fixture processing activity','in_progress',now()-interval '1 day') returning id into v_privacy_inventory;

    perform public.plan_privacy_action_notification_events();
    if (select count(*) from public.notification_events
         where rule_key='system_privacy_action'
           and source_id in (v_privacy_pdr::text,v_privacy_compliance::text,v_privacy_inventory::text)
           and status='pending') <> 3 then
      raise exception 'Overdue privacy planner did not create events for all three source registers';
    end if;

    update public.notification_events
       set status='dispatched'
     where rule_key='system_privacy_action' and source_type='personal_data_requests' and source_id=v_privacy_pdr::text;

    update public.notification_rules set enabled=false
     where rule_key='system_privacy_action';
    perform public.plan_privacy_action_notification_events();
    if (select count(*) from public.notification_events
         where rule_key='system_privacy_action'
           and source_id in (v_privacy_pdr::text,v_privacy_compliance::text,v_privacy_inventory::text)
           and status='cancelled') <> 2 then
      raise exception 'Disabling privacy alerts did not cancel pending events';
    end if;
    if (select status from public.notification_events
         where rule_key='system_privacy_action' and source_type='personal_data_requests' and source_id=v_privacy_pdr::text) <> 'dispatched' then
      raise exception 'Disabling privacy alerts incorrectly reclassified an already-delivered event';
    end if;
    update public.notification_rules set enabled=true
     where rule_key='system_privacy_action';
    perform public.plan_privacy_action_notification_events();
    if (select count(*) from public.notification_events
         where rule_key='system_privacy_action'
           and source_id in (v_privacy_pdr::text,v_privacy_compliance::text,v_privacy_inventory::text)
           and status='pending') <> 2 then
      raise exception 'Re-enabling privacy alerts did not restore still-overdue pending events';
    end if;
    if (select status from public.notification_events
         where rule_key='system_privacy_action' and source_type='personal_data_requests' and source_id=v_privacy_pdr::text) <> 'dispatched' then
      raise exception 'Re-enabling privacy alerts duplicated an already-delivered event';
    end if;
    update public.personal_data_requests set status='completed' where id=v_privacy_pdr;
    perform public.plan_privacy_action_notification_events();
    if (select status from public.notification_events
         where source_type='personal_data_requests' and source_id=v_privacy_pdr::text) <> 'resolved' then
      raise exception 'Privacy request notification did not resolve when the request was completed';
    end if;

    -- Disabling a Coach rule must stop new outbox records at insertion.
    update public.notification_rules set enabled=false
     where rule_key='coach_fixture_published';
    select count(*) into v_outbox_count from public.coach_notification_outbox;
    insert into public.coach_notification_outbox(source_type,event_kind,age_group_id,created_at)
    values ('match_fixture','published',1,now());
    if (select count(*) from public.coach_notification_outbox) <> v_outbox_count then
      raise exception 'Disabled Coach rule allowed a new outbox event';
    end if;
    update public.notification_rules set enabled=true
     where rule_key='coach_fixture_published';

    -- Coach retry worker must reuse the existing dispatcher endpoint, apply
    -- backoff, and never create an unbounded retry loop.
    insert into vault.decrypted_secrets(name,decrypted_secret)
    values
      ('coach_push_project_url','https://fixture.supabase.co'),
      ('coach_push_publishable_key','fixture-publishable-key'),
      ('coach_push_webhook_secret','fixture-webhook-secret')
    on conflict (name) do update set decrypted_secret=excluded.decrypted_secret;

    insert into public.coach_notification_outbox(source_type,event_kind,age_group_id,created_at)
    values ('match_fixture','published',1,now())
    returning id into v_retry_id;

    if public.dispatch_due_coach_notification_retries() <> 1 then
      raise exception 'Coach retry worker did not dispatch the eligible outbox event';
    end if;
    if (select dispatch_attempts from public.coach_notification_outbox where id=v_retry_id) <> 1 then
      raise exception 'Coach retry attempt was not recorded';
    end if;
    if not exists (
      select 1 from net.http_requests
       where url='https://fixture.supabase.co/functions/v1/coach_push_dispatch'
         and body->'record'->>'id'=v_retry_id::text
         and headers->>'x-coach-push-secret'='fixture-webhook-secret'
    ) then raise exception 'Coach retry worker did not call the existing dispatcher with its webhook secret'; end if;
    if public.dispatch_due_coach_notification_retries() <> 0 then
      raise exception 'Coach retry worker ignored its backoff window';
    end if;
    update public.coach_notification_outbox
       set attempts=0,dispatch_attempts=5,last_dispatch_requested_at=now()-interval '1 hour'
     where id=v_retry_id;
    if public.dispatch_due_coach_notification_retries() <> 0 then
      raise exception 'Coach retry worker exceeded the maximum dispatch-request limit';
    end if;
    update public.coach_notification_outbox
       set attempts=5,dispatch_attempts=0,last_dispatch_requested_at=now()-interval '1 hour'
     where id=v_retry_id;
    if public.dispatch_due_coach_notification_retries() <> 0 then
      raise exception 'Coach retry worker exceeded the maximum delivery-attempt limit';
    end if;

    v_settings := public.get_notification_management_data('4321');
    if v_settings is null or jsonb_array_length(v_settings->'recent_events')=0 then
        raise exception 'PIN-protected System Admin view did not return the event ledger';
    end if;

    -- Overview health is aggregate-only, PIN protected and read-only.
    insert into public.notification_events
        (rule_key,source_type,source_id,event_key,title,status,scheduled_for)
    values ('admin_parent_verification','fixture','overview-health','overview-health-event',
        'Synthetic overview health event','pending',now()-interval '20 minutes')
    returning id into v_health_event;

    insert into public.notification_deliveries
        (event_id,recipient_role,recipient_id,channel,status,scheduled_for,dedupe_key)
    values
        (v_health_event,'admin','fixture-recipient','dashboard','queued',now()-interval '20 minutes','overview-health-queued')
    returning id into v_health_queued;

    insert into public.notification_deliveries
        (event_id,recipient_role,recipient_id,channel,status,last_error,dedupe_key)
    values
        (v_health_event,'admin','fixture-recipient','dashboard','failed','synthetic private error','overview-health-failed')
    returning id into v_health_failed;

    v_health := public.get_system_admin_notification_health('4321');
    if v_health is null
       or (v_health->>'queued_count')::integer < 1
       or (v_health->>'failed_count')::integer < 1
       or (v_health->>'overdue_count')::integer < 1
       or (v_health->>'overdue_event_count')::integer < 1 then
        raise exception 'System Admin notification health did not report the synthetic overdue and failed work';
    end if;
    if v_health ? 'recipient_id' or v_health ? 'last_error' or v_health ? 'payload' then
        raise exception 'Notification health summary exposed recipient or message detail';
    end if;
    if public.get_system_admin_notification_health('wrong-pin') is not null then
        raise exception 'Notification health RPC did not reject an invalid System Admin PIN';
    end if;
    if (select count(*) from public.system_admin_audit_log where event_type='notification_management_opened') <> 1 then
        raise exception 'Read-only Overview health check unexpectedly wrote a notification-management audit event';
    end if;
end;
$tests$;

do $acl_tests$
begin
    if not has_function_privilege('anon','public.get_system_admin_notification_health(text)','EXECUTE')
       or not has_function_privilege('authenticated','public.get_system_admin_notification_health(text)','EXECUTE') then
        raise exception 'PIN-gated notification health RPC is not executable through the expected API roles';
    end if;
    if has_function_privilege('anon','public.capture_privacy_security_signal()','EXECUTE')
       or has_function_privilege('authenticated','public.capture_privacy_security_signal()','EXECUTE') then
        raise exception 'Trigger-only security signal capture is executable by an API role';
    end if;
    if has_function_privilege('anon','public.queue_parent_verification_notification()','EXECUTE')
       or has_function_privilege('authenticated','public.queue_parent_verification_notification()','EXECUTE') then
        raise exception 'Parent-verification trigger function is executable by an API role';
    end if;
    if has_function_privilege('anon','public.queue_security_alert_notification()','EXECUTE')
       or has_function_privilege('authenticated','public.queue_security_alert_notification()','EXECUTE') then
        raise exception 'Security-alert trigger function is executable by an API role';
    end if;
    if has_function_privilege('anon','public.apply_coach_notification_rule_switch()','EXECUTE')
       or has_function_privilege('authenticated','public.apply_coach_notification_rule_switch()','EXECUTE') then
        raise exception 'Coach outbox trigger function is executable by an API role';
    end if;
end;
$acl_tests$;

select 'notification database integration tests passed' as result;
