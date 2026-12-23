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


## Refreshed live preflight — 23 December 2026, 12:32 UTC

A second read-only production query was run after the candidate SQL checks were corrected. It confirmed:

- All three target tables still exist, have RLS enabled, and have zero policies.
- The exact authenticated ACL entries are:
  - `attendance_records`: SELECT, INSERT, UPDATE, DELETE.
  - `attendance_registers`: SELECT, INSERT, UPDATE, DELETE.
  - `players`: SELECT, UPDATE, DELETE.
- `service_role` retains SELECT, INSERT, UPDATE, DELETE on all three.
- The reference-data SELECT grants remain present for anon on `age_groups`, `seasons`, and `season_planner_periods`, and for authenticated on `season_planner_periods`.
- The separate 22-function candidate's exact preconditions still match: all 22 overloads exist, are SECURITY DEFINER, have PUBLIC EXECUTE, retain effective EXECUTE for anon/authenticated/service_role, and have the empty search_path setting.

This confirms the candidate preconditions against the live database at that time. It does **not** test either migration's execution or application regression behaviour.

## Separate function-grant candidate

The companion candidate is documented in [security-definer-execute-hardening-candidate-2026-12-23.md](security-definer-execute-hardening-candidate-2026-12-23.md) and implemented in `supabase/migrations/20261223130500_replace_public_execute_with_explicit_api_role_grants.sql`. Both candidates must be rehearsed together on the isolated restore before either is considered for production.

## Production safety

No live grants, policies, schema, data, users, sessions, Edge Functions or application deployments were changed during this work.
