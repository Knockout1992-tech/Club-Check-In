# Public SECURITY DEFINER inventory clarification — 2026-12-21

## Updated scope count

A fresh read-only catalogue query across all functions in the `public` schema found:

- **111** SECURITY DEFINER functions executable by `anon`.
- **107** definitions contain one of the recognised verifier/session patterns used by the triage scan.
- **4** definitions do not contain those recognised patterns and therefore require call-chain or public-endpoint review.

This count is broader than the earlier **99** figure, which referred only to anon-executable SECURITY DEFINER functions that textually referenced the 26 suspected baseline tables. The 99 and 111 figures describe different scopes and are not contradictory.

## Manual review of the four pattern-free definitions

1. `create_season_planner_schedule(...)` — SQL wrapper delegates to `create_season_planner_schedule_v2(...)`, which verifies the Senior PIN before writes.
2. `update_season_planner_event_group_shared(...)` (short overload) — SQL wrapper delegates to the longer overload, which verifies the Senior PIN before writes.
3. `get_public_retention_policy()` — intentionally public-facing policy endpoint by design; verify the stored singleton policy content remains approved public wording.
4. `initialise_installation(...)` — validates the initial download code and active approved user, but its failed-attempt lockout is keyed by the caller-supplied installation ID. Independent gateway/rate-limit protection remains to be verified.

The pattern scan is only a triage aid. A matching verifier name does not prove correct authorisation, and a missing match does not prove a vulnerability. Function-specific review and call-chain inspection remain necessary.

## Current review boundary

The personal-data, attendance, notification-session, and first-aider functions described in the companion review were inspected individually. This does not yet constitute a complete manual review of all 111 functions.

No production changes were made.
