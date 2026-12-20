
CREATE OR REPLACE FUNCTION public.verify_parent_pin_attempt(
  p_parent_access_id bigint,
  p_supplied_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_account public.match_parent_access%rowtype;
  v_attempts integer;
  v_locked_until timestamptz;
BEGIN
  IF p_parent_access_id IS NULL
     OR p_parent_access_id < 1
     OR p_supplied_hash IS NULL
     OR p_supplied_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_request');
  END IF;

  SELECT *
    INTO v_account
    FROM public.match_parent_access
   WHERE id = p_parent_access_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'account_not_found');
  END IF;

  IF v_account.locked_until IS NOT NULL AND v_account.locked_until > now() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'account_locked');
  END IF;

  IF v_account.pin_hash IS DISTINCT FROM p_supplied_hash THEN
    v_attempts := coalesce(v_account.failed_attempts, 0) + 1;
    IF v_attempts >= 5 THEN
      v_locked_until := now() + interval '10 minutes';
      UPDATE public.match_parent_access
         SET failed_attempts = 0,
             locked_until = v_locked_until,
             updated_at = now()
       WHERE id = v_account.id;
      RETURN jsonb_build_object('ok', false, 'reason', 'five_failed_attempts');
    END IF;

    UPDATE public.match_parent_access
       SET failed_attempts = v_attempts,
           locked_until = NULL,
           updated_at = now()
     WHERE id = v_account.id;
    RETURN jsonb_build_object('ok', false, 'reason', 'incorrect_pin');
  END IF;

  UPDATE public.match_parent_access
     SET failed_attempts = 0,
         locked_until = NULL,
         updated_at = now()
   WHERE id = v_account.id;

  RETURN jsonb_build_object(
    'ok', true,
    'parent_access_id', v_account.id,
    'parent_name', v_account.parent_name
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.verify_parent_pin_attempt(bigint, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_parent_pin_attempt(bigint, text) TO service_role;
