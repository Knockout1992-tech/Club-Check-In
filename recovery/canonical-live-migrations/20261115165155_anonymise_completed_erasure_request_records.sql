
alter table public.personal_data_requests
 alter column subject_name drop not null,
 alter column requester_name drop not null;

do $$
declare v_def text;
begin
 select pg_get_functiondef('public.update_personal_data_request(text,bigint,text,text,text,text,text,timestamp with time zone,text,text,timestamp with time zone,text,timestamp with time zone)'::regprocedure) into v_def;
 v_def:=replace(v_def,
  '  insert into public.system_admin_audit_log(source_system,severity,event_type,outcome,actor_type,request_id,details)',
  '  if v_request.request_type=''erasure'' and p_status=''completed'' and p_sent_at is not null then
    update public.personal_data_requests
    set subject_name=null,subject_reference=null,subject_locator=''{}''::jsonb,
        requester_name=null,contact_details=null
    where id=p_request_id;
    v_request.subject_name:=null;
    v_request.subject_reference:=null;
    v_request.subject_locator:=''{}''::jsonb;
    v_request.requester_name:=null;
    v_request.contact_details:=null;
  end if;
  insert into public.system_admin_audit_log(source_system,severity,event_type,outcome,actor_type,request_id,details)');
 execute v_def;
end $$;
