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
- Current live migration history: **156 entries** (including the 18 Dec 2026 trigger-dispatcher EXECUTE revocation).
- Canonical `main`: **26 executable SQL files** in `supabase/migrations` (after recording the trigger-dispatcher revocation).
- All 26 local files match a live migration by migration name; 14 match the exact live version/timestamp.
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

The first export must be run locally by an authorised administrator. No database password or connection string is stored in this repository, passed through ChatGPT, or placed in a CI workflow.

### Requirements

- A trusted Windows machine with the current Supabase CLI, Docker Desktop and PostgreSQL client tools installed.
- A BitLocker-encrypted backup destination (or equivalent encrypted volume).
- A second encrypted off-device destination.
- Access to the Supabase Dashboard Connect panel and database password. Keep credentials local and private.

### Export

Use the current official Supabase CLI backup guide and run the three documented commands locally, using the Session pooler connection string from the Dashboard Connect panel:

```powershell
supabase db dump --db-url "<CONNECTION_STRING>" -f roles.sql --role-only
supabase db dump --db-url "<CONNECTION_STRING>" -f schema.sql
supabase db dump --db-url "<CONNECTION_STRING>" -f data.sql --use-copy --data-only -x "storage.buckets_vectors" -x "storage.vector_indexes"
```

Do not paste the connection string into chat, commit it, or place it in a workflow. Run the commands in a private local terminal. Treat the three SQL files as highly sensitive.

After export:
- Confirm all three files exist and are non-empty.
- Generate SHA-256 hashes and record file sizes and UTC export time in a manifest.
- Copy the export to a second encrypted location.
- Record the CLI version and any warnings/errors.

The CLI filters Supabase-managed schemas (including `auth`, `storage`, and extension schemas) from these dumps. This is not a complete project backup.

### Storage objects and project configuration

A database dump does not include actual Storage object bytes. Export and reconcile Storage objects separately using an authorised method. Also inventory and preserve any required Auth settings, Edge Function source/configuration/secrets, extensions, Realtime publications, webhooks, SMTP/email settings and project-level configuration. Do not put secrets in the source repository.

### Acceptance criteria

A backup is **not proven** until all of the following are evidenced:

- [ ] Roles, schema and data exports completed successfully.
- [ ] All files are non-empty and SHA-256 hashes are recorded.
- [ ] A second encrypted copy exists outside the source machine.
- [ ] Storage objects are exported and reconciled separately.
- [ ] Required project configuration and Edge Functions are inventoried and recoverable.
- [ ] An isolated restore completes without unresolved errors.
- [ ] Restored schema, data counts, policies, functions, triggers and grants are checked.
- [ ] Synthetic Parent, Coach, Admin, First-Aider, equipment and PDM workflows pass on the isolated copy.
- [ ] Restore date, duration, exceptions and evidence location are recorded.

## Migration reconciliation acceptance

- [ ] Reconcile all 156 live migration records to recovered original SQL or a documented, reviewed baseline decision.
- [ ] Resolve the 12 remaining exact-version mismatches among the 25 name-matched local files.
- [ ] Recover the 130 migration files absent from canonical `main`, or document why each cannot be recovered and how its effect is represented in the baseline.
- [ ] Keep the superseded PDM response-clock file outside the executable migration folder.
- [ ] Prove a fresh isolated rebuild/restore; do not attempt a clean production reset.

## Security review acceptance

The current Supabase security checks report **87 distinct SECURITY DEFINER functions callable by anon and/or authenticated roles (87 callable by anon; 72 callable by authenticated)**. This is a warning inventory, not by itself proof of an exploitable bypass: the application intentionally uses custom PIN/session checks rather than Supabase Auth JWTs.

For each exposed RPC:

- identify every browser and Edge Function caller;
- inspect the complete function body, execution role, fixed `search_path`, grants and any nested helper calls;
- establish whether it is intentionally public and what credential/session checks it performs;
- test missing, invalid, expired, revoked and wrong-installation credentials without guessing real PINs;
- test role and age-group boundaries using synthetic accounts;
- only then make a narrowly scoped grant or function change, with a regression test.

Do not blanket-revoke EXECUTE from `anon` or `authenticated`: doing so could break legitimate app operations.

## Security RPC review — 18 December 2026

A live read-only review of the 87 distinct SECURITY DEFINER functions callable by anon and/or authenticated, flagged by the Supabase linter, found:

- All 87 have an explicitly empty `search_path`.
- One is a trigger-returning dispatcher (`dispatch_coach_notification_outbox()`). It is intended to run from its database trigger, not as a user RPC; its body reads its webhook secret from Vault and calls the coach-push Edge Function. Confirm the trigger binding remains present during the restore drill.
- One is the public retention-policy read endpoint (`get_public_retention_policy()`); it returns the club's published policy content.
- The remaining exposed functions contain direct credential/session validation or delegate to another function that performs it. Examples reviewed include personal PIN authentication (bcrypt verification, installation active check, lockout, hashed 2-hour session token), System Admin PIN checks, senior/coach code checks, and First-Aider session-token verification.
- Representative high-impact functions were inspected: DUMMY cleanup, System Admin PIN change, personal PIN authentication, archived-player anonymisation, personal-data erasure, attendance register access and Coach season planner access. Their bodies contain credential checks before protected work. No credential attempts were made against real accounts and no mutations were executed.
- Two compatibility wrappers without an inline verifier delegate their supplied code to the v2/shared implementation that performs the check.

This is a static body/metadata review, **not** proof of every branch under adversarial input. No evidence currently justifies a blanket EXECUTE revoke; doing so would break the app's custom PIN/session RPC architecture. The remaining security work is a controlled negative-call suite using synthetic credentials/accounts and explicit role/age-group boundary cases, plus confirmation that the trigger dispatcher is not directly exposed as a callable RPC endpoint. Keep all 87 in the reviewed inventory and re-run the advisor after any RPC changes.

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


## Production release verification — 18 December 2026

A read-only release check was completed after the latest canonical-to-production sync:

- Canonical repository: `Knockout1992-tech/Club-Check-In`, branch `main`.
- Canonical application version: **V6.0.7**; service-worker cache advanced to `club-check-in-v1474-no-local-player-cache`.
- Canonical source head: `e847804d5a2a4c77110bce301a7a571c0f9cb782`.
- Production mirror: `Knockout1992-tech/Club-Match-Availability`, branch `main`; mirror head `f6cc5923cafdd3d68127e34990d7e43aa0bd3382`.
- The canonical sync workflow completed successfully.
- The PWA Versioning and Syntax Check and PDM Browser Tests both completed successfully against the canonical source change `fa8002136bf5db0493b5c88c772cc8262b39390d`.
- The canonical Pages build workflow completed successfully for `e847804d5a2a4c77110bce301a7a571c0f9cb782`.
- Cloudflare Pages project `rhrufc-mini` reports its latest production deployment as successful. The deployment is built from mirror commit `f6cc5923cafdd3d68127e34990d7e43aa0bd3382`; queue, initialise, clone, build and deploy stages all completed successfully. Deployment ID: `93dc90be-e5ce-4956-957c-7d5dd0f50912`.

This verifies source synchronisation and the hosting provider's production deployment pipeline. It is not a substitute for a live, authenticated end-to-end acceptance test on club devices.

## Current handover position

The following are explicitly deferred and are not release-code changes:

- Database export, encrypted off-device copy and isolated restore proof. GitHub protects source code; it does not independently recover live Supabase records.
- Committee approval of privacy notice, lawful purpose, data scope, access responsibilities, contact details and retention periods.
- Three-or-more-parent family unlink semantics. Current two-parent arrangement is retained; do not alter existing family data or unlink logic without an agreed ownership rule.
- Stronger parent identity verification / club-issued parent invitation flow remains parked.

No production schema, data, access grants, RLS policies, Edge Functions or user-facing application functionality were changed during this release verification.

## Change log

- 18 Dec 2026: recorded V6.0.7 canonical version, successful production mirror synchronisation and successful Cloudflare Pages production deployment.
- 18 Dec 2026: refreshed live migration count (156), canonical SQL count (26), name matches (26), exact-version matches (14), and missing SQL count (130).
- 18 Dec 2026: corrected the exposed SECURITY DEFINER inventory to 87 distinct functions (87 anon; 72 authenticated) and recorded the successful retention-job history separately from backup status.
- 18 Dec 2026: added the controlled backup/restore acceptance criteria and endpoint-by-endpoint SECURITY DEFINER review requirements.
- No production data, schema, RLS policies, grants, functions or migration-history rows were changed by this assessment.


## Recovery readiness recheck — 18 December 2026

A further read-only check confirmed:

- The project remains `ACTIVE_HEALTHY` on PostgreSQL 17.11.
- The live migration history currently contains **156 entries**.
- The scheduled `club-retention-daily` job runs at 03:15 UTC. Its ten most recent recorded executions, including 18 December, all completed with status `succeeded`. This is retention processing, **not** a database backup.
- The canonical repository has no backup/restore workflow or backup script. The Actions artifacts reviewed are application build and test-preview artifacts, not database exports.
- The live Storage bucket inventory is empty and there are no tables in the `supabase_realtime` publication at the time of this check. Recheck these inventories if either capability is introduced.
- Four Vault secret names are present for PIN fingerprinting and coach push configuration. Secret values were not queried or exposed.
- The current privilege inventory finds 87 distinct SECURITY DEFINER functions executable by anon and/or authenticated: 87 by anon and 72 by authenticated. This is a grant count, not a vulnerability count. All 87 have an explicitly empty `search_path`.

No database dump, encrypted off-device copy, or isolated restore has been produced or verified by this review. Backup and recovery therefore remain **unproven**. The local administrator export and isolated restore drill in this document remain required.



## Application database backup and isolated restore evidence — 20 December 2026

**Status: demonstrated for the application database; not a complete Supabase project recovery.**

- The encrypted database backup artifact from backup workflow run **50606687822** in the private `Club-Check-In-Backups` repository was retrieved and decrypted only inside an ephemeral GitHub Actions runner using the repository's existing encryption secret.
- Roles, schema and data exports were present and non-empty. The application schema and public data were restored into a disposable Supabase PostgreSQL 17 service container; **68 public application tables** and **68 public data COPY sections** were restored.
- The exact Smart Notification Management migration from Club Check-In commit `9bf2a1a0fa27f20a335f81bd6bfc740b57bbb3ee` applied successfully to that restored database.
- The restored-data smoke test passed for the First-Aider planner, privacy-action planner, dashboard delivery materializer, offline Coach retry guard, and rejection of invalid personal-session inbox/read requests. The observed planner counts were zero for First-Aider and privacy actions, and 18 dashboard deliveries were materialised.
- Post-migration assertions passed for notification tables, RLS, seeded rules, quiet-hours defaults, security/inbox/retry functions and all four scheduled-job registrations.
- The decrypted backup, extracted database files and migration copy were removed at the end of the job. The disposable PostgreSQL service was stopped; no production database, Supabase branch or paid infrastructure was used.

**Boundary / remaining recovery work:** the rehearsal restored the application/public database schema and data, not Supabase-managed Auth or Storage records. Actual Storage object bytes, Auth configuration, project settings, Edge Function secrets/configuration and a second independently verified encrypted copy were not demonstrated by this rehearsal. The result therefore closes the previously parked gap specifically for **live application database data backup and isolated restore**, but does not satisfy the broader full-project disaster-recovery acceptance checklist.

Evidence:
- Successful full-schema and migration rehearsal: backup repository Actions run **50689262964**.
- Successful restored-data smoke test and final assertions: backup repository Actions run **50689946708**.
- Workflow definition: `.github/workflows/notification-migration-rehearsal.yml` in `Knockout1992-tech/Club-Check-In-Backups`.

## Parent family unlink boundary — 18 December 2026

A read-only review of the live `manage_parent_family` Edge Function and parent-home query found that unlink explicitly handles a family with zero or one remaining member. It has no corresponding submission-separation branch when two or more members remain. The family invitation flow does not impose a two-member maximum. In a family with three or more parents, unlink therefore removes the departing membership but leaves family-linked submissions attached to the remaining family. The parent-home filter is membership-based for linked accounts and falls back to parent-name matching for unlinked accounts; the effect on historical shared responses is not safely resolved by the current schema because child rows do not carry a submitting-parent owner.

The live database currently contains one family with two members and four shared fixture submissions; no three-or-more-member family is present. This is a latent lifecycle/data-separation gap, not an observed unauthorised access incident. Do not attempt to split historical child rows using `last_updated_by_parent_id` as if it were ownership: it records the most recent editor, not necessarily the child-data owner. Before enabling or relying on larger families, define the expected unlink semantics and add atomic, regression-tested handling (or a clearly enforced family-size limit). Existing two-parent unlink behaviour is retained pending that decision.
