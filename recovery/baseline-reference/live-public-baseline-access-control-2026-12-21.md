# Live baseline access-control reference audit

**Captured:** 2026-12-21 UTC  
**Project:** Club Check-In Supabase project `muxxlewtqhpckhoqeinn`  
**Scope:** The 26 tables listed in `live-public-baseline-catalog-2026-12-21.json`, their current RLS/table grants/policies, and public functions whose definitions textually reference those table names.

This is a **current-state reference**, not a reconstruction of the original pre-migration security configuration. It is not a security certification and does not modify the database.

## Table access and RLS

All 26 tables currently have RLS enabled. None has FORCE ROW LEVEL SECURITY enabled.

Only three tables have explicit policies:

| Table | Current policy | Effective direct-table implication |
|---|---|---|
| `age_groups` | `Allow public read age groups` — SELECT | Public read is policy-authorised. Although authenticated has table grants for all four DML operations, no write policies were found. |
| `season_planner_periods` | `Public season planner periods are readable` — SELECT | Public read is policy-authorised. No direct write grants were found for authenticated. |
| `seasons` | `Allow public read seasons` — SELECT | Public read is policy-authorised. No direct write grants were found for authenticated. |

The remaining **23 tables have RLS enabled but no explicit policies** in the current catalog snapshot. Several have table-level grants for authenticated (for example attendance tables and players), but grants alone do not bypass RLS. With no applicable policy, ordinary direct PostgREST table access remains denied by RLS. This does not imply the tables are unusable: the application may use controlled SECURITY DEFINER RPCs.

Selected current table grants observed:

- `attendance_records`, `attendance_registers`: authenticated has SELECT/INSERT/UPDATE/DELETE grants; no policies.
- `players`: authenticated has SELECT/UPDATE/DELETE grants; no policies.
- `age_groups`: anon and authenticated have SELECT grants; authenticated also has INSERT/UPDATE/DELETE grants; SELECT-only policy.
- `season_planner_periods`: anon and authenticated have SELECT grants; SELECT-only policy.
- `seasons`: anon has SELECT grant; SELECT-only policy.
- The other 21 tables have no anon/authenticated SELECT/INSERT/UPDATE/DELETE grants in the queried roles.

## Function dependency surface

A catalog scan found **132 public functions** whose stored definitions textually reference at least one of the 26 table names:

- 131 are SECURITY DEFINER.
- 1 is SECURITY INVOKER.
- 99 SECURITY DEFINER functions are executable by `anon`.
- 76 SECURITY DEFINER functions are executable by `authenticated`.
- All 131 SECURITY DEFINER functions have an explicit `search_path` setting.
- 1 uses `search_path=public`; the other 130 use an empty search path.

The 99 anon-executable functions are not automatically a vulnerability. Many accept an application access-code/PIN parameter and perform their own checks. They require function-by-function review of:
1. credential verification and role/installation binding;
2. whether every read and write is scoped to the verified caller;
3. input validation and object/row ownership checks;
4. whether errors or return values leak sensitive records;
5. EXECUTE grants versus intended client use.

The textual dependency scan is a review aid, not a complete dependency parser: dynamic SQL and indirect calls may be missed, and simple table-name text matches may include false positives.

## Recovery implications

1. Preserve these observations as a timestamped live reference only. Do not use them as the original baseline security state.
2. During historical baseline reconstruction, establish which of the 26 tables and which policies/grants/functions existed before the first tracked migration.
3. During isolated current-state restore testing, verify RLS flags, policies, grants, function owners, SECURITY DEFINER flags, function configuration and EXECUTE ACLs against a fresh live reference.
4. Do not add blanket RLS policies or change grants to make a historical replay pass. That would change security semantics and could expose data.
5. Do not replay the 185 migration archive against production or promote it into the executable migration directory.

## Evidence limits

The catalog queries were read-only. This audit did not execute application RPCs, attempt unauthorised access, inspect secrets, or alter database objects. A successful direct-table denial was inferred from RLS being enabled with no applicable policy; it was not tested by making client requests.
