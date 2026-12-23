# Database access hardening candidate — 23 December 2026

**Status:** Review branch only. Not applied to Supabase production. No PR opened, so this work does not request a deployment or preview.

## Finding and proposed change

The live database review found:

- RLS enabled on all three tables: `attendance_records`, `attendance_registers`, and `players`.
- No RLS policies on any of those three tables.
- The `authenticated` role nevertheless has direct table grants:
  - `attendance_records`: SELECT, INSERT, UPDATE, DELETE.
  - `attendance_registers`: SELECT, INSERT, UPDATE, DELETE.
  - `players`: SELECT, UPDATE, DELETE.
- The application source review found no direct PostgREST `.from()` access to these three tables; attendance and player operations use guarded RPCs.
- The app's existing reference-data reads are separate and are not changed by this candidate: `age_groups`, `seasons`, and `season_planner_periods` retain their current grants and public-read policies.

With RLS enabled and no policies, the current grants do not provide authenticated row access. They are unnecessary direct privileges, not evidence of a confirmed data exposure.

## Proposed migration

`supabase/migrations/20261223125959_revoke_unused_authenticated_table_grants.sql`

The migration:
- checks all three expected tables exist;
- aborts unless RLS is enabled on each;
- aborts if any RLS policy exists on any of the three;
- revokes only direct privileges from `authenticated` on those three tables;
- leaves `anon`, `service_role`, table ownership, RLS, policies, functions, function grants and all data untouched;
- verifies that authenticated no longer has direct SELECT/INSERT/UPDATE/DELETE privileges.

The migration is deliberately narrow and idempotent. It does not revoke or change any SECURITY DEFINER function EXECUTE grant.

## Required checks before any production application

1. Run the migration against an isolated PostgreSQL 17 restore, not production.
2. Confirm the migration succeeds and its postconditions pass.
3. Confirm the three tables remain RLS-enabled with zero policies.
4. Confirm reference-data SELECT still works for the existing anonymous and authenticated app flows.
5. Run the existing synthetic Coach attendance, register lifecycle, player create/update/archive, and role-boundary tests through their RPCs.
6. Run the synthetic Parent access suite to confirm unrelated parent access remains unchanged.
7. Re-query effective table privileges and confirm only the intended authenticated grants were removed.
8. Review the resulting migration and test evidence before deciding whether to apply it to production.

## Rollback

If the migration is applied and a verified app dependency is discovered, restore only the exact pre-change authenticated grants:

```sql
GRANT SELECT, INSERT, UPDATE, DELETE
  ON TABLE public.attendance_records, public.attendance_registers
  TO authenticated;

GRANT SELECT, UPDATE, DELETE
  ON TABLE public.players
  TO authenticated;
```

This restores the prior direct grants; it does not change RLS or create policies. Do not use rollback as a substitute for diagnosing the dependency.

## Separate function-grant finding

The live review also identified 22 SECURITY DEFINER functions currently executable through PUBLIC. Their function bodies and credential/session gates have been reviewed, but no grant change is included here. Removing PUBLIC EXECUTE requires an explicit per-signature grant matrix and regression tests preserving the app's custom anon-key/PIN-session architecture. No bulk function-grant change is proposed in this branch.

## Production safety

No live grants, policies, schema, data, users, sessions, Edge Functions or application deployments were changed during this work.
