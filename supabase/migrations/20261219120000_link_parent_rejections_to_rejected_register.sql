CREATE OR REPLACE FUNCTION public.record_parent_governance_decision(
  p_parent_access_id bigint,
  p_decision text,
  p_reason text,
  p_actor_person_id text,
  p_actor_role text,
  p_expected_status text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_parent public.match_parent_access%rowtype;
  v_now timestamptz := now();
  v_register_id bigint := NULL;
BEGIN
  IF p_parent_access_id IS NULL OR p_parent_access_id < 1
     OR p_decision NOT IN ('verified', 'rejected', 'pending')
     OR p_actor_person_id IS NULL OR p_actor_person_id = ''
     OR p_actor_role NOT IN ('admin', 'coach')
     OR (p_decision = 'rejected' AND char_length(btrim(coalesce(p_reason, ''))) < 5)
     OR char_length(coalesce(p_reason, '')) > 2000 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_request');
  END IF;

  SELECT * INTO v_parent
    FROM public.match_parent_access
   WHERE id = p_parent_access_id
   FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'reason', 'parent_not_found'); END IF;
  IF v_parent.verification_status IS DISTINCT FROM p_expected_status THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'state_changed');
  END IF;
  IF p_actor_role = 'coach' AND v_parent.review_blocked_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'admin_review_required');
  END IF;

  IF p_decision = 'rejected' THEN
    SELECT id INTO v_register_id
      FROM public.match_parent_rejected_register
     WHERE active = true AND normalised_name = lower(regexp_replace(btrim(v_parent.parent_name), '\s+'::text, ' '::text, 'g'::text))
     ORDER BY created_at DESC
     LIMIT 1;

    IF v_register_id IS NULL THEN
      INSERT INTO public.match_parent_rejected_register
        (parent_name, reason, created_by_person_id, active, created_at)
      VALUES
        (v_parent.parent_name, btrim(p_reason), p_actor_person_id, true, v_now)
      RETURNING id INTO v_register_id;
    ELSE
      UPDATE public.match_parent_rejected_register
         SET reason = btrim(p_reason)
       WHERE id = v_register_id;
    END IF;
  END IF;

  UPDATE public.match_parent_access
     SET verification_status = p_decision,
         verified_at = CASE WHEN p_decision = 'verified' THEN v_now ELSE NULL END,
         verified_by_person_id = CASE WHEN p_decision = 'verified' THEN p_actor_person_id ELSE NULL END,
         verification_note = CASE WHEN p_decision IN ('verified', 'pending') THEN nullif(btrim(coalesce(p_reason, '')), '') ELSE verification_note END,
         rejected_at = CASE WHEN p_decision = 'rejected' THEN v_now ELSE NULL END,
         rejected_by_person_id = CASE WHEN p_decision = 'rejected' THEN p_actor_person_id ELSE NULL END,
         rejection_reason = CASE WHEN p_decision = 'rejected' THEN btrim(p_reason) ELSE NULL END,
         review_blocked_at = CASE WHEN p_decision = 'verified' AND p_actor_role = 'admin' THEN NULL ELSE review_blocked_at END,
         review_block_reason = CASE WHEN p_decision = 'verified' AND p_actor_role = 'admin' THEN NULL ELSE review_block_reason END,
         review_register_id = CASE WHEN p_decision = 'verified' AND p_actor_role = 'admin' THEN NULL ELSE review_register_id END,
         rejected_name_reviewed_at = CASE WHEN p_decision = 'verified' AND p_actor_role = 'admin' THEN v_now ELSE rejected_name_reviewed_at END,
         updated_at = v_now
   WHERE id = p_parent_access_id;

  INSERT INTO public.match_parent_verification_history
    (parent_access_id, parent_name_snapshot, action, previous_status, new_status,
     reason, actor_person_id, actor_role, rejected_register_id)
  VALUES
    (v_parent.id, v_parent.parent_name,
     CASE WHEN p_decision = 'verified' AND v_parent.verification_status = 'rejected' THEN 'reinstated'
          WHEN p_decision = 'verified' THEN 'verified'
          WHEN p_decision = 'rejected' THEN 'rejected'
          ELSE 'verification_revoked' END,
     coalesce(v_parent.verification_status, 'pending'), p_decision,
     nullif(btrim(coalesce(p_reason, '')), ''), p_actor_person_id, p_actor_role,
     CASE WHEN p_decision = 'rejected' THEN v_register_id ELSE NULL END);

  RETURN jsonb_build_object('ok', true, 'rejected_register_id', v_register_id);
END;
$function$;