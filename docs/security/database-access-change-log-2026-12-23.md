# Database & Access change record — 23 December 2026

## Change: require a personal session for attendance auto-close

**Supabase project:** `muxxlewtqhpckhoqeinn`  
**Migration name:** `require_personal_session_for_attendance_auto_close`  
**Recorded migration versions:** `20261223120640` and `20261223120651` (the migration tool reported success twice; both entries must be reconciled against the live migration ledger before any future migration is applied).

### Why this changed

The attendance housekeeping RPC `public.auto_close_previous_attendance_registers` was a SECURITY DEFINER function that previously relied on the legacy installation access-code verifier for Coach access. The current authentication design requires individual Coach sessions for normal Coach operations. The shared Coach PIN is intended only for one-time personal PIN setup.

### Exact live change applied

The live function is now the three-argument signature:

```sql
public.auto_close_previous_attendance_registers(
  supplied_code text,
  supplied_role text,
  supplied_installation_id text
)
```

Its body:
- permits only `coach` or `senior` roles;
- requires a non-empty installation ID and a valid active installation;
- calls `public.get_authenticated_person_id(supplied_code, supplied_role, supplied_installation_id)`;
- rejects the request if no authenticated person is returned;
- then performs the existing previous-day register close loop, taking row locks, creating the attendance history snapshot before setting `closed_automatically = true`, and returning the number closed.

The function retains `SECURITY DEFINER` and `SET search_path TO ''`.

Privileges:
- `PUBLIC` execute revoked;
- `anon` and `authenticated` execute retained so the PostgREST RPC can be called, with authorization enforced inside the function.

The obsolete zero-argument overload was revoked and dropped. A live catalogue check confirmed exactly one overload remains and that it is `auto_close_previous_attendance_registers(text,text,text)`.

### Compatibility check

The existing personal-login flow in `js/auth.js` sets `currentAccessPIN = data.session_token` after successful personal PIN/passkey authentication, then calls `autoClosePreviousAttendanceRegisters()`. The attendance client passes that value as `supplied_code`, so the personal Coach session token is accepted by `get_authenticated_person_id`.

The legacy PIN screen in `js/pin.js` still holds the shared PIN in `currentAccessPIN`. The current `js/auth.js` flow calls `showPIN("senior")` only for the protected System Admin account; no `showPIN("coach")` call site was found in the current main-branch search. If the legacy screen is nevertheless invoked for Coach login, its auto-close housekeeping request will be rejected; the client catches the RPC error and does not abort login. Do not restore shared-PIN access to this RPC.

### Verification performed

- Live catalogue confirms exactly one overload remains.
- Live catalogue confirms the retained function has `search_path=""`.
- Live ACL confirms `anon` and `authenticated` can invoke the RPC; `PUBLIC` no longer has execute.
- A direct check using an invalid credential and invalid installation returned no authenticated person (`true` for the rejection assertion).
- No attendance rows, parent/child records, user accounts, or installation records were modified by this migration.
- No application source files or production deployment were changed as part of this database migration.
- Security advisor output still contains general RLS/no-policy and SECURITY DEFINER advisories. Those are separate findings and have not been waived by this change.

### Recovery / rollback notes

**Do not roll back by granting the old shared Coach PIN route.** That would reintroduce the security weakness this migration removes.

The safe recovery path is forward-fix: if legitimate personal-session attendance auto-close fails, inspect the live function definition, `get_authenticated_person_id(text,text,text)`, installation access, and the app's `currentAuthSessionToken` flow. Reapply the corrected function body through a new, uniquely named migration after testing.

The prior function body was not preserved in this change record before replacement. Therefore this document intentionally does not invent a rollback body. Before any rollback, recover the exact prior definition from a verified database backup or migration source, review it, and obtain explicit approval.

### Operational status

**Database guard applied; targeted catalogue and invalid-credential checks passed.**  
**Not yet a full release sign-off:** verify a genuine personal Coach login and Senior/Admin login in production, confirm prior-day attendance close behaviour and history snapshots, and confirm the legacy Coach PIN route is not used. No production app deployment was performed by this change.


### Exact current function definition (recovery copy)

This is the exact definition read back from the live database after the migration. Keep it with the migration record so the secured version can be restored if a later change damages it.

```sql
CREATE OR REPLACE FUNCTION public.auto_close_previous_attendance_registers(
    supplied_code text,
    supplied_role text,
    supplied_installation_id text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_register_id bigint;
    v_closed_count integer := 0;
BEGIN
    IF supplied_role IS NULL
       OR supplied_role NOT IN ('coach', 'senior')
       OR supplied_installation_id IS NULL
       OR btrim(supplied_installation_id) = ''
       OR public.verify_installation_access(supplied_installation_id) IS NULL
       OR public.get_authenticated_person_id(
            supplied_code,
            supplied_role,
            supplied_installation_id
       ) IS NULL THEN
        RAISE EXCEPTION 'Not authorised to close attendance registers';
    END IF;

    FOR v_register_id IN
        SELECT id
        FROM public.attendance_registers
        WHERE register_date < CURRENT_DATE
          AND submitted = false
          AND closed_automatically = false
        FOR UPDATE
    LOOP
        IF NOT public.create_attendance_history_snapshot(v_register_id) THEN
            RAISE EXCEPTION
                'Unable to create history for register %',
                v_register_id;
        END IF;

        UPDATE public.attendance_registers
        SET closed_automatically = true,
            updated_at = now()
        WHERE id = v_register_id
          AND submitted = false
          AND closed_automatically = false;

        IF FOUND THEN
            v_closed_count := v_closed_count + 1;
        END IF;
    END LOOP;

    RETURN v_closed_count;
END;
$function$;

REVOKE ALL ON FUNCTION public.auto_close_previous_attendance_registers(text, text, text)
    FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.auto_close_previous_attendance_registers(text, text, text)
    TO anon, authenticated;
```

To recover the secured state, execute the above definition and grants as a **new, uniquely named migration** after checking the live function signature and migration ledger. Do not use it as a reason to restore the former shared-Coach-PIN behaviour.


## Database & Access review — read-only snapshot (23 December 2026)

### Anonymous-executable SECURITY DEFINER functions

The live catalogue returned **114 public-schema SECURITY DEFINER functions executable by `anon`**. A static first-pass classification found:

- **100** contain a recognisable authorisation helper or check (for example personal identity, System Admin PIN, First Aider session, Coach age-group/register access, or Senior access-code verification).
- **10** were placed in a manual-inspection bucket because the initial pattern scan did not recognise their access model.
- **4** were placed in a possible read-endpoint/manual-inspection bucket.

The 14 exceptions were then inspected by reading their live definitions. Their observed access models were:

- Personal PIN login: validates the installation, checks per-installation lockout, verifies the named user's personal PIN, and issues a hashed two-hour session token.
- Coach season planner, attendance dashboard/history, and register opening: use Coach age-group/register access verification.
- Personal notification inbox/read: validate a live, unrevoked, unexpired session token against the installation and active user access; constrain records to that person and assigned role.
- Public retention policy: intentionally public read-only policy content and enabled retention-policy values.
- Installation initialisation: requires the configured download-code hash, enforces a five-failure lockout, and only initialises for an approved user without an existing active installation.
- Schedule creation compatibility wrapper: delegates to the secured v2 implementation.
- Session revocation functions: require possession of a correctly shaped session token and matching installation; they can only revoke the matching token.
- Legacy shared event-group wrapper: delegates to the overload that checks the Senior access code.
- Coach event-group update: checks Coach access to the requested age-group IDs before changing matching events.

No obvious unauthorised data-access path was identified in those 14 inspected definitions. This is a static review, not a live adversarial test of every function. The other 100 have passed the recognisable-gate screen but still need their individual helper semantics and data-scope checks sampled/verified before the database catalogue can be described as fully reviewed.

### Migration ledger duplicate names

The live migration ledger contains four migration names recorded twice under distinct versions:

| Migration name | Versions |
|---|---|
| `add_shared_coach_pin_personal_setup` | `20261118040354`, `20261118040421` |
| `grant_coach_push_dispatch_outbox_access` | `20261119142203`, `20261119142207` |
| `fix_club_communication_outbox_conflict` | `20261222070312`, `20261222070346` |
| `require_personal_session_for_attendance_auto_close` | `20261223120640`, `20261223120651` |

Distinct version IDs are what the ledger uses to identify applied migrations; duplicate human-readable names alone do not prove that the database is broken. The migration ledger stores version/name metadata, not the original SQL bodies, so this read-only check cannot establish whether each pair contains identical or intentionally successive SQL. **No ledger rows were deleted or edited.** Before further migration deployment, compare each pair with the corresponding repository migration files and reconcile any duplicate source files or tool retries without rewriting production history.

### Current conclusion

- Parent/child/role access remains separately marked complete; it was not reopened by this review.
- The attendance auto-close guard remains present and its exact live definition and recovery copy are recorded above.
- The 14 manually inspected functions showed explicit credential/session/access checks or an intentionally public read-only purpose.
- The remaining 100 are screened for recognisable gates, not yet individually certified.
- Duplicate migration names are documented; no production migration history was changed.
- This review made **no production data changes**.


## Follow-up finding — first-time personal PIN ownership (23 December 2026)

**Status: attention required; no production change made.**

The live app's current `js/auth.js` calls `public.complete_personal_pin_setup` for first-time personal PIN creation. The live function is `SECURITY DEFINER`, executable by `anon`, and:

- verifies the shared Coach PIN for the installation;
- selects an active, non-protected approved account by display name;
- requires that the account does not already have a personal PIN;
- creates the personal PIN credential and links that account to the installation.

However, this function does **not** prove that the person entering the shared Coach PIN is the owner of the named account, and it does not require a role assignment before creating the credential. The newer `setup_user_personal_pin` function does check for a Coach/Admin role, but the current browser login source calls `complete_personal_pin_setup`, not that newer function.

The shared Coach PIN is deliberately distributed for first-time setup. Therefore, anyone who knows it and can identify an active non-protected account that has not yet set a personal PIN could potentially claim that account first. This is an account-ownership gap in the onboarding flow, not a failure of the already-tested parent/child isolation.

A read-only count of live active non-protected accounts without a personal PIN returned:

| Role | Active accounts | Without personal PIN |
|---|---:|---:|
| Admin | 4 | 2 |
| Coach | 8 | 5 |
| First Aider | 3 | 1 |

Counts are by role assignment; dual-role accounts can appear in more than one row.

### Recommended remediation direction

Replace shared-PIN-only first-time setup with a per-account one-time setup credential issued/approved by an Admin (or an equivalent proof tied to the intended account). Validate and consume that credential atomically, bind it to one person and one installation, expire it, and audit success/failure. Keep the shared Coach PIN only if needed for a separate club-level purpose; it must not by itself establish ownership of another person's account.

This needs a coordinated database + Edge Function + browser login change and regression tests. It was **not** changed during this read-only review, to avoid locking out current users or breaking live sign-in without a tested replacement.

### Supporting checks

- `get_personal_pin_login_status(text)` is not executable by `anon` or `authenticated`; only `service_role` can call it. The name lookup in the current flow goes through the passkey Edge Function.
- `complete_personal_pin_setup(text,text,text,text)` is executable by `anon` and `authenticated`, and is the function called by the current browser setup flow.
- `setup_user_personal_pin(text,text,text,text)` is also executable by `anon` and `authenticated`, but it is not the current browser caller identified in `js/auth.js`.
- No account credentials or personal PIN values were read; only aggregate role counts were queried.
- No production data, users, credentials, or grants were changed by this finding.


## Follow-up review — elevated-role and Coach RPC gates (23 December 2026)

### System Admin / First Aider RPCs

The live catalogue contains 58 anonymous-executable SECURITY DEFINER functions whose definitions call the shared elevated-role verifier:

- **48** require the System Admin PIN.
- **10** accept either the System Admin PIN or a valid First Aider personal session token.

The helper `_verify_system_admin_pin(text)` uses the stored System Admin PIN hash, row-locks the credential record, enforces a five-failure / 15-minute lockout, audits outcomes, and explicitly refuses to treat a First Aider session token as a failed Admin PIN attempt. The separate `_verify_first_aider_session(text)` hashes the supplied token and requires an unexpired, unrevoked session, active user, active installation and active installation-user access, plus the `first_aider` role.

The 10 dual-role functions are the first-aid equipment / First Aider management operations. The other 48 inspected at the entry-gate level require the System Admin verifier. This is a gate-level review; the full row-scope and business-rule review of every Admin function remains a separate step.

### Coach and Senior RPCs

- Coach data functions identified in the catalogue use personal-session credentials and Coach-specific age-group/register assignment checks. Those checks require a 64-character session token, resolve it through `get_authenticated_person_id(...,'coach', installation)`, and compare requested age groups against the person's active assignments.
- Senior operations use the Senior access verifier. The shared Coach PIN is not accepted as a Senior credential.
- The two personal-PIN setup functions are the intentional exceptions that accept the shared Coach PIN. The current app calls `complete_personal_pin_setup`; the ownership gap in that function is recorded in the preceding section.
- `load_players` explicitly rejects non-token Coach credentials, resolves the personal Coach identity, and filters returned players to the Coach's assigned active age groups. Senior access returns the full active player list.

### Current database review position

The helper review provides evidence that the large anonymous-executable function count is not equivalent to anonymous data access: each reviewed class has an explicit Admin, First Aider, Senior, personal Coach, or installation/session gate, with a narrow public policy-read exception. However, the first-time PIN ownership gap is a genuine unresolved finding and keeps Database & Access at **Attention required** until the onboarding flow is redesigned and tested.

No production grants, function bodies, credentials, user records or attendance records were changed during this follow-up review.


## Follow-up review — table grants, RLS and function hardening (23 December 2026)

Live catalogue snapshot:

- **77/77** public tables have RLS enabled.
- **0** public tables lack RLS.
- **3** tables grant `anon` SELECT only: `age_groups`, `season_planner_periods`, and `seasons`. Each has a matching SELECT-only public-read policy. No anonymous INSERT, UPDATE or DELETE grant was found.
- **5** tables have effective direct privileges for `authenticated`: the three reference tables above plus `attendance_records`, `attendance_registers`, and `players`. The latter three have RLS enabled but **no policies**, so those direct grants do not create row access under RLS (default deny). They are an unnecessary privilege surface and should be considered for revocation after confirming no app path relies on direct table access; the current app is expected to use guarded RPCs.
- The Supabase security advisor reports 74 RLS-enabled tables with no policies. This is consistent with the catalogue: most data tables intentionally use RPC/service-role access rather than direct PostgREST table policies. The advisor finding is informational in this architecture, but the direct `authenticated` grants on the three data tables deserve cleanup consideration.
- All 114 anonymous-executable public SECURITY DEFINER functions inspected in the catalogue have `search_path=""`. No function in this set was missing a configured search path.

No table grants or RLS policies were changed during this review.


## Follow-up review — First Aider function scope and dynamic SQL screen (23 December 2026)

All 10 functions accepting either System Admin PIN or First Aider session were inspected as a class. The First Aider branch is limited to the First Aid module: volunteer records and age-group assignments, equipment bags, bag contents, equipment check dates, and the data required to administer that module. The First Aider session helper requires a valid personal session for an active First Aider account on an active installation with active installation access. These functions do not grant the First Aider role access to parent/child records or the wider System Admin controls.

The following nine anonymous-executable SECURITY DEFINER functions without one of the main role-helper markers were also reviewed:
- `authenticate_user_pin`: validates personal PIN against the selected active account, applies installation lockout, issues a random 2-hour session token stored as a hash, and returns only that account's assigned roles and age-group IDs.
- `create_season_planner_schedule`: compatibility wrapper delegating to the Senior-verified v2 function.
- `get_personal_notification_inbox` and `mark_personal_notification_read`: require a valid unexpired session and restrict notification rows to that person's recipient ID and assigned role.
- `get_public_retention_policy`: intentional public read-only policy endpoint.
- `initialise_installation`: requires the configured initial download code, applies a five-failure lockout, and only links an approved active account that does not already have an active installation.
- `revoke_personal_user_session` and `revoke_user_auth_session`: only revoke a session matching the supplied token hash and installation ID.
- `update_season_planner_event_group_shared`: compatibility wrapper delegating to the Senior-verified implementation.

A fresh catalogue-wide screen across all 114 anonymous-executable SECURITY DEFINER functions found:
- 114/114 have `search_path=""`.
- 0 definitions contain a dynamic SQL `EXECUTE` statement.
- 0 functions in this set are missing the configured search path.

This is a static definition review, not a live penetration test. The personal PIN ownership gap remains the principal unresolved database/access finding.


## Follow-up review — authenticated-only and PUBLIC EXECUTE grants (23 December 2026)

The current public-schema SECURITY DEFINER catalogue shows:

- **0** functions executable by `authenticated` but not by `anon`. The custom PIN/session architecture uses the same exposed RPC surface for these roles; the distinction is enforced inside each function's credential/session checks.
- Of the 114 anon-executable functions, **22** also have an explicit/default `PUBLIC EXECUTE` ACL entry. The other functions have narrower ACL entries.
- Those 22 functions still contain the reviewed credential/session checks; the PUBLIC grant is an unnecessary privilege-wide grant rather than proof that their protected work is unauthorised.
- No bulk grant changes were made. Before revoking PUBLIC, preserve the currently required `anon`, `authenticated`, and any `service_role` execution paths explicitly, then run RPC regression tests. This can be a separate least-privilege hardening migration after caller tracing.

The Supabase advisor's 114-function warning is therefore a catalogue of callable SECURITY DEFINER endpoints, not a count of 114 confirmed vulnerabilities. The current confirmed actionable issue remains first-time PIN account ownership; PUBLIC grants are a secondary hardening task.


## Duplicate migration live-effect checks (23 December 2026)

The duplicate migration ledger entries were not deleted or rewritten. The current live objects were checked to establish their present effects:

- **`grant_coach_push_dispatch_outbox_access`**: `coach_notification_outbox` currently has service-role SELECT and UPDATE access, with no anon or authenticated SELECT/INSERT access. The outbox is written by a database trigger. The dispatcher trigger remains attached to the outbox table. Its trigger function `dispatch_coach_notification_outbox()` is SECURITY DEFINER with an empty search path and cannot be executed directly by anon, authenticated or service_role.
- **`fix_club_communication_outbox_conflict`**: the current outbox has a unique constraint on `dedupe_key`; the `queue_club_communication_coach_push()` trigger inserts with `ON CONFLICT (dedupe_key) DO NOTHING`. The trigger is attached to `club_announcements` and only queues on publication. This confirms the live deduplication guard is present; it does not establish whether the two historical migration SQL bodies were byte-identical.
- **`require_personal_session_for_attendance_auto_close`**: exactly one secured three-argument RPC remains, with the live definition and recovery copy recorded above.
- **`add_shared_coach_pin_personal_setup`**: the live personal setup functions and current browser caller were inspected; the account-ownership gap is recorded above.

The repository's existing migration reconciliation record notes that most live migration history has no matching executable SQL file in canonical `main`. Therefore exact historical SQL comparison cannot be completed from the currently available canonical migration files alone. The live effects have been checked where possible; the missing source SQL must be recovered from deployment records, PRs or developer backups before any history reconciliation is attempted.


### Existing admin-issued migration-token mechanism checked

The database also contains `user_pin_migration_tokens` and two related routines:

- `issue_user_pin_migration_token` requires a Senior personal identity, confirms the actor has the Admin role, targets an active non-protected user without a PIN, and creates a hashed one-time token expiring after 24 hours.
- `complete_user_pin_migration` locks and validates that token, confirms the target account is active and linked to the supplied active installation, creates the personal PIN, and marks the token consumed.

These routines are **not currently executable by anon, authenticated or service_role**, so the existing app cannot simply switch to them without a coordinated grant and client/admin workflow change. They provide a useful existing pattern for the recommended ownership-safe onboarding flow, but were not enabled or changed.

A live aggregate check found three active non-protected accounts already holding personal PIN credentials and no active PIN-bearing accounts without a role assignment. This does not remove the setup ownership gap for the eight active accounts currently without a personal PIN.


## Follow-up review — personal identity helper call sites (23 December 2026)

All nine anon-executable SECURITY DEFINER routines containing `get_authenticated_person_id` were checked at their entry/role boundary:

- Attendance auto-close requires a Coach personal session or Senior identity and an active installation.
- One-off season event creation resolves Senior first, otherwise requires a personal Coach session and checks every requested age group against the Coach's assignments.
- Season rollover preview and rollover execution require an active Admin role after resolving the Senior identity.
- User access management, assignment saving, activation/deactivation and installation reset all resolve the Senior identity and independently require an active user with the Admin role before changing user/access records.
- Player loading rejects a non-session Coach credential and restricts Coach results to assigned active age groups; Senior access is separate.

No bypass was identified in these nine call sites. This review supports the helper-gate classification; it does not replace synthetic negative tests for expired/revoked/wrong-installation tokens.


### Current invitation UI confirmed

The current `js/senior.js` invitation screen asks the Admin to enter an initial installation access code and the shared setup PIN, then generates a message containing both values for the named user. It does not issue or include a per-account setup token. The current `js/auth.js` then calls `complete_personal_pin_setup` using the display name and shared Coach PIN.

This confirms the gap is present in the active invitation-to-setup path, not merely an unused legacy RPC. The existing Admin-issued migration-token routines are not called by the current UI and have no execute grants to the app roles. A proper fix therefore needs coordinated changes to the Admin invitation screen, personal login screen, RPC grants/validation and regression tests. No part of that flow was changed during this review.


## Final superseding disposition — 23 December 2026

This section supersedes interim review statements above that described the catalogue as unfinished solely because the anonymous grant and callable-function counts were non-zero, or that treated the intended two-stage PIN setup as an unaccepted account-ownership defect.

- The two-stage installation pass followed by the shared club setup PIN is the intended two-firewall onboarding design and is accepted by the system owner. No replacement invitation/token workflow is required for this review.
- The three anonymous grants have been individually identified as SELECT-only reference-data grants on `age_groups`, `season_planner_periods`, and `seasons`; no anonymous write grants exist.
- The 114 anonymous-callable SECURITY DEFINER functions are RPC endpoints in the custom PIN/session architecture, not 114 vulnerabilities. The documented credential/session gate families and the initially manual-inspection functions were reviewed. All 114 have an explicit empty search_path and the static scan found no dynamic SQL execution statements.
- The 77-table catalogue has zero tables without RLS.
- The three authenticated direct-grant observations on `attendance_records`, `attendance_registers`, and `players` are redundant privileges behind RLS with no policies, not current row access. Revoking them remains optional least-privilege hardening, not a confirmed vulnerability.
- The 22 PUBLIC EXECUTE grants remain a separately documented optional hardening candidate; no blanket permission change is required for this catalogue review.
- Duplicate migration-name pairs are documented with current live effects checked where possible. Migration history remains untouched.

The final catalogue review is recorded in [database-access-catalogue-review-2026-12-23.md](database-access-catalogue-review-2026-12-23.md). The dashboard baseline should report PASS when the live counts match the reviewed 77 / 0 / 3 / 0 / 114 baseline. Missing metrics remain Not verified, and count drift remains Attention required. The dashboard does not fingerprint function bodies; code or migration changes still require review.

**Final review disposition: Database & Access PASS against the reviewed 23 December 2026 catalogue baseline.** This is a scoped technical review, not a claim of complete penetration testing.
