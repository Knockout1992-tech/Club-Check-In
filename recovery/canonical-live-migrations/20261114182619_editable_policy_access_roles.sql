
update public.club_policy_content
set content=content || jsonb_build_object(
 'access_roles',jsonb_build_array(
  jsonb_build_object('role','Coaches','description','Can access information needed for the age groups they are authorised to manage.'),
  jsonb_build_object('role','Senior administrators','description','Can access wider club information and manage user access where authorised.'),
  jsonb_build_object('role','Parents/carers','description','Can view and manage the relevant family responses available to their account, including where family sharing has been linked.'),
  jsonb_build_object('role','Technical service providers','description','May process limited information to host, deliver, secure or support the service.')
 )
)
where singleton=true and not (content ? 'access_roles');

create or replace function public.update_club_policy_content(system_admin_pin text, requested_content jsonb)
returns jsonb
language plpgsql
security definer
set search_path=''
as $function$
declare new_content jsonb;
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
   where jsonb_typeof(x)<>'object' or length(coalesce(x->>'role',''))=0
   or length(coalesce(x->>'role',''))>100 or length(coalesce(x->>'responsibility',''))>600)
 then raise exception 'Check the role names and responsibility wording'; end if;
 if jsonb_typeof(requested_content->'access_roles')<>'array' or jsonb_array_length(requested_content->'access_roles')>10 then
   raise exception 'Enter up to 10 access-role descriptions'; end if;
 if exists(select 1 from jsonb_array_elements(requested_content->'access_roles') x
   where jsonb_typeof(x)<>'object' or length(coalesce(x->>'role',''))=0
   or length(coalesce(x->>'role',''))>100 or length(coalesce(x->>'description',''))>500)
 then raise exception 'Check the access-role names and descriptions'; end if;
 update public.club_policy_content set content=requested_content,updated_at=now(),updated_by='system_admin'
 where singleton=true returning content into new_content;
 insert into public.system_admin_audit_log(event_type,outcome,details)
 values('club_policy_content_updated','success',jsonb_build_object('updated_at',now()));
 return jsonb_build_object('content',new_content,'updated_at',now());
end $function$;
