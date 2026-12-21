const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const migration = fs.readFileSync(path.join(root, "supabase/migrations/20261220130000_smart_notification_management_foundation.sql"), "utf8");
const systemAdminInboxMigration = fs.readFileSync(path.join(root, "supabase/migrations/20261221130000_system_admin_notification_inbox.sql"), "utf8");
const inbox = fs.readFileSync(path.join(root, "js/notification-inbox.js"), "utf8");
const firstAider = fs.readFileSync(path.join(root, "js/first-aider-admin.js"), "utf8");
const management = fs.readFileSync(path.join(root, "js/notification-management.js"), "utf8");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const retention = fs.readFileSync(path.join(root, "js/retention-admin.js"), "utf8");
const coachDispatcher = fs.readFileSync(path.join(root, "supabase/functions/coach_push_dispatch/index.ts"), "utf8");

function functionBody(name) {
  const start = migration.toLowerCase().indexOf("create or replace function public." + name.toLowerCase());
  assert.notEqual(start, -1, "Missing database function: " + name);
  const end = migration.indexOf("$function$;", start);
  assert.notEqual(end, -1, "Unterminated database function: " + name);
  return migration.slice(start, end);
}

const inboxRpc = functionBody("get_personal_notification_inbox");
const readRpc = functionBody("mark_personal_notification_read");
const worker = functionBody("materialize_notification_dashboard_deliveries");
const eventDataRpc = functionBody("get_notification_management_data");
const coachRetryWorker = functionBody("dispatch_due_coach_notification_retries");
const securitySignalCapture = functionBody("capture_privacy_security_signal");
const securitySignalCaptureAcl = migration.includes("revoke all on function public.capture_privacy_security_signal() from public, anon, authenticated;");
const firstAidPlanner = functionBody("plan_first_aid_notification_events");
const privacyPlanner = functionBody("plan_privacy_action_notification_events");
const saveRuleRpc = functionBody("save_notification_rule");

assert.match(inboxRpc, /security definer[\s\S]*?set search_path = ''/i);
assert.match(inboxRpc, /user_auth_sessions/);
for (const activeGate of [
  /join public\.approved_users u[\s\S]*?u\.active is true/i,
  /join public\.installations i[\s\S]*?i\.active is true/i,
  /join public\.installation_user_access a[\s\S]*?a\.active is true/i
]) {
  assert.match(inboxRpc, activeGate, "Inbox must revalidate active user, installation and installation access");
  assert.match(readRpc, activeGate, "Read RPC must revalidate active user, installation and installation access");
}
assert.match(firstAidPlanner, /c\.condition_status='serviceable'/);
assert.match(firstAidPlanner, /b\.next_check_due_date >= v_today/);
assert.match(firstAidPlanner, /c\.expiry_date > v_today/);
assert.match(firstAidPlanner, /on conflict \(event_key\) do update[\s\S]*?status in \('cancelled','resolved'\)/);
assert.match(firstAidPlanner, /resolved_at=null/);

assert.match(privacyPlanner, /p\.status not in \('completed','partially_completed','refused','withdrawn'\)/);
assert.match(privacyPlanner, /'needs_review','in_progress','action_required'/);
assert.match(privacyPlanner, /p\.status in \('needs_review','in_progress','action_required'\)/);
assert.match(privacyPlanner, /on conflict \(event_key\) do update[\s\S]*?status in \('cancelled','resolved'\)/);
assert.match(privacyPlanner, /resolved_at=null/);

assert.match(saveRuleRpc, /p_timing_mode is distinct from v_old\.timing_mode/);
assert.match(saveRuleRpc, /p_grouping_enabled is distinct from v_old\.grouping_enabled/);
assert.match(saveRuleRpc, /p_recipient_age_group_ids.*is distinct from v_old\.recipient_age_group_ids/);
assert.match(saveRuleRpc, /p_quiet_hours_enabled.*is distinct from v_old\.quiet_hours_enabled/);
assert.match(management, /const recipientRoles = Array\.isArray\(rule\.recipient_roles\) \? rule\.recipient_roles : \[\]/);
assert.match(management, /\.map\(role => \(\{coach:"Coaches",admin:"Admins",system_admin:"System Admin",first_aider:"First Aiders"\}\[role\] \|\| String\(role\)\)\)\s*\.join\(", "\)/,
  "Recipient labels must be mapped to strings before joining; malformed role data must not crash rendering");
assert.match(management, /notificationRuleTimingSummary/);
assert.match(management, /notificationRuleFrequencySummary/);
assert.match(management, /notificationRuleGroupingSummary/);
assert.doesNotMatch(management, /data-field="timing"|data-field="frequency"|data-field="grouping"/,
  "Source-managed timing, frequency and grouping must not be presented as editable controls");
assert.match(inboxRpc, /extensions\.digest\(convert_to\(supplied_session_token/);
assert.match(inboxRpc, /s\.installation_id=btrim\(supplied_installation_id\)/);
assert.match(inboxRpc, /s\.revoked_at is null[\s\S]*?s\.expires_at>now\(\)/);
assert.match(inboxRpc, /d\.recipient_id=v_person_id/);
assert.match(inboxRpc, /d\.status='sent'[\s\S]*?r\.rule_key=e\.rule_key and r\.enabled/);
assert.match(inboxRpc, /e\.payload - 'recipient_person_ids' - 'bag_contact_person_id'/,
  "First-Aider inbox must not expose other First Aiders' recipient identifiers");
assert.match(inboxRpc, /ura\.role_key=d\.recipient_role/);
assert.doesNotMatch(inboxRpc, /supplied_person_id|p_person_id/i, "Inbox RPC must not trust a browser-supplied recipient ID");
assert.match(readRpc, /recipient_id=v_person_id/);
assert.match(readRpc, /d\.status='sent'[\s\S]*?r\.rule_key=e\.rule_key and r\.enabled/);
assert.match(readRpc, /ura\.role_key=d\.recipient_role/);
assert.match(readRpc, /id=supplied_delivery_id/);
assert.match(worker, /notification_global_settings/);
assert.match(worker, /v_quiet_end at time zone 'Europe\/London'/);
assert.match(worker, /not coalesce\(\(e\.payload->>'bypass_quiet_hours'\)::boolean,false\)/);
assert.match(worker, /'system_admin'::text as role_key/);
assert.match(worker, /'system_admin'=any\(r\.recipient_roles\)/);
assert.match(worker, /on conflict \(dedupe_key\) do nothing/i);
assert.ok(worker.includes("status='sent',sent_at=coalesce(d.sent_at,now())"));
assert.match(migration, /cron\.schedule\([\s\S]*?'smart-notification-dashboard-delivery'[\s\S]*?'\* \* \* \* \*'/);
assert.match(eventDataRpc, /'recent_events',v_events/);
assert.doesNotMatch(migration, /admin_players_to_review/,
  "Do not seed an Admin player-review rule without a notification source adapter");

assert.match(migration, /add column if not exists last_attempt_at timestamptz/i);
assert.match(migration, /add column if not exists dispatch_attempts integer/i);
assert.match(coachRetryWorker, /processed_at is null/);
assert.ok(coachRetryWorker.includes("created_at >= now() - interval '48 hours'"));
assert.ok(coachRetryWorker.includes("attempts < 5") && coachRetryWorker.includes("dispatch_attempts < 5"));
assert.match(coachRetryWorker, /for update skip locked/i);
assert.ok(migration.includes("'coach-push-outbox-retry'") && migration.includes("'*/5 * * * *'"));
assert.ok(coachDispatcher.includes("processed_at: failed ? null : new Date().toISOString()"));
assert.ok(coachDispatcher.includes("retry_pending: failed > 0"));
assert.match(coachDispatcher, /from\("notification_rules"\)[\s\S]*?select\("enabled"\)/);
assert.match(coachDispatcher, /suppressed: true/);
assert.match(coachDispatcher, /Suppressed because the matching notification rule is disabled/);
// Preserve every existing security-alert pathway while covering the currently observed
// failed/denied audit event producers and the actor-scoped escalation thresholds.
for (const signal of [
  "pin_verification",
  "parent_pin_verification",
  "personal_pin_login",
  "passkey_login",
  "installation_access_verification",
  "coach_admin_pin_verification",
  "installation_initialisation",
  "parent_access_rejected_login",
  "parent_access_review_required",
  "parent_registration_review_blocked",
  "submission_edit_link",
  "Installation access denied - installation inactive",
  "personal_data_bundle_accessed",
  "user_access_assignments_changed",
  "personal_data_erasure_executed",
  "system_admin_pin_changed",
  "passkey_registration"
]) {
  assert.ok(securitySignalCapture.includes(signal), "Security alert capture is missing producer/path: " + signal);
}
assert.match(securitySignalCapture, /v_threshold:=case when v_actor is null then 5 else 3 end/);
assert.match(securitySignalCapture, /occurred_at>=now\(\)-interval '10 minutes'/);
assert.match(securitySignalCapture, /outcome in \('failed','denied','blocked','locked_out'\)/);
assert.ok(securitySignalCaptureAcl, "Trigger-only security signal capture must not be executable by API roles");
assert.match(securitySignalCapture, /pg_advisory_xact_lock\(hashtextextended\(v_fingerprint,0\)\)/);
assert.match(securitySignalCapture, /privacy_security_alerts where fingerprint=v_fingerprint/);

assert.match(inbox, /get_personal_notification_inbox/);
assert.match(inbox, /showParentGovernance\("admin"\)/);
assert.match(inbox, /notifications\.map\(item =>/);
assert.match(inbox, /currentUserRoles\.includes\("admin"\)/);
assert.match(inbox, /You are up to date/);
assert.match(inbox, /openAdminParentNotification\(encodedDeliveryIds\)/);
assert.match(html, /js\/notification-inbox\.js/);
assert.match(html, /refreshAdminNotificationInbox\(\)/);
assert.match(firstAider, /refreshFirstAiderNotificationInbox\(\)/);
assert.match(firstAider, /rule_key[\s\S]*startsWith\("first_aid_"/);
assert.match(firstAider, /const grouped = new Map\(\)/);
assert.match(firstAider, /group\.items\.map\(item => item\.delivery_id\)/);
assert.match(management, /Notification event history/);
assert.doesNotMatch(management, /notificationPreview|preview_only/,
  "The notification screen must not expose the retired preview mode");
assert.match(html, /js\/notification-management\.js\?v=system-admin-inbox-1/);
assert.match(retention, /id="system-admin-notification-inbox"/);
assert.match(management, /get_system_admin_notification_inbox/);
assert.match(management, /mark_system_admin_notifications_read/);
assert.match(management, /TEST DATA/);
assert.match(management, /systemAdminNotificationItems\.filter\(item => !item\.read_at\)/);
assert.match(systemAdminInboxMigration, /_verify_system_admin_pin\(p_system_admin_pin\)/);
assert.match(systemAdminInboxMigration, /recipient_id='system_admin'/);
assert.match(systemAdminInboxMigration, /recipient_role='system_admin'/);
assert.match(systemAdminInboxMigration, /NEW\.source_system='club_check_in_test' then return NEW/);
assert.match(systemAdminInboxMigration, /e\.source_type <> 'match_parent_access'/);
assert.match(systemAdminInboxMigration, /p\.disabled_at is null/);
assert.match(systemAdminInboxMigration, /p\.verification_status='pending'/);
assert.match(systemAdminInboxMigration, /like '%:club_check_in_test:%'/);
assert.match(systemAdminInboxMigration, /mark_system_admin_notifications_read/);
assert.match(systemAdminInboxMigration, /d\.scheduled_for<=now\(\)/);
assert.match(systemAdminInboxMigration, /grant execute on function public\.get_system_admin_notification_inbox\(text\) to anon, authenticated/);
assert.match(management, /Available in dashboard inbox/);
assert.match(management, /notificationManagementData\.recent_events/);

console.log("Notification management contract tests passed: session-bound recipient access, read ownership, quiet-hours delivery, critical-only protected-event bypass, deduplication, scheduled worker and dashboard/event-history integration.");
