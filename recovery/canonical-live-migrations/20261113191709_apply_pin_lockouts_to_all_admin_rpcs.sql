
CREATE OR REPLACE FUNCTION public.verify_access_code(supplied_code text, code_type text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_installation_id text;
BEGIN
  BEGIN
    v_installation_id := nullif(
      current_setting('request.headers', true)::jsonb ->> 'x-installation-id',
      ''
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

CREATE OR REPLACE FUNCTION public.add_manageable_user(current_senior_code text, requested_name text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
        DECLARE
            stored_senior_hash text;
                clean_name text;
                BEGIN

                    clean_name := btrim(requested_name);

                        IF current_senior_code IS NULL
                               OR btrim(current_senior_code) = ''
                                      OR clean_name IS NULL
                                             OR clean_name = ''
                                                    OR length(clean_name) > 100 THEN
                                                            RETURN false;
                                                                END IF;

                                                                    SELECT cs.senior_access_code_hash
                                                                        INTO stored_senior_hash
                                                                            FROM public.club_settings AS cs
                                                                                WHERE cs.id = 1;

                                                                                    IF stored_senior_hash IS NULL
                                                                                           OR NOT public.verify_access_code(current_senior_code, 'senior') THEN
                                                                                                                                  RETURN false;
                                                                                                                                      END IF;

                                                                                                                                          IF EXISTS (
                                                                                                                                                  SELECT 1
                                                                                                                                                          FROM public.approved_users AS u
                                                                                                                                                                  WHERE lower(btrim(u.name)) = lower(clean_name)
                                                                                                                                                                      ) THEN
                                                                                                                                                                              RETURN false;
                                                                                                                                                                                  END IF;

                                                                                                                                                                                      INSERT INTO public.approved_users (
                                                                                                                                                                                              person_id,
                                                                                                                                                                                                      name,
                                                                                                                                                                                                              active,
                                                                                                                                                                                                                      protected_user,
                                                                                                                                                                                                                              created_at,
                                                                                                                                                                                                                                      updated_at
                                                                                                                                                                                                                                          )
                                                                                                                                                                                                                                              VALUES (
                                                                                                                                                                                                                                                      'COACH-' || gen_random_uuid()::text,
                                                                                                                                                                                                                                                              clean_name,
                                                                                                                                                                                                                                                                      true,
                                                                                                                                                                                                                                                                              false,
                                                                                                                                                                                                                                                                                      now(),
                                                                                                                                                                                                                                                                                              now()
                                                                                                                                                                                                                                                                                                  );

                                                                                                                                                                                                                                                                                                      RETURN true;

                                                                                                                                                                                                                                                                                                      END;
                                                                                                                                                                                                                                                                                                      $function$
;

CREATE OR REPLACE FUNCTION public.add_manageable_user(current_senior_code text, requested_person_id text, requested_name text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
              DECLARE
                  stored_senior_hash text;
                  BEGIN

                      IF current_senior_code IS NULL
                             OR btrim(current_senior_code) = ''
                                    OR requested_person_id IS NULL
                                           OR btrim(requested_person_id) = ''
                                                  OR requested_name IS NULL
                                                         OR btrim(requested_name) = '' THEN
                                                                 RETURN false;
                                                                     END IF;

                                                                         SELECT cs.senior_access_code_hash
                                                                             INTO stored_senior_hash
                                                                                 FROM public.club_settings AS cs
                                                                                     WHERE cs.id = 1;

                                                                                         IF stored_senior_hash IS NULL THEN
                                                                                                 RETURN false;
                                                                                                     END IF;

                                                                                                         IF NOT public.verify_access_code(current_senior_code, 'senior') THEN
                                                                                                                                     RETURN false;
                                                                                                                                         END IF;

                                                                                                                                             IF EXISTS (
                                                                                                                                                     SELECT 1
                                                                                                                                                             FROM public.approved_users AS u
                                                                                                                                                                     WHERE lower(u.person_id) =
                                                                                                                                                                                   lower(btrim(requested_person_id))
                                                                                                                                                                                       ) THEN
                                                                                                                                                                                               RETURN false;
                                                                                                                                                                                                   END IF;

                                                                                                                                                                                                       INSERT INTO public.approved_users (
                                                                                                                                                                                                               person_id,
                                                                                                                                                                                                                       name,
                                                                                                                                                                                                                               active,
                                                                                                                                                                                                                                       protected_user
                                                                                                                                                                                                                                           )
                                                                                                                                                                                                                                               VALUES (
                                                                                                                                                                                                                                                       btrim(requested_person_id),
                                                                                                                                                                                                                                                               btrim(requested_name),
                                                                                                                                                                                                                                                                       true,
                                                                                                                                                                                                                                                                               false
                                                                                                                                                                                                                                                                                   );

                                                                                                                                                                                                                                                                                       RETURN true;

                                                                                                                                                                                                                                                                                       END;
                                                                                                                                                                                                                                                                                       $function$
;

CREATE OR REPLACE FUNCTION public.change_access_code(current_senior_code text, code_type text, new_code text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
              DECLARE
                  stored_senior_hash text;
                      new_hash text;
                      BEGIN

                          -- Only Coach or Senior PIN may be changed
                              IF code_type NOT IN ('coach', 'senior') THEN
                                      RETURN false;
                                          END IF;

                                              -- Validate new PIN
                                                  IF new_code IS NULL
                                                         OR new_code !~ '^[0-9]+$'
                                                                OR length(new_code) < 4
                                                                       OR length(new_code) > 8 THEN
                                                                               RETURN false;
                                                                                   END IF;

                                                                                       -- Get current Senior PIN hash
                                                                                           SELECT senior_access_code_hash
                                                                                               INTO stored_senior_hash
                                                                                                   FROM public.club_settings
                                                                                                       WHERE id = 1;

                                                                                                           IF stored_senior_hash IS NULL THEN
                                                                                                                   RETURN false;
                                                                                                                       END IF;

                                                                                                                           -- Verify the existing Senior PIN
                                                                                                                               IF NOT public.verify_access_code(current_senior_code, 'senior') THEN
                                                                                                                                                           RETURN false;
                                                                                                                                                               END IF;

                                                                                                                                                                   -- Hash the new PIN
                                                                                                                                                                       new_hash :=
                                                                                                                                                                               extensions.crypt(
                                                                                                                                                                                           new_code,
                                                                                                                                                                                                       extensions.gen_salt('bf')
                                                                                                                                                                                                               );

                                                                                                                                                                                                                   -- Change the requested PIN
                                                                                                                                                                                                                       IF code_type = 'coach' THEN

                                                                                                                                                                                                                               UPDATE public.club_settings
                                                                                                                                                                                                                                       SET
                                                                                                                                                                                                                                                   coach_access_code_hash = new_hash,
                                                                                                                                                                                                                                                               updated_at = now()
                                                                                                                                                                                                                                                                       WHERE id = 1;

                                                                                                                                                                                                                                                                           ELSE

                                                                                                                                                                                                                                                                                   UPDATE public.club_settings
                                                                                                                                                                                                                                                                                           SET
                                                                                                                                                                                                                                                                                                       senior_access_code_hash = new_hash,
                                                                                                                                                                                                                                                                                                                   updated_at = now()
                                                                                                                                                                                                                                                                                                                           WHERE id = 1;

                                                                                                                                                                                                                                                                                                                               END IF;

                                                                                                                                                                                                                                                                                                                                   RETURN true;

                                                                                                                                                                                                                                                                                                                                   END;
                                                                                                                                                                                                                                                                                                                                   $function$
;

CREATE OR REPLACE FUNCTION public.get_installation_status(current_senior_code text)
 RETURNS TABLE(person_id text, active_installations bigint, last_seen_at timestamp with time zone)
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
                                                                                                        i.person_id,
                                                                                                                COUNT(*) FILTER (WHERE i.active)::bigint,
                                                                                                                        MAX(i.last_seen_at)
                                                                                                                            FROM public.installations AS i
                                                                                                                                GROUP BY i.person_id;
                                                                                                                                END;
                                                                                                                                $function$
;

CREATE OR REPLACE FUNCTION public.get_manageable_users(current_senior_code text)
 RETURNS TABLE(id bigint, person_id text, name text, active boolean)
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

                                              IF stored_senior_hash IS NULL THEN
                                                      RETURN;
                                                          END IF;

                                                              IF NOT public.verify_access_code(current_senior_code, 'senior') THEN
                                                                                          RETURN;
                                                                                              END IF;

                                                                                                  RETURN QUERY
                                                                                                      SELECT
                                                                                                              u.id,
                                                                                                                      u.person_id,
                                                                                                                              u.name,
                                                                                                                                      u.active
                                                                                                                                          FROM public.approved_users AS u
                                                                                                                                              WHERE u.protected_user = false
                                                                                                                                                  ORDER BY u.name;

                                                                                                                                                  END;
                                                                                                                                                  $function$
;

CREATE OR REPLACE FUNCTION public.rename_manageable_user(current_senior_code text, requested_person_id text, requested_name text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
            DECLARE
                stored_senior_hash text;
                    clean_name text;
                    BEGIN

                        clean_name := btrim(requested_name);

                            IF current_senior_code IS NULL
                                   OR btrim(current_senior_code) = ''
                                          OR requested_person_id IS NULL
                                                 OR btrim(requested_person_id) = ''
                                                        OR clean_name IS NULL
                                                               OR clean_name = ''
                                                                      OR length(clean_name) > 100 THEN
                                                                              RETURN false;
                                                                                  END IF;

                                                                                      SELECT cs.senior_access_code_hash
                                                                                          INTO stored_senior_hash
                                                                                              FROM public.club_settings AS cs
                                                                                                  WHERE cs.id = 1;

                                                                                                      IF stored_senior_hash IS NULL
                                                                                                             OR NOT public.verify_access_code(current_senior_code, 'senior') THEN
                                                                                                                                                    RETURN false;
                                                                                                                                                        END IF;

                                                                                                                                                            IF EXISTS (
                                                                                                                                                                    SELECT 1
                                                                                                                                                                            FROM public.approved_users AS u
                                                                                                                                                                                    WHERE lower(btrim(u.name)) = lower(clean_name)
                                                                                                                                                                                              AND u.person_id <> btrim(requested_person_id)
                                                                                                                                                                                                  ) THEN
                                                                                                                                                                                                          RETURN false;
                                                                                                                                                                                                              END IF;

                                                                                                                                                                                                                  UPDATE public.approved_users AS u
                                                                                                                                                                                                                      SET
                                                                                                                                                                                                                              name = clean_name,
                                                                                                                                                                                                                                      updated_at = now()
                                                                                                                                                                                                                                          WHERE u.person_id = btrim(requested_person_id)
                                                                                                                                                                                                                                                AND u.protected_user = false;

                                                                                                                                                                                                                                                    RETURN FOUND;

                                                                                                                                                                                                                                                    END;
                                                                                                                                                                                                                                                    $function$
;

CREATE OR REPLACE FUNCTION public.reset_installation(current_senior_code text, requested_person_id text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  stored_senior_hash text;
begin
  if current_senior_code is null or btrim(current_senior_code) = ''
     or requested_person_id is null or btrim(requested_person_id) = '' then
    return false;
  end if;

  select senior_access_code_hash into stored_senior_hash
  from public.club_settings where id = 1;

  if stored_senior_hash is null
     or NOT public.verify_access_code(current_senior_code, 'senior') then
    return false;
  end if;

  if exists (
    select 1 from public.approved_users
    where person_id = requested_person_id and protected_user = true
  ) then
    return false;
  end if;

  update public.installations
  set active = false, last_seen_at = now()
  where person_id = requested_person_id and active = true;

  delete from public.installation_access_attempts
  where installation_id in (
    select installation_id from public.installations
    where person_id = requested_person_id
  );

  return true;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.set_manageable_user_active(current_senior_code text, requested_person_id text, requested_active boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
              DECLARE
                  stored_senior_hash text;
                  BEGIN

                      IF current_senior_code IS NULL
                             OR btrim(current_senior_code) = ''
                                    OR requested_person_id IS NULL
                                           OR btrim(requested_person_id) = ''
                                                  OR requested_active IS NULL THEN
                                                          RETURN false;
                                                              END IF;

                                                                  SELECT cs.senior_access_code_hash
                                                                      INTO stored_senior_hash
                                                                          FROM public.club_settings AS cs
                                                                              WHERE cs.id = 1;

                                                                                  IF stored_senior_hash IS NULL
                                                                                         OR NOT public.verify_access_code(current_senior_code, 'senior') THEN
                                                                                                                                RETURN false;
                                                                                                                                    END IF;

                                                                                                                                        UPDATE public.approved_users AS u
                                                                                                                                            SET
                                                                                                                                                    active = requested_active,
                                                                                                                                                            updated_at = now()
                                                                                                                                                                WHERE u.person_id = btrim(requested_person_id)
                                                                                                                                                                      AND u.protected_user = false;

                                                                                                                                                                          RETURN FOUND;

                                                                                                                                                                          END;
                                                                                                                                                                          $function$
;