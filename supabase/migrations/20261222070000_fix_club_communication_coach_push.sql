-- Fix Coach push queuing for UUID-based Club Communications.
-- coach_notification_outbox.source_id remains bigint for fixtures/events.
-- For Club Communications the UUID is carried in event_key; source_id uses
-- the neutral sentinel 0 and the dispatcher reads the UUID from event_key.

alter table public.coach_notification_outbox
  drop constraint if exists coach_notification_outbox_source_type_check;

alter table public.coach_notification_outbox
  add constraint coach_notification_outbox_source_type_check
  check (source_type = any (array[
    'season_planner'::text,
    'match_fixture'::text,
    'club_communication'::text
  ]));

create or replace function public.queue_club_communication_coach_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_event_key text;
    v_dashboard_event_id uuid;
begin
    if new.status <> 'published'
       or new.published_at is null
       or new.published_at > now()
       or (tg_op = 'UPDATE' and old.status = 'published') then
        return new;
    end if;

    v_event_key := 'club-communication-published:' || new.id::text;

    insert into public.coach_notification_outbox
        (event_key, dedupe_key, event_kind, source_type, source_id,
         event_title, event_date, event_type, age_group_ids)
    values
        (v_event_key, v_event_key, 'published', 'club_communication',
         0, new.title, null, 'communication', '{}'::bigint[])
    on conflict (event_key) do nothing;

    -- Create the matching in-app bell notification for every Coach.
    -- The push dispatcher uses the same enabled rule and the separate outbox.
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

        select id into v_dashboard_event_id
          from public.notification_events
         where event_key='club-communication-dashboard:' || new.id::text;

        insert into public.notification_deliveries
            (event_id,recipient_role,recipient_id,channel,status,scheduled_for,sent_at,dedupe_key)
        select v_dashboard_event_id,'coach',ura.person_id,'dashboard','sent',now(),now(),
               v_dashboard_event_id::text || ':coach:' || ura.person_id || ':dashboard'
          from public.user_role_assignments ura
         where ura.role_key='coach'
           and v_dashboard_event_id is not null
        on conflict (dedupe_key) do nothing;
    end if;

    return new;
end;
$function$;
