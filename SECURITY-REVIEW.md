# Club Check-In Security Review

**Review date:** 20 November 2026  
**Status:** Technical controls implemented; Club policy approval remains a governance decision.

## Scope

- Club Check-In PWA and Parent Match Availability Portal
- Supabase database and Row Level Security
- Personal PIN, Coach/Admin sessions and passkey authentication
- Parent PIN, fixture-link and response-editing workflows
- Coach access to attendance, fixtures and parent availability

## Implemented controls

### User authentication and access

- Individual personal PINs are stored as bcrypt hashes; PIN fingerprints use a server-held HMAC key.
- Successful personal authentication creates a random session token. Only its hash is stored in the database.
- Sessions are installation-bound, expire after two hours and can be revoked.
- Deactivating a user revokes their active sessions, installation access and passkeys.
- Passkey registration and authentication use WebAuthn challenges, origin checks and short-lived challenges.
- Coach data access requires an individual personal session and an active role/age-group assignment.
- The legacy shared Coach PIN is retained only for the one-time personal-PIN setup path. It is rejected for Coach operational access.

### Coach and fixture authorisation

The server derives Coach age-group permissions from the authenticated user's database assignments. It does not trust age-group names supplied by the browser.

The following Edge Functions enforce personal Coach sessions and database-backed age-group assignments:

- `admin_fixtures`
- `manage_match_child`
- `create_fixture`
- `publish_fixture`

A Coach may only manage or publish a fixture when every age group attached to that fixture is assigned to that Coach. Availability detail responses are filtered to the Coach's assigned groups.

### Parent and fixture security

- Parent PINs use per-account salts and PBKDF2-HMAC-SHA256 with 210,000 iterations.
- Failed parent PIN attempts are counted atomically and accounts are temporarily locked after five failures.
- Fixture links use cryptographically random tokens. Only token hashes are used for lookup; the recoverable token is encrypted at rest for authorised administration.
- Parent editing uses separate high-entropy edit tokens, hashed in storage, with expiring edit locks.
- Parent family invitations use expiring, single-use hashed tokens.
- Parent-facing fixture access is limited by the unguessable fixture token; response submission additionally requires the parent's PIN.

### Database exposure

Verified against the live Supabase project:

- All 46 tables in the exposed `public` schema have Row Level Security enabled.
- No public table is missing RLS.
- The `anon` role has zero direct INSERT, UPDATE or DELETE table grants.
- Anonymous direct SELECT is limited to the public age-group and season lookup tables.
- The unused installation-wide user lookup RPC has had EXECUTE revoked from PUBLIC, anon and authenticated.

## Supabase advisor findings

The Supabase advisor reports SECURITY DEFINER function execution warnings because this application uses a custom PIN/session authentication model rather than Supabase Auth for end-user sign-in.

These RPCs are the application's API boundary. Restricted operations validate a personal session, installation, Coach age-group assignment, Senior/Admin PIN or System Admin PIN inside the function or the trusted Edge Function that calls it. Public read-only helpers are limited to login account resolution, installation lock status and published policy content.

The advisor cannot determine whether those internal checks are correct from the EXECUTE grant alone. The warnings should therefore be read alongside this access-control design and the function-level checks, not treated as proof of unauthorised table access. Direct anonymous table writes remain disabled.

## Verification performed

- Confirmed all 46 public tables have RLS enabled.
- Confirmed zero anonymous direct table write grants.
- Confirmed an invalid personal Coach session is rejected.
- Confirmed a legacy shared Coach credential is rejected by the operational Coach identity lookup.
- Confirmed the unused installation-wide user lookup RPC is not executable by anon or authenticated.
- Confirmed the four hardened fixture/availability Edge Functions are deployed and their source matches the canonical GitHub `main` branch.

## Additional maintenance review — 20 November 2026

- Reviewed retention scheduling and policy execution; scheduled daily retention runs were completing successfully at the time of review.
- Corrected manual archived-player anonymisation so player-level retention holds block the action and linked Match Availability child names are anonymised consistently, while preserving attendance history and player identifiers.
- Reviewed offline and connection-failure behaviour. The application requires an online Supabase connection for operational data; it does not maintain an offline attendance database.
- Confirmed the latest canonical Club Check-In release and production mirror workflows completed successfully on 20 November 2026. The deployed PWA version is V3.6.9.

Operational limitation: source and automated checks do not replace live end-to-end testing with actual parent, Coach and Senior/Admin accounts. Backup restoration has not yet been demonstrated.

## Governance remaining

The Club must review and approve the policy content, retention periods, responsibilities and contact details before treating the policies as formally adopted. Technical implementation does not itself constitute Club approval or a legal compliance certification.


## Supplementary review — First-Aider Management (22 November 2026)

A System Admin-only first-aider volunteer register has been added.

- Tables: \`first_aider_volunteers\` and \`first_aider_age_group_assignments\`.
- Both tables have RLS enabled and direct table privileges revoked from \`PUBLIC\`, \`anon\` and \`authenticated\`.
- The four RPCs (\`get_first_aider_admin_data\`, \`save_first_aider\`, \`set_first_aider_active\`, \`clear_dummy_first_aider_data\`) are \`SECURITY DEFINER\`, use an empty fixed search path and call the existing System Admin PIN verifier before accessing records.
- Browser access to the RPCs is granted to anon/authenticated only because the app's custom System Admin PIN model is not Supabase Auth; every RPC independently verifies the PIN. This is not a public unauthenticated data path.
- One main assignment per volunteer is enforced by a partial unique index. Additional assignments are stored separately and do not count as main coverage.
- Main-cover gaps are calculated from active volunteers and their main assignments only. Shared assignments do not close a gap.
- Optional pitch is operational allocation information, not a qualification or medical record.
- Demonstration records are marked \`is_dummy=true\`; cleanup deletes only those records and cascades their assignments.
- Retention policy \`first_aider_volunteers\` is enabled as manual review only, with automatic enforcement disabled and no period invented.
- The live policy content now identifies System Admin access to volunteer names and age-group/pitch allocations. The public privacy notice wording and retention schedule have also been amended to describe the data.

**Verification evidence:** database metadata confirms both tables have RLS enabled; RPC grants are limited to anon/authenticated plus database owner; the live database contains only three clearly marked demonstration volunteer rows with the agreed U6–U10 example assignments. This metadata check is not an end-to-end hostile HTTP access test. A manual app/UI test using the club's System Admin session and a negative unauthorised RPC test remain part of release acceptance.


## Supplementary review — System-wide DUMMY Data Management (22 November 2026)

A System Admin-only DUMMY data manager has been added to the System Admin home screen.

- Runtime files: `index.html`, `js/dummy-data-admin.js`, `js/retention-admin.js` and `js/first-aider-admin.js`.
- Database migrations: `system_wide_dummy_data_management`, `dummy_data_identity_and_link_safeguards`, `refine_dummy_identity_and_availability_cleanup`, `protect_non_dummy_availability_during_dummy_cleanup`, `protect_genuine_season_planner_data_during_dummy_cleanup` and `retire_first_aider_only_dummy_cleanup`.
- RPCs: `get_dummy_data_summary` and `clear_dummy_data`. Both use `SECURITY DEFINER`, an empty fixed `search_path`, and the existing `_verify_system_admin_pin` verifier. That verifier locks after five failed attempts for 15 minutes and records attempts in the System Admin audit log. The RPCs are exposed to anon/authenticated only to support the app's custom PIN model; the System Admin PIN is checked inside each function.
- The cleanup uses explicit identifier fields, not a broad scan of arbitrary text. It covers DUMMY players, first-aider volunteers, fixture opposition, parent submission names, child availability names, season-planner event titles/opposition, schedule names, break labels and season names, plus linked demonstration attendance and coach notification outbox rows.
- Access/user accounts, Parent access accounts, credentials, installations, sessions, personal-data request cases, age-group reference configuration, security logs, audit history, retention policies/runs and retention holds are excluded from deletion.
- Attendance registers are retained. Attendance records for DUMMY players are removed; historical summaries for mixed registers are recalculated. A DUMMY season is removable only when it is not current, contains no genuine attendance, and contains no non-DUMMY schedules, breaks or planner events. Non-DUMMY availability linked to a DUMMY player, a DUMMY parent/fixture with genuine linked responses, or genuine planner records linked to DUMMY schedules/breaks/seasons block the entire transaction. Active retention holds also block the entire transaction.
- Database triggers preserve the DUMMY prefix on edits. The first-aider edit and active-status RPCs now allow DUMMY records while retaining their `is_dummy` marker.
- No new personal-data fields or collection purposes were introduced. The existing privacy notice and retention configuration were inspected; no policy text or retention setting was changed.

**Current preview counts (22 November 2026; not cleared):** 45 DUMMY players, 51 linked attendance records, 8 affected registers, 1 DUMMY fixture, 3 DUMMY submissions, 19 DUMMY availability responses, 3 DUMMY season-planner events and 3 DUMMY first-aider volunteers. No DUMMY schedules, breaks, seasons or queued coach notifications were found. The eight affected attendance registers are retained.

**Acceptance status:** migration and RPC definitions are deployed; a System Admin preview and cleanup have not yet been run using the club's live System Admin session. The GitHub JavaScript syntax and PDM browser smoke checks must pass for the final release, followed by mirror/Cloudflare/public asset verification and manual System Admin UI acceptance. Do not claim the destructive cleanup has run until the System Admin action confirms success.


**Release verification update — 22 November 2026:** Canonical and production mirror source were checked at version `V4.0.4` and service-worker cache `club-check-in-v1271-no-local-player-cache`; the corresponding source files match. The PWA Versioning and Syntax Check and PDM Browser Tests passed for the reviewed runtime changes. Production sync completed. Cloudflare Pages deployment `fcd370ee-9da9-4b9b-ba22-a27f3a823ce8` completed successfully, and the public service-worker response returned the expected `club-check-in-v1271-no-local-player-cache`. The public config/script response checks and manual System Admin preview/edit/status acceptance remain outstanding. The global cleanup action has not been run.


## Supplementary review — First-aider season rollover integration (22 November 2026)

The existing Admin season rollover now includes first-aider assignments in the same preview, review and atomic commit as player progression and Coach assignments.

- Runtime: index.html.
- Migration: 20261122190000_season_rollover_first_aider_assignments, applied to the live Supabase project.
- get_season_rollover_preview_secure(text,text) returns active first-aider names and assignments only after its existing Senior/Admin identity and installation checks succeed. rollover_season_with_coaches_secure(...) applies the reviewed first-aider assignments within the existing transaction.
- First-aider tables are locked during commit; expected assignments are compared with the live snapshot; each active volunteer must appear exactly once and have exactly one main active age-group assignment. Duplicate age-group assignments and inactive destinations are rejected.
- Progression uses the configured next active age group. The UI retains the current active group as a suggested option when no active next group exists and flags it for Admin review. Main/shared designation is maintained separately.
- Existing pitch metadata is not displayed; source-linked pitch values are preserved when assignment rows are rebuilt.
- Changes are audited using volunteer IDs and age-group assignment values, not volunteer names.
- Admin visibility during rollover is disclosed in the live editable privacy notice. System Admin-only first-aider management remains unchanged. Retention remains manual review only.

**Live verification:** migration application returned success. Function metadata confirms both RPCs remain SECURITY DEFINER with an empty fixed search path; both retain the pre-existing Admin verification in their bodies and are executable through the custom PIN RPC model. The live privacy notice includes the Admin rollover disclosure. A metadata-only count confirms four active first-aider records and all four currently have a main assignment.

**Release verification:** the PWA Versioning and Syntax Check and PDM Browser Tests completed successfully for the index.html runtime commit; the subsequent production sync workflow completed successfully. Cloudflare Pages deployment state, mirror contents and public asset responses are still being checked. No live season rollover was executed; the official rollover date lock remains in force until 1 August 2027.


**Release verification update — 22 November 2026:** Canonical `main` commit `c532aabe55a2390aecc30fb2e1f5b2fe8f3634ad`; PWA version `V4.1.2`; service-worker cache `club-check-in-v1279-no-local-player-cache`. The production mirror `main` is at commit `347e39455885c840b9cbdaef4e28933e6a24057c`; its `index.html` includes the first-aider rollover review, and its `js/config.js` and `service-worker.js` exactly match canonical `main`. GitHub PWA Versioning and Syntax Check run `45061715320`, PDM Browser Tests run `45061715322`, and production sync run `45061763942` all completed successfully. Cloudflare Pages production deployment `0d982fe8-c0fe-46e1-ae52-e284fd2baf38` completed successfully from mirror commit `347e39455885c840b9cbdaef4e28933e6a24057c`. Direct public HTTP responses for `index.html`, `config.js` and `service-worker.js` could not be independently retrieved in this environment, so public asset response verification remains outstanding. Manual Admin UI acceptance also remains outstanding. No live season rollover was executed.


## Supplementary review — December 2026 consolidation

**Review date:** 18 December 2026

### First-Aider Management corrections

- The restricted First-Aider Management role is now explicitly listed in the editable privacy/access notice. Its description covers volunteer and first-aid equipment management and states that it does not grant general System Admin access.
- First-aider volunteer and equipment retention are explicitly represented as separate manual-review policies. Both remain enabled for review, with no invented retention period and automatic enforcement disabled.
- First-aider RPC audit writes now record `first_aider` when the supplied credential validates as a First-Aider Management session, otherwise `system_admin`. The equipment-bag save RPC also respects the existing temporary System Admin PIN change guard for System Admin sessions.
- These changes were applied to the live project in migration `20261218100009_correct_first_aider_audit_and_retention` and the same SQL is committed in `supabase/migrations/20261218100009_correct_first_aider_audit_and_retention.sql`.
- Metadata verification confirmed the migration is recorded, the ten targeted functions contain the actor-selection expression, the equipment save guard is present, and both manual-review policies remain non-enforcing. No volunteer or equipment records were altered.

### Migration source-of-truth gap

The live database migration history contains substantially more entries than the canonical repository migration directory. The repository currently contains 24 SQL migration files while the live migration history contains 153 entries. Names and version timestamps do not reconcile consistently. This is a source-control/rebuild risk: a fresh database cannot be assumed reproducible from the current repository alone.

Do not fabricate missing migration SQL from current function definitions. Recovery requires an authoritative schema and migration-history export, comparison against the repository, and a controlled reconciliation plan. Until that is complete, retain a verified database recovery route and avoid destructive schema operations.

### Backup and restore

The canonical repository does not currently contain a configured database-backup workflow. A successful automated backup and restore drill have not been demonstrated. GitHub source control and the production PWA mirror are not database backups. The project owner should configure a supported backup destination, protect credentials, document retention, and complete a restore test in an isolated target before relying on it.

### Privacy and retention

The live policy remains a working draft and still requires Club Committee approval. The First-Aider Management role is now disclosed, but the Committee must review the wording, lawful purpose, data scope, access responsibilities, contact route and retention schedule before formal adoption. No retention period has been invented or enabled for volunteer or equipment records.

### Outstanding test and security work

- Current browser automation is concentrated on Personal Data Management. Add separate end-to-end coverage for Coach attendance, player lifecycle, season planning/event routing, user roles and age-group scoping, First-Aider Management and equipment inspections.
- Supabase security advisor findings include many public EXECUTE warnings for SECURITY DEFINER RPCs. This app uses custom PIN/session authentication rather than Supabase Auth, so EXECUTE grants alone do not prove a bypass. Each exposed RPC still needs an endpoint-by-endpoint review of its internal verifier, data scope and negative unauthorised-call behavior. Do not mass-revoke grants without tracing the live client and Edge Function call paths.
- The performance advisor identifies unindexed foreign keys and duplicate/unused indexes. Treat these as candidates for workload-informed tuning, not an instruction to drop indexes blindly.
- The review did not perform a hostile penetration test or a complete live UI acceptance test. A passing syntax or PDM browser test is not proof that every operational journey is correct.
