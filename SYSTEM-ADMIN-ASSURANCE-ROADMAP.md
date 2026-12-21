# System Admin — practical assurance and operations roadmap

## Purpose

System Admin is the operational control centre for Club Check-In. It should let an authorised administrator understand the state of the whole application, see what needs attention, reach the existing management tools and verify that important safeguards are working.

This is an operational workspace, not a full GDPR compliance platform. Keep the existing visual design, navigation position, colours, CSS and established workflows unchanged while improving the evidence and usefulness behind them.

## Current System Admin areas to retain

The existing navigation is the foundation:

- **Overview** — one honest whole-system summary, with clear Pass / Attention / Not verified states and a last-checked time.
- **Security & Access** — authentication and role/access safeguards, security alerts, database/RLS signals and access-related audit activity.
- **Data** — club privacy information, personal-data handling, retention settings and retention holds.
- **Notifications** — notification rules, recipients, dispatch/outbox, delivery history, failures and queue backlog.
- **Recovery** — backup status, retention, integrity and evidence of a successful restore. A configured backup is not proof of recoverability.
- **Operations** — application/service health, connectivity, scheduled jobs, Edge Function failures, data-processing jobs and operational diagnostics.
- **Audit** — searchable, protected history of significant administrator and system actions.

Keep existing management pages and their safeguards. Improve their visibility and cross-linking rather than replacing them with parallel systems.

## Whole-system overview requirements

The Overview should be useful at a glance and should never imply that an unchecked area is healthy.

1. **Security and access:** show the latest verified checks, open security alerts, failed or unusual access signals where available, and the time/source of each check.
2. **Data and privacy safeguards:** show whether the essential personal-data controls and retention processes are available and whether any holds or unresolved requests need attention. Do not expose personal records in the overview.
3. **Notifications:** surface queued, overdue, failed and retrying notifications, with a route to the actual queue/history and a clear indication of whether delivery is blocked.
4. **Backups and recovery:** show the last successful backup evidence, retention coverage, integrity/verification state and latest restore-test evidence. Distinguish backup completion from restore success.
5. **Application and service health:** show current app version/release evidence, Supabase connectivity, Edge Function/service errors and scheduled-job status where reliable signals exist.
6. **Audit and administration:** show recent significant events and unresolved administrator actions, with protected drill-down to the audit log.
7. **Actionable attention list:** consolidate the items that need action, identify their source and age, and link directly to the existing management screen. Avoid duplicate alerts and dead-end dashboard notices.

Each indicator must identify its evidence source and last checked/updated time. If a source is missing, stale, incomplete or unavailable, show **Not verified** or **Attention**—never a reassuring zero or Pass. Avoid presenting raw catalogue counts as proof of a vulnerability without reviewing the relevant endpoint and intended access.

## Delivery approach

- Work in small, isolated changes on feature branches and pull requests.
- Preserve the current UI/CSS exactly. No restyling, navigation relocation or theme changes as part of this work.
- Reuse existing RPCs, tables, audit mechanisms, notification outbox/dispatch, retention jobs and authentication boundaries wherever possible.
- Do not create duplicate queues, registers, credentials or parallel authentication.
- Do not weaken RLS, role checks, PIN/session checks, retention safeguards or audit protections to make a dashboard easier to populate.
- Add tests for both positive evidence and unavailable/stale/error states.
- Do not change production data, deploy, or enable Cloudflare previews without explicit approval.
- Keep Parent Portal out of scope unless a separately approved change requires a verified integration.

## Prioritised practical work

### P0 — make the existing System Admin trustworthy
- Keep the current seven-tab navigation and existing visual presentation.
- Ensure every Overview status maps to a real, documented evidence source.
- Replace static “Not verified” placeholders only when a safe, reliable source and test exist.
- Make each Attention item lead to the existing page where it can be investigated.
- Confirm that notification dashboard alerts have a visible destination and cannot silently disappear.
- Keep the Recovery indicator unverified until the separate backup repository reports live telemetry into System Admin. Existing backup and isolated-restore evidence is recorded below.

### P1 — connect operational monitoring
- **Implemented on this branch:** connect notification queue and delivery health to Overview through a read-only, PIN-gated aggregate RPC; flag failed/overdue work and link directly to Notifications.
- **Merged in PR #122:** connect the Recovery panel and Overview to a protected, read-only Supabase Edge Function that reads the private backup repository's latest canonical backup run, encrypted artifact expiry, encryption/decryption verification steps and isolated restore rehearsal. The endpoint returns metadata only. It reuses the existing PIN-gated notification-health RPC; successful/failed PIN verification continues to be recorded by the existing credential verifier, but opening Recovery does not create a separate recovery-view audit event. Configure `BACKUP_EVIDENCE_GITHUB_TOKEN` as a Supabase Edge Function secret; use a fine-grained, read-only token limited to Actions and Contents read access on `Knockout1992-tech/Club-Check-In-Backups`. Never put it in app JavaScript. The function is not yet deployed.
- Connect app release/version, Supabase connectivity, Edge Function and scheduled-operation health.
- Add age/staleness thresholds and clear failure handling.
- Provide drill-down to existing Operations, Notifications, Recovery and Audit screens.

### P2 — close evidence and usability gaps
- Review role/access monitoring and significant audit events.
- Confirm retention run outcomes, holds and personal-data request safeguards are visible without exposing sensitive data.
- Test the full administrator journey for each Attention item, including mobile layout and error states, without changing the design.
- Maintain a short list of known limitations and next actions.

## Backup evidence feed setup

The `system-admin-backup-evidence` Edge Function requires one server-side secret: `BACKUP_EVIDENCE_GITHUB_TOKEN`. Create a fine-grained GitHub token scoped only to `Knockout1992-tech/Club-Check-In-Backups` with Actions read and Contents read permissions, then add it to the Supabase project's Edge Function secrets. Do not add it to GitHub Pages variables, `js/config.js`, source control or browser storage. The function calls the existing PIN-gated `get_system_admin_notification_health` RPC before reading GitHub. The underlying credential verifier records PIN verification outcomes in the existing security audit; no separate Recovery-view audit event is created. Deployment must keep JWT verification disabled only because this PWA uses the established System Admin PIN gate rather than a Supabase user session. No token or artifact contents are returned to the browser.

## Existing backup and recovery evidence

The backup process is maintained separately in `Knockout1992-tech/Club-Check-In-Backups`; it must be treated as the authoritative source, not as a missing capability.

- Canonical workflow: daily encrypted Supabase database backup at 03:15 UTC, with manual dispatch available.
- Retention: 30 days for encrypted GitHub Actions artifacts.
- Protection: AES-256 encryption, followed by a decryption/integrity verification before artifact upload.
- Latest backup evidence checked 21 December 2026: successful run [#30](https://github.com/Knockout1992-tech/Club-Check-In-Backups/actions/runs/50780645054).
- Latest isolated restore rehearsal checked 21 December 2026: successful run [#28](https://github.com/Knockout1992-tech/Club-Check-In-Backups/actions/runs/50785460210). This verifies the tested current-backup restore path into disposable PostgreSQL 17, not a full replacement Supabase project rebuild or application cutover.
- Known limitations remain: Auth/Storage platform data and project secrets are outside the database artifact; full clean-room bootstrap and measured RTO remain outstanding.

**System Admin integration status:** the live evidence feed is implemented in the merged app code but is not yet deployed. Until its server-side GitHub token is configured and the Edge Function is deployed and verified, the Recovery panel must remain **Not verified**. The endpoint reports only run metadata and health—not database URLs, encryption passphrases, artifact contents or personal data.

## Parked work — advanced GDPR/privacy governance

**Status: PARKED — intentionally deferred, not deleted.**

The following advanced work must be retained for a later, separately scoped decision. It is not part of the normal System Admin workflow or the current practical assurance delivery:

- Data mapping / records of processing activities.
- Processor and supplier registers.
- DPIA workflow and records.
- A broad GDPR compliance/control register.
- Expanded privacy governance and case-management workflows beyond the essential operational safeguards.

Existing specialist screens, code, database records, RPCs and audit history are to remain preserved unless a future, explicitly approved review decides otherwise. Do not surface this parked suite in the everyday Security workspace. When revisited, assess what the club genuinely needs, avoid duplicating existing records and keep club-owned legal decisions clearly separate from technical system evidence.

## Acceptance standard

System Admin is useful when an administrator can answer, without guessing:

- Is the application and its critical services operating?
- Are access and security safeguards reporting correctly?
- Are notifications being queued and delivered?
- Are data retention safeguards operating?
- Do we have verified backups and a tested recovery route?
- What needs attention, how long has it been outstanding, and where do I resolve it?
- What happened recently, and can I trace it in the audit history?

A green dashboard is not the objective. An honest, actionable and verifiable view of the whole system is.
