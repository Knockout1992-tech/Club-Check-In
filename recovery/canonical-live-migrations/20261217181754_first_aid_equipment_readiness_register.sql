-- First-aid equipment register: bag issue, contact and age-group allocation.
CREATE TABLE public.first_aid_bags (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    bag_name text NOT NULL CHECK (length(btrim(bag_name)) BETWEEN 1 AND 80),
    issued boolean NOT NULL DEFAULT false,
    bag_contact_person_id text REFERENCES public.approved_users(person_id) ON DELETE SET NULL,
    last_checked_on date,
    next_check_due_on date,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT first_aid_bags_check_dates_valid CHECK (
        last_checked_on IS NULL OR next_check_due_on IS NULL OR next_check_due_on >= last_checked_on
    )
);
CREATE UNIQUE INDEX first_aid_bags_name_key ON public.first_aid_bags (lower(btrim(bag_name)));

CREATE TABLE public.first_aid_bag_age_group_assignments (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    bag_id bigint NOT NULL REFERENCES public.first_aid_bags(id) ON DELETE CASCADE,
    age_group_id bigint NOT NULL REFERENCES public.age_groups(id),
    assigned_at timestamptz NOT NULL DEFAULT now(),
    unassigned_at timestamptz
);
CREATE UNIQUE INDEX first_aid_one_current_bag_per_age_group
ON public.first_aid_bag_age_group_assignments(age_group_id)
WHERE unassigned_at IS NULL;
CREATE INDEX first_aid_bag_assignments_bag_current
ON public.first_aid_bag_age_group_assignments(bag_id)
WHERE unassigned_at IS NULL;

ALTER TABLE public.first_aid_bags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.first_aid_bag_age_group_assignments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.first_aid_bags FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.first_aid_bag_age_group_assignments FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_first_aider_admin_data(system_admin_pin text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_groups jsonb;
    v_volunteers jsonb;
    v_bags jsonb;
    v_contacts jsonb;
BEGIN
    IF NOT public._verify_system_admin_pin(system_admin_pin) THEN
        RETURN NULL;
    END IF;

    SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id',g.id,'age_group',g.age_group,'display_name',g.display_name,
        'sort_order',g.sort_order,'active',g.active
    ) ORDER BY g.sort_order),'[]'::jsonb)
    INTO v_groups FROM public.age_groups g;

    SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id',v.id,'name',v.name,'active',v.active,'is_dummy',v.is_dummy,
        'created_at',v.created_at,'updated_at',v.updated_at,
        'assignments',coalesce((
            SELECT jsonb_agg(jsonb_build_object(
                'age_group_id',a.age_group_id,'age_group',g.age_group,
                'display_name',g.display_name,'is_main',a.is_main,'pitch',a.pitch
            ) ORDER BY a.is_main DESC,g.sort_order)
            FROM public.first_aider_age_group_assignments a
            JOIN public.age_groups g ON g.id=a.age_group_id
            WHERE a.volunteer_id=v.id
        ),'[]'::jsonb)
    ) ORDER BY lower(v.name),v.id),'[]'::jsonb)
    INTO v_volunteers FROM public.first_aider_volunteers v;

    SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id',b.id,'bag_name',b.bag_name,'issued',b.issued,
        'bag_contact_person_id',b.bag_contact_person_id,
        'bag_contact_name',u.name,
        'last_checked_on',b.last_checked_on,
        'next_check_due_on',b.next_check_due_on,
        'age_groups',coalesce((
            SELECT jsonb_agg(jsonb_build_object(
                'id',g.id,'age_group',g.age_group,'display_name',g.display_name,'sort_order',g.sort_order
            ) ORDER BY g.sort_order)
            FROM public.first_aid_bag_age_group_assignments a
            JOIN public.age_groups g ON g.id=a.age_group_id
            WHERE a.bag_id=b.id AND a.unassigned_at IS NULL
        ),'[]'::jsonb)
    ) ORDER BY lower(b.bag_name),b.id),'[]'::jsonb)
    INTO v_bags
    FROM public.first_aid_bags b
    LEFT JOIN public.approved_users u ON u.person_id=b.bag_contact_person_id;

    SELECT coalesce(jsonb_agg(jsonb_build_object(
        'person_id',u.person_id,'name',u.name
    ) ORDER BY lower(u.name),u.id),'[]'::jsonb)
    INTO v_contacts
    FROM public.approved_users u
    WHERE u.active=true;

    INSERT INTO public.system_admin_audit_log
        (source_system,severity,event_type,outcome,actor_type,details)
    VALUES
        ('club_check_in','info','first_aider_admin_opened','success','system_admin',
         jsonb_build_object('volunteer_count',jsonb_array_length(v_volunteers),
                            'equipment_bag_count',jsonb_array_length(v_bags)));

    RETURN jsonb_build_object(
        'age_groups',v_groups,'volunteers',v_volunteers,
        'equipment_bags',v_bags,'bag_contacts',v_contacts
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.save_first_aid_bag(
    system_admin_pin text,
    requested_id bigint,
    requested_name text,
    requested_issued boolean,
    requested_contact_person_id text,
    requested_last_checked_on date,
    requested_next_check_due_on date,
    requested_age_group_ids jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_id bigint;
    v_must_change boolean;
    v_group_id bigint;
    v_moved_count integer := 0;
BEGIN
    IF NOT public._verify_system_admin_pin(system_admin_pin) THEN
        RETURN NULL;
    END IF;

    SELECT must_change_pin INTO v_must_change
    FROM public.system_admin_credentials WHERE singleton=true;
    IF coalesce(v_must_change,false) THEN
        RAISE EXCEPTION 'Change the temporary System Admin PIN before managing equipment records';
    END IF;

    IF requested_name IS NULL OR length(btrim(requested_name)) NOT BETWEEN 1 AND 80 THEN
        RAISE EXCEPTION 'Enter a valid bag name';
    END IF;
    IF requested_issued IS NULL THEN
        RAISE EXCEPTION 'Select whether the bag is issued';
    END IF;
    IF requested_next_check_due_on IS NOT NULL AND requested_last_checked_on IS NOT NULL
       AND requested_next_check_due_on < requested_last_checked_on THEN
        RAISE EXCEPTION 'The next check date cannot be before the last check date';
    END IF;
    IF requested_contact_person_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.approved_users
        WHERE person_id=requested_contact_person_id AND active=true
    ) THEN
        RAISE EXCEPTION 'Select an active user as the bag contact';
    END IF;
    IF requested_age_group_ids IS NULL OR jsonb_typeof(requested_age_group_ids)<>'array'
       OR jsonb_array_length(requested_age_group_ids)>13 THEN
        RAISE EXCEPTION 'Invalid age-group allocation';
    END IF;
    IF EXISTS (
        SELECT 1 FROM jsonb_array_elements_text(requested_age_group_ids) x(value)
        LEFT JOIN public.age_groups g ON g.id=x.value::bigint AND g.active=true
        WHERE g.id IS NULL
    ) THEN
        RAISE EXCEPTION 'One or more selected age groups are not active';
    END IF;
    IF (SELECT count(*) FROM jsonb_array_elements_text(requested_age_group_ids))
       <> (SELECT count(DISTINCT value) FROM jsonb_array_elements_text(requested_age_group_ids)) THEN
        RAISE EXCEPTION 'An age group can only be selected once';
    END IF;
    IF NOT requested_issued AND jsonb_array_length(requested_age_group_ids)>0 THEN
        RAISE EXCEPTION 'A bag must be issued before it can cover age groups';
    END IF;

    IF requested_id IS NULL THEN
        INSERT INTO public.first_aid_bags
            (bag_name,issued,bag_contact_person_id,last_checked_on,next_check_due_on)
        VALUES
            (btrim(requested_name),requested_issued,requested_contact_person_id,
             requested_last_checked_on,requested_next_check_due_on)
        RETURNING id INTO v_id;
    ELSE
        UPDATE public.first_aid_bags
        SET bag_name=btrim(requested_name),issued=requested_issued,
            bag_contact_person_id=requested_contact_person_id,
            last_checked_on=requested_last_checked_on,
            next_check_due_on=requested_next_check_due_on,
            updated_at=now()
        WHERE id=requested_id
        RETURNING id INTO v_id;
        IF v_id IS NULL THEN RAISE EXCEPTION 'Equipment bag not found'; END IF;
    END IF;

    IF NOT requested_issued THEN
        UPDATE public.first_aid_bag_age_group_assignments
        SET unassigned_at=now()
        WHERE bag_id=v_id AND unassigned_at IS NULL;
    ELSE
        UPDATE public.first_aid_bag_age_group_assignments a
        SET unassigned_at=now()
        WHERE a.bag_id=v_id AND a.unassigned_at IS NULL
          AND NOT EXISTS (
              SELECT 1 FROM jsonb_array_elements_text(requested_age_group_ids) x(value)
              WHERE x.value::bigint=a.age_group_id
          );

        FOR v_group_id IN
            SELECT value::bigint FROM jsonb_array_elements_text(requested_age_group_ids)
        LOOP
            UPDATE public.first_aid_bag_age_group_assignments
            SET unassigned_at=now()
            WHERE age_group_id=v_group_id AND unassigned_at IS NULL AND bag_id<>v_id;
            GET DIAGNOSTICS v_moved_count=ROW_COUNT;

            IF NOT EXISTS (
                SELECT 1 FROM public.first_aid_bag_age_group_assignments
                WHERE bag_id=v_id AND age_group_id=v_group_id AND unassigned_at IS NULL
            ) THEN
                INSERT INTO public.first_aid_bag_age_group_assignments(bag_id,age_group_id)
                VALUES(v_id,v_group_id);
            END IF;
        END LOOP;
    END IF;

    INSERT INTO public.system_admin_audit_log
        (source_system,severity,event_type,outcome,actor_type,details)
    VALUES
        ('club_check_in','info','first_aid_bag_saved','success','system_admin',
         jsonb_build_object('bag_id',v_id,'bag_name',btrim(requested_name),
                            'issued',requested_issued,
                            'contact_person_id',requested_contact_person_id,
                            'age_group_ids',CASE WHEN requested_issued THEN requested_age_group_ids ELSE '[]'::jsonb END));

    RETURN jsonb_build_object('success',true,'id',v_id);
END;
$function$;

REVOKE ALL ON FUNCTION public.get_first_aider_admin_data(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.save_first_aid_bag(text,bigint,text,boolean,text,date,date,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_first_aider_admin_data(text) TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.save_first_aid_bag(text,bigint,text,boolean,text,date,date,jsonb) TO anon,authenticated;

-- Record the existing shared U7 bag arrangement as the starting equipment register.
INSERT INTO public.first_aid_bags(bag_name,issued)
VALUES ('U7 First Aid Bag',true)
ON CONFLICT DO NOTHING;

DO $seed$
DECLARE
    v_bag_id bigint;
    v_group_id bigint;
BEGIN
    SELECT id INTO v_bag_id FROM public.first_aid_bags
    WHERE lower(btrim(bag_name))=lower('U7 First Aid Bag');
    FOR v_group_id IN
        SELECT id FROM public.age_groups
        WHERE active=true AND age_group IN ('U6','U7','U8')
        ORDER BY sort_order
    LOOP
        IF NOT EXISTS (
            SELECT 1 FROM public.first_aid_bag_age_group_assignments
            WHERE age_group_id=v_group_id AND unassigned_at IS NULL
        ) THEN
            INSERT INTO public.first_aid_bag_age_group_assignments(bag_id,age_group_id)
            VALUES(v_bag_id,v_group_id);
        END IF;
    END LOOP;
END;
$seed$;
