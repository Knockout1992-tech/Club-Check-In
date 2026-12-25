ALTER TABLE public.first_aid_bags ADD COLUMN IF NOT EXISTS next_check_due_date date;

CREATE OR REPLACE FUNCTION public.set_first_aid_bag_next_check_date(system_admin_pin text, requested_bag_id bigint, requested_next_check_due_date date)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
BEGIN
  IF NOT public._verify_system_admin_pin(system_admin_pin) THEN
    RETURN jsonb_build_object('success',false,'message','System Admin authorisation failed.');
  END IF;
  UPDATE public.first_aid_bags
  SET next_check_due_date=requested_next_check_due_date, updated_at=now()
  WHERE id=requested_bag_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success',false,'message','The equipment bag could not be found.');
  END IF;
  INSERT INTO public.system_admin_audit_log
    (source_system,severity,event_type,outcome,actor_type,details)
  VALUES ('club_check_in','info','first_aid_bag_next_check_date_updated','success','system_admin',
    jsonb_build_object('bag_id',requested_bag_id,'next_check_due_date',requested_next_check_due_date));
  RETURN jsonb_build_object('success',true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_first_aider_admin_data(system_admin_pin text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
declare
  v_groups jsonb; v_volunteers jsonb; v_bags jsonb; v_contacts jsonb; v_catalog jsonb;
begin
  if not public._verify_system_admin_pin(system_admin_pin) then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'age_group',g.age_group,'display_name',g.display_name,'sort_order',g.sort_order,'active',g.active) order by g.sort_order),'[]'::jsonb) into v_groups from public.age_groups g;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',v.id,'name',v.name,'active',v.active,'is_dummy',v.is_dummy,'created_at',v.created_at,'updated_at',v.updated_at,
    'assignments',coalesce((select jsonb_agg(jsonb_build_object('age_group_id',a.age_group_id,'age_group',g.age_group,'display_name',g.display_name,'is_main',a.is_main,'pitch',a.pitch) order by a.is_main desc,g.sort_order)
      from public.first_aider_age_group_assignments a join public.age_groups g on g.id=a.age_group_id where a.volunteer_id=v.id),'[]'::jsonb)
  ) order by lower(v.name),v.id),'[]'::jsonb) into v_volunteers from public.first_aider_volunteers v;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',b.id,
    'bag_name',coalesce((select string_agg(coalesce(g.display_name,g.age_group),' / ' order by g.sort_order) from public.first_aid_bag_age_group_assignments a join public.age_groups g on g.id=a.age_group_id where a.bag_id=b.id and a.unassigned_at is null),
      (select string_agg(coalesce(g.display_name,g.age_group),' / ' order by g.sort_order) from jsonb_array_elements_text(b.planned_age_group_ids) x(value) join public.age_groups g on g.id=x.value::bigint),'Unallocated') || ' First Aid Bag',
    'issued',b.issued,'bag_contact_person_id',b.bag_contact_person_id,'bag_contact_name',u.name,
    'last_checked_at',b.last_checked_at,'last_check_batch_id',b.last_check_batch_id,'next_check_due_date',b.next_check_due_date,
    'age_groups',coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'age_group',g.age_group,'display_name',g.display_name,'sort_order',g.sort_order) order by g.sort_order)
      from public.first_aid_bag_age_group_assignments a join public.age_groups g on g.id=a.age_group_id where a.bag_id=b.id and a.unassigned_at is null),'[]'::jsonb),
    'planned_age_groups',coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'age_group',g.age_group,'display_name',g.display_name,'sort_order',g.sort_order) order by g.sort_order)
      from jsonb_array_elements_text(b.planned_age_group_ids) x(value) join public.age_groups g on g.id=x.value::bigint),'[]'::jsonb),
    'contents',coalesce((select jsonb_agg(jsonb_build_object('id',bc.id,'master_content_id',m.id,'item_name',m.item_name,'expiry_required',m.expiry_required,'expiry_date',bc.expiry_date,'condition_status',bc.condition_status,'checked_at',bc.checked_at,'check_batch_id',bc.check_batch_id) order by lower(m.item_name),bc.id)
      from public.first_aid_bag_contents bc join public.first_aid_master_contents m on m.id=bc.master_content_id where bc.bag_id=b.id and bc.removed_at is null),'[]'::jsonb)
  ) order by b.id),'[]'::jsonb) into v_bags
  from public.first_aid_bags b left join public.approved_users u on u.person_id=b.bag_contact_person_id;
  select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'item_name',m.item_name,'expiry_required',m.expiry_required,'active',m.active,'created_at',m.created_at,'updated_at',m.updated_at) order by m.active desc,lower(m.item_name)),'[]'::jsonb) into v_catalog from public.first_aid_master_contents m;
  select coalesce(jsonb_agg(jsonb_build_object('person_id',u.person_id,'name',u.name) order by lower(u.name),u.id),'[]'::jsonb) into v_contacts from public.approved_users u where u.active=true;
  insert into public.system_admin_audit_log(source_system,severity,event_type,outcome,actor_type,details)
  values ('club_check_in','info','first_aider_admin_opened','success','system_admin',jsonb_build_object('volunteer_count',jsonb_array_length(v_volunteers),'equipment_bag_count',jsonb_array_length(v_bags),'master_contents_count',jsonb_array_length(v_catalog)));
  return jsonb_build_object('age_groups',v_groups,'volunteers',v_volunteers,'equipment_bags',v_bags,'bag_contacts',v_contacts,'master_contents',v_catalog);
end;
$function$;

CREATE OR REPLACE FUNCTION public.update_first_aid_bag_content(system_admin_pin text, requested_id bigint, requested_expiry_date date, requested_condition_status text, requested_checked boolean, requested_check_batch_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE v_bag_id bigint;
BEGIN
  IF NOT public._verify_system_admin_pin(system_admin_pin) THEN RETURN jsonb_build_object('success',false,'message','System Admin authorisation failed.'); END IF;
  IF requested_condition_status NOT IN ('serviceable','damaged','missing') THEN RETURN jsonb_build_object('success',false,'message','Select a valid item condition.'); END IF;
  UPDATE public.first_aid_bag_contents SET expiry_date=requested_expiry_date,condition_status=requested_condition_status,
    checked_at=CASE WHEN coalesce(requested_checked,false) THEN now() ELSE checked_at END,check_batch_id=NULL,updated_at=now()
  WHERE id=requested_id AND removed_at IS NULL RETURNING bag_id INTO v_bag_id;
  IF v_bag_id IS NULL THEN RETURN jsonb_build_object('success',false,'message','The bag item could not be found.'); END IF;
  IF coalesce(requested_checked,false) THEN
    UPDATE public.first_aid_bags SET last_checked_at=now(),last_check_batch_id=NULL,next_check_due_date=(current_date + interval '12 months')::date,updated_at=now() WHERE id=v_bag_id;
  END IF;
  INSERT INTO public.system_admin_audit_log(source_system,severity,event_type,outcome,actor_type,details)
  VALUES ('club_check_in','info','first_aid_bag_content_updated','success','system_admin',jsonb_build_object('bag_id',v_bag_id,'bag_content_id',requested_id,'condition_status',requested_condition_status,'checked',coalesce(requested_checked,false)));
  RETURN jsonb_build_object('success',true,'inspection_complete',false);
END;
$function$;