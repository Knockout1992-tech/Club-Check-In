CREATE OR REPLACE FUNCTION public.get_installation_status(current_senior_code text)
RETURNS TABLE(
    person_id text,
    active_installations bigint,
    last_seen_at timestamp with time zone
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    stored_senior_hash text;
BEGIN
    SELECT cs.senior_access_code_hash
      INTO stored_senior_hash
      FROM public.club_settings AS cs
     WHERE cs.id = 1;

    IF stored_senior_hash IS NULL
       OR NOT public.verify_access_code(current_senior_code, 'senior') THEN
        RETURN;
    END IF;

    RETURN QUERY
    SELECT
        a.person_id,
        COUNT(DISTINCT i.installation_id) FILTER (
            WHERE i.active = true AND u.active = true
        )::bigint AS active_installations,
        MAX(i.last_seen_at) FILTER (
            WHERE i.active = true AND u.active = true
        ) AS last_seen_at
    FROM public.installation_user_access AS a
    JOIN public.installations AS i
      ON i.installation_id = a.installation_id
    JOIN public.approved_users AS u
      ON u.person_id = a.person_id
    WHERE a.active = true
    GROUP BY a.person_id;
END;
$function$;