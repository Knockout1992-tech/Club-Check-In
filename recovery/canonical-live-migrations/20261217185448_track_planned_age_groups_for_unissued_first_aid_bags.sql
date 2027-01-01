
create or replace function public.save_first_aid_bag(
    system_admin_pin text,
    requested_id bigint,
    requested_issued boolean,
    requested_contact_person_id text,
    requested_age_group_ids jsonb
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
    v_id bigint;
    v_must_change boolean;
    v_group_id bigint;
    v_group_name text;
begin
    if not public._verify_system_admin_pin(system_admin_pin) then return null; end if;
    select must_change_pin into v_must_change from public.system_admin_credentials where singleton=true;
    if coalesce(v_must_change,false) then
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
    values ('club_check_in','info','first_aid_bag_saved','success','system_admin',
        jsonb_build_object(
            'bag_id',v_id,
            'bag_name',coalesce(v_group_name,'Unallocated') || ' First Aid Bag',
            'issued',requested_issued,
            'contact_person_id',requested_contact_person_id,
            'planned_age_group_ids',requested_age_group_ids
        ));

    return jsonb_build_object('success',true,'id',v_id);
end;
$function$;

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
    into v_volunteers from public.first_aid_volunteers v;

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
                'condition_status',bc.condition_status,'checked_at',bc.checked_at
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
