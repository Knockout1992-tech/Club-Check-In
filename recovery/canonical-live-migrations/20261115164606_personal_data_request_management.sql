
create table if not exists public.personal_data_requests (
  id bigint generated always as identity primary key,
  request_ref text generated always as ('PDR-' || lpad(id::text, 8, '0')) stored unique,
  request_type text not null check (request_type in ('access','erasure','rectification','restriction','objection','portability','other')),
  subject_type text not null check (subject_type in ('parent','child','portal_child')),
  subject_reference text,
  subject_name text not null,
  subject_locator jsonb not null default '{}'::jsonb,
  requester_name text not null,
  requester_relationship text not null default 'self',
  contact_method text not null default 'club_contact_route',
  contact_details text,
  received_at timestamptz not null default now(),
  due_at timestamptz not null default (now() + interval '1 month'),
  identity_status text not null default 'unverified' check (identity_status in ('unverified','verified','more_information_required','not_applicable')),
  authority_status text not null default 'not_applicable' check (authority_status in ('not_applicable','unverified','verified','not_authorised')),
  status text not null default 'received' check (status in ('received','awaiting_identity','awaiting_authority','in_review','extension_notified','ready_to_send','completed','partially_completed','refused','withdrawn')),
  scope_notes text,
  extension_reason text,
  extended_due_at timestamptz,
  extension_notified_at timestamptz,
  decision text,
  response_notes text,
  sent_at timestamptz,
  sent_via text,
  completed_at timestamptz,
  created_by text not null default 'system_admin',
  updated_at timestamptz not null default now()
);

create index if not exists personal_data_requests_status_due_idx
  on public.personal_data_requests(status, due_at);
create index if not exists personal_data_requests_subject_idx
  on public.personal_data_requests(subject_type, subject_reference);

alter table public.personal_data_requests enable row level security;
revoke all on public.personal_data_requests from public, anon, authenticated;
grant all on public.personal_data_requests to service_role;

create or replace function public.search_personal_data_subjects(
  p_system_admin_pin text,
  p_search_term text
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_term text := lower(btrim(coalesce(p_search_term,'')));
  v_parents jsonb;
  v_children jsonb;
begin
  if not public._verify_system_admin_pin(p_system_admin_pin) then return null; end if;
  if length(v_term) < 2 or length(v_term) > 100 then
    return jsonb_build_object('success',false,'message','Enter at least two characters.');
  end if;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.parent_name),'[]'::jsonb)
  into v_parents
  from (
    select pa.id::text as subject_reference, pa.parent_name, pa.created_at,
      pa.last_activity_at, pa.disabled_at,
      (select count(*) from public.match_parent_family_members fm where fm.parent_access_id=pa.id) as family_memberships,
      (select count(*) from public.match_submissions ms where ms.last_updated_by_parent_id=pa.id) as linked_submissions
    from public.match_parent_access pa
    where lower(pa.parent_name) like '%' || v_term || '%'
    order by pa.parent_name
    limit 30
  ) x;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.subject_name,x.age_group),'[]'::jsonb)
  into v_children
  from (
    select 'player:' || p.player_id as subject_reference,
      'child'::text as subject_type, p.name as subject_name,
      p.age_group, null::text as school_year, p.active, p.archived,
      (select count(*) from public.attendance_records ar where ar.player_id=p.player_id) as attendance_records,
      (select count(*) from public.match_availability ma where ma.player_id=p.player_id) as availability_records,
      'Club Check-In player'::text as context_label
    from public.players p
    where lower(p.name) like '%' || v_term || '%'
    union all
    select 'portal:' || encode(convert_to(
        ma.child_name || '|' || ma.age_group_id::text || '|' || coalesce(ma.school_year,'') || '|' ||
        coalesce(ms.family_id::text,'') || '|' || coalesce(ms.parent_name,''),
        'UTF8'),'base64') as subject_reference,
      'portal_child'::text as subject_type, ma.child_name as subject_name,
      ag.display_name as age_group, ma.school_year, null::boolean as active, null::boolean as archived,
      0::bigint as attendance_records, count(*)::bigint as availability_records,
      case when ms.family_id is not null then 'Parent Portal · shared family response'
           else 'Parent Portal · ' || coalesce(ms.parent_name,'parent not recorded') end as context_label
    from public.match_availability ma
    join public.match_submissions ms on ms.id=ma.submission_id
    join public.age_groups ag on ag.id=ma.age_group_id
    where ma.player_id is null and lower(ma.child_name) like '%' || v_term || '%'
    group by ma.child_name,ma.age_group_id,ag.display_name,ma.school_year,ms.family_id,ms.parent_name
    order by subject_name,age_group
    limit 50
  ) x;

  insert into public.system_admin_audit_log(source_system,severity,event_type,outcome,actor_type,details)
  values('club_check_in','info','personal_data_subject_search','success','system_admin',
    jsonb_build_object('search_length',length(v_term),'parent_results',jsonb_array_length(v_parents),'child_results',jsonb_array_length(v_children)));

  return jsonb_build_object('success',true,'parents',v_parents,'children',v_children);
end;
$function$;

create or replace function public.get_personal_data_subject_bundle(
  p_system_admin_pin text,
  p_subject_type text,
  p_subject_reference text,
  p_subject_name text default null,
  p_subject_locator jsonb default '{}'::jsonb
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_parent_id bigint;
  v_player_id text;
  v_account jsonb;
  v_submissions jsonb;
  v_audit jsonb;
  v_player jsonb;
  v_attendance jsonb;
  v_availability jsonb;
  v_family jsonb;
  v_locator jsonb := coalesce(p_subject_locator,'{}'::jsonb);
  v_name text := coalesce(p_subject_name,'');
  v_ag_id bigint;
  v_family_id bigint;
  v_parent_name text;
  v_school_year text;
  v_policy jsonb;
  v_retention jsonb;
begin
  if not public._verify_system_admin_pin(p_system_admin_pin) then return null; end if;

  if p_subject_type='parent' then
    v_parent_id := nullif(p_subject_reference,'')::bigint;
    select to_jsonb(x) into v_account from (
      select id,parent_name,created_at,updated_at,last_activity_at,disabled_at,
        retention_review_after
      from public.match_parent_access where id=v_parent_id
    ) x;
    if v_account is null then return jsonb_build_object('success',false,'message','Parent account not found.'); end if;

    select coalesce(jsonb_agg(to_jsonb(x) order by x.submitted_at desc),'[]'::jsonb)
    into v_submissions
    from (
      select ms.id,ms.parent_name,ms.parent_contact,ms.submitted_at,ms.updated_at,
        mf.opposition,mf.fixture_date,mf.fixture_type,mf.status as fixture_status,
        (select count(*) from public.match_availability ma where ma.submission_id=ms.id) as child_response_count
      from public.match_submissions ms
      left join public.match_fixtures mf on mf.id=ms.fixture_id
      where ms.last_updated_by_parent_id=v_parent_id
      order by ms.updated_at desc
    ) x;

    select coalesce(jsonb_agg(to_jsonb(x) order by x.occurred_at desc),'[]'::jsonb)
    into v_audit
    from (
      select occurred_at,event_type,outcome,severity,details
      from public.system_admin_audit_log
      where source_system='match_availability_parent_portal'
        and actor_reference=v_parent_id::text
      order by occurred_at desc limit 200
    ) x;

    select jsonb_build_object(
      'family_id',pa.family_id,
      'linked_account_count',(select count(*) from public.match_parent_family_members fm where fm.family_id=pa.family_id),
      'joined_at',(select min(fm.joined_at) from public.match_parent_family_members fm where fm.parent_access_id=pa.id)
    ) into v_family from public.match_parent_access pa where pa.id=v_parent_id;

    insert into public.system_admin_audit_log(source_system,severity,event_type,outcome,actor_type,actor_reference,details)
    values('club_check_in','info','personal_data_bundle_accessed','success','system_admin',v_parent_id::text,
      jsonb_build_object('subject_type','parent','linked_submissions',jsonb_array_length(v_submissions)));

    return jsonb_build_object('success',true,'subject_type','parent','account',v_account,
      'family',coalesce(v_family,'{}'::jsonb),'submissions',v_submissions,'security_activity',v_audit,
      'notice','Child names and child-level availability are not included in a parent-only export unless separately requested for that child.');
  elsif p_subject_type='child' then
    v_player_id := regexp_replace(coalesce(p_subject_reference,''),'^player:','');
    select to_jsonb(x) into v_player from (
      select player_id,name,age_group,active,archived,created_at,archived_at,last_attendance_date,gms
      from public.players where player_id=v_player_id
    ) x;
    if v_player is null then return jsonb_build_object('success',false,'message','Player record not found.'); end if;

    select coalesce(jsonb_agg(to_jsonb(x) order by x.register_date desc),'[]'::jsonb)
    into v_attendance
    from (
      select ar.id,reg.register_date,reg.age_group,ar.present,ar.created_at,ar.updated_at
      from public.attendance_records ar
      join public.attendance_registers reg on reg.id=ar.register_id
      where ar.player_id=v_player_id
      order by reg.register_date desc
    ) x;

    select coalesce(jsonb_agg(to_jsonb(x) order by x.fixture_date desc),'[]'::jsonb)
    into v_availability
    from (
      select ma.child_name,ma.school_year,ma.availability,ma.duplicate_review_status,ma.created_at,ma.updated_at,
        ag.display_name as age_group,mf.opposition,mf.fixture_date,mf.fixture_type,mf.status as fixture_status
      from public.match_availability ma
      join public.match_submissions ms on ms.id=ma.submission_id
      join public.match_fixtures mf on mf.id=ms.fixture_id
      join public.age_groups ag on ag.id=ma.age_group_id
      where ma.player_id=v_player_id
      order by mf.fixture_date desc
    ) x;

    insert into public.system_admin_audit_log(source_system,severity,event_type,outcome,actor_type,actor_reference,details)
    values('club_check_in','info','personal_data_bundle_accessed','success','system_admin',v_player_id,
      jsonb_build_object('subject_type','child','attendance_records',jsonb_array_length(v_attendance),'availability_records',jsonb_array_length(v_availability)));

    return jsonb_build_object('success',true,'subject_type','child','player',v_player,
      'attendance',v_attendance,'availability',v_availability);
  elsif p_subject_type='portal_child' then
    v_ag_id := nullif(v_locator->>'age_group_id','')::bigint;
    v_family_id := nullif(v_locator->>'family_id','')::bigint;
    v_parent_name := coalesce(v_locator->>'parent_name','');
    v_school_year := coalesce(v_locator->>'school_year','');
    select coalesce(jsonb_agg(to_jsonb(x) order by x.fixture_date desc),'[]'::jsonb)
    into v_availability
    from (
      select ma.child_name,ma.school_year,ma.availability,ma.created_at,ma.updated_at,
        ag.display_name as age_group,mf.opposition,mf.fixture_date,mf.fixture_type,mf.status as fixture_status
      from public.match_availability ma
      join public.match_submissions ms on ms.id=ma.submission_id
      join public.match_fixtures mf on mf.id=ms.fixture_id
      join public.age_groups ag on ag.id=ma.age_group_id
      where ma.player_id is null and ma.child_name=v_name and ma.age_group_id=v_ag_id
        and coalesce(ma.school_year,'')=v_school_year
        and ((v_family_id is not null and ms.family_id=v_family_id)
          or (v_family_id is null and ms.family_id is null and ms.parent_name=v_parent_name))
      order by mf.fixture_date desc
    ) x;
    if jsonb_array_length(v_availability)=0 then return jsonb_build_object('success',false,'message','Parent Portal child responses not found.'); end if;
    insert into public.system_admin_audit_log(source_system,severity,event_type,outcome,actor_type,actor_reference,details)
    values('club_check_in','info','personal_data_bundle_accessed','success','system_admin',null,
      jsonb_build_object('subject_type','portal_child','availability_records',jsonb_array_length(v_availability)));
    return jsonb_build_object('success',true,'subject_type','portal_child','child',jsonb_build_object('name',v_name,'age_group_id',v_ag_id,'school_year',v_school_year),'availability',v_availability);
  end if;

  return jsonb_build_object('success',false,'message','Unsupported subject type.');
exception when invalid_text_representation then
  return jsonb_build_object('success',false,'message','The selected record reference is invalid.');
end;
$function$;

create or replace function public.create_personal_data_request(
  p_system_admin_pin text,
  p_request_type text,
  p_subject_type text,
  p_subject_reference text,
  p_subject_name text,
  p_subject_locator jsonb,
  p_requester_name text,
  p_requester_relationship text,
  p_contact_method text,
  p_contact_details text,
  p_received_at timestamptz,
  p_identity_status text,
  p_authority_status text,
  p_scope_notes text
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare v_id bigint; v_ref text; v_due timestamptz;
begin
  if not public._verify_system_admin_pin(p_system_admin_pin) then return null; end if;
  if p_request_type not in ('access','erasure','rectification','restriction','objection','portability','other')
    or p_subject_type not in ('parent','child','portal_child')
    or nullif(btrim(p_subject_name),'') is null
    or nullif(btrim(p_requester_name),'') is null
    or p_requester_relationship not in ('self','parent_or_guardian','authorised_representative','other')
    or p_contact_method not in ('email','letter','phone','club_contact_route')
    or p_identity_status not in ('unverified','verified','more_information_required','not_applicable')
    or p_authority_status not in ('not_applicable','unverified','verified','not_authorised')
    or p_received_at is null then
    return jsonb_build_object('success',false,'message','Complete the required request details.');
  end if;
  if p_subject_type='parent' and (p_subject_reference is null or not exists(select 1 from public.match_parent_access where id=p_subject_reference::bigint)) then
    return jsonb_build_object('success',false,'message','Parent account not found.');
  end if;
  if p_subject_type='child' and (p_subject_reference is null or not exists(select 1 from public.players where player_id=regexp_replace(p_subject_reference,'^player:',''))) then
    return jsonb_build_object('success',false,'message','Player record not found.');
  end if;
  if p_subject_type='portal_child' and (p_subject_locator is null or p_subject_locator->>'age_group_id' is null or p_subject_locator->>'parent_name' is null and p_subject_locator->>'family_id' is null) then
    return jsonb_build_object('success',false,'message','Parent Portal child selection is incomplete.');
  end if;
  v_due := p_received_at + interval '1 month';
  insert into public.personal_data_requests(
    request_type,subject_type,subject_reference,subject_name,subject_locator,
    requester_name,requester_relationship,contact_method,contact_details,
    received_at,due_at,identity_status,authority_status,status,scope_notes
  ) values (
    p_request_type,p_subject_type,p_subject_reference,btrim(p_subject_name),coalesce(p_subject_locator,'{}'::jsonb),
    btrim(p_requester_name),p_requester_relationship,p_contact_method,nullif(btrim(p_contact_details),''),
    p_received_at,v_due,p_identity_status,p_authority_status,
    case when p_identity_status='verified' and p_authority_status in ('verified','not_applicable') then 'in_review' else 'awaiting_identity' end,
    nullif(btrim(p_scope_notes),'')
  ) returning id,request_ref into v_id,v_ref;
  insert into public.system_admin_audit_log(source_system,severity,event_type,outcome,actor_type,request_id,details)
  values('club_check_in','info','personal_data_request_created','success','system_admin',v_ref,
    jsonb_build_object('request_type',p_request_type,'subject_type',p_subject_type,'due_at',v_due));
  return jsonb_build_object('success',true,'id',v_id,'request_ref',v_ref,'due_at',v_due);
exception when invalid_text_representation then
  return jsonb_build_object('success',false,'message','The selected subject reference is invalid.');
end;
$function$;

create or replace function public.update_personal_data_request(
  p_system_admin_pin text,
  p_request_id bigint,
  p_status text,
  p_identity_status text,
  p_authority_status text,
  p_scope_notes text,
  p_extension_reason text,
  p_extension_notified_at timestamptz,
  p_decision text,
  p_response_notes text,
  p_sent_at timestamptz,
  p_sent_via text,
  p_completed_at timestamptz
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare v_request public.personal_data_requests%rowtype;
begin
  if not public._verify_system_admin_pin(p_system_admin_pin) then return null; end if;
  if p_status not in ('received','awaiting_identity','awaiting_authority','in_review','extension_notified','ready_to_send','completed','partially_completed','refused','withdrawn')
    or p_identity_status not in ('unverified','verified','more_information_required','not_applicable')
    or p_authority_status not in ('not_applicable','unverified','verified','not_authorised') then
    return jsonb_build_object('success',false,'message','Invalid request status or verification state.');
  end if;
  select * into v_request from public.personal_data_requests where id=p_request_id for update;
  if not found then return jsonb_build_object('success',false,'message','Request not found.'); end if;
  if p_extension_reason is not null and btrim(p_extension_reason)<>'' then
    if length(btrim(p_extension_reason))<10 or p_extension_notified_at is null or p_extension_notified_at > now()
       or p_extension_notified_at > v_request.received_at + interval '1 month' then
      return jsonb_build_object('success',false,'message','An extension needs a reason and must be notified within the first month.');
    end if;
  end if;
  update public.personal_data_requests set
    status=p_status,identity_status=p_identity_status,authority_status=p_authority_status,
    scope_notes=nullif(btrim(p_scope_notes),''),extension_reason=nullif(btrim(p_extension_reason),''),
    extension_notified_at=p_extension_notified_at,
    extended_due_at=case when p_extension_reason is not null and btrim(p_extension_reason)<>'' then v_request.received_at + interval '3 months' else null end,
    decision=nullif(btrim(p_decision),''),response_notes=nullif(btrim(p_response_notes),''),
    sent_at=p_sent_at,sent_via=nullif(btrim(p_sent_via),''),
    completed_at=p_completed_at,updated_at=now()
  where id=p_request_id returning * into v_request;
  insert into public.system_admin_audit_log(source_system,severity,event_type,outcome,actor_type,request_id,details)
  values('club_check_in','info','personal_data_request_updated','success','system_admin',v_request.request_ref,
    jsonb_build_object('status',v_request.status,'identity_status',v_request.identity_status,
      'authority_status',v_request.authority_status,'sent_at',v_request.sent_at,'completed_at',v_request.completed_at));
  return jsonb_build_object('success',true,'request_ref',v_request.request_ref,'status',v_request.status,
    'due_at',v_request.due_at,'extended_due_at',v_request.extended_due_at);
end;
$function$;

revoke all on function public.search_personal_data_subjects(text,text) from public;
revoke all on function public.get_personal_data_subject_bundle(text,text,text,text,jsonb) from public;
revoke all on function public.create_personal_data_request(text,text,text,text,text,jsonb,text,text,text,text,timestamptz,text,text,text) from public;
revoke all on function public.update_personal_data_request(text,bigint,text,text,text,text,text,timestamptz,text,text,timestamptz,text,timestamptz) from public;
grant execute on function public.search_personal_data_subjects(text,text) to anon, authenticated;
grant execute on function public.get_personal_data_subject_bundle(text,text,text,text,jsonb) to anon, authenticated;
grant execute on function public.create_personal_data_request(text,text,text,text,text,jsonb,text,text,text,text,timestamptz,text,text,text) to anon, authenticated;
grant execute on function public.update_personal_data_request(text,bigint,text,text,text,text,text,timestamptz,text,text,timestamptz,text,timestamptz) to anon, authenticated;
