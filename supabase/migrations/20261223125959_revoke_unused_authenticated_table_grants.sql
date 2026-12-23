-- Least-privilege cleanup for three RPC-only application tables.
-- Prepared from a read-only production review on 2026-12-23.
-- This migration is intentionally limited to the authenticated role.
-- It does not change RLS, policies, table ownership, service_role, anon,
-- function EXECUTE grants, data, or application behaviour.

DO $$
DECLARE
  v_table text;
  v_oid oid;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'attendance_records',
    'attendance_registers',
    'players'
  ]
  LOOP
    SELECT c.oid
      INTO v_oid
    FROM pg_class AS c
    JOIN pg_namespace AS n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = v_table
      AND c.relkind IN ('r', 'p');

    IF v_oid IS NULL THEN
      RAISE EXCEPTION 'Expected public table %.% is missing; aborting grant cleanup',
        'public', v_table;
    END IF;

    IF NOT (
      SELECT c.relrowsecurity
      FROM pg_class AS c
      WHERE c.oid = v_oid
    ) THEN
      RAISE EXCEPTION 'RLS is not enabled on public.%; aborting grant cleanup', v_table;
    END IF;

    IF EXISTS (
      SELECT 1
      FROM pg_policy AS p
      WHERE p.polrelid = v_oid
    ) THEN
      RAISE EXCEPTION 'Unexpected RLS policy exists on public.%; review before grant cleanup',
        v_table;
    END IF;
  END LOOP;
END
$$;

REVOKE SELECT, INSERT, UPDATE, DELETE
  ON TABLE
    public.attendance_records,
    public.attendance_registers,
    public.players
  FROM authenticated;

DO $$
BEGIN
  IF has_table_privilege('authenticated', 'public.attendance_records', 'SELECT')
     OR has_table_privilege('authenticated', 'public.attendance_records', 'INSERT')
     OR has_table_privilege('authenticated', 'public.attendance_records', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.attendance_records', 'DELETE')
  THEN
    RAISE EXCEPTION 'Authenticated retains direct privileges on public.attendance_records';
  END IF;

  IF has_table_privilege('authenticated', 'public.attendance_registers', 'SELECT')
     OR has_table_privilege('authenticated', 'public.attendance_registers', 'INSERT')
     OR has_table_privilege('authenticated', 'public.attendance_registers', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.attendance_registers', 'DELETE')
  THEN
    RAISE EXCEPTION 'Authenticated retains direct privileges on public.attendance_registers';
  END IF;

  IF has_table_privilege('authenticated', 'public.players', 'SELECT')
     OR has_table_privilege('authenticated', 'public.players', 'INSERT')
     OR has_table_privilege('authenticated', 'public.players', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.players', 'DELETE')
  THEN
    RAISE EXCEPTION 'Authenticated retains direct privileges on public.players';
  END IF;
END
$$;
