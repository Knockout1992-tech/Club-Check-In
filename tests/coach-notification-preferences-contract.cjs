const assert = require("node:assert/strict");
const fs = require("node:fs");
const sharedPushUi = fs.readFileSync("js/push-notification-settings.js", "utf8");

const migration = fs.readFileSync("supabase/migrations/20261224155300_coach_notification_preferences_and_devices.sql", "utf8");
const lifecycleMigration = fs.readFileSync("supabase/migrations/20261226130000_coach_push_endpoint_invalidation.sql", "utf8");
const subscriptions = fs.readFileSync("supabase/functions/coach_push_subscriptions/index.ts", "utf8");
const dispatcher = fs.readFileSync("supabase/functions/coach_push_dispatch/index.ts", "utf8");
const ui = fs.readFileSync("js/notifications.js", "utf8");
const html = fs.readFileSync("index.html", "utf8");
const styles = fs.readFileSync("css/styles.css", "utf8");

assert.match(migration, /create table if not exists public\.coach_notification_preferences/i);
assert.match(migration, /person_id text primary key[\s\S]*references public\.approved_users\(person_id\)/i);
assert.match(migration, /club_communications_enabled boolean not null default true/i);
assert.match(migration, /fixtures_enabled boolean not null default true/i);
assert.match(migration, /club_events_enabled boolean not null default true/i);
assert.match(migration, /alter table public\.coach_push_subscriptions[\s\S]*add column if not exists device_label/i);
assert.match(migration, /enable row level security/i);
assert.match(migration, /revoke all[\s\S]*from public, anon, authenticated/i);
assert.match(migration, /grant all[\s\S]*to service_role/i);

assert.match(subscriptions, /get_authenticated_person_id/);
assert.match(subscriptions, /installation_user_access/);
assert.match(subscriptions, /"list"/);
assert.match(subscriptions, /"update_preferences"/);
assert.match(subscriptions, /"revoke_device"/);
assert.match(subscriptions, /\.eq\("person_id", personId\)/);
assert.match(subscriptions, /\.eq\("id", deviceId\)\.eq\("person_id", personId\)/);
assert.doesNotMatch(subscriptions, /select\(".*endpoint.*p256dh.*auth_secret/i,
  "Device-list response must not expose push endpoints or encryption keys");
assert.match(subscriptions, /device_label:/);

assert.match(dispatcher, /coach_notification_preferences/);
assert.match(dispatcher, /club_communications_enabled/);
assert.match(dispatcher, /fixtures_enabled/);
assert.match(dispatcher, /club_events_enabled/);
assert.match(dispatcher, /recipientPreferences\?\.[\s\S]*?=== false/);

assert.match(ui, /showCoachNotificationPreferences/);
assert.ok(ui.includes("renderSharedPushNotificationSettings({"),
  "Coach settings must use the shared dashboard settings renderer");
assert.ok(ui.includes("saveSharedPushNotificationPreferences({"),
  "Coach settings must use the shared save and verification flow");
assert.match(sharedPushUi, /function renderSharedPushNotificationSettings/);
assert.match(sharedPushUi, /function saveSharedPushNotificationPreferences/);
assert.match(sharedPushUi, /function updateSharedPushNotificationToggle/);
assert.ok(sharedPushUi.includes('device.active ? "Subscription registered" : "Subscription removed"'));
assert.ok(sharedPushUi.includes("config.verifiedMatches"));
assert.ok(html.indexOf("push-notification-settings.js") < html.indexOf("notifications.js"));

assert.match(ui, /saveCoachNotificationPreferences/);
assert.match(ui, /revokeCoachNotificationDevice/);
assert.match(ui, /getCoachDeviceLabel/);
assert.ok(ui.includes("currentDeviceLabel: getCoachDeviceLabel"), "Coach adapter must supply the current browser label to the shared renderer.");
assert.match(ui, /coachPushRequest\("list"\)/);
assert.match(ui, /current_endpoint: subscription\?\.endpoint \|\| null/, "Coach dashboard must send the exact browser endpoint for subscription status");
assert.match(ui, /data\.devices\?\.some\(device => device\.current === true && device\.active === true\)/, "Coach dashboard must require a current, active server registration");
assert.match(ui, /data\.preferences\?\.push_enabled === true && registeredHere/, "Coach dashboard must combine preference and actual browser registration");
assert.ok(sharedPushUi.includes("activeDevices.length + \" registered\"") || sharedPushUi.includes("${activeDevices.length} registered"), "Shared UI must count registered devices");
assert.ok(sharedPushUi.includes('device.active ? "Subscription registered" : "Subscription removed"'), "Device push status must follow the actual subscription record, independently of preferences.");
assert.match(sharedPushUi, /Browser permission/);
const settingsHandler = ui.match(/async function showCoachNotificationSettings\(\)\s*\{([\s\S]*?)\n\}/)?.[1] || "";
assert.match(settingsHandler, /showCoachNotificationPreferences\(\)/, "The Coach dashboard control must open the preferences popup.");
assert.doesNotMatch(settingsHandler, /appConfirm\(/, "The Coach dashboard control must not directly toggle push.");
assert.match(styles, /coach-notification-settings-panel/);
assert.match(styles, /coach-notification-device/);


assert.match(lifecycleMigration, /add column if not exists invalidated_at timestamptz/i);
assert.match(subscriptions, /invalidated_at/);
assert.match(subscriptions, /status: device\.revoked_at \? "removed" : "active"/);
assert.match(subscriptions, /active: !device\.revoked_at/);
assert.doesNotMatch(dispatcher, /is\("invalidated_at", null\)/,
  "Historical provider-invalidated devices must remain eligible for future Coach push attempts");
assert.doesNotMatch(dispatcher, /invalidated_at: new Date\(\)\.toISOString\(\)/,
  "Provider errors must not invalidate or revoke a saved Coach device subscription");
assert.doesNotMatch(subscriptions, /device\.invalidated_at \? "endpoint_invalid"/,
  "Historical provider errors must not make a saved Coach device appear removed or inactive");
assert.match(subscriptions, /active: !device\.revoked_at/);

assert.match(subscriptions, /current_endpoint_invalidated: currentEndpointInvalidated/);
assert.match(ui, /health\.current_endpoint_invalidated === true/);
assert.match(ui, /await subscription\.unsubscribe\(\);\s*subscription = null;/);

console.log("Coach notification preferences and device-management contract passed.");
