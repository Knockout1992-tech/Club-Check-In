# Follow-up privileged RPC review — 2026-12-21

## Scope and safety

Read-only inspection of selected public SECURITY DEFINER functions callable by the anon role. No RPCs were exercised, no credentials were tested, and no database objects, grants, policies, records, or production settings were changed.

## Findings

### 1. Installation initialisation — lockout key is caller supplied

Function: `public.initialise_installation(text,text,text)`

The function accepts `supplied_installation_id` from the caller and uses it as the key for `installation_access_attempts`. It applies a temporary lockout after five failed initial-download-code attempts for that ID.

The function also:
- Requires the configured initial download-code hash to exist.
- Compares the supplied code using `extensions.crypt`.
- Requires a matching active approved user name.
- Refuses to initialise a user who already has an active installation.
- Creates the installation and its initial user-access link only after those checks pass.
- Writes success/failure outcomes to the System Admin audit log.

**Risk to validate:** because the caller supplies the installation ID, a caller may be able to vary that value between attempts and obtain a fresh per-ID failure counter. This would weaken the intended five-attempt lockout if no independent rate limit exists at the API, edge, or network layer.

This is a potential rate-limit bypass, not evidence that the initial download code is known, that an installation has been fraudulently created, or that the function has been exploited.

**Recommended validation:** inspect the live client/API path and any gateway-level rate limiting. Confirm whether attempts are throttled by a stable source or global key in addition to the caller-supplied installation ID. Do not change the function until the full request path is understood.

### 2. Season-planner RPC wrappers — delegated checks present

Functions:
- `public.create_season_planner_schedule(...)`
- `public.update_season_planner_event_group_shared(...)` (shorter overload)

These SQL SECURITY DEFINER wrappers do not contain their own verifier call, but delegate to the corresponding longer implementation. The inspected implementations verify the Senior PIN before inserting or updating season-planner records.

**Assessment:** no missing authorisation check was identified in the inspected delegation path. The underlying implementation must remain protected if these wrappers are retained.

### 3. Public retention-policy RPC — public data endpoint

Function: `public.get_public_retention_policy()`

This returns enabled retention-policy fields and the singleton club-policy content. It has anon EXECUTE and no credential check.

**Assessment:** consistent with a public policy-display endpoint if the returned policy content is intended for public/parent access. Confirm that the singleton content contains only approved public-facing wording and no internal notes or personal data. No evidence of personal-data exposure was established by the function definition.

## Review method limitation

A text-based scan for common verifier names is a triage aid only. It can flag wrappers that delegate to guarded functions and can miss indirect checks or other authorisation patterns. It is not a substitute for manual review of each function and its call chain.

## Next actions

1. Trace the actual installation-initialisation caller and its API/gateway controls.
2. Confirm public retention-policy content is restricted to approved public text.
3. Continue manual review of remaining anon-executable SECURITY DEFINER functions, prioritising personal-data return paths and account/installation mutations.
4. Leave production grants, function definitions, and migration history unchanged pending explicit approval.

## Change boundary

Evidence-only report committed to the recovery branch. No production SQL or deployment was performed.
