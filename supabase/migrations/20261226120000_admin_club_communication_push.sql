begin;

-- Give Admins their own Check-In notification event and dashboard delivery.
-- Coach publication/outbox behaviour remains unchanged.
insert into public.notification_rules
    (rule_key, category, title, description, trigger_type, trigger_event,
     recipient_roles, channel, channels, timing_mode, timing_offset_days,
     frequency_mode, grouping_enabled, grouping_window_minutes, sort_order)
values
    ('admin_club_communication_published', 'admin',
     'New club communication published',
     'Notify active Admins when a new Club Communication is published.',
     'event', 'club_communication.published',
     array['admin'], 'push', array['dashboard','push'], 'immediate', 0,
     'once', false, 0, 71)
on conflict (rule_key) do update set
    category=excluded.category,
    recipient_roles=excluded.recipient_roles,
    channel=excluded.channel,
    channels=excluded.channels,
    updated_at=now();

create or replace function public.queue_club_communication_coach_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_event_key text;
    v_coach_event_id uuid;
    v_admin_event_id uuid;
begin
    if new.status <> 'published'
       or new.published_at is null
       or new.published_at > now()
       or (tg_op = 'UPDATE' and old.status = 'published') then
        return new;
    end if;

    v_event_key := 'club-communication-published:' || new.id::text;

    -- Existing Coach Web Push outbox.
    insert into public.coach_notification_outbox
        (event_key, dedupe_key, event_kind, source_type, source_id,
         event_title, event_date, event_type, age_group_ids)
    values
        (v_event_key, v_event_key, 'published', 'club_communication',
         0, new.title, null, 'communication', '{}'::bigint[])
    on conflict (dedupe_key) do nothing;

    -- Existing Coach in-app Notification Centre event and delivery.
    if exists (
        select 1 from public.notification_rules
         where rule_key='coach_club_communication_published' and enabled
    ) then
        insert into public.notification_events
            (rule_key,source_type,source_id,event_key,milestone_key,title,body,payload,
             status,scheduled_for,group_key)
        values
            ('coach_club_communication_published','club_communication',new.id::text,
             'club-communication-dashboard:' || new.id::text,'published',
             'New club communication',new.title,
             jsonb_build_object('communication_id',new.id,'destination','club-communications'),
             'dispatched',now(),'club-communication:' || new.id::text)
        on conflict (event_key) do nothing;

        select id into v_coach_event_id
          from public.notification_events
         where event_key='club-communication-dashboard:' || new.id::text;

        insert into public.notification_deliveries
            (event_id,recipient_role,recipient_id,channel,status,scheduled_for,sent_at,dedupe_key)
        select v_coach_event_id,'coach',ura.person_id,'dashboard','sent',now(),now(),
               v_coach_event_id::text || ':coach:' || ura.person_id || ':dashboard'
          from public.user_role_assignments ura
         where ura.role_key='coach'
           and v_coach_event_id is not null
        on conflict (dedupe_key) do nothing;
    end if;

    -- Separate Admin event. Dashboard delivery triggers the existing role-push
    -- queue, which applies each Admin's master/category preferences and devices.
    if exists (
        select 1 from public.notification_rules
         where rule_key='admin_club_communication_published' and enabled
    ) then
        insert into public.notification_events
            (rule_key,source_type,source_id,event_key,milestone_key,title,body,payload,
             status,scheduled_for,group_key)
        values
            ('admin_club_communication_published','club_communication',new.id::text,
             'admin-club-communication-dashboard:' || new.id::text,'published',
             'New club communication',new.title,
             jsonb_build_object('communication_id',new.id,'destination','club-communications'),
             'dispatched',now(),'admin-club-communication:' || new.id::text)
        on conflict (event_key) do nothing;

        select id into v_admin_event_id
          from public.notification_events
         where event_key='admin-club-communication-dashboard:' || new.id::text;

        insert into public.notification_deliveries
            (event_id,recipient_role,recipient_id,channel,status,scheduled_for,sent_at,dedupe_key)
        select v_admin_event_id,'admin',ura.person_id,'dashboard','sent',now(),now(),
               v_admin_event_id::text || ':admin:' || ura.person_id || ':dashboard'
          from public.user_role_assignments ura
         where ura.role_key='admin'
           and v_admin_event_id is not null
        on conflict (dedupe_key) do nothing;
    end if;

    return new;
end;
$function$;

commit;
