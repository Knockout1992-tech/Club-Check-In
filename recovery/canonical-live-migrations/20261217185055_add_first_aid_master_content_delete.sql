create or replace function public.delete_first_aid_master_content(
    system_admin_pin text,
    requested_id bigint
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
    v_name text;
    v_usage_count integer;
begin
    if not public._verify_system_admin_pin(system_admin_pin) then
        return jsonb_build_object('success', false, 'message', 'System Admin authorisation failed.');
    end if;

    select item_name
      into v_name
      from public.first_aid_master_contents
     where id = requested_id
     for update;

    if v_name is null then
        return jsonb_build_object('success', false, 'message', 'The catalogue item could not be found.');
    end if;

    select count(*)
      into v_usage_count
      from public.first_aid_bag_contents
     where master_content_id = requested_id;

    if v_usage_count > 0 then
        return jsonb_build_object(
            'success', false,
            'message', 'This item is still recorded in one or more bags. Remove it from those bags before deleting it. You can archive it instead to prevent it being added to new bags.'
        );
    end if;

    delete from public.first_aid_master_contents
     where id = requested_id;

    insert into public.system_admin_audit_log
        (source_system, severity, event_type, outcome, actor_type, details)
    values
        ('club_check_in', 'warning', 'first_aid_master_content_deleted', 'success', 'system_admin',
         jsonb_build_object('item_id', requested_id, 'item_name', v_name));

    return jsonb_build_object('success', true, 'id', requested_id);
end;
$function$;

revoke all on function public.delete_first_aid_master_content(text, bigint) from public;
grant execute on function public.delete_first_aid_master_content(text, bigint) to anon, authenticated;