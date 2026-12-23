# Database & Access catalogue review — 23 December 2026

**Supabase project:** `muxxlewtqhpckhoqeinn`  
**Review disposition:** Reviewed baseline accepted; no production permission changes made.  
**Scope:** Public-schema table/RLS catalogue, anonymous table grants, anonymous-callable SECURITY DEFINER functions, search_path configuration, and the documented custom PIN/session access model.

## Live catalogue evidence

A read-only query against the live database returned:

| Check | Live result | Disposition |
|---|---:|---|
| Public tables | 77 | Catalogue baseline |
| Public tables without RLS | 0 | Pass |
| Anonymous table grants | 3 | Reviewed, intentional |
| Anonymous write grants | 0 | Pass |
| Anonymous-callable SECURITY DEFINER functions | 114 | Reviewed by access-gate family |
| Such functions missing explicit search_path | 0 | Pass |
| Dynamic SQL execution statements in that function set | 0 | Pass |

The three anonymous grants are SELECT-only:

- `public.age_groups` — public reference data used by the application.
- `public.season_planner_periods` — public reference data used by the application.
- `public.seasons` — public reference data used by the application.

Each has a corresponding SELECT-only public-read policy. No anonymous INSERT, UPDATE or DELETE grant was found. These three grants are not vulnerabilities simply because the `anon` role can read the intended reference data.

## SECURITY DEFINER function review

The count of 114 is a count of callable RPC endpoints, not a count of confirmed vulnerabilities. The live catalogue confirms every function in this set has `search_path=""`. The static scan found no dynamic SQL execution statements.

The access-gate review was grouped by the actual authentication architecture:

- System Admin PIN-protected operations, including lockout and audit behaviour.
- First Aider personal-session operations, restricted to First Aid management.
- Coach personal-session operations, with active installation and assigned age-group/register checks.
- Senior-protected operations.
- Personal PIN login and session issuance/revocation.
- Personal notification read operations scoped to the individual session.
- Public retention-policy read-only endpoint.
- Installation initialisation and one-time setup routes.
- Compatibility wrappers that delegate to protected implementations.

The 14 functions initially set aside for manual inspection were inspected. Further targeted reviews covered the 58 elevated-role helper call sites, nine personal-identity call sites, the legacy Coach/Senior access-code helper group, and the additional session/public-read endpoints. No unauthorised parent/child data-access path was identified in this catalogue review. Parent/child/role isolation remains independently PASS under the synthetic and live API checks.

**Scope limitation:** This is a static catalogue and access-gate review, supported by targeted boundary checks. It is not a full adversarial penetration test or a line-by-line certification of every business rule and row mutation in every RPC. The 114 count must not be interpreted as 114 vulnerabilities.

## Table privilege observations

Three additional tables (`attendance_records`, `attendance_registers`, and `players`) retain direct privileges for `authenticated`, but RLS is enabled and there are no policies on those tables. Under the current RLS configuration, those direct grants do not provide authenticated row access. Application source inspection found no direct PostgREST table calls for these tables; normal operations use guarded RPCs.

A narrowly scoped grant-revocation candidate has been prepared separately, but it has not been applied or tested against a disposable PostgreSQL restore. It is optional least-privilege hardening, not a confirmed access vulnerability or a prerequisite for this reviewed baseline. No production grant change is recommended solely to reduce catalogue counts.

## Two-stage installation and personal PIN setup

The two-stage access arrangement is an intentional system design:

1. The initial installation access pass is the first access gate and links an approved active account to the installation.
2. The shared setup PIN is the second club-level gate for first-time personal PIN setup.
3. The user then establishes their own personal PIN, which is used for normal personal-session access.

This design was explicitly confirmed by the system owner as intentional. It is recorded as an accepted design choice, not an unreviewed defect to be replaced by a new invitation mechanism. The review does not claim either shared gate independently proves a person's civil identity; the controls are the club's chosen two-firewall onboarding model. No changes to this flow were made.

## Other recorded findings

- Four duplicate migration-name pairs remain in the live migration ledger. Their current live effects were checked where possible and documented. Ledger history was not rewritten.
- The 22 SECURITY DEFINER functions with PUBLIC EXECUTE remain a separate optional least-privilege hardening candidate. Their effective anon/authenticated/service_role paths must be preserved if that candidate is ever applied. No bulk ACL change was made.
- The three intended anonymous SELECT grants and 114 callable functions are documented catalogue entries, not automatic failures.
- No production data, grants, RLS policies, function bodies, user accounts, credentials, or installations were changed by this review.

## Dashboard status rule

The dashboard previously marked Database & Access as Attention required whenever any anonymous grant or any anonymous-callable SECURITY DEFINER function existed. That logic incorrectly treated reviewed, intentional entries as failures.

The reviewed baseline is now explicitly defined as:

- 77 public tables;
- zero tables without RLS;
- exactly three documented anonymous SELECT-only reference-data grants;
- zero SECURITY DEFINER functions missing explicit search_path;
- 114 anonymous-callable SECURITY DEFINER functions in the reviewed access-gate catalogue.

The dashboard should show **Pass** only when the complete live metrics match this reviewed baseline. Missing metrics must show Not verified. Any changed count must show Attention required so the changed catalogue is reviewed before acceptance. This is a review-status correction; it does not alter database access permissions.

## Final disposition

**Database & Access: PASS against the reviewed 23 December 2026 catalogue baseline.**

The pass means the recorded live catalogue matches the reviewed design and no structural RLS/search_path/anonymous-write issue was found in this scope. It does not mean that every possible attack has been disproven or that optional grant hardening has been deployed.
