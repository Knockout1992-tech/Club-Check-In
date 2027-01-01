
revoke execute on function public.list_privacy_security_alerts(text) from authenticated,public;
revoke execute on function public.update_privacy_security_alert(text,bigint,text,text,text) from authenticated,public;
revoke execute on function public.get_privacy_gdpr_dashboard(text) from authenticated,public;
revoke execute on function public.list_privacy_incidents(text) from authenticated,public;
revoke execute on function public.save_privacy_incident(text,bigint,text,text,text,text,timestamptz,timestamptz,text,integer,boolean,boolean,boolean,text,timestamptz,text,timestamptz,text,text,text) from authenticated,public;
revoke execute on function public.add_privacy_incident_event(text,bigint,text,text) from authenticated,public;
revoke execute on function public.list_privacy_incident_events(text,bigint) from authenticated,public;
revoke execute on function public.list_privacy_compliance_register(text) from authenticated,public;
revoke execute on function public.update_privacy_compliance_control(text,bigint,text,text,timestamptz,text) from authenticated,public;
grant execute on function public.list_privacy_security_alerts(text) to anon;
grant execute on function public.update_privacy_security_alert(text,bigint,text,text,text) to anon;
grant execute on function public.get_privacy_gdpr_dashboard(text) to anon;
grant execute on function public.list_privacy_incidents(text) to anon;
grant execute on function public.save_privacy_incident(text,bigint,text,text,text,text,timestamptz,timestamptz,text,integer,boolean,boolean,boolean,text,timestamptz,text,timestamptz,text,text,text) to anon;
grant execute on function public.add_privacy_incident_event(text,bigint,text,text) to anon;
grant execute on function public.list_privacy_incident_events(text,bigint) to anon;
grant execute on function public.list_privacy_compliance_register(text) to anon;
grant execute on function public.update_privacy_compliance_control(text,bigint,text,text,timestamptz,text) to anon;

create or replace function public.save_privacy_incident(
  p_system_admin_pin text, p_incident_id bigint, p_title text, p_description text,
  p_status text, p_severity text, p_discovered_at timestamptz, p_awareness_at timestamptz,
  p_breach_assessment text, p_affected_people_count integer, p_special_category_data boolean,
  p_children_data boolean, p_likely_high_risk boolean, p_ico_decision text,
  p_ico_notified_at timestamptz, p_individuals_decision text, p_individuals_notified_at timestamptz,
  p_containment_notes text, p_decision_notes text, p_owner text
) returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_id bigint; v_ref text; v_old public.privacy_incidents%rowtype;
begin
  if not public._verify_system_admin_pin(p_system_admin_pin) then return null; end if;
  if coalesce(length(trim(p_title)),0)<5 or length(p_title)>180 then raise exception 'Enter an incident title between 5 and 180 characters'; end if;
  if p_status not in ('open','investigating','contained','awaiting_decision','closed')
     or p_severity not in ('low','medium','high','critical')
     or p_breach_assessment not in ('not_assessed','not_a_breach','personal_data_breach')
     or p_ico_decision not in ('pending','not_required','required')
     or p_individuals_decision not in ('pending','not_required','required') then
    raise exception 'Invalid incident status or assessment value';
  end if;
  if p_breach_assessment='not_a_breach' and coalesce(length(trim(p_decision_notes)),0)<10 then
    raise exception 'Record the rationale before marking this as not a personal data breach';
  end if;
  if p_ico_decision='not_required' and coalesce(length(trim(p_decision_notes)),0)<10 then
    raise exception 'Record the rationale for not notifying the ICO';
  end if;
  if p_individuals_decision='not_required' and coalesce(length(trim(p_decision_notes)),0)<10 then
    raise exception 'Record the rationale for not notifying affected individuals';
  end if;
  if p_ico_notified_at is not null and p_ico_decision <> 'required' then raise exception 'ICO notification date requires a required notification decision'; end if;
  if p_individuals_notified_at is not null and p_individuals_decision <> 'required' then raise exception 'Individual notification date requires a required notification decision'; end if;
  if p_incident_id is null then
    insert into public.privacy_incidents(title,description,status,severity,discovered_at,awareness_at,breach_assessment,affected_people_count,special_category_data,children_data,likely_high_risk,ico_decision,ico_notified_at,individuals_decision,individuals_notified_at,containment_notes,decision_notes,owner,closed_at)
    values(trim(p_title),coalesce(p_description,''),p_status,p_severity,coalesce(p_discovered_at,now()),p_awareness_at,p_breach_assessment,p_affected_people_count,coalesce(p_special_category_data,false),coalesce(p_children_data,false),coalesce(p_likely_high_risk,false),p_ico_decision,p_ico_notified_at,p_individuals_decision,p_individuals_notified_at,coalesce(p_containment_notes,''),coalesce(p_decision_notes,''),coalesce(p_owner,''),case when p_status='closed' then now() else null end)
    returning id,incident_ref into v_id,v_ref;
    insert into public.privacy_incident_events(incident_id,event_type,event_notes)
    values(v_id,'incident_created','Incident case created.');
  else
    select * into v_old from public.privacy_incidents where id=p_incident_id for update;
    if not found then raise exception 'Incident case not found'; end if;
    update public.privacy_incidents set title=trim(p_title),description=coalesce(p_description,''),status=p_status,severity=p_severity,discovered_at=coalesce(p_discovered_at,discovered_at),awareness_at=p_awareness_at,breach_assessment=p_breach_assessment,affected_people_count=p_affected_people_count,special_category_data=coalesce(p_special_category_data,false),children_data=coalesce(p_children_data,false),likely_high_risk=coalesce(p_likely_high_risk,false),ico_decision=p_ico_decision,ico_notified_at=p_ico_notified_at,individuals_decision=p_individuals_decision,individuals_notified_at=p_individuals_notified_at,containment_notes=coalesce(p_containment_notes,''),decision_notes=coalesce(p_decision_notes,''),owner=coalesce(p_owner,''),updated_at=now(),closed_at=case when p_status='closed' then coalesce(closed_at,now()) else null end
    where id=p_incident_id returning id,incident_ref into v_id,v_ref;
    if row(v_old.status,v_old.severity,v_old.breach_assessment,v_old.ico_decision,v_old.awareness_at,v_old.affected_people_count)
       is distinct from row(p_status,p_severity,p_breach_assessment,p_ico_decision,p_awareness_at,p_affected_people_count) then
      insert into public.privacy_incident_events(incident_id,event_type,event_notes)
      values(v_id,'assessment_updated','Incident status, severity, awareness time, impact scope or notification assessment updated.');
    end if;
  end if;
  insert into public.system_admin_audit_log(source_system,severity,event_type,outcome,actor_type,details)
  values('club_check_in','high','privacy_incident_saved','success','system_admin',jsonb_build_object('incident_ref',v_ref,'incident_id',v_id));
  return jsonb_build_object('id',v_id,'incident_ref',v_ref);
end;
$$;
revoke execute on function public.save_privacy_incident(text,bigint,text,text,text,text,timestamptz,timestamptz,text,integer,boolean,boolean,boolean,text,timestamptz,text,timestamptz,text,text,text) from authenticated,public;
grant execute on function public.save_privacy_incident(text,bigint,text,text,text,text,timestamptz,timestamptz,text,integer,boolean,boolean,boolean,text,timestamptz,text,timestamptz,text,text,text) to anon;
