CREATE OR REPLACE FUNCTION public.auto_close_previous_attendance_registers(
    supplied_code text,
    supplied_role text,
    supplied_installation_id text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_register_id bigint;
    v_closed_count integer := 0;
BEGIN
    -- Only an approved Coach or Administrator installation may run this.
    IF supplied_role IS NULL
       OR supplied_role NOT IN ('coach', 'senior')
       OR supplied_installation_id IS NULL
       OR btrim(supplied_installation_id) = ''
       OR public.verify_installation_access(supplied_installation_id) IS NULL
       OR public.verify_access_code_for_installation(
            supplied_code,
            supplied_role,
            supplied_installation_id
       ) IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Not authorised to close attendance registers';
    END IF;

    -- Close every outstanding register dated before today.
    -- The history snapshot function is idempotent and will not overwrite history.
    FOR v_register_id IN
        SELECT id
        FROM public.attendance_registers
        WHERE register_date < CURRENT_DATE
          AND submitted = false
          AND closed_automatically = false
        FOR UPDATE
    LOOP
        IF NOT public.create_attendance_history_snapshot(v_register_id) THEN
            RAISE EXCEPTION
                'Unable to create history for register %',
                v_register_id;
        END IF;

        UPDATE public.attendance_registers
        SET
            closed_automatically = true,
            updated_at = now()
        WHERE id = v_register_id
          AND submitted = false
          AND closed_automatically = false;

        IF FOUND THEN
            v_closed_count := v_closed_count + 1;
        END IF;
    END LOOP;

    RETURN v_closed_count;
END;
$function$;

-- Remove the old unauthenticated RPC entry point.
REVOKE ALL ON FUNCTION public.auto_close_previous_attendance_registers()
    FROM PUBLIC, anon, authenticated;

-- The replacement RPC is callable through the public API, but validates
-- the supplied PIN and approved installation before doing any work.
REVOKE ALL ON FUNCTION public.auto_close_previous_attendance_registers(text, text, text)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auto_close_previous_attendance_registers(text, text, text)
    TO anon, authenticated;

-- This helper is only intended to be called by trusted SECURITY DEFINER functions.
REVOKE ALL ON FUNCTION public.create_attendance_history_snapshot(bigint)
    FROM PUBLIC, anon, authenticated;