# Follow-up function access-control review — 2026-12-21

## Scope

Read-only review of selected public SECURITY DEFINER functions that reference the baseline access-control tables. No database objects, grants, policies, records, or production settings were changed.

This is a targeted review, not a complete audit of all 99 anon-executable SECURITY DEFINER functions.

## Confirmed observations

### 1. Legacy senior-code RPCs use request-header installation context

The current definition of `public.verify_access_code(text,text)`:

- Reads `x-client-info` from the PostgREST request headers.
- Extracts `club-check-in-installation=<id>`.
- Passes that value to `verify_access_code_for_installation(text,text,text)`.
- Returns false if the header value is absent or cannot be parsed.

The downstream verifier checks that the supplied installation ID exists and is active, then validates either a coach or senior shared access code. Failed attempts and lockout state are tracked per installation ID.

The following anon-executable SECURITY DEFINER RPCs use this shared-code path rather than requiring a personal session token and an explicitly supplied installation identity:

- `add_manageable_user(text,text)`
- `add_manageable_user(text,text,text)`
- `rename_manageable_user(text,text,text)`
- `get_manageable_users(text)`
- `get_user_access_assignments(text)`
- `get_installation_status(text)`

The add/rename functions make changes to `approved_users`; the read functions return user and access-management information after senior-code verification.

### Assessment

This is a legacy shared-code authorisation path. The installation identifier is obtained from a request header, not cryptographically bound to a personal session. A caller able to submit requests can generally choose request-header values; the database does verify that the chosen ID belongs to an active installation.

Because the failed-attempt counter is keyed by installation ID, this design warrants a focused check that the app/API gateway imposes additional rate limiting and that the installation identifier cannot be freely rotated to evade the intended lockout. The database function alone does not establish that protection.

This is a security-hardening concern requiring validation, not proof that the senior PIN has been compromised or that unauthorised access has occurred. No attempt was made to guess credentials, enumerate installation IDs, or exercise these RPCs.

### 2. Newer personal-session paths have stronger binding

The inspected `authenticate_user_pin(text,text,text)` checks that the installation is active and linked to an active owner, applies a per-installation failed-login lockout, and creates a personal session after successful PIN verification.

The inspected `get_personal_notification_inbox(text,text)` and `mark_personal_notification_read(text,text,uuid)` validate the supplied session token against its stored hash, installation, active user, active installation access, expiry, and revocation state.

The inspected `get_user_access_management(text,text)` and `save_user_access_assignments(text,text,text,text[],bigint[],boolean)` resolve the actor through `get_authenticated_person_id` and require an active Admin role before managing access assignments.

These are stronger patterns than the legacy shared-code-only functions. This comparison is limited to the functions inspected.

### 3. Installation initialisation

The inspected `initialise_installation(text,text,text)` requires the configured initial download code, tracks failed attempts and applies a temporary lockout, requires a matching active approved user, and refuses to create another active installation for a user who already has one.

The installation ID is supplied by the caller. This is expected to be treated as an installation identifier, not as a secret or proof of device identity.

## CI status for report commit 61a0bee3aa2a9ac6948fa5a441b471fa6db9119f

- Recovered migration archive integrity: passed.
- PDM Browser Tests: passed.
- PWA Versioning and Syntax Check: cancelled.
- The cancelled run returned no job records, so its cancellation cause is not established by this check.

## Recommended next review

1. Trace every caller of the legacy shared-code RPCs and confirm whether any remain in the live PWA.
2. If still required, assess rate limiting independent of caller-controlled installation IDs, and consider retiring or narrowing the legacy RPCs in a separately reviewed change.
3. Do not revoke grants or change function definitions as part of this evidence-gathering exercise.
4. Continue reviewing the remaining anon-executable SECURITY DEFINER functions, especially those that expose personal data or alter account, installation, attendance, or System Admin records.

## Change boundary

This report is a recovery-branch evidence artifact only. No production SQL, schema, data, grants, RLS policies, deployments, or migration history were changed.
