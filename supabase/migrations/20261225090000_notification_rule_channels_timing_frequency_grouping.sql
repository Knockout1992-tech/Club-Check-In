begin;
alter table public.notification_rules add column if not exists channels text[] not null default array['dashboard']::text[];
update public.notification_rules set channels=array[channel];
alter table public.notification_rules add constraint notification_rules_channels_valid
check (cardinality(channels)>0 and channels <@ array['dashboard','push']::text[]);

create or replace function public.save_notification_rule(
    p_system_admin_pin text,
    p_rule_key text,
    p_enabled boolean,
    p_recipient_roles text[],
    p_recipient_age_group_ids bigint[],
    p_channels text[],
    p_timing_mode text,
    p_timing_offset_days integer,
    p_delivery_time time,
    p_frequency_mode text,
    p_frequency_interval_days integer,
    p_grouping_enabled boolean,
    p_grouping_window_minutes integer,
    p_quiet_hours_enabled boolean,
    p_quiet_hours_start time,
    p_quiet_hours_end time
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_old public.notification_rules%rowtype;
    v_new public.notification_rules%rowtype;
    v_allowed_roles text[];
begin
    if not public._verify_system_admin_pin(p_system_admin_pin) then
        return null;
    end if;

    select * into v_old
    from public.notification_rules
    where rule_key=p_rule_key
    for update;
    if not found then raise exception 'Notification rule not found'; end if;

    if p_recipient_roles is null or cardinality(p_recipient_roles)=0 then
        raise exception 'At least one recipient role is required';
    end if;
    if exists (
        select 1 from unnest(p_recipient_roles) role_name
        where role_name not in ('coach','admin','system_admin','first_aider')
    ) then raise exception 'Invalid recipient role'; end if;
    if p_channels is null or cardinality(p_channels)=0 then raise exception 'Select at least one delivery channel'; end if;
    if exists (select 1 from unnest(p_channels) c where c not in ('dashboard','push')) then raise exception 'Invalid delivery channel'; end if;
    if cardinality(p_channels) <> (select count(distinct c) from unnest(p_channels) c) then raise exception 'Duplicate delivery channel'; end if;
    if v_old.category in ('admin','first_aid') and not ('dashboard'=any(p_channels)) then raise exception 'Dashboard inbox must remain enabled; push can be added as a second channel'; end if;
    if p_timing_mode not in ('immediate','before','on','after','persistent') then raise exception 'Invalid timing'; end if;
    if p_frequency_mode not in ('once','milestone','persistent') then raise exception 'Invalid frequency'; end if;

    if p_timing_offset_days not between -365 and 365 then raise exception 'Timing offset is out of range'; end if;
    if p_frequency_interval_days not between 0 and 365 then raise exception 'Frequency interval is out of range'; end if;
    if p_frequency_mode='persistent' and p_frequency_interval_days<1 then
        raise exception 'Persistent reminders require an interval of at least one day';
    end if;
    if p_grouping_window_minutes not between 0 and 120 then raise exception 'Grouping window is out of range'; end if;
    if coalesce(p_grouping_enabled,false) and p_grouping_window_minutes<1 then
        raise exception 'Enabled grouping requires a window of at least one minute';
    end if;
    if p_recipient_age_group_ids is not null and exists (select 1 from unnest(p_recipient_age_group_ids) x where x<=0) then
        raise exception 'Invalid age-group selection';
    end if;
    if p_quiet_hours_enabled and (p_quiet_hours_start is null or p_quiet_hours_end is null) then
        raise exception 'Quiet hours require both start and end times';
    end if;

    v_allowed_roles := case v_old.category
        when 'coach' then array['coach']
        when 'admin' then array['admin']
        when 'security' then array['system_admin']
        when 'privacy' then array['system_admin']
        when 'first_aid' then array['first_aider','system_admin']
    end;
    if exists (select 1 from unnest(p_recipient_roles) x where not (x=any(v_allowed_roles))) then
        raise exception 'This rule cannot be assigned to the selected role';
    end if;

    if v_old.category='coach' and not ('push'=any(p_channels)) then
        raise exception 'Coach event notifications must continue to use the existing push channel';
    end if;
    if 'push'=any(p_channels) and v_old.category not in ('coach','admin','first_aid') then
        raise exception 'Push delivery is not supported for this notification category';
    end if;
    if 'push'=any(p_channels) and v_old.category='first_aid'
       and 'system_admin'=any(p_recipient_roles) then
        raise exception 'First-Aider push delivery can only target First Aiders; System Admin recipients must use dashboard delivery';
    end if;

    if v_old.protected and (
        p_enabled is distinct from true
        or p_recipient_roles is distinct from array['system_admin']::text[]
        or not ('dashboard'=any(p_channels))
        or p_timing_mode<>'immediate'
        or p_frequency_mode is distinct from v_old.frequency_mode
        or p_frequency_interval_days is distinct from v_old.frequency_interval_days
        or p_grouping_enabled is distinct from v_old.grouping_enabled
        or p_grouping_window_minutes is distinct from v_old.grouping_window_minutes
        or coalesce(p_quiet_hours_enabled,false)
    ) then
        raise exception 'Critical System Admin security alerts are protected and cannot be disabled, redirected or delayed';
    end if;

    update public.notification_rules
       set enabled=p_enabled,
           recipient_roles=p_recipient_roles,
           recipient_age_group_ids=coalesce(p_recipient_age_group_ids,'{}'::bigint[]),
           channel=case when 'dashboard'=any(p_channels) then 'dashboard' else 'push' end,
           channels=p_channels,
           timing_mode=p_timing_mode,
           timing_offset_days=p_timing_offset_days,
           delivery_time=coalesce(p_delivery_time,time '08:00'),
           frequency_mode=p_frequency_mode,
           frequency_interval_days=p_frequency_interval_days,
           grouping_enabled=coalesce(p_grouping_enabled,false),
           grouping_window_minutes=case when coalesce(p_grouping_enabled,false) then p_grouping_window_minutes else 0 end,
           quiet_hours_enabled=coalesce(p_quiet_hours_enabled,false),
           quiet_hours_start=case when coalesce(p_quiet_hours_enabled,false) then p_quiet_hours_start else null end,
           quiet_hours_end=case when coalesce(p_quiet_hours_enabled,false) then p_quiet_hours_end else null end,
           updated_by='system_admin',
           updated_at=now()
     where rule_key=p_rule_key
     returning * into v_new;

    insert into public.notification_rule_audit
        (rule_key,changed_by,change_type,previous_values,new_values)
    values
        (p_rule_key,'system_admin','updated',to_jsonb(v_old),to_jsonb(v_new));

    insert into public.system_admin_audit_log
        (source_system,severity,event_type,outcome,actor_type,details)
    values
        ('club_check_in','info','notification_rule_updated','success','system_admin',
         jsonb_build_object('rule_key',p_rule_key,'enabled',v_new.enabled,'channels',v_new.channels,'recipient_roles',v_new.recipient_roles));

    return to_jsonb(v_new);
end;
$function$;

-- Retire the single-channel RPC so older clients cannot bypass the channel-set model.
revoke all on function public.save_notification_rule(text,text,boolean,text[],bigint[],text,text,integer,time,text,integer,boolean,integer,boolean,time,time) from public,anon,authenticated;
revoke all on function public.save_notification_rule(text,text,boolean,text[],bigint[],text[],text,integer,time,text,integer,boolean,integer,boolean,time,time) from public;
grant execute on function public.save_notification_rule(text,text,boolean,text[],bigint[],text[],text,integer,time,text,integer,boolean,integer,boolean,time,time) to anon, authenticated;

create or replace function public.apply_notification_rule_event_settings()
returns trigger language plpgsql security definer set search_path = ''
as $function$
declare v_rule public.notification_rules%rowtype; v_group text;
begin
 select * into v_rule from public.notification_rules where rule_key=new.rule_key;
 if not found then return new; end if;
 if v_rule.trigger_type='event' then
  case v_rule.timing_mode
   when 'before' then new.scheduled_for:=new.scheduled_for-make_interval(days=>abs(v_rule.timing_offset_days));
   when 'after' then new.scheduled_for:=new.scheduled_for+make_interval(days=>abs(v_rule.timing_offset_days));
   when 'on' then new.scheduled_for:=((new.scheduled_for at time zone coalesce(v_rule.timezone,'Europe/London'))::date+v_rule.delivery_time) at time zone coalesce(v_rule.timezone,'Europe/London');
   when 'immediate' then new.scheduled_for:=least(new.scheduled_for,now());
   else null;
  end case;
 end if;
 if v_rule.grouping_enabled and v_rule.grouping_window_minutes>0 and not v_rule.protected then
  v_group:=coalesce(nullif(new.group_key,''),new.rule_key);
  new.group_key:=v_group||':window:'||floor(extract(epoch from coalesce(new.occurred_at,now()))/(v_rule.grouping_window_minutes*60))::bigint::text;
 end if;
 return new;
end;
$function$;
drop trigger if exists trg_apply_notification_rule_event_settings on public.notification_events;
create trigger trg_apply_notification_rule_event_settings before insert on public.notification_events
for each row execute function public.apply_notification_rule_event_settings();

create or replace function public.materialize_persistent_notification_repeats()
returns integer language plpgsql security definer set search_path = ''
as $function$
declare v_count integer:=0;
begin
 insert into public.notification_events
  (rule_key,source_type,source_id,event_key,milestone_key,title,body,payload,status,scheduled_for,group_key,occurred_at)
 select e.rule_key,e.source_type,e.source_id,
  e.event_key||':repeat:'||to_char(now() at time zone 'UTC','YYYYMMDDHH24MI'),
  e.milestone_key,e.title,e.body,e.payload,'pending',now(),e.group_key,now()
 from public.notification_events e join public.notification_rules r on r.rule_key=e.rule_key
 where r.enabled and r.frequency_mode='persistent' and r.frequency_interval_days between 1 and 365
  and e.status='dispatched' and e.resolved_at is null
  and e.event_key not like '%:repeat:%'
  and e.occurred_at<=now()-make_interval(days=>r.frequency_interval_days)
  and not exists (
   select 1 from public.notification_events newer
   where newer.rule_key=e.rule_key and newer.source_type=e.source_type and newer.source_id=e.source_id
    and newer.event_key like e.event_key||':repeat:%'
    and newer.created_at>e.occurred_at
    and newer.created_at>now()-make_interval(days=>r.frequency_interval_days)
  )
 on conflict (event_key) do nothing;
 get diagnostics v_count=row_count; return v_count;
end;
$function$;
revoke all on function public.apply_notification_rule_event_settings() from public,anon,authenticated;
revoke all on function public.materialize_persistent_notification_repeats() from public,anon,authenticated;
do $schedule$
begin
 if not exists(select 1 from cron.job where jobname='smart-notification-persistent-repeats') then
  perform cron.schedule('smart-notification-persistent-repeats','*/5 * * * *','select public.materialize_persistent_notification_repeats();');
 end if;
end;
$schedule$;
commit;
