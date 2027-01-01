
create or replace function public.list_personal_data_requests(p_system_admin_pin text)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare v_rows jsonb;
begin
 if not public._verify_system_admin_pin(p_system_admin_pin) then return null; end if;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.received_at desc),'[]'::jsonb) into v_rows
 from (select id,request_ref,request_type,subject_type,subject_name,requester_name,requester_relationship,
  received_at,due_at,extended_due_at,identity_status,authority_status,status,decision,sent_at,sent_via,completed_at
  from public.personal_data_requests order by received_at desc limit 100) x;
 return jsonb_build_object('success',true,'requests',v_rows);
end;$function$;

create or replace function public.preview_personal_data_erasure(
 p_system_admin_pin text,p_request_id bigint
) returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare r public.personal_data_requests%rowtype; v_player_id text; v_parent_id bigint;
 v_counts jsonb; v_blockers jsonb := '[]'::jsonb; v_count int;
begin
 if not public._verify_system_admin_pin(p_system_admin_pin) then return null; end if;
 select * into r from public.personal_data_requests where id=p_request_id;
 if not found or r.request_type<>'erasure' then return jsonb_build_object('success',false,'message','Erasure request not found.'); end if;
 if r.identity_status<>'verified' or r.authority_status not in ('verified','not_applicable') then
  return jsonb_build_object('success',false,'message','Identity and, where relevant, parental authority must be verified first.');
 end if;
 if r.subject_type='parent' then
  v_parent_id:=r.subject_reference::bigint;
  select jsonb_build_object(
   'parent_account',1,
   'family_memberships',(select count(*) from public.match_parent_family_members where parent_access_id=v_parent_id),
   'invitations',(select count(*) from public.match_parent_family_invitations where invited_by_parent_id=v_parent_id or accepted_by_parent_id=v_parent_id),
   'submissions_authored',(select count(*) from public.match_submissions where last_updated_by_parent_id=v_parent_id)
  ) into v_counts;
  select count(*) into v_count from public.retention_holds h where h.status='active' and
   ((h.target_table='match_parent_access' and h.target_reference=v_parent_id::text)
    or (h.target_table='match_parent_family_invitations' and h.target_reference in
       (select id::text from public.match_parent_family_invitations where invited_by_parent_id=v_parent_id or accepted_by_parent_id=v_parent_id))
    or (h.target_table='match_parent_family_invites' and h.target_reference in
       (select id::text from public.match_parent_family_invites where invited_by_parent_id=v_parent_id or accepted_by_parent_id=v_parent_id)));
  if v_count>0 then v_blockers:=v_blockers||jsonb_build_array(jsonb_build_object('type','retention_hold','count',v_count,'message','One or more parent account or invitation records are on hold.')); end if;
 elsif r.subject_type='child' then
  v_player_id:=regexp_replace(r.subject_reference,'^player:','');
  select jsonb_build_object(
   'player_record',1,
   'attendance_records',(select count(*) from public.attendance_records where player_id=v_player_id),
   'availability_records',(select count(*) from public.match_availability where player_id=v_player_id)
  ) into v_counts;
  select count(*) into v_count from public.retention_holds h where h.status='active' and
   ((h.target_table='players' and h.target_reference=v_player_id)
    or (h.target_table='attendance_records' and h.target_reference in (select id::text from public.attendance_records where player_id=v_player_id))
    or (h.target_table='match_availability' and h.target_reference in (select id::text from public.match_availability where player_id=v_player_id)));
  if v_count>0 then v_blockers:=v_blockers||jsonb_build_array(jsonb_build_object('type','retention_hold','count',v_count,'message','One or more child records are protected by a retention hold.')); end if;
 elsif r.subject_type='portal_child' then
  select jsonb_build_object('availability_records',count(*)) into v_counts
  from public.match_availability ma join public.match_submissions ms on ms.id=ma.submission_id
  where ma.player_id is null and ma.child_name=r.subject_name
   and ma.age_group_id=(r.subject_locator->>'age_group_id')::bigint
   and coalesce(ma.school_year,'')=coalesce(r.subject_locator->>'school_year','')
   and ((r.subject_locator->>'family_id' is not null and ms.family_id=(r.subject_locator->>'family_id')::bigint)
    or (r.subject_locator->>'family_id' is null and ms.family_id is null and ms.parent_name=r.subject_locator->>'parent_name'));
  select count(*) into v_count from public.retention_holds h where h.status='active' and h.target_table='match_availability'
   and h.target_reference in (select ma.id::text from public.match_availability ma join public.match_submissions ms on ms.id=ma.submission_id
    where ma.player_id is null and ma.child_name=r.subject_name
     and ma.age_group_id=(r.subject_locator->>'age_group_id')::bigint
     and coalesce(ma.school_year,'')=coalesce(r.subject_locator->>'school_year','')
     and ((r.subject_locator->>'family_id' is not null and ms.family_id=(r.subject_locator->>'family_id')::bigint)
      or (r.subject_locator->>'family_id' is null and ms.family_id is null and ms.parent_name=r.subject_locator->>'parent_name')));
  if v_count>0 then v_blockers:=v_blockers||jsonb_build_array(jsonb_build_object('type','retention_hold','count',v_count,'message','One or more child availability records are protected by a retention hold.')); end if;
 else return jsonb_build_object('success',false,'message','Unsupported subject type.'); end if;

 return jsonb_build_object('success',true,'request_ref',r.request_ref,'subject_type',r.subject_type,
  'records',coalesce(v_counts,'{}'::jsonb),'blockers',v_blockers,'can_erase',jsonb_array_length(v_blockers)=0,
  'retained_aggregate_note','Anonymous attendance-history totals and security records are not linked to this individual in a way that permits safe attribution. They are not included in this erasure operation.');
exception when invalid_text_representation then
 return jsonb_build_object('success',false,'message','The subject reference or scope is invalid.');
end;$function$;

create or replace function public.execute_personal_data_erasure(
 p_system_admin_pin text,p_request_id bigint,p_confirm_reference text
) returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare r public.personal_data_requests%rowtype; v_player_id text; v_parent_id bigint;
 v_family_id bigint; v_member_count int; v_deleted int:=0; v_removed int:=0; v_preview jsonb;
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
  get diagnostics v_deleted=row_count; v_removed:=v_removed+v_deleted;

  update public.match_submissions set parent_name='Former parent',parent_contact=null,
   edit_token_hash=null,edit_lock_token_hash=null,edit_lock_expires_at=null,last_updated_by_parent_id=null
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
  delete from public.attendance_records where player_id=v_player_id;
  get diagnostics v_removed=row_count;
  delete from public.match_availability where player_id=v_player_id;
  get diagnostics v_deleted=row_count; v_removed:=v_removed+v_deleted;
  delete from public.players where player_id=v_player_id;
  get diagnostics v_deleted=row_count;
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

 update public.personal_data_requests set status='completed',decision='erasure_completed',
  response_notes='Personal data in the identified application records was erased. Records subject to any applicable legal retention exception or separate anonymous aggregate records are not included.',
  completed_at=now(),updated_at=now() where id=p_request_id;
 insert into public.system_admin_audit_log(source_system,severity,event_type,outcome,actor_type,request_id,details)
 values('club_check_in','warning','personal_data_erasure_executed','success','system_admin',r.request_ref,
  jsonb_build_object('subject_type',r.subject_type,'records_removed',v_removed,
   'retention_note','No names, account identifiers or child details recorded in this audit event.'));
 return jsonb_build_object('success',true,'request_ref',r.request_ref,'records_removed',v_removed,
  'message','Erasure completed for the identified records. Prepare the response and record when it is sent.');
exception when others then
 raise;
end;$function$;

revoke all on function public.list_personal_data_requests(text) from public;
revoke all on function public.preview_personal_data_erasure(text,bigint) from public;
revoke all on function public.execute_personal_data_erasure(text,bigint,text) from public;
grant execute on function public.list_personal_data_requests(text) to anon,authenticated;
grant execute on function public.preview_personal_data_erasure(text,bigint) to anon,authenticated;
grant execute on function public.execute_personal_data_erasure(text,bigint,text) to anon,authenticated;
