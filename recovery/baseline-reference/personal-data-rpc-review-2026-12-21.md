# Personal-data RPC review — 2026-12-21

## Scope

Read-only inspection of selected anon-executable SECURITY DEFINER functions handling personal records, attendance, parent accounts, notification inboxes, and privacy erasure. No function was invoked and no production data or configuration was changed.

## Findings

### 1. Personal-data subject bundle

`get_personal_data_subject_bundle(...)` checks the System Admin PIN before returning any parent, child, or Parent Portal child data. It records an audit event for bundle access.

The inspected query paths apply subject scoping:
- Parent exports use the parent account ID and include that account's authored submissions and its own family-link metadata. The response explicitly excludes other family members' personal data and submissions.
- Club child exports use the selected player ID and return that player's attendance and linked availability.
- Portal-child exports require an explicit availability-ID array and match child name, age group, school year, family, and parent/source-submission context. Ambiguous matches are rejected.

### 2. Erasure preview and execution

`preview_personal_data_erasure(...)` and `execute_personal_data_erasure(...)` both require System Admin PIN verification.

The execution path also checks:
- The request is an erasure request and has not already been executed.
- The confirmation reference matches.
- A recorded legal/safeguarding review is confirmed and recent.
- Identity and authority are verified.
- The request is in an approved review state.
- The preview reports no retention-hold blockers.

The parent legacy-submission fallback is mirrored in the preview: unlinked submissions are considered only where the parent name is unambiguous; duplicate normalised parent names create a blocker. Portal-child erasure rechecks the exact scoped record count against the preview before completing. Child erasure checks preview blockers before removing player, attendance, and availability rows.

The completion response explicitly states that encrypted provider backups and independently retained provider logs are not immediately removed by this database operation.

**Assessment:** the inspected safeguards are materially stronger than a direct delete RPC. This review did not test transaction rollback, concurrency races, trigger side effects, or the full legal adequacy of the erasure workflow.

### 3. Personal notification inbox

`get_personal_notification_inbox(...)` and `mark_personal_notification_read(...)` validate the personal session token hash, expiry, revocation state, active user, active installation, and active user-installation link. Both scope access to the session's person ID. Read marking additionally scopes the delivery to that recipient and checks the recipient role assignment.

The inbox removes selected recipient-identifying fields from the payload for first-aider recipients.

### 4. Attendance and archived-player functions

- `get_attendance_register(...)` checks coach access to the specific register or Senior access before returning player attendance.
- `get_attendance_insights(...)` checks Senior access and returns aggregated attendance counts, not player names.
- `anonymise_archived_player(...)` checks Senior access, locks the archived player row, respects player-level and per-availability retention holds, and anonymises the player and unheld linked availability rows.

### 5. First-aider management data

`get_first_aider_admin_data(...)` requires either System Admin PIN verification or a valid first-aider session before returning volunteer, equipment-bag, contact, and age-group information. It writes an access audit event.

## Overall assessment

No unauthenticated personal-data return path was identified in the selected functions. Their anon EXECUTE grants are paired with internal credential/session checks. This is a code-definition review only; it does not prove that all caller paths, rate limits, credentials, or runtime behaviours are secure.

## Remaining work

- Complete the function-by-function review of the remaining anon-executable SECURITY DEFINER RPCs.
- Trace installation initialisation caller and independent rate limiting, as recorded in the separate privileged RPC follow-up report.
- Review triggers and indirect function calls for side effects not visible from the top-level function body.
- Keep all remediation separate from evidence gathering and obtain approval before production changes.

## Change boundary

Evidence-only report on the recovery branch. No production SQL, grants, policies, data, deployment, or migration history changed.
