
CREATE OR REPLACE FUNCTION public.verify_access_code_for_installation(
  supplied_code text,
  code_type text,
  supplied_installation_id text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  stored_hash text;
  v_attempts public.installation_access_attempts%rowtype;
BEGIN
  IF supplied_code IS NULL
     OR code_type IS NULL
     OR code_type NOT IN ('coach','senior')
     OR supplied_installation_id IS NULL
     OR btrim(supplied_installation_id) = '' THEN
    RETURN false;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.installations
    WHERE installation_id = supplied_installation_id AND active = true
  ) THEN
    RETURN false;
  END IF;

  INSERT INTO public.installation_access_attempts (installation_id)
  VALUES (supplied_installation_id)
  ON CONFLICT (installation_id) DO NOTHING;

  SELECT * INTO v_attempts
  FROM public.installation_access_attempts
  WHERE installation_id = supplied_installation_id
  FOR UPDATE;

  IF v_attempts.pin_locked_at IS NOT NULL THEN
    RETURN false;
  END IF;

  IF code_type = 'coach' THEN
    SELECT coach_access_code_hash INTO stored_hash
    FROM public.club_settings WHERE id = 1;
  ELSE
    SELECT senior_access_code_hash INTO stored_hash
    FROM public.club_settings WHERE id = 1;
  END IF;

  IF stored_hash IS NULL THEN
    RETURN false;
  END IF;

  IF extensions.crypt(supplied_code, stored_hash) = stored_hash THEN
    UPDATE public.installation_access_attempts
    SET pin_failed_attempts = 0, updated_at = now()
    WHERE installation_id = supplied_installation_id;
    RETURN true;
  END IF;

  UPDATE public.installation_access_attempts
  SET pin_failed_attempts = pin_failed_attempts + 1,
      pin_locked_at = CASE
        WHEN pin_failed_attempts + 1 >= 5 THEN now()
        ELSE NULL
      END,
      updated_at = now()
  WHERE installation_id = supplied_installation_id;

  RETURN false;
END;
$function$;
