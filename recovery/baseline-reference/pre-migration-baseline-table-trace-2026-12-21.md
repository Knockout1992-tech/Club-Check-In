# Pre-migration baseline table trace — 2026-12-21

## Scope and method

Read-only query against the live `supabase_migrations.schema_migrations` ledger, covering all 185 applied records. For each of the 26 public tables previously identified as having no recovered `CREATE TABLE` statement, the query records the earliest migration whose stored SQL text mentions the table and checks for a direct `CREATE TABLE [IF NOT EXISTS] public.<table>` statement.

This is a **first textual mention**, not necessarily the first schema-changing operation. A mention can occur in a function body, privilege statement, or later DDL. The result must not be misrepresented as proof of the table's original creation date or schema.

## Results

| Table | Earliest mention version | Migration |
|---|---:|---|
| age_groups | 20261112171656 | season_planner_group_schedules |
| approved_users | 20261113190324 | installation_access_lockout_optional_school_year |
| attendance_history | 20261113123800 | restrict_unused_attendance_rpcs |
| attendance_records | 20261114152919 | retention_automation_framework |
| attendance_registers | 20261113123800 | restrict_unused_attendance_rpcs |
| club_settings | 20261113190324 | installation_access_lockout_optional_school_year |
| installations | 20261113190324 | installation_access_lockout_optional_school_year |
| match_availability | 20261113104945 | parent_availability_edit_lock |
| match_fixture_age_groups | 20261113161450 | allow_parent_to_add_children_to_submission |
| match_fixtures | 20261112200858 | link_season_events_to_availability |
| match_parent_families | 20261114175711 | automated_parent_and_archive_retention |
| match_parent_family_invitations | 20261114152919 | retention_automation_framework |
| match_parent_family_invites | 20261114152919 | retention_automation_framework |
| match_parent_family_members | 20261114175711 | automated_parent_and_archive_retention |
| match_submissions | 20261113104945 | parent_availability_edit_lock |
| players | 20261113161450 | allow_parent_to_add_children_to_submission |
| retention_audit_log | 20261114152919 | retention_automation_framework |
| retention_policies | 20261114152919 | retention_automation_framework |
| retention_runs | 20261114152919 | retention_automation_framework |
| season_planner_breaks | 20261112171656 | season_planner_group_schedules |
| season_planner_events | 20261112171656 | season_planner_group_schedules |
| season_planner_periods | 20261112171656 | season_planner_group_schedules |
| season_planner_schedules | 20261112171656 | season_planner_group_schedules |
| seasons | 20261112171656 | season_planner_group_schedules |
| system_admin_audit_log | 20261114161019 | system_admin_four_digit_pin |
| system_admin_credentials | 20261114161019 | system_admin_four_digit_pin |

The direct-create check returned **no matching CREATE TABLE statement for any of the 26 tables** in the 185 stored migration records.

## Strong evidence from the first recovered migration

The earliest recovered migration is `20261112171656_season_planner_group_schedules`. Its opening operation is:

```sql
alter table public.season_planner_schedules
  add column if not exists applies_to_all boolean not null default false;
```

It then creates a *different* table, `season_planner_schedule_age_groups`, with a foreign key to the already-existing `season_planner_schedules` and `age_groups` tables. It also alters `season_planner_events`. This is direct evidence that at least these referenced relations had to exist before the first recovered migration could run.

Other early examples show the same dependency pattern:
- `20261112200858_link_season_events_to_availability` alters `season_planner_events` and `match_fixtures`.
- `20261113104945_parent_availability_edit_lock` alters `match_submissions` and defines a function using `match_submissions` and `match_fixtures`.
- `20261114152919_retention_automation_framework` alters `match_fixtures` and `players`, creates a trigger on `match_fixtures`, and references the retention tables.
- `20261114161019_system_admin_four_digit_pin` defines functions that read/update `system_admin_credentials` and write `system_admin_audit_log`.

## Recovery conclusion

The 185-record archive is complete as a record of the live migration ledger, but it is not a self-contained bootstrap sequence. The missing baseline is not one isolated table: the earliest recovered migrations depend on a group of pre-existing application tables.

The current live catalog snapshot remains useful as a **reference for comparison**, but it is not the historical baseline. Reconstructing a bootstrap requires either:
1. locating the genuine pre-tracking schema artifact; or
2. reconstructing the pre-first-migration definitions from reliable historical sources and proving each definition against the earliest migration assumptions and subsequent changes.

Do not use the current live schema as a drop-in baseline and then replay the 185 migrations. That risks duplicate columns, constraints, indexes, triggers, policies, and function definitions. Do not invent missing DDL or alter production migration history to make a clean rebuild appear successful.

## Next evidence to pursue

1. Trace the earliest DDL and function dependencies for each table, not just textual mentions.
2. Search repository history, backup artifacts, deployment bundles, and Supabase project history for a pre-2026-11-12 schema export or initialisation script.
3. Compare current table definitions with the earliest recovered ALTER statements to identify the minimum required pre-migration shape, labelling every inferred field as inferred until independently corroborated.
4. Keep current-state restore rehearsal and empty-database historical rebuild as separate acceptance tests.
