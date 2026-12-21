# Recovered live Supabase migration source set

**Recovery candidate only — not approved for deployment.**

- Project: `muxxlewtqhpckhoqeinn`
- Source: read-only SELECT from `supabase_migrations.schema_migrations`
- Retrieved: 21 December 2026
- Records: 185; each contains one SQL statement; all version identifiers are unique.
- Files are version-prefixed because migration names are not all unique.
- This directory is outside `supabase/migrations` and is not deployable by Supabase CLI.

## What the archive represents

These are the 185 migration records held in the live Supabase migration-history table, including the latest Smart Notification Management foundation migration (`20261221004657`). They are **not a complete bootstrap history for an empty database**. The first clean-room replay attempt stopped because the earliest recovered migration alters `public.season_planner_schedules`, a core table that already exists in the live application baseline but is not created by these 184 recorded migrations.

That failure demonstrates a missing pre-migration baseline, not a reason to skip or rewrite the SQL. The archive remains unchanged and must not be treated as a standalone database installer.

## Validation and safe use

1. Compare recovered SQL against every existing repository migration, including content differences.
2. Preserve the encrypted database backup and its successful isolated restore rehearsal as the known-good schema/data baseline.
3. For feature validation, restore that backup into a disposable PostgreSQL environment, then apply the exact reviewed feature migration and run its integration/security checks. The separate backup repository contains the full-schema Smart Notification rehearsal workflow for this purpose.
4. Compare schema, functions, policies, grants, extensions, cron jobs and restored data after feature testing.
5. Review a separate migration-history promotion plan before any future repository reorganisation.

Do not replay this archive against production, rewrite production migration history, or promote these files into `supabase/migrations` without a separately reviewed baseline and reconciliation plan. No recovery test in this PR should connect to or mutate the live project.

The workflow in this PR validates archive completeness, non-empty SQL files and unique version identifiers only. It deliberately does not claim a clean empty-database replay.


## Pre-migration baseline investigation

A separate reference snapshot is stored at `recovery/baseline-reference/live-public-baseline-catalog-2026-12-21.json`. It records the **current** live definitions for the 26 public tables that have no `CREATE TABLE` statement in the recovered migration sequence: columns and defaults, constraints, indexes, triggers, RLS state and policies.

This is evidence for comparison only. It is **not** asserted to be the original pre-migration schema: some columns, constraints, indexes and triggers may have been added or changed by later migrations. Do not use this current-state snapshot as a bootstrap migration without reconstructing the historical point-in-time definitions.
