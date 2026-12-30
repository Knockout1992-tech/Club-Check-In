const assert = require("node:assert/strict");
const fs = require("node:fs");
const sharedPushUi = fs.readFileSync("js/push-notification-settings.js", "utf8");

const migration = fs.readFileSync("supabase/migrations/20261224190000_role_based_push_notifications.sql", "utf8");
const subscriptions = fs.readFileSync("supabase/functions/role_push_subscriptions/index.ts", "utf8");
const dispatcher = fs.readFileSync("supabase/functions/role_push_dispatch/index.ts", "utf8");
const roleUi = fs.readFileSync("js/role-push-notifications.js", "utf8");
const coachUi = fs.readFileSync("js/notifications.js", "utf8");
const coachSubscriptions = fs.readFileSync("supabase/functions/coach_push_subscriptions/index.ts", "utf8");
const coachDispatcher = fs.readFileSync("supabase/functions/coach_push_dispatch/index.ts", "utf8");
const shell = fs.readFileSync("js/shell.js", "utf8");
const firstAiderAdmin = fs.readFileSync("js/first-aider-admin.js", "utf8");
const inbox = fs.readFileSync("js/notification-inbox.js", "utf8");
const html = fs.readFileSync("index.html", "utf8");
const retentionAdmin = fs.readFileSync("js/retention-admin.js", "utf8");
const styles = fs.readFileSync("css/styles.css", "utf8");

assert.match(migration, /create table if not exists public\.role_push_preferences/i);
assert.match(migration, /primary key \(person_id, role_key\)/i);
assert.match(migration, /create table if not exists public\.role_push_subscriptions/i);
assert.match(migration, /unique\(endpoint,role_key\)/i);
assert.match(migration, /enable row level security/i);
assert.match(migration, /revoke all[\s\S]*from public, anon, authenticated/i);
assert.match(migration, /grant all[\s\S]*to service_role/i);
assert.match(migration, /after insert or update of status/i);
assert.match(migration, /new\.channel='dashboard'[\s\S]*new\.status='sent'/i);
assert.match(migration, /new\.channel <> 'push'/i);
assert.doesNotMatch(migration, /recipient_role in \([^)]*system_admin/i);

assert.match(subscriptions, /user_auth_sessions/);
assert.match(subscriptions, /installation_user_access/);
assert.match(subscriptions, /user_role_assignments/);
assert.match(subscriptions, /role_push_preferences/);
assert.match(subscriptions, /role_push_subscriptions/);
assert.match(subscriptions, /\.select\("push_enabled,category_preferences"\)[\s\S]*?\.single\(\)/,
  "Role preference saves must return the persisted values for the shared save verifier");
assert.match(subscriptions, /preferences:\s*\{[\s\S]*?categories:\s*\{ \.\.\.DEFAULT_CATEGORIES\[role\]/,
  "Role preference save response must return the saved categories in the UI's expected shape");
assert.match(subscriptions, /"first_aider"/);
assert.match(subscriptions, /"admin"/);
assert.match(subscriptions, /"revoke_device"/);
assert.doesNotMatch(subscriptions, /select\([^\n]*endpoint[^\n]*p256dh/i,
  "Device-list response must not expose push endpoints or encryption keys");

assert.match(dispatcher, /COACH_PUSH_WEBHOOK_SECRET/);
assert.match(dispatcher, /\.select\("id,event_id,recipient_role,recipient_id,status,channel,attempt_count"\)/,
  "Role push dispatch must load the persisted attempt count before incrementing it");
assert.match(dispatcher, /role_push_preferences/);
assert.match(dispatcher, /push_enabled !== true/);
assert.match(dispatcher, /CATEGORY_BY_RULE/);
assert.match(dispatcher, /role_push_subscriptions/);
assert.doesNotMatch(dispatcher, /update\(\{ revoked_at:/,
  "Provider errors must never revoke Admin or First-Aider device subscriptions");
assert.match(dispatcher, /subscription retained/);

assert.match(roleUi, /rolePushNotificationControlMarkup/);
assert.ok(roleUi.includes("renderSharedPushNotificationSettings({"),
  "Admin, First Aider and System Admin settings must use the shared renderer");
assert.ok(roleUi.includes("saveSharedPushNotificationPreferences({"),
  "Admin, First Aider and System Admin settings must use the shared save and verification flow");
assert.match(sharedPushUi, /function renderSharedPushNotificationSettings/);
assert.match(sharedPushUi, /function saveSharedPushNotificationPreferences/);
assert.match(sharedPushUi, /function updateSharedPushNotificationToggle/);
assert.ok(html.indexOf("push-notification-settings.js") < html.indexOf("role-push-notifications.js"));

assert.match(roleUi, /isSystemAdminWorkspace[\s\S]*System Admin notification settings/, "The unlocked System Admin workspace must use its own notification label");
assert.match(roleUi, /showRolePushNotificationPreferences/);
assert.match(roleUi, /push_enabled/);
assert.match(sharedPushUi, /Browser permission/);
assert.match(sharedPushUi, /if \(config\.isEnabled\(values\)\) await config\.ensureSubscription/ , "The shared save flow must register a device when the master preference is enabled");
assert.match(roleUi, /push_enabled: master\?\.checked === true/);
assert.match(roleUi, /data-role-push-category/, "Admin and First Aider category preferences must remain individually selectable");
assert.match(roleUi, /categories\s*\}/, "Role category choices must be saved with the master preference");
assert.doesNotMatch(roleUi, /Enable this device|Disable this device|function enableRolePushNotificationsFromSettings|function disableRolePushNotificationsFromSettings/,
  "Device subscriptions are managed automatically without separate enable/disable controls");
assert.match(roleUi, /revokeRolePushNotificationDevice/);
assert.ok(sharedPushUi.includes("${activeDevices.length} registered"), "Role dashboards must use the shared registered-device count");
assert.ok(sharedPushUi.includes('device.active ? "Subscription registered" : "Subscription removed"'), "Device status must reflect the actual subscription record, not the account preference");
assert.ok(roleUi.includes("currentDeviceLabel: rolePushDeviceLabel"), "Role adapters must supply the current browser device label to the shared renderer");

assert.match(roleUi, /role-push-notification-control/);
assert.doesNotMatch(shell, /rolePushNotificationControlMarkup/, "Role push control must not be appended after all dashboard content");
const headerActions = shell.match(/<div class="header-actions">([\s\S]*?)<\/div>/)?.[1] || "";
assert.doesNotMatch(headerActions, /rolePushMarkup/, "Role push settings must not be placed in the global header");
assert.match(html, /<footer class="coach-app-footer">\$\{typeof rolePushNotificationControlMarkup/,
  "Admin push control must sit inside the dashboard card footer");
assert.match(firstAiderAdmin, /coach-app-footer[\s\S]*rolePushNotificationControlMarkup/,
  "First Aider push control must sit inside its dashboard card footer");
assert.match(retentionAdmin, /definition\.id==="overview"[\s\S]*?rolePushNotificationControlMarkup/,
  "System Admin push control must be inside the unlocked Overview area");
const systemAdminLogin = retentionAdmin.slice(retentionAdmin.indexOf("function showSystemAdminLogin()"), retentionAdmin.indexOf("\nasync function unlockSystemAdmin()"));
assert.doesNotMatch(systemAdminLogin, /rolePushNotificationControlMarkup/,
  "System Admin push control must never appear on the PIN entry page");
assert.match(styles, /\.cc-dialog-overlay\s*\{[^}]*z-index:\s*13000/s,
  "Preference feedback dialogs must render above modular popups");

assert.match(subscriptions, /preferences \? preferences\.push_enabled === true : \(devices \|\| \[\]\)\.some/,
  "An existing active device defaults to enabled until an explicit preference is stored");
assert.match(roleUi, /data-role-push-master/);
assert.match(roleUi, /data-state="checking"/);
assert.match(roleUi, /current_endpoint: subscription\?\.endpoint \|\| null/, "Admin, First Aider and System Admin dashboard status must check this browser's exact subscription endpoint");
assert.match(roleUi, /data\.devices\?\.some\(device => device\.current === true && device\.active === true\)/, "Role dashboard status must require an active server-registered subscription on this browser");
assert.match(subscriptions, /select\("id,installation_id,endpoint,device_label,created_at,last_seen_at,revoked_at"\)/, "Role status lookup must compare the current browser endpoint");
assert.match(subscriptions, /device\.endpoint === currentEndpoint && !device\.revoked_at/, "A previously revoked endpoint must not appear active in the dashboard");
assert.match(sharedPushUi, /function markSharedPushNotificationToggleUnavailable/);
assert.match(shell, /refreshRolePushNotificationButton/);
assert.match(html, /role-push-notifications\.js/);

assert.match(coachSubscriptions, /push_enabled/);
assert.match(coachDispatcher, /recipientPreferences\?\.push_enabled === false/);
assert.match(coachUi, /data-coach-preference="push_enabled"/);
assert.match(coachUi, /\["club_communications_enabled", "Club communications"/);
assert.match(coachUi, /\["fixtures_enabled", "Fixtures"/);
assert.match(coachUi, /\["club_events_enabled", "Club events"/);
assert.doesNotMatch(coachUi, /Enable this device|Disable this device/, "Coach device subscriptions must not have separate enable/disable controls");
assert.match(coachUi, /coachPushRequest\("subscribe", subscription\.toJSON\(\)/, "Turning the master preference on must register this device automatically");
assert.match(coachUi, /showCoachNotificationPreferences\(\)/);
assert.match(coachUi, /data\.preferences\?\.push_enabled === true && registeredHere/, "Coach dashboard status must require both the preference and a registered current-browser subscription");
assert.match(coachUi, /current_endpoint: subscription\?\.endpoint \|\| null/, "Coach dashboard status must check the exact browser endpoint");
assert.match(html, /onclick="showCoachNotificationSettings\(\)"/, "Coach dashboard notification button must open the same settings popup as the other dashboards");
assert.doesNotMatch(html, /coach-notification-settings-link/, "Coach must not have a second, separate settings link");
assert.match(sharedPushUi, /config\.verifiedMatches\(values, verified\)/, "The shared save flow must verify persisted settings after reloading them");
assert.match(coachUi, /coachPreferenceSaveInProgress/, "Settings save must prevent duplicate submissions");
assert.match(coachUi, /let coachPreferenceSaveInProgress = false;/,
  "Coach save guard must be declared before the shared handler reads it");
assert.match(coachSubscriptions, /\.select\("push_enabled,club_communications_enabled,fixtures_enabled,club_events_enabled"\)[\s\S]*?\.single\(\)/, "Coach preference upsert must return the values actually persisted");

assert.doesNotMatch(coachUi, /data\.preferences\?\.push_enabled === true && activeDevice/, "Coach status must not use the old preference-only status check");
assert.match(inbox, /get_personal_notification_inbox/);
assert.match(inbox, /Dashboard notifications only/);
assert.match(inbox, /activePersonalNotificationRole/);

console.log("Role-based push settings and dashboard/push separation contract passed.");




// Shared modular Notification Centre popup contract.
assert.match(inbox, /openClubFormModal\(\{[\s\S]*?id: "notification-centre-overlay"/,
  "View all notifications must open the shared modular popup");
assert.match(inbox, /classList\.add\("notification-centre-modal"\)/,
  "Notification Centre must receive its modal layout class");
assert.match(inbox, /function closeNotificationCentre\(\)[\s\S]*?closeClubFormModal\("notification-centre-overlay"\)/,
  "Notification Centre must close through the shared modal helper");
assert.match(inbox, /data-notification-centre-filter="all"/);
assert.match(inbox, /data-notification-centre-filter="unread"/);
assert.match(inbox, /data-notification-centre-filter="club"/);
assert.match(inbox, /data-notification-centre-filter="team"/);
assert.match(inbox, /markAllHeaderNotificationsRead\(\)/);
const notificationCss = fs.readFileSync("css/styles.css", "utf8");
assert.match(notificationCss, /\.notification-centre-modal \.um-create-dialog/,
  "Notification Centre must use the shared modal layout");
console.log("Shared modular Notification Centre popup contract passed.");
