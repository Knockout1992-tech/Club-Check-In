# System Admin dynamic technical assurance

Date: 23 December 2026

## Purpose

The System Admin Technical Checks panel is an evidence view, not a manually maintained status register. Opening the panel, selecting **Refresh checks**, or leaving it visible for the automatic refresh interval retrieves the current evidence feeds and recalculates the displayed statuses.

## Refresh behaviour

- Initial System Admin assurance load retrieves the database catalogue report, active security alerts, notification queue health, and protected retention policy/run data.
- It also retrieves synthetic parent/child/role workflow evidence, live Parent Home API isolation evidence, production release evidence, and protected backup/restore evidence.
- A visible System Admin page refreshes the complete evidence set every 10 minutes. A hidden page does not poll.
- The overall checked timestamp is updated after the refresh completes. Individual evidence timestamps and workflow/run links remain visible in the detail records where supplied.
- If a feed fails or returns incomplete data, its status is Not verified; a previous successful result is not reused.

## Status rules

| Area | Pass rule | Attention / Not verified rule |
|---|---|---|
| Database & access | Live catalogue counts match the reviewed 23 Dec 2026 baseline. | Missing metrics are Not verified; changed counts require review. Counts do not fingerprint function bodies. |
| Security alerts | Protected alert feed is available and returns no active alerts. | Active alerts require attention; unavailable feed is Not verified. |
| Data retention | Latest completed scheduled retention run is successful and within the 30-hour freshness window. | Failed or overdue scheduled run requires attention; missing scheduled run or unavailable feed is Not verified. A manual/enforcement run cannot substitute for a scheduled run. |
| Notifications | Protected queue health is available with no failed or overdue deliveries/events. | Failed/overdue work requires attention; unavailable feed is Not verified. |
| Backups & recovery | Protected evidence function confirms current encrypted backup integrity, valid 30-day artifact and recent isolated restore rehearsal. | Failed workflow or invalid artifact requires attention; incomplete/unavailable evidence is Not verified. Full clean-room Supabase/Auth/Storage recovery and measured RTO remain outside the proven scope. |
| Production release | Live Pages release manifest contains the same canonical source commit SHA as GitHub main. | Mismatch requires attention; missing/malformed manifest or unavailable source API is Not verified. |
| Parent, child & role access | Synthetic database boundary suite and live Parent Home API isolation both pass, with both results no older than 36 hours. | A failing test requires attention; missing, running or stale evidence is Not verified. The checks cover the documented test scope, not every endpoint or a full production RLS penetration test. |

## Production release manifest

The existing canonical-to-production sync workflow writes `club-check-in/release-manifest.json` into the production mirror. The manifest contains only:
- schema version;
- canonical source commit SHA;
- application version;
- UTC generation timestamp.

It is a public release marker and contains no secrets, credentials, user data or deployment tokens. The dashboard reads it from the live Cloudflare Pages route `/club-check-in/release-manifest.json` and compares the recorded SHA with the current canonical GitHub main SHA. This proves which canonical source revision is being served by the live Pages path; it does not expose or depend on Cloudflare credentials in the browser.

## Retention evidence boundary

The dashboard refreshes the existing PIN-protected get_retention_admin_data RPC and assesses the latest scheduled run. The pg_cron active flag is not directly queried by this dashboard because no existing safe System Admin read-only interface exposes that metadata. The scheduler configuration and successful daily execution history were independently verified using read-only database queries on 23 Dec 2026. Do not represent the dashboard as directly checking the cron active flag.

## Safety and deployment

- No production tables, rows, RLS policies, grants, database functions, authentication settings, or secrets are changed by this implementation.
- No new paid service or Cloudflare preview deployment is introduced.
- The release manifest is published only through the existing source-to-production mirror sync and the existing Cloudflare Pages production deployment.
- Changes are validated through the PWA syntax workflow and System Admin browser smoke tests, including matching/mismatched/missing release manifests, retention feed failure, non-scheduled retention runs, and stale synthetic access evidence.

## Review caveats

The database catalogue Pass remains a count comparison against the reviewed baseline and does not fingerprint function bodies. Backup/restore Pass remains limited to the encrypted archive and disposable PostgreSQL restore rehearsal; full replacement-project rebuild, Auth/Storage restoration, Edge Function cutover and measured recovery time have not been demonstrated.
