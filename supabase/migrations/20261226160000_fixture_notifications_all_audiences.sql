-- Complete fixture notifications across the three independent audiences.
-- Parents continue through the separate Club Portal queue.
-- Coaches receive Check-In inbox + Coach push; Admins receive Check-In inbox + Admin push.

insert into public.notification_rules
  (rule_key,category,title,description,enabled,protected,trigger_type,trigger_event,
   recipient_roles,recipient_age_group_ids,channel,timing_mode,timing_offset_days,
   delivery_time,timezone,frequency_mode,frequency_interval_days,grouping_enabled,
   grouping_window_minutes,quiet_hours_enabled,sort_order,config,updated_by,channels)
values
  ('admin_fixture_published','admin','New fixture published','Notify Admins when a fixture is published.',true,false,'event','match_fixture.published',array['admin']::text[],'{}'::bigint[],'push','immediate',0,'08:00','Europe/London','once',0,false,0,false,72,'{}'::jsonb,'system',array['dashboard','push']::text[]),
  ('admin_fixture_updated','admin','Fixture updated','Notify Admins when a published fixture changes.',true,false,'event','match_fixture.updated',array['admin']::text[],'{}'::bigint[],'push','immediate',0,'08:00','Europe/London','once',0,false,0,false,73,'{}'::jsonb,'system',array['dashboard','push']::text[]),
  ('admin_fixture_cancelled','admin','Fixture cancelled','Notify Admins when a published fixture is cancelled.',true,false,'event','match_fixture.cancelled',array['admin']::text[],'{}'::bigint[],'push','immediate',0,'08:00','Europe/London','once',0,false,0,false,74,'{}'::jsonb,'system',array['dashboard','push']::text[])
on conflict (rule_key) do update set
  category=excluded.category,title=excluded.title,description=excluded.description,
  enabled=true,trigger_type=excluded.trigger_type,trigger_event=excluded.trigger_event,
  recipient_roles=excluded.recipient_roles,channel='push',
  timing_mode='immediate',frequency_mode='once',channels=excluded.channels,
  updated_at=now();

update public.notification_rules
set channels=array['dashboard','push']::text[], updated_at=now()
where rule_key in ('coach_fixture_published','coach_fixture_updated','coach_fixture_cancelled');

create or replace function public.queue_coach_fixture_notification()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_kind text;
  v_fingerprint text;
  v_group_ids bigint[];
  v_coach_rule text;
  v_admin_rule text;
  v_coach_event_id uuid;
  v_admin_event_id uuid;
  v_title text;
  v_body text;
begin
  if exists (select 1 from public.season_event_fixture_links l where l.fixture_id = new.id) then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.status <> 'open' then return new; end if;
    v_kind := 'published';
  elsif old.status = 'draft' and new.status = 'open' then
    v_kind := 'published';
  elsif old.status = 'open' and new.status = 'cancelled' then
    v_kind := 'cancelled';
  elsif old.status = 'open' and new.status = 'open' and
    (new.opposition,new.fixture_date,new.fixture_type,new.kick_off_time,new.venue,new.venue_address,new.response_deadline)
    is distinct from
    (old.opposition,old.fixture_date,old.fixture_type,old.kick_off_time,old.venue,old.venue_address,old.response_deadline) then
    v_kind := 'updated';
  else
    return new;
  end if;

  select coalesce(array_agg(age_group_id order by age_group_id),'{}'::bigint[])
    into v_group_ids
  from public.match_fixture_age_groups where fixture_id=new.id;

  v_fingerprint := md5(concat_ws('|','fixture:'||new.id::text,v_kind,
    new.opposition,new.fixture_date::text,new.fixture_type,
    coalesce(new.kick_off_time::text,''),coalesce(new.venue,''),
    coalesce(new.venue_address,''),coalesce(new.response_deadline::text,'')));

  v_coach_rule := 'coach_fixture_'||v_kind;
  v_admin_rule := 'admin_fixture_'||v_kind;
  v_title := case v_kind when 'published' then 'New fixture' when 'updated' then 'Fixture updated' else 'Fixture cancelled' end;
  v_body := concat_ws(' · ',new.opposition,to_char(new.fixture_date,'DD Mon YYYY'));

  -- Existing Coach push outbox remains the source for Coach Web Push.
  insert into public.coach_notification_outbox
    (event_key,dedupe_key,event_kind,source_type,source_id,fixture_id,
     age_group_ids,event_title,event_date,event_type)
  values
    ('fixture:'||new.id::text,v_fingerprint,v_kind,'match_fixture',
     new.id,new.id,v_group_ids,new.opposition,new.fixture_date,new.fixture_type)
  on conflict (dedupe_key) do nothing;

  -- Coach Notification Centre delivery is independent of Web Push preferences.
  if exists (select 1 from public.notification_rules where rule_key=v_coach_rule and enabled) then
    insert into public.notification_events
      (rule_key,source_type,source_id,event_key,milestone_key,title,body,payload,
       status,scheduled_for,group_key)
    values
      (v_coach_rule,'match_fixture',new.id::text,'coach-fixture-dashboard:'||v_fingerprint,
       v_kind,v_title,v_body,
       jsonb_build_object('fixture_id',new.id,'destination','match-fixture'),
       'dispatched',now(),'coach-fixture:'||new.id::text)
    on conflict (event_key) do nothing;

    select id into v_coach_event_id from public.notification_events
     where event_key='coach-fixture-dashboard:'||v_fingerprint;

    insert into public.notification_deliveries
      (event_id,recipient_role,recipient_id,channel,status,scheduled_for,sent_at,dedupe_key)
    select v_coach_event_id,'coach',a.person_id,'dashboard','sent',now(),now(),
      v_coach_event_id::text||':coach:'||a.person_id||':dashboard'
    from public.user_age_group_assignments a
    join public.user_role_assignments r on r.person_id=a.person_id and r.role_key='coach'
    where a.age_group_id=any(v_group_ids) and v_coach_event_id is not null
    group by a.person_id
    on conflict (dedupe_key) do nothing;
  end if;

  -- Admin Notification Centre delivery creates a separate role-scoped push
  -- delivery through the existing dashboard-to-push trigger.
  if exists (select 1 from public.notification_rules where rule_key=v_admin_rule and enabled) then
    insert into public.notification_events
      (rule_key,source_type,source_id,event_key,milestone_key,title,body,payload,
       status,scheduled_for,group_key)
    values
      (v_admin_rule,'match_fixture',new.id::text,'admin-fixture-dashboard:'||v_fingerprint,
       v_kind,v_title,v_body,
       jsonb_build_object('fixture_id',new.id,'destination','match-fixture'),
       'dispatched',now(),'admin-fixture:'||new.id::text)
    on conflict (event_key) do nothing;

    select id into v_admin_event_id from public.notification_events
     where event_key='admin-fixture-dashboard:'||v_fingerprint;

    insert into public.notification_deliveries
      (event_id,recipient_role,recipient_id,channel,status,scheduled_for,sent_at,dedupe_key)
    select v_admin_event_id,'admin',r.person_id,'dashboard','sent',now(),now(),
      v_admin_event_id::text||':admin:'||r.person_id||':dashboard'
    from public.user_role_assignments r
    where r.role_key='admin' and v_admin_event_id is not null
    on conflict (dedupe_key) do nothing;
  end if;

  return new;
end;
$function$;
