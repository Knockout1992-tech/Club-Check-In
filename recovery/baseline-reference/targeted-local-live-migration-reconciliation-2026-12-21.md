# Targeted local-versus-live migration SQL reconciliation — 2026-12-21

## Scope and method

Read-only comparison of three migration files on the canonical repository's `main` branch against the matching versioned SQL preserved in PR #104's live-applied archive branch, `recovery/canonical-live-migrations-20261220`.

Compared file contents directly. This is a targeted evidence note, not a complete reconciliation of all 185 records. No SQL was executed and no files in the executable migration directory were changed.

## Confirmed material differences

### 1. Privacy governance migration — critical mismatch

Path in both locations: `20261218133126_privacy_governance_processing_processors_dpia.sql`

- Local `main` file: 124 characters; contains only a comment and `select 1;`.
- Archived live-applied SQL: 14,861 characters.
- The archived SQL creates three tables:
  - `privacy_processing_inventory`
  - `privacy_processors`
  - `privacy_dpia_register`
- It enables RLS and revokes direct table access, defines PIN-gated list/save RPCs for the registers, applies explicit function EXECUTE grants to anon, and replaces the GDPR dashboard function.
- Therefore the local file is not a valid representation of the SQL recorded as applied live. The difference is functional and substantial, not formatting.

### 2. Privacy security signal migration — semantic mismatch

Path in both locations: `20261218132410_privacy_security_signal_detection_and_alerts.sql`

- Local file: 10,724 characters.
- Archived live-applied SQL: 11,160 characters.
- The opening table/index/RLS definitions are structurally equivalent, but the stored function body is not text-identical. The live archive has different signal-classification/control-flow content from the local file.
- This requires function-level review before either version can be treated as authoritative for a rebuild. Do not replace one with the other based on filename alone.

### 3. Privacy processor schema alignment — semantic and migration-shape mismatch

Path in both locations: `20261218133508_privacy_processor_register_schema_alignment.sql`

- Local file: 1,604 characters.
- Archived live-applied SQL: 1,146 characters.
- Both add processor-register fields and update existing records, but the local version includes additional backfill from legacy columns (`subprocessor_details`, `international_transfer_details`, `transfer_safeguard`, `security_review_due_at`, and `notes`) that is absent from the archived live SQL.
- The local and archived versions also drop different overload signatures of `save_privacy_processor`.
- This is a material migration-history divergence; the correct historical schema/function signature must be established before reconstruction.

## Additional path discrepancy

The exact local path `supabase/migrations/20261218134532_privacy_alert_concurrency_and_ico_deadline_final.sql` was not found on `main`, while the matching versioned file exists in the PR #104 archive and contains 8,692 characters. This is consistent with the previously identified local-only / live-only migration naming and version drift; it must be reconciled by SQL identity and dependency, not by renaming blindly.

## Recovery decision

1. Preserve the 185 archived live-applied SQL files unchanged.
2. Keep the local `supabase/migrations` directory untouched while reconciliation is incomplete.
3. Do not replay either version against production or use the live archive as an empty-database bootstrap.
4. For each divergent migration, compare created/replaced objects, function signatures, constraints, backfills, grants and downstream dependencies; then document the authoritative live-applied body and any local-only intended changes separately.
5. These three confirmed mismatches are sufficient to block declaring the repository's current migration directory a faithful copy of live migration history.

## Evidence limits

This comparison establishes differences between the repository files and the archived live-applied SQL. It does not prove why the files diverged, which local edits were intended but never applied, or whether all dependent objects remain present in a historical pre-migration baseline.
