# Club Portal Parent Session Security Foundation

**Status:** design/audit proposal for owner review  
**Application:** Club Portal in `Knockout1992-tech/Club-Match-Availability`  
**Supabase project:** `muxxlewtqhpckhoqeinn`  
**Production changes:** none

## 1. Audit findings

The Portal's parent authentication is currently based on a six-digit PIN verified server-side by Edge Functions.

- `supabase/functions/parent_home/index.ts` verifies `parent_name` + `parent_pin` on each normal Parent Home request. PIN verification uses the existing atomic `verify_parent_pin_attempt` RPC and PBKDF2-derived hash.
- The same handler accepts `mark_announcement_read`; the announcement read row is written with `parent_access_id` derived from the successfully authenticated account, not from the browser.
- `app.js` keeps `parentName` and `parentPin` in page-level JavaScript variables and sends them in subsequent requests. The family endpoint also receives these values through the shared `post()` helper.
- `manage_parent_family` independently verifies the supplied parent name and PIN before family operations.
- `submit_availability` independently authenticates the parent and resolves the parent account server-side before validating saved-child ownership/family scope.
- Parent Home resolves current family membership from `match_parent_family_members` using the authenticated account ID. Saved children are loaded through `loadParentSavedChildren`, with owner and family checks.
- The current live API isolation workflow exercises Parent A and Parent B against Parent Home and checks that each sees their own synthetic child but not the other parent's child. This is useful evidence for that endpoint, but it is not a complete session, notification, device-registration or family-membership authorization test.

### Security conclusion

The current server-side PIN checks and account-derived scoping are important protections and must be preserved. However, there is no reusable parent session credential issued by the Portal. Parent credentials are resubmitted to multiple Edge Functions. A notification centre/device API should not create another path that accepts browser-supplied parent IDs or stores PIN material.

This audit does **not** conclude that the Portal currently exposes cross-parent data. It identifies the missing reusable session boundary required before adding parent notifications.

## 2. Proposed session boundary

Introduce a parent session service that is separate from Supabase Auth users and separate from Check-In staff sessions.

1. Parent enters their existing name and PIN through the existing sign-in flow.
2. A server-side function performs the existing PIN verification, including lockout, rejected-registration and verification-status checks.
3. On success, the server creates a high-entropy opaque session token. Only a SHA-256 hash of the token is stored server-side.
4. The session row binds the token hash to the server-resolved `parent_access_id`, with created, expiry, last-used and revoked timestamps. The raw token is returned once to the browser.
5. Parent APIs accept the session token, hash it, and resolve the active parent account server-side. They must reject expired, revoked, missing or malformed sessions.
6. Family membership is re-read from the database for each operation that needs family scope. A session must not cache or accept a browser-supplied `family_id`.
7. Logout revokes the current session. Account deletion, account rejection and other security-sensitive account changes must revoke that parent's active sessions.
8. The browser must stop retaining and resending the PIN after successful session establishment. Do not put PINs, PIN hashes or session tokens in URLs, logs, analytics, push payloads or notification records.

### Token storage decision

Before implementation, choose and document the browser storage boundary. A JavaScript-readable bearer token in `localStorage` is not acceptable. Prefer an in-memory token for the first implementation, with re-authentication after a full page reload, unless a secure cookie design can be proven compatible with the Portal's separate Pages origin and Supabase Functions origin. Do not silently fall back to persistent browser storage.

### Session lifecycle defaults to validate

- Generate at least 256 bits of cryptographically random token entropy.
- Store only a one-way token hash; compare by hash lookup, not by storing raw tokens.
- Define an explicit absolute expiry and idle expiry before implementation; do not choose a duration merely for convenience.
- Support revocation by session and by parent account.
- Update last-used metadata in a bounded way so every API call does not create unnecessary writes.
- Do not expose session hashes, internal account IDs or session-management diagnostics to the browser.

## 3. Notification authorization contract

The notification APIs must use the parent session resolver as their only source of parent identity.

- Inbox reads, mark-read, mark-all-read, preferences and device registration/revocation derive the parent account from the active session.
- No API accepts `parent_access_id`, `family_id`, `owner_parent_id`, child IDs or device-owner IDs as authority.
- Family-shared notification visibility must be derived from current, active family membership on the server. The product decision about whether family members share all notifications or only selected categories must be explicit before implementing queries.
- A device subscription is bound to the authenticated parent session's resolved parent account and Portal application scope. Re-registering a device must be idempotent; revocation must be parent-scoped.
- Push payloads contain no child names, attendance details, PINs, PIN hashes or session tokens. Use a generic prompt to open the authenticated Portal.
- A failed deep link must not mark an item as read.
- Keep the existing Check-In notification schema and staff authentication separate unless a later reviewed design proves a shared model safe.

## 4. Required implementation and test sequence

### Stage A — session foundation

- Add a narrowly scoped session table with RLS enabled and no direct `anon` / `authenticated` table access. Edge Functions use service-role access only after validating the opaque token.
- Add session creation, resolution and revocation helpers with explicit expiry checks and fixed `search_path` on any database function.
- Refactor the Portal parent sign-in and parent API calls to use the session, then remove the browser's retained PIN after session creation.
- Preserve the current PIN lockout, registration review, family sharing and saved-child ownership behaviour.
- Do not alter staff/coach Check-In authentication.

### Stage B — notification access

- Add parent-scoped inbox, read-state, preference and device endpoints.
- Re-read current family membership for family-scoped operations.
- Keep device endpoint and cryptographic keys server-side; never return them to unrelated parent accounts.
- No push dispatch until Stage A and Stage B isolation tests pass.

### Mandatory tests

1. Correct PIN creates a session for the account that was actually verified.
2. Incorrect PIN, locked, rejected or review-blocked accounts receive no session.
3. Parent A cannot use Parent B's session; Parent B cannot use Parent A's session.
4. Expired and revoked tokens are rejected by every protected parent endpoint.
5. Logout revokes only the current session; account-level revocation invalidates all sessions.
6. Tampering with parent, family, child or device IDs in the request cannot change the authenticated scope.
7. Family membership changes take effect without waiting for a session refresh.
8. Parent A cannot read, mark read, subscribe, revoke or receive Parent B's notification/device records unless current family-sharing policy explicitly permits the exact operation.
9. Account deletion/rejection revokes sessions and cannot leave active device registrations.
10. No PIN, PIN hash, session token or sensitive child data appears in logs or push payloads.
11. Existing Parent Home, announcement read, family invitation, availability submission/edit and calendar subscription flows remain regression-tested.

Use synthetic accounts and a disposable database for integration tests. Live production tests must be read-only and must not create, update or delete parent accounts, family links, subscriptions or notification records.

## 5. Out of scope for this foundation

- No parent push subscription or dispatch rollout.
- No parent-facing Notification Centre UI.
- No changes to existing Coach Push, staff notifications or System Admin notification rules.
- No production SQL, migration application, Edge Function deployment or production Pages deployment.
- No changes to test parent records or their children.

## 6. Source references reviewed

- `supabase/functions/parent_home/index.ts`
- `supabase/functions/parent_home/saved_children.ts`
- `supabase/functions/manage_parent_family/index.ts`
- `supabase/functions/submit_availability/index.ts`
- `supabase/functions/parent_calendar/index.ts`
- `app.js`
- `tests/live-parent-api-isolation.mjs`
- `tests/parent-access-boundaries.cjs`

This is a source-level design audit. It is not a live RLS audit or proof of production isolation.
