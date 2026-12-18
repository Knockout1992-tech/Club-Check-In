# Database recovery and migration reconciliation

**Prepared:** 18 December 2026  
**Project:** RHRUFC Check In (`muxxlewtqhpckhoqeinn`)  
**Status:** Read-only investigation and recovery plan. No live schema, data, grants, or migration-history rows were changed during this review.

## Safety rules

- Do not reset, pause, restore, or recreate the production Supabase project as a migration-repair technique.
- Do not mark historical migrations as applied just to make the migration list appear complete.
- Do not execute reconstructed migrations until their original SQL has been recovered and reviewed against the live schema.
- Do not revoke SECURITY DEFINER RPC grants in bulk. The app uses a custom PIN/session authentication model; each RPC must be traced through its client and Edge Function call paths.
- Keep database dumps and Storage exports in a restricted, encrypted location. They contain personal information and authentication-related data.

## Confirmed production baseline

Read-only inspection on 18 December 2026 confirmed:

- Supabase organisation plan: Free.
- Project state: ACTIVE_HEALTHY.
- PostgreSQL: 17.11.
- Public schema: 53 tables; all 53 have RLS enabled.
- Public schema inventory: 129 functions, 29 non-internal triggers, 120 indexes and 203 constraints.
- Supabase migration history: 154 entries.
- Canonical `main` branch: 25 SQL files in `supabase/migrations` before the archive correction below.
- 24 local files matched a live migration by name; only 13 also matched the live version number.
- 130 live migration entries had no corresponding SQL file in canonical `main`.
- One local file was not present in the live migration history. It has been removed from the executable migration directory and preserved in `supabase/migration-archive/` as a clearly labelled, unapplied, superseded historical file.

The mismatch is not simply 130 missing recent features: several feature branches retain earlier SQL, but none of the checked branches supplies the full live migration history. Some repository migration filenames also use timestamps that differ from the version recorded by Supabase.

## Migration reconciliation strategy

1. Preserve the live database as the production source of truth while it remains healthy.
2. Obtain a complete logical backup before any schema repair:
   - roles;
   - schema (including functions, triggers, policies, indexes and constraints);
   - data.
3. Export Storage objects separately; a database dump contains Storage metadata, not the actual files.
4. Restore the dump into an isolated local PostgreSQL/Supabase environment matching PostgreSQL 17 and required extensions.
5. Validate row counts, constraints, indexes, RLS policies, function signatures/bodies, trigger definitions, grants, scheduled jobs and Edge Function dependencies.
6. Recover original migration SQL from Git history, pull requests, developer machines or deployment records. Compare each recovered file with the live schema at the point it was applied.
7. Build a clean baseline/reconciliation plan only after review. Never run old migrations against production simply to fill gaps in the history table.
8. Test a full restore and the app's Coach, Admin, Parent, First-Aider and PDM workflows against the isolated copy before considering any production change.

## Backup procedure for this Free-plan project

Supabase documentation states that automatic daily database backups are provided for Pro, Team and Enterprise projects; Free projects should make regular exports using the Supabase CLI and keep off-site backups. Do not assume the production project has daily downloadable backups.

Use the official Supabase CLI `db dump` workflow from a trusted machine with Docker and the CLI installed. Obtain the database connection string from the Supabase Dashboard's Connect panel and keep it in a local environment variable or secret store; never commit it to this repository or paste it into chat.

Example commands (run from a secure backup directory; do not commit resulting files):

```powershell
$env:SUPABASE_DB_URL = Read-Host "Paste the Supabase session-pooler connection string"
supabase db dump --db-url "$env:SUPABASE_DB_URL" -f roles.sql --role-only
supabase db dump --db-url "$env:SUPABASE_DB_URL" -f schema.sql
supabase db dump --db-url "$env:SUPABASE_DB_URL" -f data.sql --use-copy --data-only
Remove-Item Env:SUPABASE_DB_URL
```

Protect the output directory with device encryption and restricted access. Store a second encrypted copy outside the device. Keep a dated manifest with file hashes and export completion status, but do not place personal data in the manifest. Back up Storage objects separately using an authorised export process.

A backup is not considered proven until the files are present, hashes have been checked, and a restore has completed successfully in an isolated target. Do not test restoration on production.

Official guidance:
- https://supabase.com/docs/guides/platform/backups
- https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore

## Follow-up work

- [ ] Create the first complete encrypted roles/schema/data export.
- [ ] Export Storage objects separately.
- [ ] Perform and document an isolated restore drill.
- [ ] Recover missing historical SQL from original development/deployment sources.
- [ ] Reconcile the 11 name-matched/version-mismatched files.
- [ ] Reconcile the 130 missing live migration files.
- [ ] Review SECURITY DEFINER functions individually, including all client/Edge Function call paths and negative unauthorised-call tests.
- [ ] Add workflow tests for Coach attendance, player lifecycle, season planner/event routing, user roles and age-group scoping, First-Aider Management and equipment checks.
- [ ] Review unindexed foreign keys and duplicate/unused indexes against actual query workloads before changing indexes.

## Changes made during this recovery review

- Preserved the unapplied, superseded PDM response-clock SQL in `supabase/migration-archive/202611160001_pdm_response_clock_UNAPPLIED_SUPERSEDED.sql.txt`.
- Removed that file from `supabase/migrations` so it cannot be accidentally applied by a future migration run.
- No production SQL, user records, RLS policies, grants, functions or migration-history entries were modified by the migration-history investigation.
