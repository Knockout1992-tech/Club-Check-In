# Recovered live Supabase migration source set

**Recovery candidate only — not approved for deployment.**

- Project: `muxxlewtqhpckhoqeinn`
- Source: read-only SELECT from `supabase_migrations.schema_migrations`
- Retrieved: 20 December 2026
- Records: 184; each contains one SQL statement; all version identifiers are unique.
- Files are version-prefixed because migration names are not all unique.
- This directory is outside `supabase/migrations` and is not deployable by Supabase CLI.

## Validation required before promotion

1. Compare recovered SQL against every existing repository migration, including content differences.
2. Replay in version order in a disposable Supabase-compatible PostgreSQL environment.
3. Compare schema, functions, policies, grants, extensions, cron jobs and seed data with the isolated backup restore.
4. Apply the Smart Notification migration only in that disposable environment and run its integration tests.
5. Verify CLI local/remote history using a local or disposable project only.
6. Review a separate promotion plan. Do not rewrite production migration history or apply anything to production during recovery.

Live migration records evidence what Supabase recorded as applied; it does not by itself prove that all historical scripts are suitable for clean replay.