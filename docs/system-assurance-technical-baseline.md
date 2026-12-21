# System Assurance — Technical Baseline

**Prepared:** 21 December 2026  
**Repository:** `Knockout1992-tech/Club-Check-In`  
**Scope:** Canonical Club Check-In PWA and its supporting Supabase / Cloudflare delivery path  
**Status:** Initial evidence-led baseline; read-only assessment. This document does not claim that the system is fully monitored, secure, backed up or recovery-tested.

## 1. Purpose

Establish the technical baseline for a useful System Assurance & Monitoring Centre.

The centre must answer, in plain language:

1. Is the application available and running the expected release?
2. Are authentication, permissions and parent/child data boundaries working?
3. Are the database, Edge Functions and background processes healthy?
4. Are notifications being queued and delivered?
5. Are backups recoverable, and has an isolated restore actually been demonstrated?
6. What needs attention, what evidence supports the finding, and what happened when it was last checked?

The dashboard should be simple. The checks and evidence behind it must be robust. A missing, stale or failed check must never be shown as a pass.

## 2. Scope and safety boundaries

- Canonical source: `Knockout1992-tech/Club-Check-In`.
- Do not change the Parent Portal application or its independent source. The existing release workflow mirrors the canonical Club Check-In runtime into the `club-check-in/` subfolder of `Knockout1992-tech/Club-Match-Availability`; that existing pipeline is a release dependency, not permission to modify Parent Portal.
- Do not introduce QHSE terminology.
- No production database, authentication, RLS, grants, retention, secrets, data or infrastructure changes are authorised by this baseline.
- Do not remove or weaken existing audit, privacy, erasure, retention, PIN, session, role or age-group safeguards.
- Do not expose PINs, tokens, hashes, service-role credentials, webhook secrets or personal data in assurance output.
- Run negative, destructive, recovery and boundary tests only against an isolated environment with synthetic records.
- Preserve the advanced privacy governance tools and their backend dependencies. They are not the main assurance dashboard.

## 3. Current system inventory

| Area | Evidence in canonical source / recent review | What is present | What is not yet demonstrated |
|---|---|---|---|
| PWA release identity | `js/config.js` | Application version constant; current source reads V1.5.4. | A dashboard control that compares the running client, canonical commit, production mirror and deployed release. |
| Service worker | `service-worker.js` | Versioned cache; network-first same-origin requests; cached fallback for offline use; push and notification-click handling. | Live worker/cache status, stale-client detection and an operational view of offline/error rates. |
| Browser diagnostics | `js/diagnostics.js` | In-memory diagnostic buffer capped at 100 entries, with a local debug panel and copy/clear controls. | Centralised, privacy-minimised diagnostics, retention, correlation and operational alerting. The inspected file does not upload these entries. |
| Authentication | `js/auth.js`, `js/pin.js`, `supabase/functions/club_checkin_passkeys/index.ts` | Personal PIN flow, passkey support, installation/user validation and session-related logic. | Synthetic negative tests for expired/revoked/wrong-installation sessions and continuous monitoring of authentication failures. |
| System Admin access | `js/retention-admin.js` and protected RPCs | Separate System Admin PIN/session flow; server-side verification is used by protected operations. | A complete isolated API-level abuse and lockout test suite; do not test invalid PINs against live credentials. |
| Database assurance | `js/security-overview-admin.js` and `get_system_admin_assurance` | Database catalogue snapshot for public tables, RLS state, anonymous grants and SECURITY DEFINER/search_path indicators. | A full evidence-backed assessment of effective privileges, policies, RPC callers, nested functions, views, triggers and Edge Function access. Catalogue counts alone are not a security verdict. |
| Security signals | `js/privacy-gdpr-admin.js`, `js/privacy-incident-admin.js` | Protected security-alert listing, high/critical attention queue, audit history and preserved advanced incident/governance workspaces. | Whole-system service health, check freshness, alert coverage and correlation between runtime failures and security signals. |
| Parent/child boundaries | Parent governance, family-sharing, player and PDM workflows; prior read-only review of relevant database routines | Access and family-management safeguards, subject search/export/erasure paths and audit dependencies exist. | A repeatable synthetic end-to-end matrix for parent ownership, shared family access, age-group scope, revocation, export and erasure. |
| Edge Functions | `supabase/functions/` | Functions include passkeys, coach push dispatch/subscriptions, fixture administration/creation/publication, parent governance, child management and public retention-policy reading. | Automated inventory of deployed versions/configuration, invocation health, latency/error rates and secret-presence checks without revealing secret values. |
| Push notifications | `js/notifications.js`, `coach_push_dispatch`, service worker | Coach push subscriptions, outbox-driven dispatch, attempt counts, processed timestamps, delivery error handling and stale-subscription revocation. | An operator view of pending/failed outbox work, oldest pending age, retry behaviour, dispatch failures and delivery outcomes. |
| Retention and audit | `js/retention-admin.js`, retention RPCs/tables and database scheduler | Retention policies, holds, run history, audit events and a scheduled retention job are present. | Proof that representative eligible records are processed correctly in a safe test environment, plus clear monitoring of missed/failed scheduled runs. |
| Backup and restore | Existing recovery documentation and backup workflow planning | Source and migration recovery work is underway; the selected Club Check-In backup retention approach is 30 days. | A verified database + Storage + configuration backup and a successful isolated restore. A successful source sync is not a database backup. |
| Build and release | `.github/workflows/syntax-check.yml`, `pdm-browser-tests.yml`, `sync-production.yml` | Syntax/type checks, PDM browser tests, canonical-to-production mirror sync and version checks. | A single release-health control that records source SHA, test results, mirror SHA and confirmed Cloudflare production deployment. |
| Operational administration | First-Aider Management, DUMMY Data Management, season planner and core club workflows | Existing club operational modules. | Safe synthetic end-to-end coverage and clear operational service indicators for critical workflows. |

## 4. Findings from the current implementation

### 4.1 Existing assurance is narrower than whole-system monitoring

The current Assurance RPC supplies a useful database catalogue snapshot. The existing UI turns several catalogue values into PASS or REVIEW indicators. In particular, anonymous grants and anonymous-executable SECURITY DEFINER routines are presented as review items, not as proof of a vulnerability. That distinction must be retained.

The Security landing page now loads the protected security-alert register and surfaces high/critical alerts. It is a focused alert view, not a health monitor for the entire application.

**Conclusion:** the current work is a foundation, not the completed assurance centre.

### 4.2 Browser diagnostics are local, not central monitoring

The inspected diagnostics module stores a maximum of 100 entries in a page-memory array and renders a local debug panel. It provides useful troubleshooting but is not a durable telemetry or monitoring service. No upload path was identified in that file.

**Risk:** browser-side errors can disappear when the page closes and cannot be treated as a complete operational record.

**Direction:** design a privacy-minimised, authenticated/controlled diagnostic ingestion route only after event fields, personal-data exclusions, retention, rate limits and access controls are specified.

### 4.3 Notification processing has measurable signals

The push dispatcher reads `coach_notification_outbox`, updates attempt/processed fields, records delivery errors and revokes expired subscriptions. This provides a concrete starting point for monitoring.

**Required indicators:** pending count, oldest pending age, failed/last-error count, attempt distribution, last successful dispatch and stale subscriptions removed. Avoid displaying message bodies, child names or push tokens in monitoring.

### 4.4 Release pipeline is traceable but not yet presented as assurance

The canonical source workflow runs checks and then syncs the Club Check-In runtime into the production mirror. For the System Admin PR #107 merge, the syntax/version workflow and PDM browser tests completed successfully. The canonical sync workflow also completed successfully.

The production mirror commit created by that sync is:

- Mirror commit: `fd52f0e0bd877861abe476509a584d70cfed5e51`
- Source commit recorded in its message: `16c76db95117fe5c2c0561324a47187fd5632176`

A read-only Cloudflare Pages check then confirmed the production deployment:

- Pages project: `rhrufc-mini` (production deployments enabled).
- Deployment: `4571c3bc-513c-40e1-beb9-3a03f5001df0`.
- Deployment URL: https://4571c3bc.rhrufc-mini.pages.dev
- Mirror commit deployed: `fd52f0e0bd877861abe476509a584d70cfed5e51`.
- Source commit recorded by the mirror: `16c76db95117fe5c2c0561324a47187fd5632176`.
- Cloudflare queued, initialized, cloned, built and deployed successfully; final deploy stage status was `success`.

This confirms the source checks, canonical-to-mirror sync and Cloudflare production deployment for PR #107. It is not an authenticated end-to-end acceptance test of System Admin on a club device, and it does not prove database backup/restore or runtime monitoring.

### 4.5 Backup and restore remain a material assurance gap

The selected backup retention policy is 30 days. Retention of backup artefacts is not proof of completeness or recoverability.

A complete recovery proof must include database roles/schema/data, Storage object bytes, required project configuration and Edge Function configuration, checksums, a second protected copy and an isolated restore with synthetic workflow tests. Do not use production as the restore target.

The previous migration recovery work reported 184 live migration records with non-empty SQL statements and two duplicate migration names with different SQL bodies. That reconciliation must remain a separate controlled workstream; do not assume the migration archive alone is a complete backup or a proven clean rebuild.

## 5. Proposed assurance control catalogue

The first dashboard should group controls into a small number of understandable areas. Each control has a technical definition behind it.

| Group | Control examples | Evidence source | Initial state |
|---|---|---|---|
| Application | Production URL responds; expected app version; service worker current; offline shell available | Cloudflare deployment metadata, release manifest, browser smoke test | Not yet integrated |
| Access & identity | Personal PIN flow; passkey flow; session expiry/revocation; role and age-group boundaries; System Admin PIN guard | Synthetic API/browser tests, auth/session tables and audit evidence | Partially implemented; full negative suite outstanding |
| Data protection | RLS enabled; effective grants; policies; SECURITY DEFINER checks; parent/child isolation; erasure safeguards | Database catalogue + reviewed function definitions + isolated tests | Partial inventory; full control verification outstanding |
| Backend services | Edge Function deployed; invocation success/error; latency; required configuration present | Supabase function metadata and safe health/invocation telemetry | Not yet integrated |
| Notifications | Outbox backlog; oldest pending; failed attempts; last dispatch; subscription health | `coach_notification_outbox`, subscription records and dispatch results | Data path exists; dashboard monitor not implemented |
| Scheduled operations | Retention schedule last run; completion; errors; expected next run; holds honoured | Scheduler metadata, run records and synthetic eligible test data | Job/history exists; end-to-end proof outstanding |
| Backup & recovery | Latest backup; verified files/checksums; off-device copy; Storage export; isolated restore result | Backup manifest and restore-test evidence | Not proven |
| Release & dependencies | Commit/version alignment; automated checks; mirror sync; deployed release; dependency health | GitHub Actions, mirror commit and Cloudflare deployment metadata | Pipeline exists; unified evidence view not implemented |
| Audit & findings | Alerts, security audit events, open findings, remediation and retest | Existing alert/audit records plus a small assurance findings store | Existing audit/alerts; assurance findings model not yet defined |

## 6. Result and evidence model

Use three simple dashboard states:

- **Pass** — the defined check ran successfully, within its freshness window, and the evidence supports the control.
- **Attention required** — the check failed, found a material issue, or detected an overdue action.
- **Not verified** — the check has never run, is stale, returned incomplete data or could not run.

Do not use a single green overall status if any critical control is unverified. The overview should show the number of controls in each state and the most important actions.

Every check record should retain:

- Stable control key and plain-language title.
- What is being checked and what a pass means.
- Result, severity and whether the check actually ran.
- Checked-at time, duration and freshness/expiry window.
- Evidence reference and a short safe summary.
- Source/version/environment tested.
- Failure reason and recommended next action.
- Previous result and trend.
- Manual review requirement where automated evidence is insufficient.

Do not store secrets, raw PINs, session tokens, push payloads, children's personal details or full sensitive database rows in assurance evidence.

## 7. Monitoring behaviour

Monitoring should be useful without becoming noisy:

- Run lightweight availability and release checks frequently.
- Run security/configuration catalogue checks on a scheduled cadence and after relevant deployments.
- Run synthetic authentication and parent/child boundary tests only in an isolated test environment.
- Monitor notification and scheduled-job records using aggregate counts and timestamps.
- Run backup verification after every backup and record isolated restore drills separately.
- Alert only on actionable failures, repeated failures or overdue critical evidence.
- Show last successful check and last attempted check separately.
- If a source is unavailable, show **Not verified** or **Attention required**, never zero findings.

The dashboard should refresh on demand and show the last update. Automated checks should have explicit schedules and timeouts; a dashboard page load must not launch expensive or destructive test suites.

## 8. Implementation sequence

1. **Complete the evidence map:** verify all check sources, permissions, RPCs, tables, Edge Functions, triggers, schedules and deployment signals. Mark gaps and confidence.
2. **Build the assurance data model and check runner:** read-only checks first, with consistent status, freshness, evidence and history. Do not create a second authentication system.
3. **Implement the first useful dashboard:** application/release health, database security snapshot, security alerts, notification queue health, scheduled-job status and backup/restore evidence.
4. **Add isolated synthetic tests:** authentication/session, role/age-group and parent/child boundaries, notification dispatch and retention safeguards.
5. **Add controlled telemetry:** only after privacy, security, retention and rate-limit design is reviewed.
6. **Prove recovery and release:** isolated restore, release SHA/version alignment and confirmed production deployment.
7. **Review usability:** keep the overview short; expose technical detail only when a control is opened.

## 9. Explicit exclusions for this phase

- No live database schema or privilege changes.
- No new production Edge Function or webhook.
- No browser telemetry upload.
- No production negative-PIN testing.
- No automated destructive retention or erasure tests.
- No secrets inspection or display.
- No Parent Portal application changes.
- No deletion of advanced privacy governance features.
- No claim of legal compliance or security certification.

## 10. Acceptance criteria for the first implementation

- Every displayed status is backed by a defined check and timestamp.
- Failed, stale and unavailable checks cannot appear as Pass.
- The overview covers the whole product, not just the privacy alert register.
- Findings link to evidence and a clear next action.
- Notification and scheduled-job health use real operational records.
- Backup status distinguishes retention, integrity, off-device copy and successful restore.
- Release status distinguishes source checks, mirror sync and confirmed production deployment.
- Sensitive data and credentials are excluded from evidence.
- Existing application workflows and safeguards remain unchanged.
- Changes are isolated, tested and reviewed before production rollout.
