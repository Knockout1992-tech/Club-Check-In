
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
      checked_at=case when coalesce(requested_checked,false) then now() else checked_at end,
      check_batch_id=case when coalesce(requested_checked,false) then requested_check_batch_id else check_batch_id end,
      updated_at=now()
  where id=requested_id and removed_at is null
  returning bag_id into v_bag_id;
  if v_bag_id is null then
    return jsonb_build_object('success',false,'message','The bag item could not be found.');
  end if;

  if coalesce(requested_checked,false) then
    select not exists (
      select 1 from public.first_aid_bag_contents bc
      where bc.bag_id=v_bag_id and bc.removed_at is null
        and bc.check_batch_id is distinct from requested_check_batch_id
    ) into v_complete;
    if v_complete then
      update public.first_aid_bags
      set last_checked_at=now(), last_check_batch_id=requested_check_batch_id, updated_at=now()
      where id=v_bag_id;
    end if;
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
