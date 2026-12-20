
CREATE OR REPLACE FUNCTION public.verify_access_code(supplied_code text, code_type text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_client_info text;
  v_installation_id text;
BEGIN
  BEGIN
    v_client_info := current_setting('request.headers', true)::jsonb ->> 'x-client-info';
    v_installation_id := substring(
      coalesce(v_client_info, '')
      from 'club-check-in-installation=([A-Za-z0-9-]+)'
    );
  EXCEPTION WHEN OTHERS THEN
    v_installation_id := NULL;
  END;

  IF v_installation_id IS NULL THEN
    RETURN false;
  END IF;

  RETURN public.verify_access_code_for_installation(
    supplied_code,
    code_type,
    v_installation_id
  );
END;
$function$;
