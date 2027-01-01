create or replace function public.get_privacy_gdpr_dashboard(p_system_admin_pin text)
returns jsonb
language plpgsql
security definer
set search_path=''
as $function$
declare v_result jsonb;
begin
 if not public._verify_system_admin_pin(p_system_admin_pin) then return null; end if;
 select jsonb_build_object(
  'open_incidents',(select count(*) from public.privacy_incidents where status<>'closed'),
  'critical_incidents',(select count(*) from public.privacy_incidents where status<>'closed' and severity='critical'),
  -- Start the management clock when awareness is recorded, even while assessment is still in progress.
  'ico_decisions_overdue',(select count(*) from public.privacy_incidents where status<>'closed' and ico_decision='pending' and breach_assessment in ('not_assessed','personal_data_breach') and awareness_at is not null and awareness_at+interval '72 hours'<now()),
  'ico_decisions_due_24h',(select count(*) from public.privacy_incidents where status<>'closed' and ico_decision='pending' and breach_assessment in ('not_assessed','personal_data_breach') and awareness_at is not null and awareness_at+interval '72 hours' between now() and now()+interval '24 hours'),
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
end;
$function$;
revoke execute on function public.get_privacy_gdpr_dashboard(text) from public,authenticated;
grant execute on function public.get_privacy_gdpr_dashboard(text) to anon;
