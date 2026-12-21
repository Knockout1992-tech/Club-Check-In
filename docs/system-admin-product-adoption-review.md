# System Admin and Club Adoption Review

## Purpose

Prepare Club Check-In as a reusable club-adoptable product. The product supplies the application shell, infrastructure and technical safeguards. Each adopting club remains responsible for completing its own organisational decisions, policies, contacts, approvals and operating procedures before it uses the system.

This is an application-readiness and ownership model, not a claim that installing the software makes a club GDPR-compliant. Each club must assess its own circumstances and obtain appropriate advice where needed.

## Scope and guardrails

- Repository: `Knockout1992-tech/Club-Check-In` only.
- Do not modify Parent Portal or its separate repository.
- Do not introduce QHSE terminology or processes.
- Do not remove tables, RPCs, policies, audit history, retention rules or stored privacy records as part of a UI simplification.
- Do not weaken technical safeguards or disable necessary privacy operations.
- No production database, authentication, RLS, retention-enforcement or data changes are authorised by this review.
- Keep existing workflows working until dependencies and replacement behaviour have been tested.
- Separate product-provided technical controls from adopting-club responsibilities.

## Initial implementation inventory

### System Admin shell

The System Admin shell and PIN/session handling are currently orchestrated from `js/retention-admin.js`.

Observed structure:
- Separate System Admin PIN, separate from the existing Admin PIN.
- Ten-minute in-memory System Admin session expiry.
- PIN verification and change flow.
- Four current navigation areas: Security, Assurance, Privacy settings and Operations.
- Security opens the Privacy & GDPR workspace.
- Assurance currently combines database assurance metrics with the central Ideas & Parked Work register.
- Privacy settings contains club policy content, retention rules, processing configuration and related controls.
- Operations contains First-Aider Management and DUMMY Data Management.

### Security and privacy modules

| File | Current responsibility observed |
|---|---|
| `js/security-overview-admin.js` | Database assurance RPC and metrics, security findings summary, Ideas & Parked Work and development hand-off |
| `js/privacy-gdpr-admin.js` | Privacy & GDPR workspace shell, governance/monitoring/incidents/compliance navigation and policy-related workspace presentation |
| `js/privacy-incident-admin.js` | Security/privacy signal monitoring, alert history, incident casework and compliance register operations |
| `js/personal-data-admin.js` | Personal-data request/search/export/erasure administration and safeguards |
| `js/retention-admin.js` | System Admin authentication/session, navigation, policy editor, retention rules/runs/history and audit access |
| `js/parent-governance.js` | Parent verification and parent access governance from Coach/Admin contexts; not part of the System Admin GDPR workspace |

### Database footprint

The live Supabase public schema contains dedicated product and privacy-related records, including:
- `privacy_compliance_register`
- `privacy_data_inventory`
- `privacy_dpia_register`
- `privacy_dpia_screenings`
- `privacy_incident_events`
- `privacy_incidents`
- `privacy_processing_inventory`
- `privacy_processors`
- `privacy_security_alerts`
- `personal_data_requests`
- `retention_policies`
- `retention_runs`
- `retention_holds`
- `retention_audit_log`
- `retention_policy_change_log`
- `system_admin_audit_log`
- `system_admin_credentials`
- `system_admin_ideas`

The migration history shows a substantial privacy/governance expansion on 18 December 2026, including incident/compliance centre, security signal detection, processor and DPIA registers, and alert rules. Earlier migrations added retention automation, data-request handling, erasure safeguards, audit records and retention holds.

This is evidence of a significant implementation footprint, not evidence that every feature is unnecessary. Each table/function must be mapped to its dependencies and operational purpose before any retirement decision.

## Product ownership model

### Supplied by Club Check-In

The product should provide and maintain:
- Secure authentication and session handling.
- Role and age-group access enforcement.
- Technical data isolation and access controls.
- Safe parent/child account and record management.
- Supported deletion, anonymisation and retention mechanisms.
- Security audit events and operational diagnostics.
- Technical incident signals and evidence capture.
- Privacy notice/policy configuration capability where the club needs it.
- Backup, restore and deployment controls.
- Clear configuration state and adoption checks.

### Completed and owned by each adopting club

The adopting club must make and document its own decisions, including as applicable:
- Its identity, responsible contacts and privacy contact details.
- Its purposes for using the application and lawful-basis decisions.
- Its own privacy information and communications to parents/guardians.
- Its retention periods and approval of any available configurable settings.
- Its internal process for handling rights requests and complaints.
- Its incident escalation and decision-making arrangements.
- Its assessment of whether a DPIA or other assessment is required.
- Its supplier/processor arrangements and any required agreements.
- Its internal authorisations, staff responsibilities and approval to go live.

The product must not present these club decisions as already completed or certified merely because a default value or sample record exists.

## Proposed System Admin direction

### Security

Keep this focused on protecting the running product:
- Authentication/session controls and access monitoring.
- Security audit trail and relevant alerts.
- Incident signal triage and evidence.
- Technical security configuration and findings.

Avoid making this the club's full privacy governance workspace.

### Assurance

Make this the product's evidence and readiness centre:
- Database access controls and RLS assessment.
- Authentication and authorisation testing.
- Application security checks.
- Parent/child data-boundary tests.
- Technical privacy/deletion/retention safeguards.
- Infrastructure and dependency checks.
- Backup and isolated restore evidence.
- Findings, severity, evidence, owner, remediation and retest.

A successful automated query is not itself a passing control. Distinguish Not assessed, In progress, Review required, Failed and Verified, and show the evidence and scope behind each result.

Keep Ideas & Parked Work available as a separate development register rather than presenting it as an assurance control.

### Club setup / privacy essentials

Reduce the prominent GDPR workspace to the small set of settings and checks the application genuinely needs:
- Club identity and contact details.
- Club-approved privacy notice/policy content.
- Essential retention configuration, with clear warnings before enabling enforcement.
- Essential data-request/deletion routes and audit evidence.
- A club adoption checklist showing which club-owned decisions remain incomplete.

Move wider governance registers and case-management tools out of the normal operating path. Preserve them in a documented, recoverable secondary area while the club decides whether it needs them.

### Operations

Keep club-specific operational administration such as First-Aider Management and DUMMY Data Management separate from security, assurance and club policy ownership.

## Adoption / handover experience

A future adopting-club setup should guide the club through:
1. Configure club identity and responsible contacts.
2. Review the supplied technical safeguards and access model.
3. Enter and approve its own privacy information.
4. Make and record its own data-use and retention decisions.
5. Confirm its own internal handling and escalation contacts.
6. Review supplier arrangements and any assessments it considers necessary.
7. Test account access, parent/child boundaries, deletion and recovery.
8. Record club approval and the date the system is authorised for use.

The interface should label each item as:
- Supplied and maintained by the product.
- Requires a decision/configuration by the club.
- Requires club evidence or approval.
- Technically verified by the product.

Do not describe the product as legally compliant or certify the club's compliance.

## Initial risks and unresolved questions

1. The System Admin Security area is currently a full Privacy & GDPR workspace, which blurs product security and club governance.
2. Assurance currently reports a narrow database snapshot and includes the Ideas & Parked Work register.
3. Retention rules are operational safeguards, not merely governance screens. Hiding or simplifying their UI must not silently change enforcement.
4. Parent/child erasure and anonymisation have complex shared-family and historical-record safeguards. These must remain protected.
5. Privacy incident monitoring may provide useful technical signals, but the club must own incident decisions and escalation.
6. The live database includes privacy/governance tables and functions. No database cleanup should occur until all callers, policies, triggers, scheduled jobs and audit dependencies are mapped.
7. The current System Admin PIN is time-limited in the client shell; the full server-side verification and RPC authorisation model still needs a dedicated security review.
8. The live database backup and isolated restore process must be evidenced separately from source-code and migration backups.

## Work plan

### Stage 1 — inventory and dependency mapping
- Map every System Admin screen, navigation entry, RPC, table, policy, trigger and scheduled job.
- Identify what is product-critical, club-configurable, club-owned governance, legacy/unused or uncertain.
- Record evidence and risk before proposing UI changes.

### Stage 2 — product boundary and IA
- Agree the lean Security, Assurance, Club setup/privacy essentials and Operations responsibilities.
- Design the adopting-club checklist and ownership labels.
- Move Ideas & Parked Work to an appropriate development/governance location without losing records.

### Stage 3 — safe interface simplification
- Reduce the prominence of club-owned governance workflows.
- Retain a secondary route to preserved advanced functionality.
- Keep essential privacy and data safeguards accessible.
- Do not change backend enforcement as a side effect of UI changes.

### Stage 4 — assurance and adoption verification
- Build evidence-led checks and an adoption readiness checklist.
- Test existing admin functions, user access boundaries, privacy workflows, retention safeguards and mobile layouts.
- Demonstrate backup and isolated restore.
- Provide a Cloudflare preview and reviewable pull request before merge/deployment.

## Acceptance criteria

- Existing live data and privacy history are preserved.
- No unreviewed database, RLS, authentication or retention changes.
- Every System Admin feature has an identified purpose, owner and dependency map.
- Club-owned governance is clearly separated from product-provided technical safeguards.
- A new club can identify exactly what it must configure, decide, evidence and approve before adoption.
- The product does not claim to complete or certify the club's legal responsibilities.
- Assurance findings are evidence-led and do not equate a successful check execution with a verified control.
- Existing operational workflows continue to work after any later UI changes.
- Changes are delivered through an isolated branch, tests and a preview before production release.

## Live database dependency checks completed in this review

Read-only inspection of the connected production database confirmed the following points. These observations are deliberately not treated as approval to change production:

- The public schema contains dedicated privacy/governance registers, personal-data request records, retention configuration/history/holds, System Admin credentials/audit and the Ideas register alongside the core club application tables.
- The migration history includes a concentrated set of privacy/GDPR governance additions on 18 December 2026, including the incident/compliance centre, security signal detection, governance registers, processor and DPIA records, and alert history. Earlier migrations added retention automation, personal-data request/erasure workflows, and audit/hold safeguards.
- Relevant live database routines include PIN-gated System Admin dashboard, privacy register, incident, alert, personal-data request/erasure, and retention operations. The inspected routines are marked SECURITY DEFINER and explicitly set an empty search_path. This is a useful hardening measure, but it does not replace reviewing grants, callers, the PIN guard and the data each routine can expose or change.
- The System Admin shell currently keeps the PIN in client memory and sets a ten-minute client-side expiry. Server-side verification is also performed by the RPCs; the full access model still needs a separate end-to-end test rather than assuming the client timer is the security boundary.
- Live triggers connect retention policy changes to an audit log and audit events to privacy/security signal capture. Personal-data request triggers also protect DUMMY identifier prefixes. These dependencies are a direct reason not to delete or casually disable the supporting tables/functions.
- A targeted query of policies for the privacy/retention/System Admin tables returned no rows. This result needs reconciliation against the existing assurance dashboard's RLS inventory and the live table flags before any conclusion is drawn; it is recorded as an investigation item, not a finding that RLS is absent.
- The public retention-policy reader is a separate no-argument routine and must be assessed as an intentional public configuration endpoint, including the exact fields it returns.

### Additional investigation required before any simplification

1. Enumerate all relevant functions, grants and effective EXECUTE privileges, including inherited PUBLIC grants; review each SECURITY DEFINER routine individually.
2. Reconcile RLS-enabled flags, policies and grants for every exposed table and view, especially the privacy/retention tables.
3. Map each frontend caller to its RPC and map each RPC to tables, triggers and scheduled jobs.
4. Inspect the retention scheduler/cron configuration and establish which retention actions are active in production.
5. Confirm the privacy alert trigger is useful as a technical signal without implying that the application makes the club's incident/breach decisions.
6. Confirm how club-specific policy content and retention defaults are seeded, edited, exported and reset for a new adopting club.

No production schema or data was changed during these checks.

### RLS and function privilege reconciliation

A follow-up read-only check resolved the earlier policy-query ambiguity for the selected System Admin/privacy tables:

- All 18 selected tables have RLS enabled.
- The selected tables currently have no row policies returned by `pg_policies`; this is consistent with a deliberately closed direct-table access model, provided the intended application access is through the audited RPC/Edge Function paths. It must be tested against real user flows before any policy is added or removed.
- The selected tables show no direct `anon` or `authenticated` table grants in the inspected role-grant view. `service_role` has narrowly varying table privileges; the exact grants must be preserved and checked against Edge Function callers.
- Many System Admin SECURITY DEFINER RPCs are executable by `anon` (and some by `authenticated`) at the database privilege layer. This is not by itself proof of unauthorised data access: the inspected functions commonly call `_verify_system_admin_pin` before reading or changing records. Nevertheless, this is a material review point because the RPCs are callable endpoints and must be tested with missing, invalid, locked-out and valid PINs, including direct API calls that bypass the interface.
- `get_public_retention_policy()` is intentionally executable without a System Admin PIN and must be verified to return only the public-facing retention information intended for parent-facing use.
- `run_retention_job(text)` is executable by `service_role` only in the inspected privilege check. This supports treating retention automation as a backend operational safeguard rather than a club-facing governance screen.

These checks strengthen the case for simplifying the interface while preserving backend safeguards. They do not constitute a full penetration test or approval of all RPC grants.

## Parent Portal privacy and data protection link review (read-only)

The separate Parent Portal repository `Knockout1992-tech/Club-Match-Availability` was inspected read-only because its footer links families to the shared privacy page. No Parent Portal files were changed.

### Link and shared page
- The Parent Portal footer links to the relative `policies/` route, which resolves to the shared `policies/index.html` page in that application/site repository.
- The same page is also linked from Club Check-In. Its introduction explicitly covers both Club Check-In and the Mini Section Parent Portal, so it is currently the shared club notice rather than a product-specific notice for either application.
- The page includes a privacy notice, acceptable-use policy, retention schedule, club responsibilities, suppliers/hosting, and review/contact information. This is more than a simple technical privacy explainer, but the overall content is appropriate as a club-owned notice if the club reviews and approves it.

### Important current adoption state
The live `club_policy_content` record currently identifies:
- Document owner: RHRUFC Club Committee.
- Approval status: `Working draft – for review by the club committee`.
- Draft notice: the committee must review and approve the notice before it is treated as formally adopted.
- Controller description: Rushden & Higham Rugby Union Football Club (RHRUFC).
- Privacy, rights and incident contacts: direct families to the club's usual official contact route.
- Review frequency: annually and when significant changes occur.

This is a useful adoption safeguard: the page is not currently claiming that the club has approved the notice. The adopting club must replace/confirm these values and record its approval before relying on the notice as its own.

### What is product-supplied versus club-owned on this page

**Product-supplied factual content that should remain accurate and be maintained with the software:**
- What the Parent Portal and Club Check-In actually collect and do.
- Parent PIN hashing, family-sharing invitation behaviour, passkey/Remember Me behaviour and session controls.
- Role/access behaviour and the technical safeguards used by the applications.
- Technical service categories and the current retention features exposed by the product.

**Club-owned content that must be confirmed by each adopting club:**
- Controller identity and contact route.
- Purposes and lawful-basis decisions, including whether legitimate interests applies to each described activity.
- Which records the club actually uses and why.
- Retention periods and any manual-review exceptions.
- Club responsibilities, incident escalation and rights-request handling.
- Supplier/processor arrangements, data locations and transfer safeguards.
- Approval status, owner, approval date and review date.

The static page currently contains substantive club assertions (for example, legitimate interests, committee responsibilities, rights handling, retention approach and supplier arrangements). Those must be treated as draft statements requiring club confirmation, not facts guaranteed by the product. The dynamic draft notice is therefore important and must not be removed merely to make the page look finished.

### Live retention configuration observed (read-only)
The current public policy page loads its retention schedule from the live `public_retention_policy` endpoint. The underlying live settings currently include:
- Attendance: 2 completed seasons beyond the current season; enforcement enabled.
- Match availability: 12 months after fixture date; enforcement enabled.
- Cancelled fixture responses: 12 months after cancellation; enforcement enabled.
- Parent/family links: 12 months after the account is no longer needed; enforcement enabled.
- Parent Portal security audit: 24 months; enforcement enabled.
- Archived players: 2 completed seasons; enforcement enabled.
- Invitation tokens: immediate cleanup after accepted, revoked or expired; enforcement enabled.
- Security logs: 12 months; enforcement enabled.
- First-aider volunteer and equipment records: enabled for tracking, but no automatic retention period/enforcement is configured.
- Personal-data request case records: 24 months; enforcement enabled.

These are live club-specific settings, not safe universal defaults for every adopting club. A new club must explicitly review and approve its own schedule. The public page currently does not display every configured policy key (for example, first-aider equipment and personal-data request case records), so the public schedule and admin configuration should be reconciled before adoption.

### Recommended Parent Portal treatment
- Keep a clear, easy-to-find `Privacy & Data Protection` link for parents and guardians. Do not remove it as part of simplifying System Admin.
- Keep one shared club-owned notice for both applications while they are operated by the same club and use the same data controller; make the two application scopes explicit.
- Present the page as club information, with a clear working-draft / approval state until the club signs it off.
- Separate product-generated descriptions of actual data handling from editable club decisions and legal statements. Use labels such as `Product information`, `Club decision required` and `Club approval outstanding` in the adoption workflow, not as legal conclusions on the public notice.
- Before another club adopts the product, provision a clean club-specific policy profile and retention configuration. Do not reuse RHRUFC's contact details, policy decisions or retention values as another club's defaults.
- Keep the public notice readable and proportionate. The full governance workflow does not need to be exposed to parents; parents need the current, approved notice and a usable contact route.

### Changes deliberately not made
No Parent Portal source, shared policy page, live policy content, retention settings, endpoint, database schema or production data was changed. This is a read-only assessment recorded as an adoption dependency for the Club Check-In review.


## RPC, trigger and scheduled-job dependency map — follow-up read-only review

The next dependency pass has confirmed the following live behaviour. This remains a documentation and inspection exercise only.

### Retention execution

- Active Supabase Cron job ID 2 runs as database role `postgres`, daily at `03:15` using `select public.run_retention_job('scheduled');`.
- `run_retention_job(text)` is a SECURITY DEFINER routine and its effective EXECUTE permissions are limited to the database owner and `service_role`; it is not executable by `anon`, `authenticated` or PUBLIC in the current privilege check.
- The job snapshots the current retention policies into `retention_runs`, records run outcomes in `retention_audit_log`, and honours active retention holds.
- The implementation performs several distinct operations, including deletion of aged individual attendance records and match-availability records, cleanup of accepted/revoked/expired invitation rows, deletion of eligible inactive parent access/family records after review conditions, anonymisation of closed personal-data request cases, and anonymisation of archived player/availability names. It preserves specified historical aggregates and relationships.
- Therefore the retention engine is not simply a generic “delete old data” switch. Any future productisation must make the club-specific schedule and enforcement state explicit, while preserving the engine, holds, run history, audit trail and safeguards.

### Trigger chain confirmed

The following enabled, non-internal triggers were found on the relevant live tables:

- `retention_policies.trg_retention_policy_audit` -> `audit_retention_policy_change()`.
- `system_admin_audit_log.trg_capture_privacy_security_signal` -> `capture_privacy_security_signal()`.
- `personal_data_requests.preserve_dummy_pdm_requester_name` and `preserve_dummy_pdm_subject_name` -> `preserve_dummy_identifier_prefix()`.

The first two establish the live policy-change -> audit -> security-signal chain. The personal-data request triggers protect dummy/test identifier prefixes. These should not be removed or bypassed during interface simplification.

### Function permissions and PIN checks

A targeted effective-privilege check was performed for the relevant SECURITY DEFINER routines.

- The System Admin PIN verifier `_verify_system_admin_pin(text)` itself is not executable by `anon`, `authenticated` or PUBLIC.
- The verifier records successful/failed/blocked attempts, resets failed attempts on success, and locks the System Admin credential for 15 minutes after five failed attempts.
- The majority of System Admin data and mutation RPCs are executable by `anon` (and some also by `authenticated`) at the database privilege layer, but their function bodies call the PIN verifier. This must be tested directly through the API with missing, incorrect, locked-out and valid PINs; a hidden UI or a client-side ten-minute session is not the security boundary.
- Two functions, `update_club_policy_content(text,jsonb)` and `update_parent_retention_review_period(text,integer)`, currently have effective EXECUTE permission for PUBLIC as well as `anon` and `authenticated`. Both check the System Admin PIN inside the function before updating. This is not evidence of an authentication bypass, but PUBLIC execution is broader than necessary and should be treated as a specific privilege-hardening candidate. Do not change grants until callers, deployment migration history and regression tests are checked.
- `get_public_retention_policy()` is executable by `anon` and `authenticated`, but not PUBLIC. It returns enabled retention policy fields and the complete `club_policy_content.content` JSON object. This is an intentional public-facing endpoint used by the policy page; the returned JSON must contain only information suitable for public display. Review every field in that JSON before adding private operational notes or internal-only configuration to it.
- `setup_system_admin_pin(text,text)` is executable by `anon` and `authenticated` and validates the separate senior access code before it can initialise a System Admin PIN. `initialize_system_admin_pin(text)` is not executable by those roles in the current effective privilege check. The setup path should be tested for one-time initialisation, invalid senior codes and concurrent attempts before onboarding is generalised.

### Frontend-to-RPC call sites confirmed

The current front-end modules call the following groups of database routines:

- `js/retention-admin.js`: `get_retention_admin_data`, `change_system_admin_pin`, `manage_retention_hold`, `update_retention_policy`, `update_parent_retention_review_period`, `set_retention_enforcement`, `run_retention_admin_check`, `update_club_policy_content`, and `get_system_admin_audit_log_page`.
- `js/privacy-gdpr-admin.js`: `get_privacy_gdpr_dashboard`, `list_privacy_security_alerts`, `list_privacy_incidents`, `list_personal_data_requests`, and `list_privacy_compliance_register`.
- `js/privacy-incident-admin.js`: alert history, incident/event creation and update, incident listing, compliance register updates, governance register listing and related save routines.
- `js/personal-data-admin.js`: personal-data request listing/search/detail/history, subject bundle retrieval, request creation/update, erasure preview/review/execution and response recording.

This confirms the existing screens are backed by separate functional workflows rather than one disposable GDPR module. The UI can be reorganised, but each RPC workflow must be classified as product-critical safeguard, club-operated workflow, optional governance tooling or legacy/uncertain before it is moved or retired.

### Outstanding checks

1. Run direct API tests for every PIN-gated RPC, including absent PIN, invalid PIN, locked credential, valid PIN, and attempts after session expiry. Confirm no routine relies on client-side state for authorisation.
2. Review the two PUBLIC-executable policy update routines and plan least-privilege grants through a tested migration only after confirming all legitimate callers.
3. Inspect the exact public policy JSON payload and confirm no internal-only information can be exposed.
4. Trace the setup PIN path, senior-code verification and one-time initialisation against the app's onboarding flow.
5. Reconcile each front-end RPC call with its function body, target tables, triggers and any Edge Function/service-role caller. This first pass is a call-site inventory, not yet a complete one-to-one dependency graph.
6. Verify the last successful scheduled retention run, its affected-row summary and failure history. Do not run the retention job manually as part of this review.
7. Keep all production data, RLS, grants, scheduled jobs and retention settings unchanged until the test plan is agreed and executed safely.


### Scheduled-run and public-policy payload verification

A read-only check of the five most recent retention runs found all five completed successfully in enforcement mode. The latest run was 20 December 2026 at 03:15 UTC (run 59). Its summary reported zero eligible/checked/affected records across the tracked retention actions. This is evidence that the scheduled job is completing, not proof that every retention pathway has been exercised with eligible test data.

The current public policy JSON contains club-specific ownership, approval state, draft notice, contact instructions, review wording and responsibility/access-role descriptions. The inspected payload does not currently include internal incident case notes, personal-data request records, PIN credentials or audit log entries. This is a useful separation, but the payload must be rechecked whenever new fields are added to the policy-content record because the public reader returns the complete JSON object.

The Security overview module also calls `get_system_admin_assurance` and uses `manage_system_admin_idea` for the Ideas & Parked Work workflow. This confirms that Ideas is a separate development register backed by a dedicated RPC and should be separated in the interface rather than treated as an assurance control.


## Parked-work record: advanced privacy governance workspace

**Proposed Ideas & Parked Work entry**

- **Title:** Optional advanced privacy governance workspace
- **Category:** compliance
- **Status:** parked
- **Priority:** normal
- **Purpose:** Preserve the existing advanced governance capability for clubs that need it, without making it part of the standard day-to-day setup or operation path for every adopting club.
- **Scope to retain and document:** DPIA screening/register, processing inventory, processor/supplier register, compliance register, incident case management, security alert history, personal-data request administration and associated evidence/history.
- **Product boundary:** Keep technical security signals, audit evidence, access controls and technical privacy safeguards active as product responsibilities. The parked status applies to the advanced club governance workspace and its workflows, not to the underlying safeguards or mandatory operational protections.
- **Reactivation conditions:** A club has a defined need and named owner; its controller/committee has agreed the relevant process; the workflow has been checked against the club's policies; and the feature has passed a technical/security review before being enabled.
- **Preservation rule:** Do not delete tables, RPCs, triggers, policies, migrations, records, audit history or retention behaviour merely because the corresponding screens are hidden. Keep the dependency map and reactivation notes with the product documentation.
- **Future adoption experience:** Show a concise explanation that the advanced tools are available when needed, rather than presenting an extensive compliance programme as a prerequisite for using the product.

### Current implementation state

This is a proposed parked-work item, not a completed removal. No advanced governance screen has been hidden or removed in this review. The live Ideas & Parked Work register already contains a separate item for club privacy and operational approval (ID 4); this proposed item is distinct and should not replace it.

The live `manage_system_admin_idea` RPC requires a valid System Admin PIN and writes an audit event when an idea is saved. No PIN was supplied for this session, so the live Ideas register has deliberately not been written through an alternate or unaudited route. Add the proposed item through the existing System Admin Ideas & Parked Work screen when an authorised administrator is signed in. This document preserves the exact title, category, status, priority and rationale in the meantime.

### Expanded front-end RPC and governance dependency inventory

A further source pass matched the current System Admin JavaScript call sites to the live public database function inventory. This improves the earlier call-site inventory, but it is still not a complete dependency graph for every indirect caller, trigger or service-role path.

**Direct call sites by module**

- `js/retention-admin.js`: `get_retention_admin_data`, `change_system_admin_pin`, `manage_retention_hold`, `update_retention_policy`, `update_parent_retention_review_period`, `set_retention_enforcement`, `run_retention_admin_check`, `update_club_policy_content`, `get_system_admin_audit_log_page`.
- `js/security-overview-admin.js`: `get_system_admin_assurance`, `manage_system_admin_idea`.
- `js/privacy-gdpr-admin.js`: `get_privacy_gdpr_dashboard`, `list_privacy_security_alerts`, `list_privacy_incidents`, `list_personal_data_requests`, `list_privacy_compliance_register`.
- `js/personal-data-admin.js`: `list_personal_data_requests`, `search_personal_data_subjects`, `create_personal_data_request`, `get_personal_data_request_detail`, `get_personal_data_request_history`, `get_personal_data_subject_bundle`, `preview_personal_data_erasure`, `record_personal_data_erasure_review`, `execute_personal_data_erasure`, `record_personal_data_response`, `update_personal_data_request`.
- `js/privacy-incident-admin.js` uses the shared privacy workspace action layer rather than direct `.rpc()` calls in that file. Its action identifiers include incident/event listing and saving, alert history and updates, compliance-register updates, governance-register listing, processing-activity saves, processor saves and DPIA saves. The corresponding database functions include `list_privacy_security_alert_history`, `update_privacy_security_alert`, `list_privacy_incident_events`, `add_privacy_incident_event`, `update_privacy_compliance_control`, `list_privacy_governance_registers`, `save_privacy_processing_activity`, `save_privacy_processor` and `save_privacy_dpia`. The shared action dispatcher and all callers still need tracing to complete the end-to-end map.

**Database privilege observation**

The live function inventory confirms that many System Admin `SECURITY DEFINER` RPCs have EXECUTE privileges for `anon` (and, for some functions, `authenticated`). The inspected functions generally perform `_verify_system_admin_pin(...)` internally before returning or changing protected data. This is not, by itself, proof of an authorization bypass; it means the PIN check is a critical server-side boundary and must be tested directly through the API, independently of the front-end session.

The two previously identified policy-update routines, `update_club_policy_content` and `update_parent_retention_review_period`, remain least-privilege review candidates because of their effective PUBLIC/anon/authenticated EXECUTE exposure. No grants or function bodies were changed. Do not revoke or alter privileges until every caller, intended public use and regression path has been confirmed.

**Still required before any screen is hidden**

1. Trace the shared privacy action dispatcher from each UI action to its exact RPC and parameter mapping.
2. For every PIN-gated RPC, test direct invocation with missing, invalid, locked-out, expired-session and valid PIN states; confirm that UI state alone cannot authorise the call.
3. Trace each RPC's table reads/writes, triggers, audit events and any Edge Function/service-role callers, including indirect calls.
4. Only then classify each screen/action as (a) technical safeguard to keep active, (b) club operational workflow to keep available, or (c) optional advanced governance UI to tuck away.
5. Preserve a discoverable route back to parked capability and verify no hidden workflow is still required by public policy rendering, retention enforcement, incident signal capture or other live app paths.

No production database objects, grants, RLS settings, retention policies, schedules, records or application screens were changed by this investigation.

### Shared privacy action-layer trace — first pass

The incident module does not call Supabase directly through `.rpc()`; it uses a small local wrapper `pgRpc(name,args)`. Tracing that wrapper confirms the following additional direct database calls in `js/privacy-incident-admin.js`:

- Monitoring: `list_privacy_security_alerts`, `get_privacy_gdpr_dashboard`, `list_privacy_security_alert_history`, `update_privacy_security_alert`.
- Incident casework: `save_privacy_incident`, `list_privacy_incidents`, `list_privacy_incident_events`, `add_privacy_incident_event`.
- Compliance register: `list_privacy_compliance_register`, `update_privacy_compliance_control`.
- Governance register: `list_privacy_governance_registers`.

The current JavaScript files inspected do not call `save_privacy_processing_activity`, `save_privacy_processor` or `save_privacy_dpia` directly. Those routines exist in the database/migration history, but their current UI caller has not been identified in this source pass. Treat them as potentially dormant or indirectly invoked until repository-wide caller tracing and live function dependency checks are complete; do not remove them.

This also sharpens the screen classification: alert monitoring, audit evidence and incident signal capture are technical security functions and must remain available even if the optional club-governance workspace is tucked away. Incident case administration and compliance-register editing are club governance workflows and can be considered for the parked area only after their operational dependencies and any legal/club process requirements are mapped.

### Live PIN-boundary inspection and migration-history check

A read-only inspection of the live definitions for the System Admin RPCs found that every function in the reviewed inventory (retention administration, privacy dashboard/alerts/incidents, personal-data requests/erasure, compliance/governance registers, audit access, assurance and Ideas) contains a server-side call to `public._verify_system_admin_pin(...)`. The reviewed functions are `SECURITY DEFINER` and many are executable by `anon`; therefore the internal PIN verification is the operative authorization boundary, not the EXECUTE grant alone.

The verifier itself has important side effects:
- A successful PIN check resets the failed-attempt counter and writes a successful `pin_verification` event to `system_admin_audit_log`.
- A failed check increments the counter and writes a failed event.
- Five failed attempts lock the System Admin credential for 15 minutes.
- A missing/unconfigured or currently locked credential is logged as blocked.
- A first-aider session token is deliberately excluded from counting as a failed System Admin PIN attempt.

Consequently, deliberately testing missing or invalid PINs against the live project would mutate security state, add audit events and could lock out the administrator. No such tests were run. The direct API tests remain outstanding and must be performed in an isolated test project with seeded credentials and controlled lockout cases, not against production.

The inspected erasure RPC illustrates why personal-data administration cannot be casually removed as if it were only a UI feature. Before deleting records it verifies the PIN, checks request type and duplicate execution, requires a current confirmed review, verified identity and authority, an allowed request status, and a deletion preview that honours retention holds. It then performs subject-specific deletion/anonymisation and writes a minimised audit event. This is a technical workflow with legal/club decision inputs; if hidden from normal navigation, it must remain recoverable and must not be disabled.

**Migration-history cross-check**

The live migration history shows a concentrated sequence of System Admin and privacy work, including:
- Retention framework, admin controls, enforcement schedule and four-digit System Admin PIN (14 November 2026).
- Central security audit, audit reader, retention holds and personal-data request/erasure safeguards (15–16 November).
- Retention enforcement for personal-data case records (19 November).
- System Admin assurance and Ideas register, privacy incident/compliance centre, security signal detection, governance/processing/processor/DPIA registers, and alert history (18 December).

This confirms the advanced workspace is backed by a substantial, recently evolved database feature set rather than an isolated page. Migration history is evidence of the intended change sequence, but does not replace inspection of the current live function definitions or prove every historical migration is represented in the current branch exactly as deployed.

**Current security conclusion**

- Positive evidence: every reviewed System Admin RPC checks the PIN server-side; the verifier records attempts and enforces a temporary lockout; the erasure execution path has additional workflow safeguards; `search_path` is pinned on the inspected SECURITY DEFINER routines.
- Not yet proven: resistance to direct API misuse in all missing/invalid/locked/expired-session cases; complete function-by-function table and indirect-caller map; correctness of every Edge Function/service-role path; and behaviour under concurrent lockout attempts.
- No production PIN attempts, writes, grant changes, RLS changes, retention changes, schedule changes or data modifications were made.

### Live RPC-to-table dependency map — direct references

A read-only scan of the current live PostgreSQL function definitions extracted direct relation references for the reviewed System Admin RPC families. This is a source-level dependency map, not a complete runtime call graph: it does not automatically expand nested function calls, trigger effects, dynamic SQL, views, or Edge Function/service-role calls. Some regex matches are local variables or SQL constructs and were excluded from the summary below.

**Security and audit foundation**
- PIN verifier and credential management: `system_admin_credentials`, `system_admin_audit_log`.
- Ideas register: `system_admin_ideas`, `system_admin_audit_log`.
- Assurance: reads catalog/information-schema metadata and `system_admin_audit_log` / `system_admin_ideas` to build assurance summaries.
- Security alert detection and review: `system_admin_audit_log`, `privacy_security_alerts`.

**Privacy governance and incident workspace**
- Dashboard: `privacy_incidents`, `privacy_compliance_register`, `personal_data_requests`, `privacy_processing_inventory`, `privacy_processors`, `privacy_security_alerts`, `retention_holds`, `system_admin_audit_log`.
- Incident cases/timeline: `privacy_incidents`, `privacy_incident_events`, `system_admin_audit_log`.
- Alert review/history: `privacy_security_alerts`, `system_admin_audit_log`.
- Compliance register: `privacy_compliance_register`, `system_admin_audit_log`.
- Governance registers: `privacy_dpia_register`, `privacy_processing_inventory`, `privacy_processors`.
- Additional live governance RPCs found in the database, beyond the direct UI call list: `save_privacy_data_inventory` writes `privacy_data_inventory`; `save_privacy_dpia_screening` writes `privacy_dpia_screenings`; `save_privacy_dpia` writes `privacy_dpia_register`; `save_privacy_processing_activity` writes `privacy_processing_inventory`; and `save_privacy_processor` writes `privacy_processors`. Their current front-end callers remain to be identified.

**Personal-data request and erasure workflows**
- Case register/history: `personal_data_requests`, `system_admin_audit_log`.
- Subject search/export: `players`, `match_parent_access`, `match_parent_family_members`, `match_submissions`, `match_availability`, `attendance_records`, `age_groups`, plus audit records.
- Erasure preview/execution: the same subject and attendance records, family-sharing tables (`match_parent_families`, `match_parent_family_invitations`, `match_parent_family_invites`, `match_parent_family_members`), `personal_data_requests`, `retention_holds`, and `system_admin_audit_log`.

**Retention and public policy**
- Admin retention views and controls: `retention_policies`, `retention_holds`, `retention_runs`, `retention_policy_change_log`, `system_admin_audit_log`, `system_admin_credentials`, `club_policy_content`.
- Public policy reader: `club_policy_content`, `retention_policies`.
- Scheduled retention engine: `retention_policies`, `retention_runs`, `retention_holds`, `retention_audit_log`, `system_admin_audit_log`, and operational subject tables including `players`, `match_availability`, `attendance_records`, `match_submissions`, `match_parent_access`, family-sharing tables, `personal_data_requests`, `installation_access_attempts`, and season/fixture tables.

**Implication for UI separation**

The advanced governance pages are not isolated from the rest of System Admin: the dashboard aggregates counts from incident, compliance, request, processing, processor, alert and retention-hold tables; security alerts are generated from the central audit log; and the personal-data erasure workflow directly affects core parent, child, attendance and availability records. The safe separation must therefore be by user-facing workflow and navigation, not by disabling or removing shared database objects.

Before hiding any module, confirm whether its underlying RPCs are still called from any other screen, public page, Edge Function, scheduled job or operational workflow. In particular, keep the public policy reader, PIN verifier, audit capture, alert generation, retention engine, retention holds and technical erasure protections independent of whether optional governance screens are visible.

### Public policy Edge Function dependency — live source inspected

The active Supabase Edge Function `public_retention_policy` (version 8, `verify_jwt=false`) was read directly from the live project. It accepts GET/OPTIONS only, uses the service-role key server-side, and returns:
- Enabled rows from `retention_policies` (policy key, record type, retention value/unit, action and enforcement-enabled flag).
- The complete `content` JSON object from the singleton `club_policy_content` record.

The response is configured with `Cache-Control: no-store`; errors return a generic failure message. The function does not expose personal-data request cases, incident records, PIN credentials or audit log entries in the inspected implementation. However, because it returns the full policy-content JSON, every field added to that record is part of the public response and must be reviewed before saving.

This endpoint is a live dependency of the shared public Privacy & Data Protection page used by both Club Check-In and Parent Portal. It must remain active and accurate if the System Admin policy editor is moved or tucked away. The public page must continue to receive the approved club notice and published retention schedule; hiding the editor must not disable or alter this read path. No Edge Function or Parent Portal source was changed.


### Runtime dependency cross-check — triggers, scheduled work and Edge Functions

A further read-only catalog query cross-checked the privacy/System Admin table inventory against enabled triggers, database views and scheduled jobs:

- Four non-internal triggers were found on the reviewed tables. The two triggers on `personal_data_requests` call `preserve_dummy_identifier_prefix()`; the trigger on `retention_policies` calls `audit_retention_policy_change()`; and the trigger on `system_admin_audit_log` calls `capture_privacy_security_signal()`. All four were enabled in the live catalog.
- The query did not identify any database views or materialized views depending on the selected privacy/System Admin tables. This is a catalog dependency result, not proof that no application, dynamic SQL, Edge Function or external integration reads those tables.
- One active matching Cron job was found: job 2 runs `public.run_retention_job('scheduled')` daily at 03:15 UTC as database role `postgres`. This reinforces that retention enforcement is a live backend process and must not be coupled to whether its admin screen is prominent or visible.
- The connected Supabase project currently lists 15 active Edge Functions, all configured with `verify_jwt=false`. That setting alone does not establish public access or an authentication bypass: the function code may implement its own authorisation. The direct System Admin/public-policy dependency identified in this review is `public_retention_policy` (active version 8), which is deliberately used by the public Privacy & Data Protection page. It must remain available and its response fields must be reviewed whenever policy content changes.
- The remaining Edge Functions serve other application areas (including parent/family, fixture/submission, passkey and coach-push workflows). They are not System Admin screens and are not candidates for removal as part of this review. Their custom authorisation and service-role use require their own endpoint-specific security review; the global `verify_jwt=false` setting must not be treated as a blanket assurance.

### Dependency classification and safe UI boundary

The evidence now supports the following separation:

| Capability | Product treatment | UI treatment |
|---|---|---|
| PIN verification, lockout, audit events and System Admin session controls | Preserve as security-critical | Keep in Security |
| Security audit signal capture and alert history | Preserve technical signal/evidence path | Keep triage visible; label club incident decisions as club-owned |
| Retention policies, holds, scheduled engine, run/audit history | Preserve operational safeguards and history | Keep essential settings/status accessible; do not imply the screen controls whether backend safeguards exist |
| Parent/child search, request, export, erasure and anonymisation safeguards | Preserve protected workflows and evidence | Keep an essential, controlled route; do not bury or disable the safeguards |
| DPIA screening/register, processing inventory, processor register, compliance register and extended incident casework | Preserve records and backend capability pending dependency review | Candidate for a secondary “Advanced governance” area, not the default daily workflow |
| Ideas & Parked Work | Preserve as development register | Separate from Assurance; retain its existing audited PIN-gated save route |
| First-Aider and DUMMY Data Management | Preserve operational capability | Keep under Operations |

This is a proposed information-architecture boundary, not an implementation change. No screens, RPCs, tables, triggers, grants, schedules, Edge Functions or records were changed.

### Remaining checks before implementation

1. Complete a call-site-to-function inventory for the System Admin shell and identify any inline or dynamically constructed RPC names not captured by static searches.
2. Trace the less-used governance save/list RPCs and their table dependencies, including any indirect calls through shared helper functions.
3. Review the public retention Edge Function response contract against every field in the live `club_policy_content` record and the public policy page's rendering logic.
4. Reconcile the product's current assurance dashboard with the full RLS/grant inventory, rather than extrapolating from the selected 18 tables.
5. Test the PIN boundary and sensitive RPCs in an isolated environment. Do not deliberately submit invalid or missing PINs against production because the live verifier writes audit events and can trigger lockout.
6. Before moving any advanced screen, create a separate feature branch and map all navigation, event handlers, CSS dependencies, lazy-loaded scripts and RPC call paths. Keep the current screens reachable in the preview until regression tests pass.


### Frontend RPC reconciliation — current `main` source

A fresh static scan of the five System Admin JavaScript modules on `main` identified the following direct RPC call families. This confirms the earlier inventory and resolves the dynamically selected governance-save RPC:

- `retention-admin.js`: `get_retention_admin_data`, `change_system_admin_pin`, `manage_retention_hold`, `update_retention_policy`, `update_parent_retention_review_period`, `set_retention_enforcement`, `run_retention_admin_check`, `update_club_policy_content`, `get_system_admin_audit_log_page`.
- `security-overview-admin.js`: `get_system_admin_assurance`, `manage_system_admin_idea`.
- `privacy-gdpr-admin.js`: `get_privacy_gdpr_dashboard`, `list_privacy_security_alerts`, `list_privacy_incidents`, `list_personal_data_requests`, `list_privacy_compliance_register`.
- `privacy-incident-admin.js`: `list_privacy_security_alerts`, `get_privacy_gdpr_dashboard`, `list_privacy_security_alert_history`, `save_privacy_incident`, `update_privacy_security_alert`, `list_privacy_incidents`, `list_privacy_incident_events`, `add_privacy_incident_event`, `list_privacy_compliance_register`, `update_privacy_compliance_control`, `list_privacy_governance_registers`. Its `savePrivacyGovernanceRecord` helper selects one of three save routines by the active register tab: `save_privacy_processing_activity`, `save_privacy_processor` or `save_privacy_dpia`.
- `personal-data-admin.js`: `list_personal_data_requests`, `search_personal_data_subjects`, `create_personal_data_request`, `get_personal_data_request_detail`, `get_personal_data_request_history`, `get_personal_data_subject_bundle`, `preview_personal_data_erasure`, `record_personal_data_erasure_review`, `execute_personal_data_erasure`, `record_personal_data_response`, `update_personal_data_request`.

The live database routine inventory also contains older or otherwise unmatched candidates: `save_privacy_data_inventory`, `save_privacy_dpia_screening` and `list_privacy_governance_records`. They were not found as direct call names in the five current System Admin modules. This does not prove they are unused: before retirement, search the entire repository, migration history, other modules, external clients and indirect SQL/function callers. Keep them intact meanwhile.

The routine inventory shows many System Admin SECURITY DEFINER functions are executable by `anon` at the Postgres privilege layer, and a subset by `authenticated`. This is an exposed RPC surface, not proof of unauthorised access: the reviewed application calls supply a System Admin PIN and prior inspection found server-side PIN checks in the relevant routines. The required next security step is isolated direct-API testing of every sensitive read/write path, not blanket grant revocation. The public policy reader is the deliberate exception. Preserve the previously identified least-privilege review candidates and resolve callers and regression coverage before any grant changes.

Static call-site extraction has limits: it cannot prove runtime reachability, inspect every dynamically assembled name, or discover external clients and indirect calls. Treat this as a current-source map to validate during implementation, not a complete call graph.
