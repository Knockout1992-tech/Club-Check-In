DO $migration$
DECLARE
    v_preview text;
    v_rollover text;
BEGIN
    SELECT pg_get_functiondef('public.get_season_rollover_preview_secure(text,text)'::regprocedure)
      INTO v_preview;

    IF position('and u.person_id <> ''MAIN-001''' in v_preview) = 0 THEN
        v_preview := replace(
            v_preview,
            'where u.active = true' || E'\n        ), ''[]''::jsonb)',
            'where u.active = true' || E'\n              and u.person_id <> ''MAIN-001''' || E'\n        ), ''[]''::jsonb)'
        );
    END IF;

    IF position('and u.person_id <> ''MAIN-001''' in v_preview) = 0 THEN
        RAISE EXCEPTION 'Could not safely locate the coach filter in preview function';
    END IF;

    EXECUTE v_preview;

    SELECT pg_get_functiondef('public.rollover_season_with_coaches_secure(text,text,text,text,date,jsonb)'::regprocedure)
      INTO v_rollover;

    v_rollover := replace(
        v_rollover,
        'where u.active = true' || E'\n     for update of u;',
        'where u.active = true' || E'\n       and u.person_id <> ''MAIN-001''' || E'\n     for update of u;'
    );

    v_rollover := replace(
        v_rollover,
        'where u.active = true;',
        'where u.active = true' || E'\n       and u.person_id <> ''MAIN-001'';'
    );

    IF (length(v_rollover) - length(replace(v_rollover, 'and u.person_id <> ''MAIN-001''', ''))) / length('and u.person_id <> ''MAIN-001''') < 2 THEN
        RAISE EXCEPTION 'Could not safely update both active-coach filters in rollover function';
    END IF;

    EXECUTE v_rollover;
END
$migration$;