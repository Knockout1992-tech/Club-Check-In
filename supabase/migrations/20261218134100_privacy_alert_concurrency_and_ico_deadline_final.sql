-- Final concurrency-safe privacy alerting and breach deadline indicators.
create or replace function public.capture_privacy_security_signal()
returns trigger language plpgsql security definer set search_path=''
as $$
declare
 v_count integer:=0; v_threshold integer:=3; v_fingerprint text; v_severity text;
 v_title text; v_summary text; v_type text; v_ids bigint[]; v_actor text; v_existing bigint;
begin
 v_actor:=nullif(NEW.actor_reference,'');
 if NEW.event_type in ('pin_verification','parent_pin_verification','personal_pin_login','passkey_login','installation_access_verification')
    and NEW.outcome in ('failed','denied','blocked','locked_out') then
  v_threshold:=case when v_actor is null then 5 else 3 end;
  select count(*),array_agg(id order by occurred_at desc) into v_count,v_ids from
   (select id,occurred_at from public.system_admin_audit_log where event_type=NEW.event_type
    and outcome in ('failed','denied','blocked','locked_out') and source_system=NEW.source_system
    and actor_reference is not distinct from NEW.actor_reference and occurred_at>=now()-interval '10 minutes'
    order by occurred_at desc limit 20) q;
  if v_count>=v_threshold then
   v_type:='repeated_authentication_failures';v_severity:=case when v_count>=5 then 'critical' else 'high' end;
   v_title:='Repeated authentication failures';v_summary:='Repeated failed or blocked authentication checks were recorded within ten minutes. Review the audit events and determine whether the activity was expected.';
   v_fingerprint:='auth-failures:'||NEW.source_system||':'||NEW.event_type||':'||coalesce(v_actor,'unknown');
  end if;
 elsif NEW.event_type='personal_data_bundle_accessed' then
  v_threshold:=case when v_actor is null then 5 else 3 end;
  select count(*),array_agg(id order by occurred_at desc) into v_count,v_ids from
   (select id,occurred_at from public.system_admin_audit_log where event_type=NEW.event_type
    and source_system=NEW.source_system and actor_reference is not distinct from NEW.actor_reference
    and occurred_at>=now()-interval '15 minutes' order by occurred_at desc limit 20) q;
  if v_count>=v_threshold then
   v_type:='repeated_personal_data_exports';v_severity:='high';v_title:='Repeated personal data bundle access';
   v_summary:='Repeated personal-data bundle access was recorded within fifteen minutes. Confirm the activity was authorised and proportionate.';
   v_fingerprint:='data-bundle:'||NEW.source_system||':'||coalesce(v_actor,'unknown');
  end if;
 elsif NEW.event_type='user_access_assignments_changed' then
  v_threshold:=case when v_actor is null then 5 else 3 end;
  select count(*),array_agg(id order by occurred_at desc) into v_count,v_ids from
   (select id,occurred_at from public.system_admin_audit_log where event_type=NEW.event_type
    and source_system=NEW.source_system and actor_reference is not distinct from NEW.actor_reference
    and occurred_at>=now()-interval '30 minutes' order by occurred_at desc limit 20) q;
  if v_count>=v_threshold then
   v_type:='repeated_access_changes';v_severity:='high';v_title:='Multiple user access changes';
   v_summary:='Multiple role or access assignment changes were recorded within thirty minutes. Confirm each change was authorised.';
   v_fingerprint:='access-changes:'||NEW.source_system||':'||coalesce(v_actor,'unknown');
  end if;
 elsif NEW.severity='critical' then
  v_type:='critical_security_event';v_severity:='critical';v_title:='Critical security event recorded';
  v_summary:='A critical security event was written to the audit log. Review and determine whether containment or incident registration is required.';
  v_fingerprint:='critical:'||NEW.source_system||':'||NEW.event_type||':'||coalesce(v_actor,'unknown');
  select array_agg(id order by occurred_at desc) into v_ids from
   (select id,occurred_at from public.system_admin_audit_log where source_system=NEW.source_system
    and event_type=NEW.event_type and actor_reference is not distinct from NEW.actor_reference
    and occurred_at>=now()-interval '30 minutes' order by occurred_at desc limit 20) q;
  v_count:=coalesce(cardinality(v_ids),1);
 elsif NEW.event_type in ('personal_data_erasure_executed','system_admin_pin_changed','passkey_registration') then
  v_type:='sensitive_admin_change';v_severity:='medium';v_title:='Sensitive privacy or access change';
  v_summary:='A sensitive administrative change was recorded. Confirm that it was authorised.';
  v_fingerprint:='sensitive-change:'||NEW.source_system||':'||NEW.event_type||':'||NEW.id::text;v_ids:=array[NEW.id];v_count:=1;
 end if;
 if v_type is null then return NEW;end if;
 perform pg_advisory_xact_lock(hashtextextended(v_fingerprint,0));
 select id into v_existing from public.privacy_security_alerts where fingerprint=v_fingerprint
 and status in ('open','acknowledged') order by id desc limit 1 for update;
 if v_existing is not null then
  update public.privacy_security_alerts set
   severity=case when v_severity='critical' or (v_severity='high' and severity='medium') then v_severity else severity end,
   event_count=greatest(event_count,v_count),
   source_event_ids=(select coalesce(array_agg(distinct z),'{}') from unnest(source_event_ids||coalesce(v_ids,'{}')) z),
   last_seen_at=now(),updated_at=now() where id=v_existing;
 else
  insert into public.privacy_security_alerts(fingerprint,alert_type,severity,title,summary,source_system,source_event_type,actor_reference,event_count,source_event_ids)
  values(v_fingerprint,v_type,v_severity,v_title,v_summary,NEW.source_system,NEW.event_type,v_actor,v_count,coalesce(v_ids,array[NEW.id]));
 end if;
 return NEW;
end; $$;

create or replace function public.get_privacy_gdpr_dashboard(p_system_admin_pin text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_result jsonb;
begin
 if not public._verify_system_admin_pin(p_system_admin_pin) then return null; end if;
 select jsonb_build_object(
 'open_incidents',(select count(*) from public.privacy_incidents where status<>'closed'),
 'critical_incidents',(select count(*) from public.privacy_incidents where status<>'closed' and severity='critical'),
 'ico_decisions_overdue',(select count(*) from public.privacy_incidents where status<>'closed' and ico_decision='pending' and breach_assessment='personal_data_breach' and awareness_at is not null and awareness_at+interval '72 hours'<now()),
 'ico_decisions_due_24h',(select count(*) from public.privacy_incidents where status<>'closed' and ico_decision='pending' and breach_assessment='personal_data_breach' and awareness_at is not null and awareness_at+interval '72 hours' between now() and now()+interval '24 hours'),
 'overdue_reviews',(select count(*) from public.privacy_compliance_register where status in ('needs_review','action_required') and due_at is not null and due_at<now()),
 'overdue_data_requests',(select count(*) from public.personal_data_requests where status not in ('completed','partially_completed','refused','withdrawn') and coalesce(extended_due_at,due_at)<now()),
 'requests_due_7_days',(select count(*) from public.personal_data_requests where status not in ('completed','partially_completed','refused','withdrawn') and coalesce(extended_due_at,due_at)>=now() and coalesce(extended_due_at,due_at)<=now()+interval '7 days'),
 'processing_reviews_due',(select count(*) from public.privacy_processing_inventory where status in ('needs_review','action_required') and review_due_at is not null and review_due_at<now()+interval '30 days'),
 'processor_reviews_due',(select count(*) from public.privacy_processors where status in ('needs_review','action_required') and review_due_at is not null and review_due_at<now()+interval '30 days'),
 'open_requests',(select count(*) from public.personal_data_requests where status not in ('completed','partially_completed','refused','withdrawn')),
 'active_holds',(select count(*) from public.retention_holds where status='active'),
 'open_alerts',(select count(*) from public.privacy_security_alerts where status in ('open','acknowledged')),
 'high_priority_alerts',(select count(*) from public.privacy_security_alerts where status in ('open','acknowledged') and severity in ('high','critical')),
 'recent_security_signals',coalesce((select jsonb_agg(to_jsonb(s)) from (select id,occurred_at,source_system,severity,event_type,outcome,actor_type,actor_reference,details from public.system_admin_audit_log where severity in ('high','critical') or outcome in ('failed','denied','blocked') order by occurred_at desc,id desc limit 25) s),'[]'::jsonb)
 ) into v_result;
 insert into public.system_admin_audit_log(source_system,severity,event_type,outcome,actor_type)
 values('club_check_in','info','privacy_gdpr_centre_opened','success','system_admin');
 return v_result;
end; $$;
revoke execute on function public.get_privacy_gdpr_dashboard(text) from public,authenticated;
grant execute on function public.get_privacy_gdpr_dashboard(text) to anon;
