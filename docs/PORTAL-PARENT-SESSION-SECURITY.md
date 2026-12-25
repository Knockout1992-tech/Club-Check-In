# Club Portal Parent Push Notifications — Requirements

**Status:** revised scope for owner review  
**Application:** Club Portal in `Knockout1992-tech/Club-Match-Availability`  
**Supabase project:** `muxxlewtqhpckhoqeinn`  
**Production changes:** none

## 1. Purpose

Add useful, opt-in push notifications for parents. Keep the work focused on fixture updates relevant to saved-child age groups and club communications. This is not a general Parent Portal security rebuild, authentication redesign or a new notification-centre programme.

## 2. Notification audience and routing

### Fixture updates
- Send fixture-related pushes to parents who have push enabled and have a saved child in the age group affected by the fixture.
- Resolve the age-group audience server-side from the saved-child information already held by the Portal.
- A parent with multiple saved children can receive updates for each applicable saved age group.
- Do not send an age-group-specific fixture update to a parent with no saved child in that age group.
- Avoid duplicate notifications when multiple saved children belong to the same age group or an event is retried.

### Club communications
- Club-wide communications go to all parents who have opted in to push, regardless of saved-child age group.
- A saved child is not required to receive club-wide communications.

### Scope boundary
- Parent push is limited to fixture updates and club communications.
- Do not add team events, reminders, attendance prompts, operational alerts or other categories unless requested.
- Confirm which existing announcement/communication events are eligible before wiring dispatch; do not assume every in-app announcement must generate a push.

## 3. Parent controls and device behaviour

- Provide a clear parent enable/disable push control.
- The preference must drive actual delivery; browser permission or an active subscription alone must not make the UI claim notifications are enabled.
- Support the device/browser subscription lifecycle needed to enable, show status and revoke push on that parent's device.
- Explain browser permission, unsupported-browser and installation requirements accurately. Keep existing Home Screen install guidance; do not imply installation is universally required.
- Keep controls simple: no complicated category/timing matrix for only the two agreed notification types.
- Opting out stops parent push. Existing in-app Portal content and announcement read behaviour remain available.

## 4. Authentication and access — preserve what exists

- Keep the existing Parent Portal sign-in and PIN verification flow. Do not introduce a reusable parent-session architecture as part of this feature.
- Reuse existing server-side parent authentication and account-resolution patterns in the relevant Edge Functions.
- Derive the parent recipient on the server. Never trust browser-supplied parent, child, family or device-owner IDs to decide who receives or manages a subscription.
- Resolve saved-child age-group targeting from the authenticated parent's existing saved-child/family records on the server.
- Preserve existing parent, child, family, announcement, availability and calendar behaviour.
- Do not change Check-In staff/coach authentication or the existing Coach Push pathway.

## 5. Existing access assurance — accepted evidence

The Parent, child & role access dashboard currently reports **Pass**. Retain its existing evidence:
- Latest live Parent Home API isolation check #9 passed for both verified test accounts: each parent received their own saved child and neither received the other parent's child.
- Latest synthetic parent, child and role database check #69 passed.
- The dashboard correctly reports synthetic database checks and live Parent Home API isolation separately and states the limits of that evidence.

Do not reopen or expand this completed work as a prerequisite for parent push. Do not repeat Parent A/B Parent Home tests merely to re-prove the existing result.

Add only feature-specific tests: authenticated subscription ownership, opt-in/opt-out, age-group audience selection, club-wide audience selection, deduplication and suppression for ineligible or opted-out recipients.

## 6. Implementation plan

1. Inspect the real Portal fixture/communication event sources, saved-child age-group data, existing parent authentication helpers and service worker. Confirm actual event names and fields before coding.
2. Design the smallest additive data/API changes needed for parent push preferences and device subscriptions. Keep parent push records clearly scoped to the Portal and separate from Coach subscriptions.
3. Implement parent opt-in/out and device registration/revocation using existing parent authentication. No new parent session/token system.
4. Route fixture updates using server-resolved saved-child age groups.
5. Route club communications to all opted-in parents.
6. Add targeted tests for notification behaviour and regression-test existing parent sign-in, announcements, saved children and fixture/Portal behaviour.
7. Review supported Android, iOS/iPadOS and desktop browser behaviour before release.

## 7. Delivery and privacy

- Keep push payloads minimal; do not include child names or sensitive child information on lock screens. Use a generic notification that opens the Portal for details.
- Apply opt-in status at dispatch time, not only when a subscription is created.
- Deduplicate by source event, recipient and notification type.
- Deactivate invalid/revoked device subscriptions safely.
- Do not send fixture updates to unrelated age groups.
- Club communications include every opted-in parent, not only parents with saved children.
- Preserve existing in-app announcement history and read state.
- Do not change global Check-In notification rules, Coach Push, staff notifications or System Admin controls.

## 8. Explicitly out of scope

- Rebuilding Parent Portal authentication or introducing reusable parent sessions.
- Re-running completed Parent A/B Parent Home isolation tests as a gate.
- Auditing/changing all production RLS policies.
- Building a new parent Notification Centre.
- Adding categories beyond fixture updates and club communications.
- Changing family-sharing rules, saved-child management or parent account records.
- Changing Check-In staff/coach authentication, Coach Push or System Admin settings.
- Production migrations, SQL, Edge Function deployment, push dispatch or Pages deployment without separate review and explicit approval.

## 9. Source areas to inspect

- Portal parent sign-in and existing parent authentication helpers.
- Portal saved-child and family membership resolution.
- Portal fixture/event publishing and club announcement publishing.
- Portal `app.js` and `sw.js`.
- Existing Portal and Check-In push subscription/dispatch patterns, preserving the application boundary.

Implementation must use verified source fields and event flows, not guessed table or function names.


## 10. Verified Portal source-flow audit

The source audit has now confirmed the actual data and lifecycle paths. Portal application code is in `Knockout1992-tech/Club-Match-Availability`; shared administration Edge Functions are maintained in `Knockout1992-tech/Club-Check-In`.

### Fixture source and lifecycle

- Parent saved-child targeting data is `match_parent_saved_children`, with `age_group_id`, `owner_parent_id`, `family_id` and `active`.
- `loadParentSavedChildren` resolves both the parent's own active saved children and active saved children shared through the parent's current family. It de-duplicates by saved-child ID.
- Fixture audience data is `match_fixture_age_groups(fixture_id, age_group_id)`, joined to `age_groups`.
- Manually managed fixtures are created by `create_fixture` as `draft`, with their age-group links added, then published by `publish_fixture` by changing status from `draft` to `open`.
- Manual fixture edits and cancellations are handled by `admin_fixtures`. Edits update fixture details and may update age-group links; cancellation changes status to `cancelled`.
- Season Planner events are synchronised through the authorised `parent_home` `sync_calendar` action. `syncCurrentSeasonEvents` groups current-season `season_planner_events`, creates or updates linked `match_fixtures`, and maintains `season_event_fixture_links` and `match_fixture_age_groups`. Disabled or cancelled Planner events close their linked availability fixture; a Planner cancellation is represented by the source event's `event_type = cancelled`.
- Parent Home itself reads already-synchronised open fixtures; it does not create them during a normal parent read.

**Implementation implication:** targeting must use the persisted fixture-to-age-group links and current active saved-child/family records, not browser filters or the Parent Home display payload. Fixture lifecycle coverage must account for both direct fixture functions and Season Planner synchronisation. A naive trigger on fixture insert alone is insufficient because direct fixture creation inserts the fixture and age-group links in separate requests, and Planner sync can update existing fixtures repeatedly. The implementation must enqueue only material, publishable changes after the age-group audience is available and deduplicate repeated syncs.

### Club communication source and lifecycle

- Club communications are managed by `manage_club_communications` and stored in `club_announcements`.
- The save action creates or updates an announcement as `draft` or `published`, with `published_at`, `expires_at`, `priority` and `pinned`.
- A scheduled announcement is stored with `status = published` and a future `published_at`; Parent Home does not return it until `published_at <= now`.
- The Parent Home query returns published/archived announcements whose publication time has arrived. It is a whole-club communication feed, not an age-group-targeted feed.
- Archiving changes status to `archived`; it is not a new communication and must not create a new push.
- Attachments are stored separately in `club_announcement_attachments`; push payloads should not contain attachment URLs or message contents.

**Implementation implication:** immediate announcements can be queued on first publication; future-scheduled announcements need reliable due-time processing at `published_at`. Editing an already-published announcement must not accidentally send it as a brand-new announcement. Archiving must not send. Expiry should prevent stale scheduled delivery.

### Existing Portal push capability

- Portal `sw.js` currently implements app-shell caching only. It has no `push` or `notificationclick` handlers.
- The existing Coach Web Push implementation belongs to Check-In and uses its own subscription endpoint, preferences and service-worker path. It is not a parent subscription mechanism and must remain unchanged.
- Parent push therefore needs a Portal-scoped subscription and delivery path, while preserving the existing parent PIN authentication and existing service-worker registration.

### Source files verified

**Club-Match-Availability**
- `supabase/functions/parent_home/index.ts`
- `supabase/functions/parent_home/saved_children.ts`
- `supabase/functions/parent_calendar/index.ts`
- `supabase/functions/submit_availability/index.ts`
- `app.js`
- `sw.js`
- `tests/communications-contract.cjs`

**Club-Check-In**
- `supabase/functions/create_fixture/index.ts`
- `supabase/functions/publish_fixture/index.ts`
- `supabase/functions/admin_fixtures/index.ts`
- `supabase/functions/manage_club_communications/index.ts`
- `club-check-in/js/club-communications.js`
- `club-check-in/js/notifications.js` (Coach implementation reviewed for separation only)

This is a source-level flow review. No live database data was read or changed, and no notification was dispatched.
