CREATE OR REPLACE FUNCTION public.parent_update_submission_availability(
  p_edit_token_hash text,
  p_lock_token_hash text,
  p_children jsonb
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_submission public.match_submissions%rowtype;
  v_fixture public.match_fixtures%rowtype;
  v_item jsonb;
  v_count integer := 0;
  v_child_id bigint;
  v_availability text;
  v_child_name text;
  v_school_year text;
  v_age_group_id bigint;
  v_age_group_name text;
  v_duplicate boolean;
  v_existing_count integer;
BEGIN
  SELECT * INTO v_submission
  FROM public.match_submissions
  WHERE edit_token_hash = p_edit_token_hash
  FOR UPDATE;

  IF NOT FOUND
     OR v_submission.edit_lock_token_hash IS DISTINCT FROM p_lock_token_hash
     OR v_submission.edit_lock_expires_at IS NULL
     OR v_submission.edit_lock_expires_at <= now() THEN
    RAISE EXCEPTION 'This response is no longer locked for editing. Please reopen it.';
  END IF;

  SELECT * INTO v_fixture FROM public.match_fixtures WHERE id = v_submission.fixture_id;
  IF NOT FOUND OR v_fixture.status <> 'open'
     OR (v_fixture.response_deadline IS NOT NULL AND v_fixture.response_deadline <= now()) THEN
    RAISE EXCEPTION 'This fixture is closed for amendments.';
  END IF;

  IF jsonb_typeof(p_children) <> 'array'
     OR jsonb_array_length(p_children) < 1
     OR jsonb_array_length(p_children) > 20 THEN
    RAISE EXCEPTION 'A response can contain between 1 and 20 children.';
  END IF;

  SELECT count(*) INTO v_existing_count
  FROM public.match_availability
  WHERE submission_id = v_submission.id;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_children)
  LOOP
    v_child_id := NULLIF(v_item->>'id', '')::bigint;
    v_availability := v_item->>'availability';

    IF v_availability NOT IN ('available','unavailable','unsure') THEN
      RAISE EXCEPTION 'Invalid availability selection.';
    END IF;

    IF v_child_id IS NOT NULL THEN
      UPDATE public.match_availability
      SET availability = v_availability, updated_at = now()
      WHERE id = v_child_id AND submission_id = v_submission.id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'One or more existing child entries could not be verified.';
      END IF;
    ELSE
      v_child_name := trim(coalesce(v_item->>'child_name',''));
      v_school_year := trim(coalesce(v_item->>'school_year',''));
      v_age_group_id := NULLIF(v_item->>'age_group_id','')::bigint;

      IF v_child_name = '' OR length(v_child_name) > 100
         OR v_age_group_id IS NULL
         OR v_school_year !~ '^(1[0-3]|[1-9])$' THEN
        RAISE EXCEPTION 'Please enter a child name, age group and school year between 1 and 13.';
      END IF;

      SELECT ag.age_group INTO v_age_group_name
      FROM public.match_fixture_age_groups f
      JOIN public.age_groups ag ON ag.id = f.age_group_id
      WHERE f.fixture_id = v_submission.fixture_id
        AND f.age_group_id = v_age_group_id
        AND ag.active = true;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'That age group is not included in this event.';
      END IF;

      IF EXISTS (
        SELECT 1 FROM public.match_availability ma
        WHERE ma.submission_id = v_submission.id
          AND lower(regexp_replace(trim(ma.child_name), '\s+', ' ', 'g')) =
              lower(regexp_replace(trim(v_child_name), '\s+', ' ', 'g'))
          AND ma.age_group_id = v_age_group_id
          AND lower(trim(ma.school_year)) = lower(v_school_year)
      ) THEN
        RAISE EXCEPTION 'That child is already included in this response.';
      END IF;

      SELECT
        EXISTS (
          SELECT 1 FROM public.players p
          WHERE lower(regexp_replace(trim(p.name), '\s+', ' ', 'g')) =
                lower(regexp_replace(trim(v_child_name), '\s+', ' ', 'g'))
            AND p.age_group = v_age_group_name
        )
        OR EXISTS (
          SELECT 1 FROM public.match_availability ma
          WHERE ma.submission_id <> v_submission.id
            AND ma.age_group_id = v_age_group_id
            AND lower(regexp_replace(trim(ma.child_name), '\s+', ' ', 'g')) =
                lower(regexp_replace(trim(v_child_name), '\s+', ' ', 'g'))
            AND lower(trim(ma.school_year)) = lower(v_school_year)
        )
      INTO v_duplicate;

      INSERT INTO public.match_availability (
        submission_id, child_name, age_group_id, school_year,
        availability, duplicate_review_status
      ) VALUES (
        v_submission.id, v_child_name, v_age_group_id, v_school_year,
        v_availability, CASE WHEN v_duplicate THEN 'pending' ELSE 'not_checked' END
      );
    END IF;

    v_count := v_count + 1;
  END LOOP;

  UPDATE public.match_submissions
  SET updated_at = now(),
      edit_lock_token_hash = NULL,
      edit_lock_expires_at = NULL
  WHERE id = v_submission.id;

  RETURN v_count;
END;
$function$;