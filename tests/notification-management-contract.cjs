const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const migration = fs.readFileSync(path.join(root, "supabase/migrations/20261220130000_smart_notification_management_foundation.sql"), "utf8");
const systemAdminInboxMigration = fs.readFileSync(path.join(root, "supabase/migrations/20261221130000_system_admin_notification_inbox.sql"), "utf8");
const linkedInstallationFixMigration = fs.readFileSync(path.join(root, "supabase/migrations/20261221143000_fix_personal_notification_installation_access.sql"), "utf8");
const assuranceMigration = fs.readFileSync(path.join(root, "supabase/migrations/20261221115015_system_admin_notification_health.sql"), "utf8");
const inbox = fs.readFileSync(path.join(root, "js/notification-inbox.js"), "utf8");
const firstAider = fs.readFileSync(path.join(root, "js/first-aider-admin.js"), "utf8");
const management = fs.readFileSync(path.join(root, "js/notification-management.js"), "utf8");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const retention = fs.readFileSync(path.join(root, "js/retention-admin.js"), "utf8");
const shell = fs.readFileSync(path.join(root, "js/shell.js"), "utf8");
const styles = fs.readFileSync(path.join(root, "css/styles.css"), "utf8");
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
assert.match(management, /data-field.*timing_mode/);
assert.match(management, /data-field="frequency_mode"/);
assert.match(management, /data-field.*grouping_enabled/);
assert.match(management, /data-field.*grouping_window_minutes/);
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
const linkedInboxRpc = linkedInstallationFixMigration.slice(
  linkedInstallationFixMigration.indexOf("CREATE OR REPLACE FUNCTION public.get_personal_notification_inbox"),
  linkedInstallationFixMigration.indexOf("$function$;", linkedInstallationFixMigration.indexOf("CREATE OR REPLACE FUNCTION public.get_personal_notification_inbox"))
);
const linkedReadRpc = linkedInstallationFixMigration.slice(
  linkedInstallationFixMigration.indexOf("CREATE OR REPLACE FUNCTION public.mark_personal_notification_read"),
  linkedInstallationFixMigration.indexOf("$function$;", linkedInstallationFixMigration.indexOf("CREATE OR REPLACE FUNCTION public.mark_personal_notification_read"))
);
for (const body of [linkedInboxRpc, linkedReadRpc]) {
  assert.match(body, /join public\.installations i[\s\S]*?i\.installation_id=s\.installation_id[\s\S]*?i\.active is true/i);
  assert.match(body, /join public\.installation_user_access a[\s\S]*?a\.person_id=s\.person_id[\s\S]*?a\.installation_id=s\.installation_id[\s\S]*?a\.active is true/i);
  assert.doesNotMatch(body, /i\.person_id\s*=\s*s\.person_id/i,
    "Linked users may share an active installation owned by another person; the active installation_user_access row enforces their own access");
}

assert.match(worker, /notification_global_settings/);
assert.match(worker, /v_quiet_end at time zone 'Europe\/London'/);
assert.match(worker, /not coalesce\(\(e\.payload->>'bypass_quiet_hours'\)::boolean,false\)/);
assert.match(worker, /'system_admin'::text as role_key/);
assert.match(worker, /'system_admin'=any\(r\.recipient_roles\)/);
assert.match(worker, /on conflict \(dedupe_key\) do nothing/i);
assert.ok(worker.includes("status='sent',sent_at=coalesce(d.sent_at,now())"));
assert.match(migration, /cron\.schedule\([\s\S]*?'smart-notification-dashboard-delivery'[\s\S]*?'\* \* \* \* \*'/);
assert.match(eventDataRpc, /'recent_events',v_events/);
assert.match(assuranceMigration, /create or replace function public\.get_system_admin_notification_health\(p_system_admin_pin text\)/i);
assert.match(assuranceMigration, /public\._verify_system_admin_pin\(p_system_admin_pin\)/);
assert.match(assuranceMigration, /status='queued' and scheduled_for < now\(\) - interval '15 minutes'/);
assert.match(assuranceMigration, /status='failed'/);
assert.match(assuranceMigration, /revoke all on function public\.get_system_admin_notification_health\(text\) from public/i);
assert.match(assuranceMigration, /grant execute on function public\.get_system_admin_notification_health\(text\) to anon, authenticated/i);
assert.doesNotMatch(assuranceMigration, /recipient_id|last_error|payload/i,
  "Overview health RPC must return aggregate counts only, never recipient identifiers, error text or notification payloads");
assert.doesNotMatch(migration, /admin_players_to_review/,
  "Do not seed an Admin player-review rule without a notification source adapter");

assert.match(migration, /add column if not exists last_attempt_at timestamptz/i);
assert.match(migration, /add column if not exists dispatch_attempts integer/i);
assert.match(coachRetryWorker, /processed_at is null/);
assert.ok(coachRetryWorker.includes("created_at >= now() - interval '48 hours'"));
assert.ok(coachRetryWorker.includes("attempts < 5") && coachRetryWorker.includes("dispatch_attempts < 5"));
assert.match(coachRetryWorker, /for update skip locked/i);
assert.ok(migration.includes("'coach-push-outbox-retry'") && migration.includes("'*/5 * * * *'"));
assert.ok(coachDispatcher.includes("processed_at: retryableFailed ? null : new Date().toISOString()"));
assert.ok(coachDispatcher.includes("retry_pending: retryableFailed > 0"));
assert.doesNotMatch(coachDispatcher, /invalidated_at:\s*new Date\(\)\.toISOString\(\)/,
  "Provider errors must not automatically invalidate or revoke Coach device subscriptions");
assert.doesNotMatch(coachDispatcher, /\.is\("invalidated_at",\s*null\)/,
  "Provider-invalidated historical rows must remain eligible for future Coach notification attempts");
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
assert.match(inbox, /get_system_admin_notification_inbox/);
assert.match(inbox, /header-notification-test">TEST DATA/);
assert.match(inbox, /event_status \|\| ""\)\.toLowerCase\(\)/);
assert.match(inbox, /activePersonalNotificationRole/);
assert.match(inbox, /notificationRoleForRule/);
assert.match(inbox, /headerNotificationItems = all\.filter\(item => notificationRoleForRule/);
assert.match(inbox, /summary\.textContent = unread \? unread \+ " unread" : "You're all caught up"/);
assert.match(inbox, /headerNotificationLoadError \? "Notifications are unavailable\." : "No notifications to show\."/);

assert.match(inbox, /currentRole === "senior" && currentUserRoles\.includes\("admin"\)/);
assert.match(inbox, /currentRole === "coach" && currentUserRoles\.includes\("coach"\)/);
assert.match(inbox, /currentRole === "first_aider" && currentUserRoles\.includes\("first_aider"\)/);
assert.match(inbox, /p_system_admin_pin: currentSystemAdminPIN/);
assert.match(inbox, /There is no configured destination for this notification yet\. It has been left unread/);
assert.match(inbox, /Could not open notification/);
assert.match(inbox, /did not open[\s\S]*left unread/i);
const openNotification = inbox.slice(inbox.indexOf("async function openHeaderNotification"), inbox.indexOf("async function markAllHeaderNotificationsRead"));
assert.ok(openNotification.indexOf("await navigateToNotification(item)") < openNotification.indexOf("mark_system_admin_notifications_read"));
assert.ok(openNotification.indexOf("await navigateToNotification(item)") < openNotification.indexOf("markPersonalNotificationRead(id)"),
  "A notification must navigate successfully before it is marked as read");
assert.match(inbox, /markAllHeaderNotificationsRead/);
assert.match(shell, /notificationBellMarkup\(\)/);
assert.match(html, /js\/notification-inbox\.js\?v=modular-notification-centre-2/);
assert.match(html, /js\/shell\.js\?v=dashboard-notification-placement-4/);
assert.match(html, /js\/notification-management\.js\?v=global-delivery-popup-1/);
assert.match(html, /js\/first-aider-admin\.js\?v=dashboard-notification-placement-4/);
assert.match(firstAider, /Central notification bell owns all dashboard reminders/);
assert.doesNotMatch(firstAider, /id="fa-notification-inbox"/);
assert.doesNotMatch(inbox, /id="admin-parent-notification-inbox"/);
assert.doesNotMatch(retention, /id="system-admin-notification-inbox"/);
assert.doesNotMatch(management, /loadSystemAdminNotificationInbox/);
assert.match(management, /Notification events/);
assert.doesNotMatch(management, /notificationPreview|preview_only/,
  "The notification screen must not expose the retired preview mode");
assert.match(management, /notificationManagementData\.recent_events/);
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

console.log("Notification management contract tests passed: session-bound recipient access, read ownership, quiet-hours delivery, critical-only protected-event bypass, deduplication, scheduled worker and dashboard/event-history integration.");


// System Admin workspace separation: notification settings and delivery history remain under Configure.
assert.match(retention, /id:'configuration',[\s\S]*?panels:\['notifications','notification-history','retention-configuration','operations'\]/,
  "Configure must contain notification settings and history alongside retention and club operations");
assert.match(retention, /data-system-admin-panel="notification-history"[\s\S]*?id="notification-history-content"/,
  "Configure must provide a dedicated notification history disclosure");
assert.match(retention, /if\(areaId==='configuration'&&typeof showNotificationManagement==='function'\)showNotificationManagement\(\)/,
  "Opening Configure must load the settings and activity data");
assert.match(management, /function renderNotificationHistory\(\)/,
  "Notification history must have its own Configure disclosure renderer");
assert.match(management, /sa-activity-counts/);
assert.match(management, /sa-activity-history/);
assert.match(management, /No delivery attempts recorded/);
assert.match(retention, /system-admin-audit-launch/);
assert.match(retention, /system-admin-audit-modal/);
assert.match(retention, /function closeSystemAdminAuditLog\(/);

const configureRendererStart = management.indexOf("function renderNotificationManagement()");
const configureRendererEnd = management.indexOf("\nfunction ", configureRendererStart + 1);
assert.notEqual(configureRendererStart, -1, "Configure renderer must exist");
assert.notEqual(configureRendererEnd, -1, "Configure renderer must have a clear function boundary");
assert.doesNotMatch(management.slice(configureRendererStart, configureRendererEnd), /Recent delivery activity|Notification event history|Configuration history/,
  "Configure must not contain delivery, event or configuration history sections");


// Recipient inbox: the bell is a preview and View all opens the shared modular popup.
assert.match(inbox, /function openNotificationCentre\(\)/);
assert.match(inbox, /function closeNotificationCentre\(\)/);
assert.match(inbox, /openClubFormModal\(\{/);
assert.match(inbox, /closeClubFormModal\("notification-centre-overlay"\)/);
assert.doesNotMatch(inbox, /notificationCentreKeydown/,
  "Notification Centre should use the shared modal's close and keyboard handling");
for (const filter of ["all", "unread", "club", "team"]) {
  assert.ok(inbox.includes('data-notification-centre-filter="' + filter + '"'),
    "Notification Centre must expose the " + filter + " filter");
}
assert.match(inbox, /function renderNotificationCentre\(\)/);
assert.match(inbox, /onclick="openNotificationCentre\(\)"/);
assert.match(inbox, /function notificationCentreCategory\(item\)/);
assert.match(styles, /\.notification-centre-modal \.um-create-dialog/);
assert.match(styles, /\.notification-centre-modal \.notification-centre-list/);
assert.match(html, /notification-inbox\.js\?v=modular-notification-centre-2/);


// Expanded rule delivery controls: Admin and First-Aider rules may use push,
// while First-Aider push must not be routed to the System Admin inbox identity.
const ruleManagementUi = fs.readFileSync("js/notification-management.js", "utf8");
const expandedRuleMigration = fs.readFileSync("supabase/migrations/20261224233000_expand_notification_rule_push_channels.sql", "utf8");
const rolePushMigration = fs.readFileSync("supabase/migrations/20261224190000_role_based_push_notifications.sql", "utf8");
assert.match(ruleManagementUi, /\["admin", "first_aid"\]\.includes\(rule\.category\) \? \["dashboard", "push"\]/,
  "Admin and First-Aider rules must offer dashboard and push delivery");
assert.match(ruleManagementUi, /channels\.includes\("push"\) && rule\.category === "first_aid" && roles\.includes\("system_admin"\)/,
  "The UI must prevent First-Aider push from being assigned to System Admin recipients");
assert.match(expandedRuleMigration, /p_channel='push' and v_old\.category not in \('coach','admin','first_aid'\)/,
  "The rule-save RPC must allow push only for supported Coach, Admin and First-Aider categories");
assert.match(expandedRuleMigration, /p_channel='push' and v_old\.category='first_aid'[\s\S]*?'system_admin'=any\(p_recipient_roles\)/,
  "The database must prevent First-Aider push deliveries from targeting System Admin");
assert.match(expandedRuleMigration, /v_old\.protected[\s\S]*?p_channel<>'dashboard'/,
  "Protected critical System Admin security alerts must remain dashboard-only");
assert.match(expandedRuleMigration, /security' then array\['system_admin'\]/,
  "Security alert recipients must remain restricted to System Admin");
assert.match(expandedRuleMigration, /privacy' then array\['system_admin'\]/,
  "Privacy alert recipients must remain restricted to System Admin");

const configurableRuleMigration = fs.readFileSync(path.join(root, "supabase/migrations/20261225090000_notification_rule_channels_timing_frequency_grouping.sql"), "utf8");
assert.match(management, /data-field.*channel.*value=/, "Delivery channels must be rendered as independent checkboxes");
assert.match(management, /p_channels: channels/);
assert.match(management, /data-field.*timing_offset_days/);
assert.match(management, /data-field.*delivery_time/);
assert.match(management, /data-field.*frequency_interval_days/);
assert.match(configurableRuleMigration, /add column if not exists channels text\[\]/i);
assert.match(configurableRuleMigration, /p_channels text\[\]/);
assert.match(configurableRuleMigration, /channels=p_channels/);
assert.match(configurableRuleMigration, /apply_notification_rule_event_settings/);
assert.match(configurableRuleMigration, /when 'before' then new\.scheduled_for/);
assert.match(configurableRuleMigration, /when 'after' then new\.scheduled_for/);
assert.match(configurableRuleMigration, /grouping_window_minutes\*60/);
assert.match(configurableRuleMigration, /materialize_persistent_notification_repeats/);
assert.match(configurableRuleMigration, /frequency_mode='persistent'/);
assert.match(configurableRuleMigration, /when 'before' then -abs\(r\.timing_offset_days\)/);
assert.match(configurableRuleMigration, /when 'after' then abs\(r\.timing_offset_days\)/);
assert.match(configurableRuleMigration, /r\.delivery_time/);
assert.match(configurableRuleMigration, /Persistent reminders require an interval of at least one day/);
assert.match(configurableRuleMigration, /Enabled grouping requires a window of at least one minute/);
assert.match(configurableRuleMigration, /p_frequency_mode is distinct from v_old\.frequency_mode/);
assert.match(rolePushMigration, /r\.category,r\.channels into v_rule_category,v_rule_channels/);
assert.match(rolePushMigration, /not \('push'=any\(coalesce\(v_rule_channels/);
assert.match(configurableRuleMigration, /e\.event_key not like '%:repeat:%'/);
assert.match(expandedRuleMigration, /p_channel='push'/, "Legacy migration remains available for upgrade history");
console.log("Expanded notification rule delivery contract passed.");
