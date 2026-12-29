# Club Notification Centre Rebuild

**Status:** Active design and implementation record  
**Owner / merge authority:** Club owner (user)  
**Working rule:** Changes are proposed through PRs. No automatic merge, no merge by the implementation assistant, and no production deployment without explicit owner approval.

This is the durable project record for the notification rebuild across:

- **Club Check-In** — staff, coaches, first-aiders and administrators.
- **Club Portal** — parents and authorised family members.

Update this document in every notification PR. At the end of each PR record its tests, evidence, outstanding risks and the next PR number/scope. At the start of each continuation, inspect this document and the latest PR status before changing code.

## 1. Product outcome

Build a proper notification experience, not just a settings screen and a small bell dropdown.

The rebuild separates three connected areas:

1. **Notification Centre (recipient experience):** a full-page inbox with unread state, filters, useful history, clear categories and links that take the recipient to the relevant part of the app. The header bell remains a compact preview and entry point.
2. **Notification Preferences (recipient controls):** understandable category/channel preferences, device/subscription status and quiet-hours controls where supported. Do not expose controls for channels that are not implemented.
3. **Notification Administration (club controls):** concise overview, rules and routing, channels/devices, delivery activity and global settings. Show operational health and failures without turning the page into a long technical dump.

Keep the existing app visual language. Prefer compact layouts, clear contrast, progressive disclosure and minimal scrolling. Do not redesign unrelated app areas.

## 2. Audited current state (24 December 2026)

### Club Check-In

- A header notification bell exists in `js/notification-inbox.js`. It is a compact panel, not a full recipient centre. It supports read/unread and mark-all-read, and routes notifications to existing app sections.
- Personal inbox access uses `get_personal_notification_inbox` and `mark_personal_notification_read`, authenticated by the existing personal session token plus installation ID. The latest installation-access migration checks the active account, installation and person-to-installation link.
- System Admin has a separate PIN-authenticated inbox RPC.
- Notification administration exists in `js/notification-management.js`; it manages rules and history but is not a complete recipient preference/device centre.
- Existing database foundation includes `notification_rules`, `notification_events`, `notification_deliveries`, `notification_rule_audit` and `notification_global_settings`. The delivery table has channel, recipient, status, attempts, schedule, error and read timestamp fields.
- Coach Web Push is a separate existing pathway in `js/notifications.js`, `service-worker.js`, `coach_push_subscriptions` and `coach_notification_outbox` / dispatch Edge Functions. Preserve it; do not break or silently replace it.
- Existing categories include coach, admin, security, privacy and first-aid. Existing global quiet hours are 21:00–08:00 Europe/London (confirm current live value before any change).

### Club Portal

- Portal is a separate application in `Club-Match-Availability`; it currently has club announcements, unread announcement indicators and deep links, but no parent push subscription flow or parent notification centre.
- Parent announcements are loaded through `parent_home`. Read state is stored in `club_announcement_reads` and written through the same Edge Function using `parent_name` + `parent_pin`.
- `parent_home` authenticates the parent PIN server-side on each request. It does not issue the same persistent personal session token used by Check-In.
- The Portal service worker `sw.js` currently handles the app shell/cache only; it has no push or notification-click handlers.
- The existing Home Screen install guidance must remain. Push support must not be described as universally requiring installation: iOS/iPadOS web push requires an installed Home Screen web app on supported versions; supported Android/desktop browsers can support web push without installation.

### Shared Supabase project

Both apps use project `muxxlewtqhpckhoqeinn`. The live schema currently contains the Check-In notification tables, coach outbox, parent accounts, announcements and announcement reads. A shared notification data model is possible, but authentication and recipient scoping must remain distinct and enforced server-side.

## 3. Non-negotiable security and delivery rules

- Never trust a browser-supplied parent ID, family ID, person ID, role or age-group membership as proof of identity or entitlement.
- Parent notification registration and inbox operations must authenticate the parent using the established PIN verification path or a separately reviewed secure session/token mechanism. Do not store raw PINs or PIN hashes in notification records, browser storage, push payloads or logs.
- Parent notifications must be scoped to the authenticated parent account. Family sharing must follow the existing family-membership rules and must not expose unrelated families or children's information.
- Staff/coach notifications must continue to use authenticated Check-In sessions and the existing assigned-role/age-group access checks.
- System Admin functions remain separately PIN/session protected.
- Store minimal content in push payloads. Avoid children's names, sensitive attendance details or other unnecessary personal data in lock-screen notifications. Push should prompt the recipient to open the authenticated app for details.
- Use idempotency/deduplication keys. Retries must be bounded and observable. Revoked/invalid device subscriptions must be deactivated safely.
- Quiet hours and user preferences must be applied consistently; protected critical/security events may have explicit, audited exceptions.
- Read/unread state belongs to the recipient delivery/inbox item, not the source event. Opening a deep link must only mark read after the destination is confirmed.
- Preserve existing notification history and coach push behaviour during migration. No destructive schema changes.
- Do not dispatch, replay or mutate production notification events as part of read-only audits.

## 4. Target experience

### Recipient Notification Centre

- Full page in each app; bell is only a short preview.
- Filters: All, Unread, Club, Team (show only categories the signed-in role can receive).
- Clear unread count, mark all as read, individual read state and sensible history.
- Each item shows title, short body, category, timestamp and priority where relevant.
- Actionable items open a validated in-app destination. If the destination cannot open, leave the item unread and explain why.
- Empty, loading, offline and error states are designed deliberately.
- On mobile, keep the centre compact and easy to navigate.

### Preferences

- Categories with plain-language descriptions and defaults.
- Channel controls only for channels actually supported by that app/account.
- Device list with current device, active/revoked state and last activity where available.
- Browser permission state must be distinguished from server subscription state.
- Quiet hours with clear timezone and critical-alert exception explanation.
- Installation guidance is contextual (especially iOS); never block in-app notifications or imply install is required on every platform.

### Administration

- **Overview:** concise counts for queued, sent, failed, suppressed and stale items; last successful dispatch; actionable warning states.
- **Rules & routing:** event/category, recipients, supported channels, trigger and preference behaviour.
- **Channels & devices:** push readiness, active subscriptions, invalid/revoked subscriptions and platform status.
- **Delivery activity:** searchable/filterable attempts and errors with safe retry controls only after retry semantics are verified.
- **Global settings:** quiet hours, timezone and protected exceptions.
- Keep technical diagnostics behind progressive disclosure. No sprawling page.

## 5. Delivery and data model direction

Reuse the existing Check-In notification event/rule/delivery foundation where it is a good fit; do not create a second competing notification engine.

The logical model should distinguish:

- **Source event:** what happened (announcement published, fixture published/changed/cancelled, club/team update, security or operational reminder).
- **Recipient inbox delivery:** who should see it, the app/audience boundary, category, read/archive state and validated destination.
- **Channel attempt:** in-app, web push, and future channels as separate delivery attempts with their own status/retry metadata.
- **Recipient preferences:** category/channel choices and quiet-hours preference where applicable.
- **Device subscription:** recipient-bound, app-bound, installation/device-bound subscription with explicit active/revoked state.

The current `notification_deliveries` table already combines recipient/channel/attempt/read fields for Check-In. Decide through schema review whether to extend it with explicit audience/app scope or add narrowly scoped companion tables. Do not make a schema change until the migration history and live schema baseline work in Club Check-In PRs #103/#104 is reconciled. Those PRs are unrelated recovery work and must not be merged or altered as part of this feature.

## 6. Implementation sequence

1. **Architecture and audit record (this PR):** document existing systems, security boundaries, target UX, migration constraints and staged implementation.
2. **Check-In recipient centre:** replace the bell-only recipient experience with a full centre, preserving existing inbox RPCs, routing and read semantics. Bell remains a preview.
3. **Check-In preferences and administration:** consolidate recipient preferences/device status and simplify System Admin notification administration into the five compact areas above.
4. **Portal secure notification foundation:** design and test parent-authenticated inbox/preferences/device registration without trusting client identifiers or retaining PINs. Add parent push only after this boundary is proven.
5. **Portal recipient centre:** bring announcements and other parent-relevant club/team updates into one coherent centre; preserve current announcement history and read state.
6. **Unified delivery and operational assurance:** connect supported event sources to channels with dedupe, retries, quiet hours, revocation and auditable delivery evidence.
7. **Cross-app security and regression:** parent-family isolation, role/age-group isolation, device lifecycle, iOS/Android/Desktop behaviour, accessibility and offline/error handling.

Each stage gets a separate reviewable PR where practical. Later PRs must update this record with actual implementation and test results.

## 7. Validation requirements

At minimum, add/update automated tests for:

- Recipient A cannot read, mark read, subscribe or receive Recipient B's notifications.
- Parent A/family A cannot access Parent B/family B inbox items, subscriptions or deep links.
- Staff roles and age-group assignments only receive their permitted notifications.
- System Admin access remains separate from personal inbox access.
- Duplicate source events do not create duplicate recipient items or push attempts.
- Quiet hours defer ordinary push and critical exceptions are explicit/audited.
- Failed push retries are bounded; invalid subscriptions are revoked/deactivated.
- Mark-all-read only updates the authenticated recipient's eligible items.
- Deep-link failure leaves an item unread.
- Existing coach push and announcement read behaviour remain regression-tested.
- No PIN, PIN hash, session token or sensitive child details appear in notification payloads or logs.

Use disposable/local test environments for schema integration. Production SQL during audit is read-only. Any production migration requires an explicit, reviewed PR and separate owner approval.

## 8. PR progress log

### PR #195 — Architecture and rebuild record

- **Repository:** `Knockout1992-tech/Club-Check-In`
- **Branch:** `notifications/architecture-and-rebuild-record`
- **Scope:** durable cross-app architecture, audit, security boundaries, target UX and staged implementation plan.
- **Changes:** documentation only; no application code, database schema, data, notification dispatch or deployment changes.
- **Verification:** source inspection of both repositories and read-only live schema inspection.
- **Status:** merged to `main` on 24 December 2026 (merge commit recorded at the time as `2e2d87e`).
- **Next PR:** #196 — Check-In full-page recipient Notification Centre.


## 9. Decision log

- The user has sole merge authority. The implementation assistant must not merge or enable auto-merge.
- No automatic production deployment. The user approves any production release separately.
- Keep Club Portal and Club Check-In as distinct apps with separate authentication boundaries, even if they share notification infrastructure.
- Preserve existing Coach Push and current Club Portal announcement functionality.
- PWA install encouragement remains, but push installation requirements are platform-specific.

### PR #196 — Check-In recipient Notification Centre

- **Repository:** `Knockout1992-tech/Club-Check-In`
- **Branch:** `notifications/check-in-recipient-centre` (rebased onto current `main`; duplicate architecture-document conflict removed).
- **Scope:** recipient-facing full-page inbox; All, Unread, Club and Team filters; bell retained as compact preview.
- **Files changed:** `.github/workflows/syntax-check.yml`, `css/styles.css`, `index.html`, `js/notification-inbox.js`, `tests/notification-management-contract.cjs`, and this project record.
- **Behaviour:** reuses existing authenticated inbox/read RPCs and notification routing; failed destinations remain unread; mark-all uses the existing recipient-scoped operation. Includes Escape-to-close and basic Tab focus containment.
- **Compatibility:** no database migration, production data changes, authentication changes, coach push changes or dispatch changes.
- **Verification:** on corrected commit `602a255e`, JavaScript syntax checks, Club Communications contracts, Notification Management/Centre contracts and advisory Edge Function type-check all passed. PDM workflow: attendance/insights contracts, Notification Management/Centre contracts and isolated notification database integration passed; PDM and Privacy & GDPR browser smoke checks passed. The overall PDM workflow remains failed only at the unrelated System Assurance Dashboard smoke assertion: it expected live release status `Pass`, but the current live status is `Not verified`.
- **Outstanding:** browser-level accessibility review; richer history pagination; preference-aware category/filter labelling. Club/Team categorisation is presentation-only and not an authorization boundary.
- **Status:** merged to `main` on 24 December 2026 via squash merge commit `778efcbd68c2fcb4b96db2d680e07eab62565041`. No auto-merge or deployment.
- **Next PR:** Check-In recipient preferences and device management. Planned next stage; confirm the actual assigned PR number when opened.



### PR #197 — Charcoal Notification Centre, Coach preferences and device management

- **Repository:** `Knockout1992-tech/Club-Check-In`
- **Branch:** `ui/notification-centre-charcoal-monochrome`
- **Scope added to the original visual PR:** align the Notification Centre with the charcoal/monochrome app theme and add the first Check-In recipient preference/device-management experience for Coaches.
- **Preferences:** per-Coach push choices for Club Communications, Fixtures and Club Events. Defaults remain enabled to preserve current delivery behaviour. These preferences affect Web Push only; in-app Notification Centre delivery remains unchanged.
- **Devices:** list the Coach's own push subscriptions with a derived device label, current-device indicator, added/last-active timestamps and active/removed state. A Coach can revoke an individual device. The UI does not expose push endpoints or encryption keys and does not store raw user-agent strings.
- **Security:** the Edge Function resolves the recipient from the existing live personal Coach session and active installation. All preference and device queries are constrained to that resolved person. The preferences table has RLS enabled and no direct API-role grants; access is mediated by the Edge Function using service role.
- **Dispatch:** the existing Coach push dispatcher checks the recipient's preference for the event category before sending. Existing in-app notifications and club-wide rule controls are not changed.
- **Quiet hours:** individual quiet-hour controls are not exposed in this stage because the existing push dispatcher does not yet apply recipient-level quiet-hour scheduling. The global notification quiet-hours setting is not changed.
- **Migration:** additive migration `20261224160000_coach_notification_preferences_and_devices.sql` added to the PR. It has **not** been applied to the live Supabase project.
- **Tests:** added `tests/coach-notification-preferences-contract.cjs` and wired it into the existing syntax-check workflow. GitHub Actions validation is pending; do not treat static contract coverage as proof of live delivery.
- **Not changed:** `APP_VERSION`, service-worker cache version, production mirror, production database, deployed Edge Functions or notification data.
- **Status:** open for owner review; not merged or deployed.
- **Remaining review points:** run the PR CI checks; inspect migration against the live schema baseline; test Coach A/B preference isolation, multi-device revoke, current-device unsubscribe, unsupported-browser access and push delivery for each category. Parent/Portal preferences remain a separate stage with their own authentication boundary.


### PR #201 — Role push status and dashboard placement correction

- **Repository:** `Knockout1992-tech/Club-Check-In`
- **Branch:** `fix/role-push-status-and-dashboard-placement`
- **Scope:** correct the Admin / First Aider push status control and align its placement with the Coach dashboard pattern.
- **Changes:** move the role push status control from the global header into a dashboard footer; retain the separate header bell for the in-app Notification Centre. Enabling a device now also enables the role-level push master preference while preserving category choices. Status shows a loading state and reports unavailable rather than leaving a misleading OFF label after a failed lookup.
- **Cache:** bump the role push settings script query version.
- **Database:** no migration or production data change.
- **Tests:** contract assertions extended; CI validation pending.
- **Status:** open for owner review; not merged or deployed.
- **Next:** verify CI, confirm the device-enable flow turns the status ON, and check Admin / First Aider footer placement on desktop and mobile.


## PR #201 follow-up — modular Notification Centre popup

- Updated **Bell → View all notifications** to open the shared `openClubFormModal` component, matching the modular account/settings popup pattern.
- Kept the bell preview, All/Unread/Club/Team filters, unread counts, mark-all-read action, notification navigation and read-state handling intact.
- Applied a responsive wider modal layout with a scrollable notification list.
- The inbox remains shared across Coach, Admin and First Aider; no role-specific copies were introduced.
- Validation: shared-modal contract assertions added; CI pending.


### PR #214 — Coach and Admin Club Communications push delivery

- **Repository:** `Knockout1992-tech/Club-Check-In`
- **Branch:** `notifications/coach-admin-club-communications-push`
- **Scope:** add Admin push and in-app delivery for first publication of a Club Communication, alongside the existing Coach delivery.
- **Audience boundary:** Coach/Admin delivery is entirely within Club Check-In. Parent-facing delivery remains in the separate Club Portal repository and is not changed by this PR.
- **Changes:** adds an Admin-specific notification rule/event and dashboard delivery; the existing role-push trigger creates the separate push delivery and applies Admin master/category preferences and active-device checks. Adds the Club Communications category to Admin push preferences. Admin inbox and push taps open the relevant Club Communications item. Existing Coach outbox and dashboard notification remain intact.
- **Deep links:** validated communication UUID is retained across service-worker click and sign-in, then the matching Club Check-In announcement is opened and highlighted.
- **Database:** additive migration `20261226120000_admin_club_communication_push.sql`; not applied to production.
- **Tests:** extended Club Communications contract checks for Admin event, push category, preferences, in-app destination and sign-in-resumed push destination. CI pending.
- **Status:** open for owner review; not merged or deployed.
- **Outstanding:** verify CI, inspect live Admin preference/device state before any production rollout, apply migration and deploy the two role-push Edge Functions only after separate owner deployment approval.
- **Next:** owner review and CI results; no automatic merge or deployment.

### PR #215 — Restore parent notification updates when editing Club Communications

- **Repository:** `Knockout1992-tech/Club-Check-In`
- **Scope:** restore the editor-controlled **Send notification update** option for existing, currently published Club Communications.
- **Editor behaviour:** the option appears in the shared edit form for every existing item whose status is published, regardless of whether the editor opened it from Current, Previous, scheduled/expired published lists, search/filter results or another list section. It is unticked by default.
- **Save variations:** selecting the option and choosing **Save changes** queues a parent update. Choosing **Save draft** never queues a notification, even if the option was ticked. New publications and draft-to-published transitions retain their existing first-publication notification behaviour.
- **Audience boundary:** only opted-in parent accounts with at least one active Portal push subscription are added to `parent_push_deliveries`. The Portal dispatcher, Portal service worker and parent subscriptions remain unchanged. Coach/Admin Check-In notification paths are not altered.
- **Backend:** the Admin-authenticated `manage_club_communications` save action validates that the existing item is published and that the saved publication date is due and saved display-until date is still in the future, then creates a unique `announcement-update` delivery key. The response reports the number of parent accounts queued; the editor reports zero eligible devices honestly.
- **Failure handling:** notification requests for drafts, archived items, future-scheduled publication windows or expired saved display windows are rejected. A notification is never queued for a draft save.
- **Tests:** extend the Club Communications contract test for checkbox visibility, explicit opt-in, eligibility validation, parent preference/device filtering and Portal outbox insertion.
- **Database/deployment:** no schema migration. Edge Function and app changes require the normal Club Check-In release; no production deployment is included in this PR.
- **Status:** implementation branch; owner review and CI required. No merge or deployment performed.


### PR #215 follow-up — distinguish invalid push endpoints from user revocation

- **Scope:** keep Coach push subscription lifecycle truthful when a browser/provider endpoint expires.
- **Behaviour:** explicit Coach unsubscribe or device removal continues to set `revoked_at`. Provider HTTP 404/410 sets `invalidated_at`, `invalidation_reason` and a bounded `last_provider_error`; it does not change the user's push preferences or record a user-requested revocation.
- **Dispatch:** invalid endpoints are excluded from subsequent sends. Other provider/network errors remain retryable and are logged; they do not invalidate the device.
- **Device UI:** report provider-invalid endpoints separately from devices the Coach deliberately removed. Re-subscribing clears invalidation for the newly registered endpoint.
- **Migration:** additive `20261226130000_coach_push_endpoint_invalidation.sql`; no existing subscription history is rewritten.
- **Verification:** add contract coverage for the distinct lifecycle states and dispatcher filtering. Production migration and Edge Function deployment remain separate release steps.
- **Status:** added to PR #215 for owner review; no merge or deployment.


### PR #216 — send opted-in communication updates to all audiences

- **Scope:** the existing editor checkbox controls a single explicit update request across all three independent audiences.
- **Parents:** retain the separate Club Portal parent delivery queue and subscription/preferences checks.
- **Coaches:** add a Coach update outbox event and Check-In Notification Centre dashboard deliveries; Web Push uses the Coach communication category, rule and active-device preferences.
- **Admins:** add an Admin update Notification Centre event and dashboard deliveries; the existing role-push trigger creates the separate Admin push delivery and applies Admin category/master/device preferences.
- **Deep links:** Coach and Admin push/in-app actions open the exact updated communication in Club Check-In. Parent routing remains in Club Portal.
- **Safety:** update delivery is only created for an explicitly selected checkbox on an existing published item that remains within its publication window. Save draft and first publication do not create update events. Each audience uses a unique event key; all recipient deliveries use dedupe keys.
- **Database:** additive migration `20261226140000_club_communication_update_all_audiences.sql` adds Coach and Admin update rules.
- **Tests:** contract coverage checks all three queues, update rules, role-specific routing and first-publication separation.
- **Status:** implementation PR for owner review; no merge or production deployment performed.


### PR #218 — fixture notifications across Parents, Coaches and Admins

- **Scope:** complete the existing fixture notification path across the three app audiences.
- **Parents:** retain the independent Club Portal `parent_push_deliveries` fixture queue and Portal deep link.
- **Coaches:** retain the existing `coach_notification_outbox` Web Push route, add Coach Notification Centre dashboard deliveries for assigned age groups, and route notification taps to the exact Match Availability fixture.
- **Admins:** add fixture published/updated/cancelled rules, Admin Notification Centre deliveries and preference-aware Admin push through the existing role dispatcher.
- **Deep links:** both Coach and Admin fixture notifications carry the fixture ID and open the exact fixture detail screen in Club Check-In. Club Portal remains separate.
- **Preferences:** Admin gets an explicit Fixtures push category; Coach Fixtures preference remains unchanged. In-app dashboard notifications are independent of push preferences.
- **Database:** additive migration `20261226160000_fixture_notifications_all_audiences.sql`; updates the existing fixture trigger function without changing parent queue triggers.
- **Tests:** fixture notification contract checks cover all three event kinds, role routing, preferences and exact fixture destinations.
- **Status:** implementation PR for owner review; no merge or production deployment performed.


### PR #219 — durable notification queue permissions

- Persist the production service-role grants required for Coach outbox inserts, BIGSERIAL sequence usage, Notification Centre event/delivery inserts and delivery status updates.
- These permissions are required by the Club Communications update path and the fixture notification triggers/dispatchers.
- The equivalent grants have already been applied to production as an incident mitigation; this migration makes them reproducible in future environments.
- Includes `UPDATE` on `notification_deliveries` so dispatchers can persist delivery outcomes.


### PR #221 — make dashboard push status reflect the registered browser subscription

- **Scope:** correct the difference between a saved push preference and a usable subscription on the browser currently showing the dashboard.
- **Dashboards:** Coach, Admin, First Aider and System Admin now show ON only when the relevant role preference is enabled and the exact browser endpoint is registered and not explicitly revoked. Missing or revoked current-browser subscriptions show OFF even when the saved preference remains enabled. An API/status lookup failure remains unknown rather than being reported as OFF.
- **Role endpoint lookup:** the role subscription list accepts the current browser endpoint and marks only its matching active record as current. It does not expose the endpoint or encryption keys in the response. Matching by installation ID alone is no longer used for the dashboard indicator.
- **Settings UI:** registered-device state is independent of the account master preference; a preference being paused no longer makes an otherwise registered device appear removed.
- **Club Portal boundary:** parent settings already compare the local browser subscription with the server-reported device status. No Portal files, parent queue, dispatcher, or service worker are changed.
- **Files:** `js/notifications.js`, `js/role-push-notifications.js`, `js/push-notification-settings.js`, `supabase/functions/role_push_subscriptions/index.ts`, `index.html`, and `tests/role-push-notifications-contract.cjs`.
- **Database/schema:** no migration; existing subscription and preference tables are used.
- **Tests:** contract assertions added for endpoint-specific matching and preference-plus-subscription dashboard state. GitHub syntax and browser checks were triggered; results pending at PR creation.
- **Risks/limits:** provider acceptance cannot be proven from a saved subscription alone. ON means the browser subscription is present and registered server-side, not that a future provider delivery is guaranteed. Provider errors remain recorded without automatic revocation, per PR #220.
- **Status:** open for owner review; not merged or deployed.
- **Next:** confirm CI, then owner authorisation to merge and deploy.
