# Database recovery and migration reconciliation

**Prepared:** 18 December 2026  
**Project:** RHRUFC Check In (`muxxlewtqhpckhoqeinn`)  
**Status:** Read-only production assessment and recovery plan. No production data, schema or migration-history rows were changed during this assessment.

## Safety rules

- Production remains the source of truth while it is healthy. Do not reset, pause, restore or recreate it as a migration-repair technique.
- Never mark historical migrations as applied merely to make the history list look complete.
- Do not execute reconstructed migrations until original SQL is recovered and reviewed against the live schema.
- Do not revoke SECURITY DEFINER RPC grants in bulk. The app uses custom PIN/session authentication; every endpoint must be traced and negatively tested before changing its grants.
- Database dumps and Storage exports contain children's personal information and authentication-related data. Keep them encrypted, access-restricted and outside this public source repository.
- Do not run a restore drill against production or use real children's data in browser test fixtures.

## Confirmed production baseline (18 December 2026)

- Supabase project state: `ACTIVE_HEALTHY`; PostgreSQL 17.11.
- The project is on the Free plan. Do not assume managed daily downloadable database backups are available.
- Earlier read-only inventory recorded 53 public tables, all with RLS enabled, 129 public functions, 29 non-internal triggers, 120 indexes and 203 constraints. Re-run the inventory before any future schema changes.
- Current live migration history: **155 entries**.
- Canonical `main`: **25 executable SQL files** in `supabase/migrations`.
- All 25 local files match a live migration by migration name; only 13 match the exact live version/timestamp.
- **130 live migration entries have no corresponding SQL file in canonical `main`.**
- One unapplied/superseded PDM response-clock file is preserved as a non-executable `.sql.txt` file under `supabase/migration-archive/`.

This is a migration-source-of-truth gap, not proof that the live database is missing application features. Do not infer that a missing SQL file means the associated change is absent from production. Some repository filenames use timestamps different from the version recorded by Supabase.

## Recovery plan

1. Create a complete logical database export: roles, schema and data.
2. Export Storage objects separately. A database dump includes Storage metadata, not the actual object bytes.
3. Verify the export files and SHA-256 hashes, then place a second encrypted copy in a separate location.
4. Restore into an isolated PostgreSQL 17/Supabase target. Do not use production for this test.
5. Validate schema objects, data counts, constraints, indexes, RLS policies, function definitions, grants, triggers, scheduled jobs and Edge Function dependencies.
6. Exercise Parent, Coach, Admin, First-Aider, equipment-inspection and Personal Data Management workflows against the isolated copy using synthetic test records.
7. Recover original migration SQL from Git history, PRs, developer machines and deployment records. Compare each recovered file with the live schema and recorded version.
8. Produce a reviewed baseline/reconciliation approach. Do not run old migrations on production just to fill the history table.

## First backup — controlled manual procedure

Supabase's current CLI backup guide uses `supabase db dump` for roles, schema and data. On this Free-plan project, a scheduled local export is the immediate practical route; GitHub source/mirror commits are not database backups.

### Requirements

- A trusted Windows machine with current Supabase CLI, Docker Desktop and PostgreSQL client tools installed.
- A BitLocker-encrypted local backup destination (or an equivalent encrypted volume).
- A second encrypted off-device destination.
- The database connection string from the Supabase Dashboard **Connect** panel. Use the Session pooler connection string by default.
- Never paste the connection string or database password into ChatGPT, a Git commit, an issue, or a workflow log.

### Run

From a local clone of the canonical repository, open PowerShell and run:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\backup-supabase.ps1
```

The script prompts for the connection string as a secure input, exports roles/schema/data to a new timestamped folder, checks that each file exists and is non-empty, and writes a manifest containing hashes but no connection details. The script does not upload or commit the dump.

The CLI dump excludes Supabase-managed schemas such as `auth` and `storage` (and extension-managed schemas) by default; the data export also excludes the Supabase vector storage tables as recommended by the CLI guide. Therefore this script is a logical dump of the app-managed database objects, not a complete project backup. Before calling recovery complete, separately inventory and preserve any custom changes in managed schemas (policies, triggers, hooks, configuration), Supabase Auth settings if used, extensions, Realtime publications, Edge Function configuration/secrets and Storage object bytes. Review the CLI output and manifest; a successful command alone is not sufficient.

### Storage objects

Export the actual Storage objects separately using an authorised method. Confirm bucket names, object counts and file sizes against the Storage dashboard. Keep the export encrypted and verify hashes. Do not assume the SQL data dump contains object bytes.

### Acceptance criteria

A backup is **not proven** until all of the following are evidenced:

- [ ] Roles, schema and data exports completed successfully.
- [ ] All files are non-empty and SHA-256 hashes are recorded.
- [ ] A second encrypted copy exists outside the source machine.
- [ ] Storage objects are exported and reconciled separately.
- [ ] An isolated restore completes without unresolved errors.
- [ ] Restored schema, data counts, policies, functions, triggers and grants are checked.
- [ ] Synthetic Parent, Coach, Admin, First-Aider, equipment and PDM workflows pass on the isolated copy.
- [ ] Restore date, duration, exceptions and evidence location are recorded.

## Migration reconciliation acceptance

- [ ] Reconcile all 155 live migration records to recovered original SQL or a documented, reviewed baseline decision.
- [ ] Resolve the 12 remaining exact-version mismatches among the 25 name-matched local files.
- [ ] Recover the 130 migration files absent from canonical `main`, or document why each cannot be recovered and how its effect is represented in the baseline.
- [ ] Keep the superseded PDM response-clock file outside the executable migration folder.
- [ ] Prove a fresh isolated rebuild/restore; do not attempt a clean production reset.

## Security review acceptance

The current Supabase security checks report **88 SECURITY DEFINER functions callable by anon/authenticated roles**. This is a warning inventory, not by itself proof of an exploitable bypass: the application intentionally uses custom PIN/session checks rather than Supabase Auth JWTs.

For each exposed RPC:

- identify every browser and Edge Function caller;
- inspect the complete function body, execution role, fixed `search_path`, grants and any nested helper calls;
- establish whether it is intentionally public and what credential/session checks it performs;
- test missing, invalid, expired, revoked and wrong-installation credentials without guessing real PINs;
- test role and age-group boundaries using synthetic accounts;
- only then make a narrowly scoped grant or function change, with a regression test.

Do not blanket-revoke EXECUTE from `anon` or `authenticated`: doing so could break legitimate app operations.

## Functional assurance

Existing browser automation is concentrated on Personal Data Management. Extend safe synthetic-data end-to-end coverage to:

- Parent family access, availability submit/edit and fixture/event routing;
- Coach attendance, register lifecycle and age-group boundaries;
- player creation, editing, archiving and lifecycle controls;
- Admin and Coach season planner navigation and event deep links;
- user activation/deactivation, roles, age-group assignments and device/session handling;
- First-Aider Management, cover assignments, bag allocation and equipment inspection batches;
- PDM request lifecycle, export/erasure safeguards and retention holds.

Tests must not use live child records, real PINs, destructive DUMMY cleanup, real erasure actions or production season rollover.

## Outstanding external decision

The Committee must review and approve the club's privacy notice, lawful purpose, data scope, access responsibilities, contact details and retention periods. This is a club governance decision and is deliberately not represented as technically completed here.

## Official Supabase guidance

- [Backup and restore using the CLI](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)
- [Supabase backups](https://supabase.com/docs/guides/platform/backups)

## Change log

- 18 Dec 2026: refreshed live migration count (155), canonical SQL count (25), name matches (25), exact-version matches (13), and missing SQL count (130).
- 18 Dec 2026: added the controlled backup/restore acceptance criteria and endpoint-by-endpoint SECURITY DEFINER review requirements.
- No production data, schema, RLS policies, grants, functions or migration-history rows were changed by this assessment.
