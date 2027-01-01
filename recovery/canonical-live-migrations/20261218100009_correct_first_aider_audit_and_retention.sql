CREATE OR REPLACE FUNCTION public.add_first_aid_bag_content(system_admin_pin text, requested_bag_id bigint, requested_master_content_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id bigint;
begin
    if not (public._verify_system_admin_pin(system_admin_pin) OR public._verify_first_aider_session(system_admin_pin)) then
        return jsonb_build_object('success',false,'message','System Admin authorisation failed.');
    end if;
    if not exists (select 1 from public.first_aid_bags b where b.id=requested_bag_id) then
        return jsonb_build_object('success',false,'message','The equipment bag could not be found.');
    end if;
    if not exists (select 1 from public.first_aid_master_contents m where m.id=requested_master_content_id and m.active) then
        return jsonb_build_object('success',false,'message','Choose an active item from the master contents list.');
    end if;
    insert into public.first_aid_bag_contents(bag_id,master_content_id)
    values(requested_bag_id,requested_master_content_id)
    on conflict (bag_id,master_content_id) where removed_at is null do nothing
    returning id into v_id;
    insert into public.system_admin_audit_log
        (source_system,severity,event_type,outcome,actor_type,details)
    values ('club_check_in','info','first_aid_bag_content_added','success',CASE WHEN public._verify_first_aider_session(system_admin_pin) THEN 'first_aider' ELSE 'system_admin' END,
        jsonb_build_object('bag_id',requested_bag_id,'master_content_id',requested_master_content_id));
    return jsonb_build_object('success',true,'id',v_id,'already_added',v_id is null);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.delete_first_aid_master_content(system_admin_pin text, requested_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
    v_name text;
    v_usage_count integer;
begin
    if not (public._verify_system_admin_pin(system_admin_pin) OR public._verify_first_aider_session(system_admin_pin)) then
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
        ('club_check_in', 'warning', 'first_aid_master_content_deleted', 'success', CASE WHEN public._verify_first_aider_session(system_admin_pin) THEN 'first_aider' ELSE 'system_admin' END,
         jsonb_build_object('item_id', requested_id, 'item_name', v_name));

    return jsonb_build_object('success', true, 'id', requested_id);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.get_first_aider_admin_data(system_admin_pin text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_groups jsonb; v_volunteers jsonb; v_bags jsonb; v_contacts jsonb; v_catalog jsonb;
begin
  if not (public._verify_system_admin_pin(system_admin_pin) OR public._verify_first_aider_session(system_admin_pin)) then return null; end if;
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
  values ('club_check_in','info','first_aider_admin_opened','success',CASE WHEN public._verify_first_aider_session(system_admin_pin) THEN 'first_aider' ELSE 'system_admin' END,jsonb_build_object('volunteer_count',jsonb_array_length(v_volunteers),'equipment_bag_count',jsonb_array_length(v_bags),'master_contents_count',jsonb_array_length(v_catalog)));
  return jsonb_build_object('age_groups',v_groups,'volunteers',v_volunteers,'equipment_bags',v_bags,'bag_contacts',v_contacts,'master_contents',v_catalog);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.remove_first_aid_bag_content(system_admin_pin text, requested_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_bag_id bigint;
begin
    if not (public._verify_system_admin_pin(system_admin_pin) OR public._verify_first_aider_session(system_admin_pin)) then
        return jsonb_build_object('success',false,'message','System Admin authorisation failed.');
    end if;
    update public.first_aid_bag_contents
    set removed_at=now(), updated_at=now()
    where id=requested_id and removed_at is null
    returning bag_id into v_bag_id;
    if v_bag_id is null then
        return jsonb_build_object('success',false,'message','The bag item could not be found.');
    end if;
    insert into public.system_admin_audit_log
        (source_system,severity,event_type,outcome,actor_type,details)
    values ('club_check_in','info','first_aid_bag_content_removed','success',CASE WHEN public._verify_first_aider_session(system_admin_pin) THEN 'first_aider' ELSE 'system_admin' END,
        jsonb_build_object('bag_id',v_bag_id,'bag_content_id',requested_id));
    return jsonb_build_object('success',true);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.save_first_aid_bag(system_admin_pin text, requested_id bigint, requested_issued boolean, requested_contact_person_id text, requested_age_group_ids jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
    v_id bigint;
    v_must_change boolean;
    v_group_id bigint;
    v_group_name text;
begin
    if not (public._verify_system_admin_pin(system_admin_pin) OR public._verify_first_aider_session(system_admin_pin)) then return null; end if;
    select must_change_pin into v_must_change from public.system_admin_credentials where singleton=true;
    if coalesce(v_must_change,false) and not public._verify_first_aider_session(system_admin_pin) then
        raise exception 'Change the temporary System Admin PIN before managing equipment records';
    end if;
    if requested_issued is null then raise exception 'Select whether the bag is issued'; end if;
    if requested_contact_person_id is not null and not exists (
        select 1 from public.approved_users where person_id=requested_contact_person_id and active=true
    ) then raise exception 'Select an active user as the bag contact'; end if;
    if requested_age_group_ids is null or jsonb_typeof(requested_age_group_ids)<>'array'
       or jsonb_array_length(requested_age_group_ids)>13 then raise exception 'Invalid age-group selection'; end if;
    if exists (
        select 1 from jsonb_array_elements_text(requested_age_group_ids) x(value)
        left join public.age_groups g on g.id=x.value::bigint and g.active=true
        where g.id is null
    ) then raise exception 'One or more selected age groups are not active'; end if;
    if (select count(*) from jsonb_array_elements_text(requested_age_group_ids))
       <> (select count(distinct value) from jsonb_array_elements_text(requested_age_group_ids)) then
        raise exception 'An age group can only be selected once';
    end if;

    if requested_id is null then
        insert into public.first_aid_bags(issued,bag_contact_person_id,planned_age_group_ids)
        values(requested_issued,requested_contact_person_id,requested_age_group_ids) returning id into v_id;
    else
        update public.first_aid_bags
           set issued=requested_issued,
               bag_contact_person_id=requested_contact_person_id,
               planned_age_group_ids=requested_age_group_ids,
               updated_at=now()
         where id=requested_id returning id into v_id;
        if v_id is null then raise exception 'Equipment bag not found'; end if;
    end if;

    if not requested_issued then
        -- Planned allocations are retained on this bag only. Existing issued bags keep their live coverage.
        update public.first_aid_bag_age_group_assignments
           set unassigned_at=now()
         where bag_id=v_id and unassigned_at is null;
    else
        update public.first_aid_bag_age_group_assignments a
           set unassigned_at=now()
         where a.bag_id=v_id and a.unassigned_at is null
           and not exists (
               select 1 from jsonb_array_elements_text(requested_age_group_ids) x(value)
                where x.value::bigint=a.age_group_id
           );

        for v_group_id in select value::bigint from jsonb_array_elements_text(requested_age_group_ids)
        loop
            -- Moving coverage happens only when this bag is actually issued.
            update public.first_aid_bag_age_group_assignments
               set unassigned_at=now()
             where age_group_id=v_group_id and unassigned_at is null and bag_id<>v_id;

            if not exists (
                select 1 from public.first_aid_bag_age_group_assignments
                 where bag_id=v_id and age_group_id=v_group_id and unassigned_at is null
            ) then
                insert into public.first_aid_bag_age_group_assignments(bag_id,age_group_id)
                values(v_id,v_group_id);
            end if;
        end loop;
    end if;

    select string_agg(coalesce(g.display_name,g.age_group),' / ' order by g.sort_order)
      into v_group_name
      from jsonb_array_elements_text(requested_age_group_ids) x(value)
      join public.age_groups g on g.id=x.value::bigint;

    insert into public.system_admin_audit_log
        (source_system,severity,event_type,outcome,actor_type,details)
    values ('club_check_in','info','first_aid_bag_saved','success',CASE WHEN public._verify_first_aider_session(system_admin_pin) THEN 'first_aider' ELSE 'system_admin' END,
        jsonb_build_object(
            'bag_id',v_id,
            'bag_name',coalesce(v_group_name,'Unallocated') || ' First Aid Bag',
            'issued',requested_issued,
            'contact_person_id',requested_contact_person_id,
            'planned_age_group_ids',requested_age_group_ids
        ));

    return jsonb_build_object('success',true,'id',v_id);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.save_first_aid_master_content(system_admin_pin text, requested_id bigint, requested_name text, requested_expiry_required boolean, requested_active boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id bigint; v_name text := btrim(coalesce(requested_name,''));
begin
    if not (public._verify_system_admin_pin(system_admin_pin) OR public._verify_first_aider_session(system_admin_pin)) then
        return jsonb_build_object('success',false,'message','System Admin authorisation failed.');
    end if;
    if length(v_name) < 1 or length(v_name) > 100 then
        return jsonb_build_object('success',false,'message','Enter an item name up to 100 characters.');
    end if;
    if requested_id is null then
        insert into public.first_aid_master_contents(item_name,expiry_required,active)
        values(v_name,coalesce(requested_expiry_required,false),coalesce(requested_active,true))
        returning id into v_id;
    else
        update public.first_aid_master_contents
        set item_name=v_name,
            expiry_required=coalesce(requested_expiry_required,false),
            active=coalesce(requested_active,true),
            updated_at=now()
        where id=requested_id
        returning id into v_id;
        if v_id is null then
            return jsonb_build_object('success',false,'message','The catalogue item could not be found.');
        end if;
    end if;
    insert into public.system_admin_audit_log
        (source_system,severity,event_type,outcome,actor_type,details)
    values ('club_check_in','info','first_aid_master_content_saved','success',CASE WHEN public._verify_first_aider_session(system_admin_pin) THEN 'first_aider' ELSE 'system_admin' END,
        jsonb_build_object('item_id',v_id,'item_name',v_name,'active',coalesce(requested_active,true)));
    return jsonb_build_object('success',true,'id',v_id);
exception when unique_violation then
    return jsonb_build_object('success',false,'message','An item with that name already exists.');
end;
$function$
;

CREATE OR REPLACE FUNCTION public.save_first_aider(system_admin_pin text, requested_id bigint, requested_name text, requested_main_age_group_id bigint, requested_main_pitch text, requested_additional_assignments jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_id bigint;
    v_must_change boolean;
    v_item record;
    v_name text;
    v_is_dummy boolean;
BEGIN
    IF NOT (public._verify_system_admin_pin(system_admin_pin) OR public._verify_first_aider_session(system_admin_pin)) THEN
        RETURN NULL;
    END IF;

    SELECT must_change_pin INTO v_must_change
    FROM public.system_admin_credentials WHERE singleton = true;
    IF coalesce(v_must_change, false) AND NOT public._verify_first_aider_session(system_admin_pin) THEN
        RAISE EXCEPTION 'Change the temporary System Admin PIN before managing first-aider records';
    END IF;

    IF requested_name IS NULL OR length(btrim(requested_name)) NOT BETWEEN 1 AND 80 THEN
        RAISE EXCEPTION 'Enter a valid first-aider name';
    END IF;
    IF requested_main_pitch IS NOT NULL AND length(btrim(requested_main_pitch)) > 80 THEN
        RAISE EXCEPTION 'Pitch must be 80 characters or fewer';
    END IF;
    IF requested_additional_assignments IS NULL
       OR jsonb_typeof(requested_additional_assignments) <> 'array'
       OR jsonb_array_length(requested_additional_assignments) > 12 THEN
        RAISE EXCEPTION 'Invalid additional age-group assignments';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.age_groups
        WHERE id = requested_main_age_group_id AND active = true
    ) THEN
        RAISE EXCEPTION 'Select an active main age group';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM jsonb_to_recordset(requested_additional_assignments)
             AS x(age_group_id bigint, pitch text)
        LEFT JOIN public.age_groups g ON g.id = x.age_group_id AND g.active = true
        WHERE g.id IS NULL
           OR x.age_group_id = requested_main_age_group_id
           OR (x.pitch IS NOT NULL AND length(btrim(x.pitch)) > 80)
    ) THEN
        RAISE EXCEPTION 'One or more additional age-group assignments are invalid';
    END IF;

    IF (
        SELECT count(*) FROM jsonb_to_recordset(requested_additional_assignments)
             AS x(age_group_id bigint, pitch text)
    ) <> (
        SELECT count(DISTINCT x.age_group_id)
        FROM jsonb_to_recordset(requested_additional_assignments)
             AS x(age_group_id bigint, pitch text)
    ) THEN
        RAISE EXCEPTION 'An age group can only be assigned once to a volunteer';
    END IF;

    IF requested_id IS NULL THEN
        v_is_dummy := upper(ltrim(btrim(requested_name))) LIKE 'DUMMY%';
        v_name := CASE WHEN v_is_dummy THEN btrim(requested_name) ELSE btrim(requested_name) END;
        INSERT INTO public.first_aider_volunteers(name, is_dummy)
        VALUES (v_name, v_is_dummy)
        RETURNING id INTO v_id;
    ELSE
        SELECT (is_dummy OR upper(ltrim(name)) LIKE 'DUMMY%')
        INTO v_is_dummy
        FROM public.first_aider_volunteers
        WHERE id = requested_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'First-aider record not found';
        END IF;

        v_name := CASE
            WHEN v_is_dummy AND upper(ltrim(btrim(requested_name))) NOT LIKE 'DUMMY%'
                THEN 'DUMMY - ' || btrim(requested_name)
            ELSE btrim(requested_name)
        END;

        UPDATE public.first_aider_volunteers
        SET name = v_name,
            is_dummy = v_is_dummy,
            updated_at = now()
        WHERE id = requested_id
        RETURNING id INTO v_id;
    END IF;

    DELETE FROM public.first_aider_age_group_assignments WHERE volunteer_id = v_id;

    INSERT INTO public.first_aider_age_group_assignments
        (volunteer_id, age_group_id, is_main, pitch)
    VALUES (
        v_id,
        requested_main_age_group_id,
        true,
        nullif(btrim(coalesce(requested_main_pitch, '')), '')
    );

    INSERT INTO public.first_aider_age_group_assignments
        (volunteer_id, age_group_id, is_main, pitch)
    SELECT
        v_id,
        x.age_group_id,
        false,
        nullif(btrim(coalesce(x.pitch, '')), '')
    FROM jsonb_to_recordset(requested_additional_assignments)
         AS x(age_group_id bigint, pitch text);

    INSERT INTO public.system_admin_audit_log
        (source_system, severity, event_type, outcome, actor_type, details)
    VALUES (
        'club_check_in',
        'info',
        CASE WHEN requested_id IS NULL THEN 'first_aider_created' ELSE 'first_aider_updated' END,
        'success',
        CASE WHEN public._verify_first_aider_session(system_admin_pin) THEN 'first_aider' ELSE 'system_admin' END,
        jsonb_build_object(
            'volunteer_id', v_id,
            'main_age_group_id', requested_main_age_group_id,
            'additional_count', jsonb_array_length(requested_additional_assignments),
            'is_dummy', v_is_dummy
        )
    );

    RETURN jsonb_build_object('success', true, 'id', v_id, 'is_dummy', v_is_dummy);
END;
$function$
;

CREATE OR REPLACE FUNCTION public.set_first_aid_bag_next_check_date(system_admin_pin text, requested_bag_id bigint, requested_next_check_due_date date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF NOT (public._verify_system_admin_pin(system_admin_pin) OR public._verify_first_aider_session(system_admin_pin)) THEN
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
  VALUES ('club_check_in','info','first_aid_bag_next_check_date_updated','success',CASE WHEN public._verify_first_aider_session(system_admin_pin) THEN 'first_aider' ELSE 'system_admin' END,
    jsonb_build_object('bag_id',requested_bag_id,'next_check_due_date',requested_next_check_due_date));
  RETURN jsonb_build_object('success',true);
END;
$function$
;

CREATE OR REPLACE FUNCTION public.set_first_aider_active(system_admin_pin text, requested_id bigint, requested_active boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_must_change boolean;
    v_id bigint;
BEGIN
    IF NOT (public._verify_system_admin_pin(system_admin_pin) OR public._verify_first_aider_session(system_admin_pin)) THEN
        RETURN NULL;
    END IF;

    SELECT must_change_pin INTO v_must_change
    FROM public.system_admin_credentials WHERE singleton = true;
    IF coalesce(v_must_change, false) AND NOT public._verify_first_aider_session(system_admin_pin) THEN
        RAISE EXCEPTION 'Change the temporary System Admin PIN before managing first-aider records';
    END IF;

    UPDATE public.first_aider_volunteers
    SET active = requested_active, updated_at = now()
    WHERE id = requested_id
    RETURNING id INTO v_id;

    IF v_id IS NULL THEN
        RAISE EXCEPTION 'First-aider record not found or cannot be changed';
    END IF;

    INSERT INTO public.system_admin_audit_log
        (source_system, severity, event_type, outcome, actor_type, details)
    VALUES (
        'club_check_in',
        'info',
        'first_aider_status_changed',
        'success',
        CASE WHEN public._verify_first_aider_session(system_admin_pin) THEN 'first_aider' ELSE 'system_admin' END,
        jsonb_build_object('volunteer_id', v_id, 'active', requested_active)
    );

    RETURN jsonb_build_object('success', true, 'id', v_id, 'active', requested_active);
END;
$function$
;

CREATE OR REPLACE FUNCTION public.update_first_aid_bag_content(system_admin_pin text, requested_id bigint, requested_expiry_date date, requested_condition_status text, requested_checked boolean, requested_check_batch_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_bag_id bigint;
BEGIN
  IF NOT (public._verify_system_admin_pin(system_admin_pin) OR public._verify_first_aider_session(system_admin_pin)) THEN RETURN jsonb_build_object('success',false,'message','System Admin authorisation failed.'); END IF;
  IF requested_condition_status NOT IN ('serviceable','damaged','missing') THEN RETURN jsonb_build_object('success',false,'message','Select a valid item condition.'); END IF;
  UPDATE public.first_aid_bag_contents SET expiry_date=requested_expiry_date,condition_status=requested_condition_status,
    checked_at=CASE WHEN coalesce(requested_checked,false) THEN now() ELSE checked_at END,check_batch_id=NULL,updated_at=now()
  WHERE id=requested_id AND removed_at IS NULL RETURNING bag_id INTO v_bag_id;
  IF v_bag_id IS NULL THEN RETURN jsonb_build_object('success',false,'message','The bag item could not be found.'); END IF;
  IF coalesce(requested_checked,false) THEN
    UPDATE public.first_aid_bags SET last_checked_at=now(),last_check_batch_id=NULL,next_check_due_date=(current_date + interval '12 months')::date,updated_at=now() WHERE id=v_bag_id;
  END IF;
  INSERT INTO public.system_admin_audit_log(source_system,severity,event_type,outcome,actor_type,details)
  VALUES ('club_check_in','info','first_aid_bag_content_updated','success',CASE WHEN public._verify_first_aider_session(system_admin_pin) THEN 'first_aider' ELSE 'system_admin' END,jsonb_build_object('bag_id',v_bag_id,'bag_content_id',requested_id,'condition_status',requested_condition_status,'checked',coalesce(requested_checked,false)));
  RETURN jsonb_build_object('success',true,'inspection_complete',false);
END;
$function$
;


UPDATE public.club_policy_content
SET content = jsonb_set(
  jsonb_set(
    content,
    '{roles}',
    coalesce(content->'roles','[]'::jsonb) ||
      CASE WHEN EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(content->'roles','[]'::jsonb)) x WHERE x->>'role'='First-Aider Management')
        THEN '[]'::jsonb
        ELSE jsonb_build_array(jsonb_build_object('role','First-Aider Management','responsibility','Maintain first-aider volunteer and equipment records, including bag contents and inspection status, within the restricted first-aider permissions.')) END
  ),
  '{access_roles}',
  coalesce(content->'access_roles','[]'::jsonb) ||
    CASE WHEN EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(content->'access_roles','[]'::jsonb)) x WHERE x->>'role'='First-Aider Management')
      THEN '[]'::jsonb
      ELSE jsonb_build_array(jsonb_build_object('role','First-Aider Management','description','Can access first-aider volunteer records and first-aid equipment management, including bag allocations, contents, condition and inspection records. This role does not grant general System Admin access.')) END
),
updated_at=now(), updated_by='system_admin'
WHERE singleton=true;

INSERT INTO public.retention_policies
(policy_key,record_type,retention_value,retention_unit,action,enabled,enforcement_enabled,notes,updated_by)
VALUES
('first_aid_equipment','First-aid equipment, bag contents, inspection history and associated contact assignments',
 NULL,NULL,'review',true,false,
 'No retention period has been approved. Keep equipment, bag contents, inspection history and associated contact assignments under manual review. Do not automatically delete or anonymise these records until the Club documents and approves a retention period.',
 'system_admin')
ON CONFLICT (policy_key) DO UPDATE
SET record_type=EXCLUDED.record_type, retention_value=NULL, retention_unit=NULL,
 action='review', enabled=true, enforcement_enabled=false, notes=EXCLUDED.notes,
 policy_version=public.retention_policies.policy_version+1, updated_at=now(), updated_by='system_admin';

UPDATE public.retention_policies
SET notes='No retention period has been approved. Keep first-aider volunteer names and their age-group/pitch assignments under manual review. Do not automatically delete or anonymise these records until the Club documents and approves a retention period. Related equipment, bag contents, inspection history and associated contact assignments are covered by the separate first-aid equipment manual-review policy.',
updated_at=now(), updated_by='system_admin', policy_version=policy_version+1
WHERE policy_key='first_aider_volunteers';
