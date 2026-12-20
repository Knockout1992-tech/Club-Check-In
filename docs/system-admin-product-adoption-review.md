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
