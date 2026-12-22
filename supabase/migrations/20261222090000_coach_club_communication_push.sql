begin;

-- Make the club-wide communications publication event manageable alongside
-- the existing Coach push rules in System Admin.
insert into public.notification_rules
    (rule_key, category, title, description, trigger_type, trigger_event,
     recipient_roles, channel, timing_mode, timing_offset_days,
     frequency_mode, grouping_enabled, grouping_window_minutes, sort_order)
values
    ('coach_club_communication_published', 'coach',
     'New club communication published',
     'Notify all active Coaches when a new club communication is published.',
     'event', 'club_communication.published',
     array['coach'], 'dashboard', 'immediate', 0, 'once', false, 0, 70)
on conflict (rule_key) do nothing;

-- Extend the existing outbox rule gate. The dispatcher also rechecks this
-- rule at send time so disabling it suppresses queued/retried events.
create or replace function public.apply_coach_notification_rule_switch()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_rule_key text;
    v_enabled boolean;
begin
    if new.source_type='club_communication' then
        v_rule_key := case new.event_kind
            when 'published' then 'coach_club_communication_published'
            else null
        end;
    elsif new.source_type='match_fixture' then
        v_rule_key := case new.event_kind
            when 'published' then 'coach_fixture_published'
            when 'cancelled' then 'coach_fixture_cancelled'
            when 'updated' then 'coach_fixture_updated'
            else null
        end;
    elsif new.source_type='season_planner' then
        v_rule_key := case new.event_kind
            when 'published' then 'coach_club_event_published'
            when 'cancelled' then 'coach_club_event_cancelled'
            when 'updated' then 'coach_club_event_updated'
            else null
        end;
    else
        return new;
    end if;

    if v_rule_key is null then return new; end if;
    select enabled into v_enabled
      from public.notification_rules
     where rule_key=v_rule_key;
    if v_enabled is false then return null; end if;
    return new;
end;
$function$;

revoke all on function public.apply_coach_notification_rule_switch() from public, anon, authenticated;

-- Queue exactly once when a communication first becomes published.
-- The existing outbox webhook/retry pipeline handles actual delivery.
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
        (event_key, dedupe_key, event_kind, source_type, source_id, event_title, event_date, event_type, age_group_ids)
    values
        (v_event_key, v_event_key, 'published', 'club_communication',
         new.id::text, new.title, null, 'communication', '{}'::bigint[])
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

revoke all on function public.queue_club_communication_coach_push() from public, anon, authenticated;

drop trigger if exists trg_queue_club_communication_coach_push on public.club_announcements;
create trigger trg_queue_club_communication_coach_push
after insert or update of status on public.club_announcements
for each row execute function public.queue_club_communication_coach_push();

commit;
