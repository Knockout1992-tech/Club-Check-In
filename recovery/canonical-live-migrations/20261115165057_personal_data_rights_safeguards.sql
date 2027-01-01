
create or replace function public.create_personal_data_request(
 p_system_admin_pin text,p_request_type text,p_subject_type text,p_subject_reference text,p_subject_name text,
 p_subject_locator jsonb,p_requester_name text,p_requester_relationship text,p_contact_method text,p_contact_details text,
 p_received_at timestamptz,p_identity_status text,p_authority_status text,p_scope_notes text
) returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare v_id bigint;v_ref text;v_due timestamptz;v_status text;
begin
 if not public._verify_system_admin_pin(p_system_admin_pin) then return null; end if;
 if p_request_type not in ('access','erasure','rectification','restriction','objection','portability','other')
  or p_subject_type not in ('parent','child','portal_child') or nullif(btrim(p_subject_name),'') is null
  or nullif(btrim(p_requester_name),'') is null
  or p_requester_relationship not in ('self','parent_or_guardian','authorised_representative','other')
  or p_contact_method not in ('email','letter','phone','club_contact_route')
  or p_identity_status not in ('unverified','verified','more_information_required','not_applicable')
  or p_authority_status not in ('not_applicable','unverified','verified','not_authorised') or p_received_at is null then
  return jsonb_build_object('success',false,'message','Complete the required request details.');
 end if;
 if p_subject_type='parent' and (p_subject_reference is null or not exists(select 1 from public.match_parent_access where id=p_subject_reference::bigint)) then
  return jsonb_build_object('success',false,'message','Parent account not found.'); end if;
 if p_subject_type='child' and (p_subject_reference is null or not exists(select 1 from public.players where player_id=regexp_replace(p_subject_reference,'^player:',''))) then
  return jsonb_build_object('success',false,'message','Player record not found.'); end if;
 if p_subject_type='portal_child' and (p_subject_locator is null or p_subject_locator->>'age_group_id' is null
   or (p_subject_locator->>'parent_name' is null and p_subject_locator->>'family_id' is null)) then
  return jsonb_build_object('success',false,'message','Parent Portal child selection is incomplete.'); end if;
 v_due:=p_received_at+interval '1 month';
 v_status:=case when p_identity_status<>'verified' then 'awaiting_identity'
  when p_authority_status='not_authorised' then 'awaiting_authority'
  when p_authority_status not in ('verified','not_applicable') then 'awaiting_authority' else 'in_review' end;
 insert into public.personal_data_requests(request_type,subject_type,subject_reference,subject_name,subject_locator,
  requester_name,requester_relationship,contact_method,contact_details,received_at,due_at,identity_status,authority_status,status,scope_notes)
 values(p_request_type,p_subject_type,p_subject_reference,btrim(p_subject_name),coalesce(p_subject_locator,'{}'::jsonb),
  btrim(p_requester_name),p_requester_relationship,p_contact_method,nullif(btrim(p_contact_details),''),p_received_at,v_due,
  p_identity_status,p_authority_status,v_status,nullif(btrim(p_scope_notes),'')) returning id,request_ref into v_id,v_ref;
 insert into public.system_admin_audit_log(source_system,severity,event_type,outcome,actor_type,request_id,details)
 values('club_check_in','info','personal_data_request_created','success','system_admin',v_ref,
  jsonb_build_object('request_type',p_request_type,'subject_type',p_subject_type,'due_at',v_due));
 return jsonb_build_object('success',true,'id',v_id,'request_ref',v_ref,'due_at',v_due);
exception when invalid_text_representation then return jsonb_build_object('success',false,'message','The selected subject reference is invalid.');
end;$function$;

create or replace function public.execute_personal_data_erasure(
 p_system_admin_pin text,p_request_id bigint,p_confirm_reference text
) returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare r public.personal_data_requests%rowtype;v_player_id text;v_parent_id bigint;v_family_id bigint;
 v_member_count int;v_deleted int:=0;v_removed int:=0;v_preview jsonb;
begin
 if not public._verify_system_admin_pin(p_system_admin_pin) then return null; end if;
 select * into r from public.personal_data_requests where id=p_request_id for update;
 if not found or r.request_type<>'erasure' then return jsonb_build_object('success',false,'message','Erasure request not found.'); end if;
 if r.request_ref<>p_confirm_reference then return jsonb_build_object('success',false,'message','Confirmation reference does not match.'); end if;
 if r.identity_status<>'verified' or r.authority_status not in ('verified','not_applicable') then return jsonb_build_object('success',false,'message','Identity and authority must be verified.'); end if;
 if r.status not in ('in_review','ready_to_send') then return jsonb_build_object('success',false,'message','Request is not in an approved review state.'); end if;
 v_preview:=public.preview_personal_data_erasure(p_system_admin_pin,p_request_id);
 if coalesce((v_preview->>'can_erase')::boolean,false) is not true then return jsonb_build_object('success',false,'message','Deletion is blocked by one or more retention holds. Review the deletion preview.','preview',v_preview); end if;
 if r.subject_type='parent' then
  v_parent_id:=r.subject_reference::bigint;
  select family_id into v_family_id from public.match_parent_access where id=v_parent_id for update;
  if not found then return jsonb_build_object('success',false,'message','Parent account no longer exists.'); end if;
  delete from public.match_parent_family_invitations where invited_by_parent_id=v_parent_id or accepted_by_parent_id=v_parent_id;
  get diagnostics v_removed=row_count;
  delete from public.match_parent_family_invites where invited_by_parent_id=v_parent_id or accepted_by_parent_id=v_parent_id;
  get diagnostics v_deleted=row_count;v_removed:=v_removed+v_deleted;
  update public.match_submissions set parent_name='Former parent',parent_contact=null,edit_token_hash=null,
   edit_lock_token_hash=null,edit_lock_expires_at=null,last_updated_by_parent_id=null
  where last_updated_by_parent_id=v_parent_id;
  update public.match_parent_family_members set linked_by_parent_id=null where linked_by_parent_id=v_parent_id;
  if v_family_id is not null then
   delete from public.match_parent_family_members where family_id=v_family_id and parent_access_id=v_parent_id;
   select count(*) into v_member_count from public.match_parent_family_members where family_id=v_family_id;
   if v_member_count>0 then
    update public.match_parent_families set created_by_parent_id=(select min(parent_access_id) from public.match_parent_family_members where family_id=v_family_id)
     where id=v_family_id and created_by_parent_id=v_parent_id;
   else
    update public.match_submissions set family_id=null where family_id=v_family_id;
    update public.match_parent_access set family_id=null where family_id=v_family_id;
    delete from public.match_parent_family_invitations where family_id=v_family_id;
    delete from public.match_parent_family_invites where family_id=v_family_id;
    delete from public.match_parent_families where id=v_family_id;
   end if;
  end if;
  update public.match_parent_access set family_id=null where id=v_parent_id;
  delete from public.match_parent_access where id=v_parent_id;
  get diagnostics v_deleted=row_count;
  if v_deleted<>1 then raise exception 'Parent account could not be removed completely.'; end if;
  v_removed:=v_removed+v_deleted;
 elsif r.subject_type='child' then
  v_player_id:=regexp_replace(r.subject_reference,'^player:','');
  delete from public.attendance_records where player_id=v_player_id;get diagnostics v_removed=row_count;
  delete from public.match_availability where player_id=v_player_id;get diagnostics v_deleted=row_count;v_removed:=v_removed+v_deleted;
  delete from public.players where player_id=v_player_id;get diagnostics v_deleted=row_count;
  if v_deleted<>1 then raise exception 'Player record could not be removed completely.'; end if;
  v_removed:=v_removed+v_deleted;
 elsif r.subject_type='portal_child' then
  delete from public.match_availability ma using public.match_submissions ms
  where ma.submission_id=ms.id and ma.player_id is null and ma.child_name=r.subject_name
   and ma.age_group_id=(r.subject_locator->>'age_group_id')::bigint
   and coalesce(ma.school_year,'')=coalesce(r.subject_locator->>'school_year','')
   and ((r.subject_locator->>'family_id' is not null and ms.family_id=(r.subject_locator->>'family_id')::bigint)
    or (r.subject_locator->>'family_id' is null and ms.family_id is null and ms.parent_name=r.subject_locator->>'parent_name'));
  get diagnostics v_removed=row_count;
 end if;
 update public.personal_data_requests set status='completed',decision='live_system_erasure_completed',
  response_notes='Identified live application records were erased. This operation does not immediately remove encrypted provider backups or independently retained provider security/operational logs; those are subject to the documented supplier backup and retention lifecycle. Anonymous aggregate statistics and records retained under an applicable legal or safeguarding exception are outside this operation.',
  completed_at=now(),updated_at=now() where id=p_request_id;
 insert into public.system_admin_audit_log(source_system,severity,event_type,outcome,actor_type,request_id,details)
 values('club_check_in','warning','personal_data_erasure_executed','success','system_admin',r.request_ref,
  jsonb_build_object('subject_type',r.subject_type,'records_removed',v_removed,
   'retention_note','No names, account identifiers or child details recorded in this audit event.'));
 return jsonb_build_object('success',true,'request_ref',r.request_ref,'records_removed',v_removed,
  'message','Erasure completed for the identified live application records. Check supplier backups and logs against the club retention arrangements before confirming full erasure.');
end;$function$;
