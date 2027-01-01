# Installation initialisation lockout and caller-path review — 2026-12-21

## Scope

Static review only. Inspected the live-applied SQL for `public.initialise_installation(text,text,text)`, its browser caller in `index.html`, and the current migration/recovery evidence. No access codes were submitted, no production calls were made, and no database changes were performed.

## Verified call path

The browser's `initialisePWA()` function:
1. Reads the initial access code and approved name from the activation form.
2. Obtains an installation ID through `getInstallationID()`.
3. Calls Supabase RPC `initialise_installation` directly with the code, name and installation ID.
4. If the database reports a duplicate installation ID, removes the browser's stored `installationID`, generates a replacement, and retries the same RPC.

The function is therefore directly callable through the Supabase RPC interface; this path is not routed through a Club Check-In Edge Function.

## Verified database protection

The live-applied function:
- creates/locks a row in `installation_access_attempts` keyed by the supplied installation ID;
- increments `initial_failed_attempts` after an incorrect code;
- sets a 10-minute `initial_locked_until` after five failures for that installation ID;
- clears the counter/lock after a successful code comparison or an expired lock;
- only proceeds to approved-user matching and installation creation after the code check.

The code comparison uses the stored bcrypt hash via `extensions.crypt`.

## Security assessment

**Finding: the lockout is scoped to a caller-supplied installation identifier, not to a server-verified client identity or a shared source-level limit.**

The browser generates/uses the identifier and explicitly replaces it after a duplicate-ID response. Because the RPC accepts the identifier as an argument, a caller can supply a different identifier. Consequently, the five-attempt/10-minute control is an installation-keyed throttle and does not, by itself, establish a global or source-level limit on initial access-code guesses.

The reviewed call path does not show an Edge Function or other application gateway in front of this RPC. No independent Supabase gateway/API rate-limit configuration was verified in this review. Therefore the existence of an independent rate limit remains **unverified**, not disproven.

## Risk and recommendation

Treat this as a **rate-limit design gap requiring confirmation**, not as evidence that an access code has been compromised. The bcrypt hash check and approved active-user/name matching remain in place, but the local lockout should not be described as a robust anti-guessing boundary on its own.

Recommended next step, before any code change:
1. Verify whether Supabase/API gateway-level rate limiting is configured for this project and whether it covers `rpc/initialise_installation`.
2. If not, design a server-enforced throttle that cannot be reset by changing a client-supplied installation ID (for example, an independent source/network bucket plus a shared global failure budget and alerting).
3. Avoid relying only on IP address because shared club networks and mobile networks can create false positives; define expiry, monitoring and recovery behaviour.
4. Add synthetic negative tests proving that changing installation IDs does not bypass the intended aggregate limit.

No migration or configuration change is proposed in this report. Keep any implementation isolated until reviewed and explicitly approved.
