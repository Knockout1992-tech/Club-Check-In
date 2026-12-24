-- Expand supported push delivery for Admin and First-Aider notification rules.
-- Coach push remains unchanged. Security/privacy alerts remain dashboard-only.
-- System Admin critical security alerts remain protected and cannot be redirected.

create or replace function public.save_notification_rule(
    p_system_admin_pin text,
    p_rule_key text,
    p_enabled boolean,
    p_recipient_roles text[],
    p_recipient_age_group_ids bigint[],
    p_channel text,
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
    if p_channel not in ('dashboard','push') then raise exception 'Invalid delivery channel'; end if;
    if p_timing_mode not in ('immediate','before','on','after','persistent') then raise exception 'Invalid timing'; end if;
    if p_frequency_mode not in ('once','milestone','persistent') then raise exception 'Invalid frequency'; end if;

    -- Timing, frequency, grouping and quiet-hours remain source-workflow-owned.
    -- Do not expose controls that would save values without changing delivery.
    if p_timing_mode is distinct from v_old.timing_mode
       or p_timing_offset_days is distinct from v_old.timing_offset_days
       or p_delivery_time is distinct from v_old.delivery_time
       or p_frequency_mode is distinct from v_old.frequency_mode
       or p_frequency_interval_days is distinct from v_old.frequency_interval_days
       or p_grouping_enabled is distinct from v_old.grouping_enabled
       or p_grouping_window_minutes is distinct from v_old.grouping_window_minutes
       or coalesce(p_recipient_age_group_ids,'{}'::bigint[]) is distinct from v_old.recipient_age_group_ids
       or coalesce(p_quiet_hours_enabled,false) is distinct from v_old.quiet_hours_enabled
       or p_quiet_hours_start is distinct from v_old.quiet_hours_start
       or p_quiet_hours_end is distinct from v_old.quiet_hours_end then
        raise exception 'Timing, frequency and grouping are managed by the source workflow and cannot be changed here';
    end if;
    if p_timing_offset_days not between -365 and 365 then raise exception 'Timing offset is out of range'; end if;
    if p_frequency_interval_days not between 0 and 365 then raise exception 'Frequency interval is out of range'; end if;
    if p_grouping_window_minutes not between 0 and 120 then raise exception 'Grouping window is out of range'; end if;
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

    if v_old.category='coach' and p_channel<>'push' then
        raise exception 'Coach event notifications must continue to use the existing push channel';
    end if;
    if p_channel='push' and v_old.category not in ('coach','admin','first_aid') then
        raise exception 'Push delivery is not supported for this notification category';
    end if;
    if p_channel='push' and v_old.category='first_aid'
       and 'system_admin'=any(p_recipient_roles) then
        raise exception 'First-Aider push delivery can only target First Aiders; System Admin recipients must use dashboard delivery';
    end if;

    if v_old.protected and (
        p_enabled is distinct from true
        or p_recipient_roles is distinct from array['system_admin']::text[]
        or p_channel<>'dashboard'
        or p_timing_mode<>'immediate'
        or coalesce(p_quiet_hours_enabled,false)
    ) then
        raise exception 'Critical System Admin security alerts are protected and cannot be disabled, redirected or delayed';
    end if;

    update public.notification_rules
       set enabled=p_enabled,
           recipient_roles=p_recipient_roles,
           recipient_age_group_ids=coalesce(p_recipient_age_group_ids,'{}'::bigint[]),
           channel=p_channel,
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
         jsonb_build_object('rule_key',p_rule_key,'enabled',v_new.enabled,'channel',v_new.channel,'recipient_roles',v_new.recipient_roles));

    return to_jsonb(v_new);
end;
$function$;

revoke all on function public.save_notification_rule(text,text,boolean,text[],bigint[],text,text,integer,time,text,integer,boolean,integer,boolean,time,time) from public;
grant execute on function public.save_notification_rule(text,text,boolean,text[],bigint[],text,text,integer,time,text,integer,boolean,integer,boolean,time,time) to anon, authenticated;
