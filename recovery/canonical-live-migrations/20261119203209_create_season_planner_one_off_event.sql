
CREATE OR REPLACE FUNCTION public.create_season_planner_one_off_event(
    supplied_code text,
    supplied_installation_id text,
    requested_season_id bigint,
    requested_age_group_ids bigint[],
    requested_event_date date,
    requested_event_type text,
    requested_title text,
    requested_start_time time without time zone,
    requested_end_time time without time zone,
    requested_venue text,
    requested_opposition text,
    requested_match_location text,
    requested_notes text,
    requested_availability_enabled boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_person_id text;
    v_is_senior boolean := false;
    v_period_start date;
    v_period_end date;
    v_group_ids bigint[];
    v_primary_group_id bigint;
    v_schedule_id bigint;
    v_event_ids bigint[];
    v_schedule_start_time time without time zone;
    v_schedule_end_time time without time zone;
BEGIN
    IF supplied_code IS NULL
       OR supplied_installation_id IS NULL
       OR btrim(supplied_installation_id) = ''
       OR requested_season_id IS NULL
       OR requested_age_group_ids IS NULL
       OR cardinality(requested_age_group_ids) = 0
       OR EXISTS (SELECT 1 FROM unnest(requested_age_group_ids) x WHERE x IS NULL)
       OR cardinality(requested_age_group_ids) <>
          (SELECT count(DISTINCT x) FROM unnest(requested_age_group_ids) x)
       OR requested_event_date IS NULL
       OR requested_event_date <= current_date
       OR requested_event_type NOT IN ('training','match','other')
       OR requested_title IS NULL
       OR length(btrim(requested_title)) = 0
       OR length(btrim(requested_title)) > 120
       OR (requested_start_time IS NOT NULL
           AND requested_end_time IS NOT NULL
           AND requested_end_time <= requested_start_time)
       OR (requested_event_type = 'match'
           AND requested_match_location NOT IN ('home','away'))
       OR (requested_event_type <> 'match'
           AND requested_match_location IS NOT NULL)
       OR (requested_event_type = 'match'
           AND requested_match_location = 'away'
           AND nullif(btrim(coalesce(requested_venue,'')), '') IS NULL)
    THEN
        RETURN NULL;
    END IF;

    -- Resolve a current, valid Admin or individual Coach session for this installation.
    v_person_id := public.get_authenticated_person_id(
        supplied_code, 'senior', supplied_installation_id
    );
    IF v_person_id IS NOT NULL THEN
        v_is_senior := true;
    ELSE
        v_person_id := public.get_authenticated_person_id(
            supplied_code, 'coach', supplied_installation_id
        );
    END IF;

    IF v_person_id IS NULL THEN
        RETURN NULL;
    END IF;

    SELECT p.start_date, p.end_date
      INTO v_period_start, v_period_end
    FROM public.season_planner_periods p
    JOIN public.seasons s ON s.id = p.season_id
    WHERE p.season_id = requested_season_id
      AND (v_is_senior OR s.is_current = true);

    IF NOT FOUND
       OR requested_event_date < v_period_start
       OR requested_event_date > v_period_end THEN
        RETURN NULL;
    END IF;

    SELECT array_agg(ag.id ORDER BY ag.sort_order, ag.id)
      INTO v_group_ids
    FROM public.age_groups ag
    WHERE ag.active = true
      AND ag.id = ANY(requested_age_group_ids);

    IF coalesce(cardinality(v_group_ids), 0) <> cardinality(requested_age_group_ids) THEN
        RETURN NULL;
    END IF;

    -- Coaches can create events only for age groups assigned to their personal account.
    IF NOT v_is_senior AND EXISTS (
        SELECT 1
        FROM unnest(v_group_ids) g(id)
        WHERE NOT EXISTS (
            SELECT 1
            FROM public.user_age_group_assignments a
            WHERE a.person_id = v_person_id
              AND a.age_group_id = g.id
        )
    ) THEN
        RETURN NULL;
    END IF;

    v_primary_group_id := v_group_ids[1];
    v_schedule_start_time := coalesce(requested_start_time, time '00:00');
    v_schedule_end_time := coalesce(requested_end_time, time '00:01');
    IF v_schedule_end_time <= v_schedule_start_time THEN
        v_schedule_start_time := time '00:00';
        v_schedule_end_time := time '23:59';
    END IF;

    -- The existing event model requires a schedule_id. A one-day, one-off
    -- schedule preserves that relationship without creating a recurring pattern.
    INSERT INTO public.season_planner_schedules (
        season_id, age_group_id, schedule_name, schedule_start_date,
        schedule_end_date, weekday, recurrence_interval_weeks,
        start_time, end_time, venue, active, applies_to_all
    )
    VALUES (
        requested_season_id,
        v_primary_group_id,
        left('One-off event: ' || btrim(requested_title), 120),
        requested_event_date,
        requested_event_date,
        extract(dow from requested_event_date)::smallint,
        1,
        v_schedule_start_time,
        v_schedule_end_time,
        nullif(btrim(coalesce(requested_venue,'')), ''),
        true,
        false
    )
    RETURNING id INTO v_schedule_id;

    INSERT INTO public.season_planner_schedule_age_groups (schedule_id, age_group_id)
    SELECT v_schedule_id, unnest(v_group_ids);

    INSERT INTO public.season_planner_events (
        schedule_id, season_id, age_group_id, event_date, event_type,
        title, start_time, end_time, venue, opposition, notes,
        match_location, availability_enabled
    )
    SELECT
        v_schedule_id,
        requested_season_id,
        g.id,
        requested_event_date,
        requested_event_type,
        btrim(requested_title),
        requested_start_time,
        requested_end_time,
        nullif(btrim(coalesce(requested_venue,'')), ''),
        CASE WHEN requested_event_type = 'match'
             THEN nullif(btrim(coalesce(requested_opposition,'')), '')
             ELSE NULL END,
        nullif(btrim(coalesce(requested_notes,'')), ''),
        CASE WHEN requested_event_type = 'match' THEN requested_match_location ELSE NULL END,
        coalesce(requested_availability_enabled, true)
    FROM unnest(v_group_ids) g(id)
    RETURNING id INTO v_event_ids;

    RETURN jsonb_build_object(
        'success', true,
        'schedule_id', v_schedule_id,
        'event_ids', to_jsonb(v_event_ids)
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.create_season_planner_one_off_event(
    text, text, bigint, bigint[], date, text, text, time without time zone,
    time without time zone, text, text, text, text, boolean
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.create_season_planner_one_off_event(
    text, text, bigint, bigint[], date, text, text, time without time zone,
    time without time zone, text, text, text, text, boolean
) TO anon, authenticated;
