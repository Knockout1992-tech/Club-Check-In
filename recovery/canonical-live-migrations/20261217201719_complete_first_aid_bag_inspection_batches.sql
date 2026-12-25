
alter table public.first_aid_bags
  add column if not exists last_checked_at timestamptz,
  add column if not exists last_check_batch_id uuid;

alter table public.first_aid_bag_contents
  add column if not exists check_batch_id uuid;

create or replace function public.update_first_aid_bag_content(
  system_admin_pin text,
  requested_id bigint,
  requested_expiry_date date,
  requested_condition_status text,
  requested_checked boolean,
  requested_check_batch_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_bag_id bigint;
  v_complete boolean := false;
begin
  if not public._verify_system_admin_pin(system_admin_pin) then
    return jsonb_build_object('success',false,'message','System Admin authorisation failed.');
  end if;

  if requested_condition_status not in ('serviceable','damaged','missing') then
    return jsonb_build_object('success',false,'message','Select a valid item condition.');
  end if;

  if coalesce(requested_checked,false) and requested_check_batch_id is null then
    return jsonb_build_object('success',false,'message','The inspection session has expired. Reopen the bag contents and try again.');
  end if;

  update public.first_aid_bag_contents
  set expiry_date=requested_expiry_date,
      condition_status=requested_condition_status,
      checked_at=case when coalesce(requested_checked,false) then now() else null end,
      check_batch_id=case when coalesce(requested_checked,false) then requested_check_batch_id else null end,
      updated_at=now()
  where id=requested_id and removed_at is null
  returning bag_id into v_bag_id;

  if v_bag_id is null then
    return jsonb_build_object('success',false,'message','The bag item could not be found.');
  end if;

  if coalesce(requested_checked,false) then
    select not exists (
      select 1
      from public.first_aid_bag_contents bc
      where bc.bag_id=v_bag_id
        and bc.removed_at is null
        and bc.check_batch_id is distinct from requested_check_batch_id
    ) into v_complete;

    if v_complete then
      update public.first_aid_bags
      set last_checked_at=now(),
          last_check_batch_id=requested_check_batch_id,
          updated_at=now()
      where id=v_bag_id;
    end if;
  else
    update public.first_aid_bags
    set last_check_batch_id=null,
        updated_at=now()
    where id=v_bag_id;
  end if;

  insert into public.system_admin_audit_log
    (source_system,severity,event_type,outcome,actor_type,details)
  values ('club_check_in','info','first_aid_bag_content_updated','success','system_admin',
    jsonb_build_object('bag_id',v_bag_id,'bag_content_id',requested_id,
      'condition_status',requested_condition_status,'checked',coalesce(requested_checked,false),
      'check_batch_complete',v_complete));

  return jsonb_build_object('success',true,'inspection_complete',v_complete);
end;
$function$;

grant execute on function public.update_first_aid_bag_content(text,bigint,date,text,boolean,uuid) to anon, authenticated;

create or replace function public.get_first_aider_admin_data(system_admin_pin text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_groups jsonb;
  v_volunteers jsonb;
  v_bags jsonb;
  v_contacts jsonb;
  v_catalog jsonb;
begin
  if not public._verify_system_admin_pin(system_admin_pin) then return null; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',g.id,'age_group',g.age_group,'display_name',g.display_name,
    'sort_order',g.sort_order,'active',g.active
  ) order by g.sort_order),'[]'::jsonb)
  into v_groups from public.age_groups g;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',v.id,'name',v.name,'active',v.active,'is_dummy',v.is_dummy,
    'created_at',v.created_at,'updated_at',v.updated_at,
    'assignments',coalesce((
      select jsonb_agg(jsonb_build_object(
        'age_group_id',a.age_group_id,'age_group',g.age_group,
        'display_name',g.display_name,'is_main',a.is_main,'pitch',a.pitch
      ) order by a.is_main desc,g.sort_order)
      from public.first_aider_age_group_assignments a
      join public.age_groups g on g.id=a.age_group_id
      where a.volunteer_id=v.id
    ),'[]'::jsonb)
  ) order by lower(v.name),v.id),'[]'::jsonb)
  into v_volunteers from public.first_aider_volunteers v;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',b.id,
    'bag_name',coalesce((
      select string_agg(coalesce(g.display_name,g.age_group),' / ' order by g.sort_order)
      from public.first_aid_bag_age_group_assignments a
      join public.age_groups g on g.id=a.age_group_id
      where a.bag_id=b.id and a.unassigned_at is null
    ),(
      select string_agg(coalesce(g.display_name,g.age_group),' / ' order by g.sort_order)
      from jsonb_array_elements_text(b.planned_age_group_ids) x(value)
      join public.age_groups g on g.id=x.value::bigint
    ),'Unallocated') || ' First Aid Bag',
    'issued',b.issued,
    'bag_contact_person_id',b.bag_contact_person_id,
    'bag_contact_name',u.name,
    'last_checked_at',b.last_checked_at,
    'last_check_batch_id',b.last_check_batch_id,
    'age_groups',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',g.id,'age_group',g.age_group,'display_name',g.display_name,'sort_order',g.sort_order
      ) order by g.sort_order)
      from public.first_aid_bag_age_group_assignments a
      join public.age_groups g on g.id=a.age_group_id
      where a.bag_id=b.id and a.unassigned_at is null
    ),'[]'::jsonb),
    'planned_age_groups',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',g.id,'age_group',g.age_group,'display_name',g.display_name,'sort_order',g.sort_order
      ) order by g.sort_order)
      from jsonb_array_elements_text(b.planned_age_group_ids) x(value)
      join public.age_groups g on g.id=x.value::bigint
    ),'[]'::jsonb),
    'contents',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',bc.id,'master_content_id',m.id,'item_name',m.item_name,
        'expiry_required',m.expiry_required,'expiry_date',bc.expiry_date,
        'condition_status',bc.condition_status,'checked_at',bc.checked_at,
        'check_batch_id',bc.check_batch_id
      ) order by lower(m.item_name),bc.id)
      from public.first_aid_bag_contents bc
      join public.first_aid_master_contents m on m.id=bc.master_content_id
      where bc.bag_id=b.id and bc.removed_at is null
    ),'[]'::jsonb)
  ) order by b.id),'[]'::jsonb)
  into v_bags
  from public.first_aid_bags b
  left join public.approved_users u on u.person_id=b.bag_contact_person_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',m.id,'item_name',m.item_name,'expiry_required',m.expiry_required,
    'active',m.active,'created_at',m.created_at,'updated_at',m.updated_at
  ) order by m.active desc,lower(m.item_name)),'[]'::jsonb)
  into v_catalog from public.first_aid_master_contents m;

  select coalesce(jsonb_agg(jsonb_build_object(
    'person_id',u.person_id,'name',u.name
  ) order by lower(u.name),u.id),'[]'::jsonb)
  into v_contacts from public.approved_users u where u.active=true;

  insert into public.system_admin_audit_log
    (source_system,severity,event_type,outcome,actor_type,details)
  values ('club_check_in','info','first_aider_admin_opened','success','system_admin',
    jsonb_build_object('volunteer_count',jsonb_array_length(v_volunteers),
      'equipment_bag_count',jsonb_array_length(v_bags),
      'master_contents_count',jsonb_array_length(v_catalog)));

  return jsonb_build_object(
    'age_groups',v_groups,'volunteers',v_volunteers,
    'equipment_bags',v_bags,'bag_contacts',v_contacts,
    'master_contents',v_catalog
  );
end;
$function$;

grant execute on function public.get_first_aider_admin_data(text) to anon, authenticated;
