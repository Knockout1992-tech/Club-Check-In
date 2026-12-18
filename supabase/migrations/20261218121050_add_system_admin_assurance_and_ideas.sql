-- System Admin assurance and ideas register
create table if not exists public.system_admin_ideas (
 id bigint generated always as identity primary key,
 title text not null check (char_length(btrim(title)) between 3 and 160),
 description text not null default '' check (char_length(description)<=5000),
 category text not null default 'feature' check (category in ('feature','security','usability','maintenance','compliance','other')),
 status text not null default 'parked' check (status in ('idea','parked','ready','in_progress','completed','rejected')),
 priority text not null default 'normal' check (priority in ('low','normal','high','critical')),
 rationale text not null default '' check (char_length(rationale)<=3000),
 requirements text not null default '' check (char_length(requirements)<=5000),
 constraints text not null default '' check (char_length(constraints)<=5000),
 dependencies text not null default '' check (char_length(dependencies)<=3000),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by text not null default 'system_admin'
);
alter table public.system_admin_ideas enable row level security;
revoke all on public.system_admin_ideas from public,anon,authenticated;
create or replace function public.get_system_admin_assurance(p_system_admin_pin text)
returns jsonb language plpgsql security definer set search_path to ''
as $$
declare v_tables integer; v_missing_rls integer; v_definer_unsafe integer; v_anon_table_grants integer; v_anon_callable_definers integer; v_ideas jsonb; v_last_audit timestamptz;
begin
 if not public._verify_system_admin_pin(p_system_admin_pin) then return null; end if;
 select count(*) into v_tables from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p');
 select count(*) into v_missing_rls from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p') and not c.relrowsecurity;
 select count(*) into v_anon_table_grants from information_schema.role_table_grants g where g.grantee='anon' and g.table_schema='public' and g.privilege_type in ('SELECT','INSERT','UPDATE','DELETE');
 select count(*) into v_definer_unsafe from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prosecdef and coalesce(array_to_string(p.proconfig,','),'') not like '%search_path=%';
 select count(*) into v_anon_callable_definers from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prosecdef and has_function_privilege('anon',p.oid,'EXECUTE');
 select coalesce(jsonb_agg(to_jsonb(i) order by case i.status when 'in_progress' then 0 when 'ready' then 1 when 'idea' then 2 when 'parked' then 3 else 4 end,i.updated_at desc),'[]'::jsonb) into v_ideas from public.system_admin_ideas i;
 select max(occurred_at) into v_last_audit from public.system_admin_audit_log;
 insert into public.system_admin_audit_log(source_system,severity,event_type,outcome,actor_type,details) values('club_check_in','info','system_admin_assurance_viewed','success','system_admin',jsonb_build_object('public_tables',v_tables,'tables_without_rls',v_missing_rls,'unsafe_definer_search_path',v_definer_unsafe,'anon_table_grants',v_anon_table_grants));
 return jsonb_build_object('checked_at',now(),'database',jsonb_build_object('public_tables',v_tables,'tables_without_rls',v_missing_rls,'anon_table_grants',v_anon_table_grants,'definer_without_explicit_search_path',v_definer_unsafe,'anon_executable_definer_functions',v_anon_callable_definers),'ideas',v_ideas,'last_audit_event_at',v_last_audit,'known_gaps',jsonb_build_array(jsonb_build_object('key','database_backup','title','Database backup and isolated restore not proven','status','accepted_gap','detail','Application source is backed up in GitHub; live Supabase data recovery has not been independently demonstrated.'),jsonb_build_object('key','club_approval','title','Club privacy and operational approval','status','external_dependency','detail','Final club approval remains outstanding.')));
end; $$;
create or replace function public.manage_system_admin_idea(p_system_admin_pin text,p_action text,p_id bigint default null,p_title text default null,p_description text default '',p_category text default 'feature',p_status text default 'parked',p_priority text default 'normal',p_rationale text default '',p_requirements text default '',p_constraints text default '',p_dependencies text default '')
returns jsonb language plpgsql security definer set search_path to ''
as $$
declare v_row public.system_admin_ideas%rowtype;
begin
 if not public._verify_system_admin_pin(p_system_admin_pin) then return null; end if;
 if p_action='save' then
  if p_title is null or char_length(btrim(p_title)) not between 3 and 160 then raise exception 'Enter a title between 3 and 160 characters.'; end if;
  if p_category not in ('feature','security','usability','maintenance','compliance','other') or p_status not in ('idea','parked','ready','in_progress','completed','rejected') or p_priority not in ('low','normal','high','critical') then raise exception 'Invalid idea category, status or priority.'; end if;
  if p_id is null then insert into public.system_admin_ideas(title,description,category,status,priority,rationale,requirements,constraints,dependencies) values(btrim(p_title),coalesce(p_description,''),p_category,p_status,p_priority,coalesce(p_rationale,''),coalesce(p_requirements,''),coalesce(p_constraints,''),coalesce(p_dependencies,'')) returning * into v_row;
  else update public.system_admin_ideas set title=btrim(p_title),description=coalesce(p_description,''),category=p_category,status=p_status,priority=p_priority,rationale=coalesce(p_rationale,''),requirements=coalesce(p_requirements,''),constraints=coalesce(p_constraints,''),dependencies=coalesce(p_dependencies,''),updated_at=now() where id=p_id returning * into v_row; if not found then raise exception 'Idea not found.'; end if; end if;
  insert into public.system_admin_audit_log(source_system,severity,event_type,outcome,actor_type,details) values('club_check_in','info','system_admin_idea_saved','success','system_admin',jsonb_build_object('idea_id',v_row.id,'status',v_row.status));
  return jsonb_build_object('success',true,'idea',to_jsonb(v_row));
 elsif p_action='delete' then delete from public.system_admin_ideas where id=p_id; if not found then raise exception 'Idea not found.'; end if;
  insert into public.system_admin_audit_log(source_system,severity,event_type,outcome,actor_type,details) values('club_check_in','warning','system_admin_idea_deleted','success','system_admin',jsonb_build_object('idea_id',p_id)); return jsonb_build_object('success',true);
 else raise exception 'Unsupported idea action.'; end if;
end; $$;
revoke all on function public.get_system_admin_assurance(text) from public;
revoke all on function public.manage_system_admin_idea(text,text,bigint,text,text,text,text,text,text,text,text,text) from public;
grant execute on function public.get_system_admin_assurance(text) to anon,authenticated;
grant execute on function public.manage_system_admin_idea(text,text,bigint,text,text,text,text,text,text,text,text,text) to anon,authenticated;

insert into public.system_admin_ideas(title,description,category,status,priority,rationale,requirements,constraints,dependencies)
select 'Club-issued parent invitations and stronger identity verification','Replace or complement parent self-registration with a club-controlled invitation and proportionate identity verification. Existing self-registration remains intentional and must continue until a separately approved replacement is ready.','security','parked','high','Parked deliberately: self-registration establishes control of a new account but does not independently prove identity. Any stronger process must not lock out legitimate parents or disrupt availability submissions.','Design optional club-issued invitations; define who can issue, resend, revoke and expire them; store only hashes of high-entropy single-use tokens; define expiry and replay protection; design parent recovery; retain transition and rollback plan; test family sharing and existing submissions.','Do not change current self-registration in this feature trial. Do not collect unnecessary identity documents or sensitive personal data. Do not weaken existing PIN, fixture token, edit-token, family-link or rate-limit protections. Avoid account enumeration.','Requires review of submit_availability and manage_parent_family Edge Functions, parent PIN/account tables, portal UX, privacy notice and club approval.'
where not exists(select 1 from public.system_admin_ideas where title='Club-issued parent invitations and stronger identity verification');
