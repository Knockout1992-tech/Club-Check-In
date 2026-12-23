# SECURITY DEFINER EXECUTE grant hardening candidate — 23 December 2026

**Status:** Review branch only. Not applied to Supabase production. No PR opened and no workflow or preview triggered.

## Live finding

A live read-only catalogue check identified 22 SECURITY DEFINER function signatures executable by the PostgreSQL PUBLIC pseudo-role. The current effective execution paths include `anon`, `authenticated`, and `service_role`.

The function bodies and their internal credential/session checks were reviewed in the database access assessment. This finding is about the breadth of the SQL EXECUTE ACL, not a confirmed credential bypass.

## Proposed migration

`supabase/migrations/20261223130500_replace_public_execute_with_explicit_api_role_grants.sql`

For each of the 22 exact function signatures, the migration:

1. Verifies that the exact overload exists.
2. Verifies that it remains SECURITY DEFINER.
3. Verifies that PUBLIC currently has EXECUTE before making any changes.
4. Revokes EXECUTE from PUBLIC only.
5. Explicitly grants EXECUTE to `anon`, `authenticated`, and `service_role`.
6. Verifies PUBLIC no longer has EXECUTE and all three Supabase API roles retain EXECUTE.

No function body, owner, search path, RLS policy, table grant, data, or application source is changed. Explicitly granting the same three roles preserves their current effective EXECUTE capability; the purpose is to stop unrelated database roles inheriting the permission through PUBLIC.

The migration is guarded: if any function is missing, no longer SECURITY DEFINER, or no longer has the expected PUBLIC grant at preflight, it aborts before applying any revocations.

## Exact scope

- `public.add_manageable_user(text,text)`
- `public.add_manageable_user(text,text,text)`
- `public.add_player_to_attendance_register(bigint,text,text,text)`
- `public.change_access_code(text,text,text)`
- `public.create_player(text,text,text,boolean,text,text)`
- `public.get_attendance_register(bigint,text,text)`
- `public.get_manageable_users(text)`
- `public.get_session_history(text[],text,text)`
- `public.get_today_attendance_dashboard(date,text[],text,text)`
- `public.get_today_register_status(date,text,text,text)`
- `public.initialise_installation(text,text,text)`
- `public.open_attendance_register(date,text,text)`
- `public.rename_manageable_user(text,text,text)`
- `public.set_first_aid_bag_next_check_date(text,bigint,date)`
- `public.update_attendance(bigint,text,boolean,text)`
- `public.update_club_policy_content(text,jsonb)`
- `public.update_first_aid_bag_content(text,bigint,date,text,boolean,uuid)`
- `public.update_parent_retention_review_period(text,integer)`
- `public.update_season_planner_event_group_shared_v2(text,bigint[],bigint[],date,text,text,time without time zone,time without time zone,text,text,text,text)`
- `public.update_season_planner_event_group_shared_v3(text,bigint,bigint[],bigint[],date,text,text,time without time zone,time without time zone,text,text,text,text,boolean)`
- `public.verify_access_code_for_installation(text,text,text)`
- `public.verify_installation_access(text)`

## Required verification before production

- Apply both candidate migrations to the disposable PostgreSQL 17 restore in a transactionally isolated rehearsal.
- Confirm the table-grant migration removes only the intended authenticated DML grants and leaves RLS/policies unchanged.
- Confirm this function-grant migration removes PUBLIC EXECUTE from exactly these 22 overloads.
- Confirm anon, authenticated and service_role retain EXECUTE on all 22.
- Confirm unrelated SECURITY DEFINER function grants are unchanged.
- Run the existing synthetic Parent, Coach attendance/register, player lifecycle, First-Aider, Admin, notification and role-boundary regression suites.
- Re-query the live database after the rehearsal only to compare metadata; do not apply either migration to production as part of this review.

## Rollback

If an isolated regression identifies a genuine dependency on PUBLIC-wide execution, restore PUBLIC EXECUTE only for the affected exact signature(s), not by blanket-granting every function. The three explicit API-role grants may remain in place.

## Production safety

Both migrations are candidates on `security/revoke-unused-attendance-table-grants`. Neither has been applied to the live Supabase project. No production data, grants, schema, users, sessions, Edge Functions, app deployments, or migration ledger entries were changed.
