
create table if not exists public.first_aid_master_contents (
    id bigint generated always as identity primary key,
    item_name text not null,
    expiry_required boolean not null default false,
    active boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint first_aid_master_contents_name_not_blank check (length(btrim(item_name)) between 1 and 100)
);
create unique index if not exists first_aid_master_contents_name_uq
    on public.first_aid_master_contents (lower(item_name));

create table if not exists public.first_aid_bag_contents (
    id bigint generated always as identity primary key,
    bag_id bigint not null references public.first_aid_bags(id) on delete cascade,
    master_content_id bigint not null references public.first_aid_master_contents(id) on delete restrict,
    expiry_date date,
    condition_status text not null default 'serviceable'
        check (condition_status in ('serviceable','damaged','missing')),
    checked_at timestamptz,
    removed_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
create unique index if not exists first_aid_bag_contents_current_uq
    on public.first_aid_bag_contents (bag_id, master_content_id)
    where removed_at is null;
create index if not exists first_aid_bag_contents_bag_idx
    on public.first_aid_bag_contents (bag_id)
    where removed_at is null;

alter table public.first_aid_master_contents enable row level security;
alter table public.first_aid_bag_contents enable row level security;

create or replace function public.save_first_aid_master_content(
    system_admin_pin text,
    requested_id bigint,
    requested_name text,
    requested_expiry_required boolean,
    requested_active boolean default true
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare v_id bigint; v_name text := btrim(coalesce(requested_name,''));
begin
    if not public._verify_system_admin_pin(system_admin_pin) then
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
    values ('club_check_in','info','first_aid_master_content_saved','success','system_admin',
        jsonb_build_object('item_id',v_id,'item_name',v_name,'active',coalesce(requested_active,true)));
    return jsonb_build_object('success',true,'id',v_id);
exception when unique_violation then
    return jsonb_build_object('success',false,'message','An item with that name already exists.');
end;
$function$;

create or replace function public.add_first_aid_bag_content(
    system_admin_pin text,
    requested_bag_id bigint,
    requested_master_content_id bigint
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare v_id bigint;
begin
    if not public._verify_system_admin_pin(system_admin_pin) then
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
    values ('club_check_in','info','first_aid_bag_content_added','success','system_admin',
        jsonb_build_object('bag_id',requested_bag_id,'master_content_id',requested_master_content_id));
    return jsonb_build_object('success',true,'id',v_id,'already_added',v_id is null);
end;
$function$;

create or replace function public.update_first_aid_bag_content(
    system_admin_pin text,
    requested_id bigint,
    requested_expiry_date date,
    requested_condition_status text,
    requested_checked boolean
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare v_bag_id bigint;
begin
    if not public._verify_system_admin_pin(system_admin_pin) then
        return jsonb_build_object('success',false,'message','System Admin authorisation failed.');
    end if;
    if requested_condition_status not in ('serviceable','damaged','missing') then
        return jsonb_build_object('success',false,'message','Select a valid item condition.');
    end if;
    update public.first_aid_bag_contents
    set expiry_date=requested_expiry_date,
        condition_status=requested_condition_status,
        checked_at=case when coalesce(requested_checked,false) then now() else null end,
        updated_at=now()
    where id=requested_id and removed_at is null
    returning bag_id into v_bag_id;
    if v_bag_id is null then
        return jsonb_build_object('success',false,'message','The bag item could not be found.');
    end if;
    insert into public.system_admin_audit_log
        (source_system,severity,event_type,outcome,actor_type,details)
    values ('club_check_in','info','first_aid_bag_content_updated','success','system_admin',
        jsonb_build_object('bag_id',v_bag_id,'bag_content_id',requested_id,
            'condition_status',requested_condition_status,'checked',coalesce(requested_checked,false)));
    return jsonb_build_object('success',true);
end;
$function$;

create or replace function public.remove_first_aid_bag_content(
    system_admin_pin text,
    requested_id bigint
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare v_bag_id bigint;
begin
    if not public._verify_system_admin_pin(system_admin_pin) then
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
    values ('club_check_in','info','first_aid_bag_content_removed','success','system_admin',
        jsonb_build_object('bag_id',v_bag_id,'bag_content_id',requested_id));
    return jsonb_build_object('success',true);
end;
$function$;

create or replace function public.get_first_aider_admin_data(system_admin_pin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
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
        ),'Unallocated') || ' First Aid Bag',
        'issued',b.issued,'bag_contact_person_id',b.bag_contact_person_id,
        'bag_contact_name',u.name,
        'age_groups',coalesce((
            select jsonb_agg(jsonb_build_object(
                'id',g.id,'age_group',g.age_group,'display_name',g.display_name,'sort_order',g.sort_order
            ) order by g.sort_order)
            from public.first_aid_bag_age_group_assignments a
            join public.age_groups g on g.id=a.age_group_id
            where a.bag_id=b.id and a.unassigned_at is null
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

revoke all on function public.save_first_aid_master_content(text,bigint,text,boolean,boolean) from public;
revoke all on function public.add_first_aid_bag_content(text,bigint,bigint) from public;
revoke all on function public.update_first_aid_bag_content(text,bigint,date,text,boolean) from public;
revoke all on function public.remove_first_aid_bag_content(text,bigint) from public;
grant execute on function public.save_first_aid_master_content(text,bigint,text,boolean,boolean) to anon, authenticated;
grant execute on function public.add_first_aid_bag_content(text,bigint,bigint) to anon, authenticated;
grant execute on function public.update_first_aid_bag_content(text,bigint,date,text,boolean) to anon, authenticated;
grant execute on function public.remove_first_aid_bag_content(text,bigint) to anon, authenticated;
revoke all on function public.get_first_aider_admin_data(text) from public;
grant execute on function public.get_first_aider_admin_data(text) to anon, authenticated;
