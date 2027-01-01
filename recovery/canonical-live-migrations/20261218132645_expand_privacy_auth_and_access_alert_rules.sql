
create or replace function public.capture_privacy_security_signal()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_count integer := 0;
  v_fingerprint text;
  v_severity text;
  v_title text;
  v_summary text;
  v_type text;
  v_ids bigint[];
  v_actor text;
  v_existing bigint;
begin
  v_actor := nullif(NEW.actor_reference,'');
  v_type := null;

  if NEW.severity = 'critical' then
    v_type := 'critical_security_event';
    v_severity := 'critical';
    v_title := 'Critical security event recorded';
    v_summary := 'A critical security event was written to the audit log. Review the source event and determine whether containment or incident registration is required.';
    v_fingerprint := 'critical:' || NEW.source_system || ':' || NEW.event_type || ':' || coalesce(v_actor,'unknown');
    select array_agg(id order by occurred_at desc) into v_ids
      from (select id,occurred_at from public.system_admin_audit_log
        where source_system=NEW.source_system and event_type=NEW.event_type
          and coalesce(actor_reference,'')=coalesce(NEW.actor_reference,'')
          and occurred_at >= now()-interval '30 minutes'
        order by occurred_at desc limit 20) q;
    v_count := coalesce(cardinality(v_ids),1);
  elsif NEW.event_type in ('pin_verification','parent_pin_verification','personal_pin_login','passkey_login','installation_access_verification')
        and NEW.outcome in ('failed','denied','blocked','locked_out') then
    select count(*),array_agg(id order by occurred_at desc)
      into v_count,v_ids
      from (select id,occurred_at from public.system_admin_audit_log
        where event_type=NEW.event_type and outcome in ('failed','denied','blocked','locked_out')
          and source_system=NEW.source_system
          and coalesce(actor_reference,'')=coalesce(NEW.actor_reference,'')
          and occurred_at >= now()-interval '10 minutes'
        order by occurred_at desc limit 20) q;
    if v_count >= 3 then
      v_type := 'repeated_authentication_failures';
      v_severity := case when v_count >= 5 then 'critical' else 'high' end;
      v_title := 'Repeated authentication failures';
      v_summary := 'Three or more failed, denied or blocked authentication checks were recorded for the same actor and event type within ten minutes. Verify whether this is user error or attempted access.';
      v_fingerprint := 'auth-failures:' || NEW.source_system || ':' || NEW.event_type || ':' || coalesce(v_actor,'unknown');
    end if;
  elsif NEW.event_type='personal_data_bundle_accessed' then
    select count(*),array_agg(id order by occurred_at desc)
      into v_count,v_ids
      from (select id,occurred_at from public.system_admin_audit_log
        where event_type='personal_data_bundle_accessed'
          and source_system=NEW.source_system
          and coalesce(actor_reference,'')=coalesce(NEW.actor_reference,'')
          and occurred_at >= now()-interval '15 minutes'
        order by occurred_at desc limit 20) q;
    if v_count >= 3 then
      v_type := 'repeated_personal_data_exports';
      v_severity := 'high';
      v_title := 'Repeated personal data bundle access';
      v_summary := 'Three or more personal-data bundle access events were recorded for the same actor within fifteen minutes. Confirm the activity was authorised and proportionate.';
      v_fingerprint := 'data-bundle:' || NEW.source_system || ':' || coalesce(v_actor,'unknown');
    end if;
  elsif NEW.event_type='user_access_assignments_changed' then
    select count(*),array_agg(id order by occurred_at desc)
      into v_count,v_ids
      from (select id,occurred_at from public.system_admin_audit_log
        where event_type='user_access_assignments_changed'
          and source_system=NEW.source_system
          and coalesce(actor_reference,'')=coalesce(NEW.actor_reference,'')
          and occurred_at >= now()-interval '30 minutes'
        order by occurred_at desc limit 20) q;
    if v_count >= 3 then
      v_type := 'repeated_access_changes';
      v_severity := 'high';
      v_title := 'Multiple user access changes';
      v_summary := 'Three or more role or access assignment changes were recorded for the same actor within thirty minutes. Confirm each change was authorised.';
      v_fingerprint := 'access-changes:' || NEW.source_system || ':' || coalesce(v_actor,'unknown');
    end if;
  elsif NEW.event_type in ('personal_data_erasure_executed','system_admin_pin_changed','passkey_registration') then
    v_type := 'sensitive_admin_change';
    v_severity := 'medium';
    v_title := 'Sensitive privacy or access change';
    v_summary := 'A sensitive administrative change was recorded. Confirm the change was authorised and retain the reason or supporting evidence.';
    v_fingerprint := 'sensitive-change:' || NEW.source_system || ':' || NEW.event_type || ':' || NEW.id::text;
    v_ids := array[NEW.id];
    v_count := 1;
  end if;

  if v_type is null then return NEW; end if;

  select id into v_existing from public.privacy_security_alerts
   where fingerprint=v_fingerprint and status in ('open','acknowledged')
   order by id desc limit 1 for update;

  if v_existing is not null then
    update public.privacy_security_alerts
      set severity=case when v_severity='critical' or (v_severity='high' and severity='medium') then v_severity else severity end,
          event_count=greatest(event_count,v_count),
          source_event_ids=(select coalesce(array_agg(distinct z), '{}') from unnest(source_event_ids || coalesce(v_ids,'{}')) z),
          last_seen_at=now(),updated_at=now()
      where id=v_existing;
  else
    insert into public.privacy_security_alerts(fingerprint,alert_type,severity,title,summary,source_system,source_event_type,actor_reference,event_count,source_event_ids)
    values(v_fingerprint,v_type,v_severity,v_title,v_summary,NEW.source_system,NEW.event_type,v_actor,v_count,coalesce(v_ids,array[NEW.id]));
  end if;
  return NEW;
end;
$$;
