
create table if not exists public.club_policy_content (
  singleton boolean primary key default true check (singleton),
  content jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by text
);

alter table public.club_policy_content enable row level security;

insert into public.club_policy_content(singleton,content)
values(true,jsonb_build_object(
  'document_owner','Rushden & Higham RUFC committee',
  'approval_status','Working draft – for review by the club committee',
  'draft_notice','This is the club’s working privacy notice. The club committee should review and approve it before it is treated as formally adopted.',
  'privacy_contact','For privacy questions or requests, contact the club committee through the club’s usual official contact route.',
  'review_frequency','Review annually and whenever a significant new feature, supplier or use of personal information is introduced.',
  'next_review','The club committee will set the next review date.',
  'controller_description','The proposed data controller is Rushden & Higham Rugby Union Football Club (RHRFC), acting through its club committee. This should be confirmed by the club committee.',
  'rights_contact_instruction','Requests should be directed to the club through its usual official contact route and marked for the club privacy contact.',
  'incident_contact_instruction','Suspected loss, misuse, unauthorised access or accidental disclosure must be reported promptly to the club committee.',
  'roles',jsonb_build_array(
    jsonb_build_object('role','Club committee','responsibility','Oversee the club’s decisions about why and how personal information is used, approve policies and provide appropriate resources.'),
    jsonb_build_object('role','Club privacy contact','responsibility','Act as the club’s contact point for privacy questions and requests, and coordinate reviews and escalation with the committee.'),
    jsonb_build_object('role','System administrator','responsibility','Maintain the application, configure authorised access, apply security updates and support technical investigations.'),
    jsonb_build_object('role','Coaches','responsibility','Use only the information needed for their authorised teams and follow the acceptable use rules.'),
    jsonb_build_object('role','Senior administrators','responsibility','Manage player and user records only within their authorised club responsibilities.')
  )
))
on conflict(singleton) do nothing;

create or replace function public.get_retention_admin_data(system_admin_pin text)
returns jsonb
language plpgsql
security definer
set search_path=''
as $function$
declare p jsonb; r jsonb; c jsonb; a jsonb; m boolean; pc jsonb;
begin
 if not public._verify_system_admin_pin(system_admin_pin) then raise exception 'System Admin PIN incorrect or temporarily locked'; end if;
 select must_change_pin into m from public.system_admin_credentials where singleton=true;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.policy_key),'[]'::jsonb) into p from public.retention_policies x;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.id desc),'[]'::jsonb) into r from
 (select id,started_at,completed_at,run_mode,status,summary,error_message from public.retention_runs order by id desc limit 20) x;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.id desc),'[]'::jsonb) into c from
 (select id,policy_key,changed_at,old_values,new_values from public.retention_policy_change_log order by id desc limit 30) x;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.id desc),'[]'::jsonb) into a from
 (select id,occurred_at,event_type,outcome,details from public.system_admin_audit_log order by id desc limit 50) x;
 select content into pc from public.club_policy_content where singleton=true;
 insert into public.system_admin_audit_log(event_type,outcome) values('retention_admin_opened','success');
 return jsonb_build_object('policies',p,'runs',r,'changes',c,'audit',a,'must_change_pin',m,'policy_content',pc);
end $function$;

create or replace function public.update_club_policy_content(system_admin_pin text, requested_content jsonb)
returns jsonb
language plpgsql
security definer
set search_path=''
as $function$
declare old_content jsonb; new_content jsonb;
begin
 if not public._verify_system_admin_pin(system_admin_pin) then raise exception 'System Admin PIN incorrect or temporarily locked'; end if;
 if jsonb_typeof(requested_content)<>'object' then raise exception 'Policy content must be an object'; end if;
 if length(coalesce(requested_content->>'document_owner',''))>200
 or length(coalesce(requested_content->>'approval_status',''))>200
 or length(coalesce(requested_content->>'draft_notice',''))>1000
 or length(coalesce(requested_content->>'privacy_contact',''))>1000
 or length(coalesce(requested_content->>'review_frequency',''))>500
 or length(coalesce(requested_content->>'next_review',''))>300
 or length(coalesce(requested_content->>'controller_description',''))>1000
 or length(coalesce(requested_content->>'rights_contact_instruction',''))>500
 or length(coalesce(requested_content->>'incident_contact_instruction',''))>500
 then raise exception 'One or more policy fields exceed the permitted length'; end if;
 if jsonb_typeof(requested_content->'roles')<>'array' or jsonb_array_length(requested_content->'roles')>12 then
   raise exception 'Enter up to 12 responsibility rows'; end if;
 if exists(select 1 from jsonb_array_elements(requested_content->'roles') x
   where jsonb_typeof(x)<>'object'
   or length(coalesce(x->>'role',''))=0
   or length(coalesce(x->>'role',''))>100
   or length(coalesce(x->>'responsibility',''))>600)
 then raise exception 'Check the role names and responsibility wording'; end if;
 select content into old_content from public.club_policy_content where singleton=true for update;
 update public.club_policy_content set content=requested_content,updated_at=now(),updated_by='system_admin'
 where singleton=true returning content into new_content;
 insert into public.system_admin_audit_log(event_type,outcome,details)
 values('club_policy_content_updated','success',jsonb_build_object('updated_at',now()));
 return jsonb_build_object('content',new_content,'updated_at',now());
end $function$;
