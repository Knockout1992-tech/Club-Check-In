# System Admin — simple operational control centre

## Agreed purpose

System Admin is the practical control centre for the Club Check-In application. It protects the application, confirms that essential technical safeguards are working, and provides access to the small number of settings and records needed to administer the system.

It is **not** a full GDPR compliance-management system. The active experience must stay simple and top-to-bottom, with four main areas and no collection of separate navigation tabs.

## Agreed top-to-bottom structure

1. **System Overview** — overall application condition, security and assurance warnings, notification health, retention status, and backup/recovery evidence.
2. **Security & Data Protection** — application access and security monitoring, plus essential technical privacy and data safeguards.
3. **System Configuration** — notification configuration and club-specific administration/maintenance tools, including First-Aider Management and controlled DUMMY data cleanup.
4. **Records & Activity** — protected audit history of important security, system and administrator actions.

The current implementation is being reorganised to display these four areas vertically. Existing functional panels are retained within their new areas. Specialist tools open only when needed; there must not be a return to a seven-tab System Admin menu.

## Visual and technical constraints

- Keep the existing navy/blue styling, theme, CSS, cards, typography and established visual treatment unchanged.
- Do not redesign the app shell or move the main Club Check-In navigation.
- Reuse existing RPCs, tables, audit mechanisms, notification outbox/dispatch, retention jobs and authentication boundaries.
- Reuse the existing System Admin PIN/session. Do not create parallel authentication.
- Do not weaken RLS, role checks, PIN/session checks, retention safeguards or audit protections.
- Do not make production data changes, deploy, or enable Cloudflare previews without explicit approval.
- Keep Parent Portal out of scope except where existing shared safeguards must remain intact.

## Active scope: basic technical safeguards only

Keep the everyday System Admin experience limited to:

- Showing whether key application security checks and alert feeds are available.
- Reviewing security alerts and important access signals.
- Showing whether essential retention safeguards are configured and whether the latest recorded processing run completed.
- Providing essential data handling, deletion and retention protection controls.
- Showing whether notification delivery is healthy and where failures need review.
- Showing backup integrity, artifact retention and isolated restore evidence honestly.
- Keeping protected audit history available.

A configured control is not proof that it ran successfully. Missing, stale or incomplete evidence must remain **Not verified** or **Attention**, never be presented as a pass.

## Parked — detailed GDPR and compliance work

**PARKED — preserve, do not delete or expose in the everyday System Admin journey.**

Anything beyond basic technical safeguards and basic confirmation that they are configured/working is outside the active System Admin scope. This includes:

- DPIA workflows and detailed assessments.
- Records of processing activities and data-mapping registers.
- Supplier/processor registers and detailed supplier due diligence.
- International transfer assessments and safeguards registers.
- Broad GDPR compliance/control registers and compliance scoring.
- Detailed privacy governance, expanded case-management workflows and legal-decision tracking.

Existing specialist code, screens, database records, RPCs, migrations and audit history must be preserved. Do not drop tables, migrations, functions or records as part of this simplification. If a specialist route is removed from the everyday interface, retain it as parked functionality for a separately approved future decision.

## Existing functionality placement

| Existing capability | Agreed home |
|---|---|
| Whole-system assurance and status | System Overview |
| Backup and isolated restore evidence | System Overview |
| Security monitoring and alert review | Security & Data Protection |
| Essential privacy and retention safeguards | Security & Data Protection |
| Notification rules, recipients and delivery health | System Configuration |
| First-Aider Management | System Configuration |
| DUMMY data preview and controlled cleanup | System Configuration |
| Protected audit log | Records & Activity |
| Detailed GDPR registers, assessments and governance | Parked |

## Delivery approach

- Make changes in small, isolated commits on `refactor/system-admin-simple-four-section`.
- Keep the existing styling and CSS unchanged.
- Preserve working functions and move them rather than duplicating them.
- Add/update smoke tests for the four areas, existing protected routes and evidence failure states.
- Review every active entry point to ensure detailed GDPR/compliance workflows are not presented as everyday System Admin tools.
- Run the repository's relevant syntax and browser tests before opening a pull request.
- Do not merge or deploy without explicit approval.

## Backup and recovery evidence

The backup process is maintained in `Knockout1992-tech/Club-Check-In-Backups` and remains the authoritative source.

- Encrypted backup artifact retention: 30 days.
- Backup integrity: encryption/decryption verification.
- Recovery evidence must distinguish backup completion from successful isolated restore.
- The System Admin evidence feed uses the protected `system-admin-backup-evidence` Edge Function and must remain **Not verified** if the endpoint, secret or evidence is unavailable.
- A successful isolated PostgreSQL restore rehearsal does not prove a full replacement Supabase project rebuild, Auth/Storage recovery, Edge Function deployment/cutover or measured recovery time.

## Acceptance standard

An administrator should be able to open System Admin and read it from top to bottom:

- Is the application reporting any important problems?
- Are its essential security and data safeguards working?
- Are notifications and backup/recovery controls reporting correctly?
- Where are the small number of club-specific configuration tools?
- What important administrative or security activity has been recorded?

The interface should answer those questions without requiring the administrator to navigate a maze of tabs or manage a full GDPR compliance programme.
