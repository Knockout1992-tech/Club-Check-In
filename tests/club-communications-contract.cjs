const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

const migration = read("supabase/migrations/20261221160000_club_communication_board.sql");
const endpoint = read("supabase/functions/manage_club_communications/index.ts");
const adminUi = read("js/club-communications.js");
const html = read("index.html");
const styles = read("css/styles.css");

for (const table of [
  "club_announcements",
  "club_announcement_attachments",
  "club_announcement_reads",
  "club_announcement_audit"
]) {
  assert.ok(migration.includes("alter table public." + table + " enable row level security"));
  assert.ok(migration.includes("revoke all on public." + table + " from anon, authenticated"));
}
assert.ok(migration.includes("public = false"));
assert.ok(migration.includes("file_size_limit"));
assert.ok(migration.includes("'application/pdf'"));
assert.ok(migration.includes("grant all on public.club_announcements to service_role"));

assert.ok(endpoint.includes("get_authenticated_person_id"));
assert.ok(endpoint.includes('role === "admin" ? "senior" : "coach"'));
assert.ok(endpoint.includes("system_admin_authorised === true"));
assert.ok(endpoint.includes('if (role !== "admin")'),
  "All communication mutations must be restricted to the existing Admin role");
assert.ok(endpoint.includes("createSignedUploadUrl"));
assert.ok(endpoint.includes("createSignedUrl"));
assert.ok(endpoint.includes('action === "history"'));
assert.ok(adminUi.includes("showClubCommunicationHistory"));
assert.ok(adminUi.includes("Recorded publishing, editing and attachment changes."));
for (const action of ["archive", "save", "add_attachment", "remove_attachment"]) {
  assert.ok(endpoint.includes('action === "' + action + '"'));
}

assert.ok(adminUi.includes("currentAuthSessionToken"));
assert.ok(adminUi.includes("getInstallationID()"));
assert.ok(adminUi.includes('currentRole === "coach"'));
assert.ok(adminUi.includes("Share Club Portal link"));
assert.ok(adminUi.includes("https://rhrufc-mini.pages.dev/?communication="));
assert.ok(adminUi.includes("uploadToSignedUrl"));
assert.ok(html.includes("js/club-communications.js"));
assert.ok(html.includes("showClubCommunications()"));

assert.ok(adminUi.includes("either a message or an attachment before saving"));
assert.ok(adminUi.includes('item.body?.trim()'));
assert.ok(adminUi.includes('aria-label="Open announcement image"'));
assert.ok(read("css/styles.css").includes(".club-communication-attachments img{display:block;width:100%;height:auto;max-height:none;object-fit:contain"));

assert.ok(adminUi.includes("clubCommunicationBuckets"));
assert.ok(adminUi.includes("Current announcements"));
assert.ok(adminUi.includes("Previous announcements"));
assert.ok(adminUi.includes('section("Archive"'));
assert.ok(adminUi.includes("clubCommsImportance"));
assert.ok(adminUi.includes("clubCommsStatus"));
assert.ok(adminUi.includes("clubCommsFrom"));
assert.ok(adminUi.includes("clubCommsTo"));
assert.ok(adminUi.includes("clearClubCommunicationFilters"));
assert.ok(styles.includes(".coach-app-dashboard .coach-app-actions{"));
assert.ok(styles.includes("position:sticky;"));
assert.ok(styles.includes("bottom:0;"));
assert.ok(styles.includes("env(safe-area-inset-bottom, 0px)"));

assert.ok(adminUi.includes('item.status !== "archived"'));

assert.ok(adminUi.includes('id="clubCommunicationSendParentUpdate"'), "Editing a currently published communication must expose the parent update notification option");
assert.ok(adminUi.includes('status === "published" && existingItem?.status === "published"'), "Parent update notifications must only be requested when saving an existing published communication");
assert.ok(adminUi.includes("send_parent_notification: sendParentNotification"), "The editor must pass the explicit parent notification choice to the authenticated backend");
assert.ok(adminUi.includes("parent_notification_queued_count"), "The editor must report whether parent notifications were actually queued");
assert.ok(endpoint.includes("body?.send_parent_notification === true"), "The backend must require an explicit editor opt-in");
assert.ok(endpoint.includes('from("parent_push_preferences")') && endpoint.includes('from("parent_push_subscriptions")'), "Parent delivery must respect account opt-in and active device subscriptions");
assert.ok(endpoint.includes('from("parent_push_deliveries").insert(deliveries)'), "Parent updates must enter the separate Portal parent-push outbox");
assert.ok(endpoint.includes('"announcement-update:" + id + ":" + crypto.randomUUID()'), "Each editor-requested announcement update must have a unique delivery key");
assert.ok(endpoint.includes("existing.status !== \\"published\\"") && endpoint.includes("new Date(publishedAt).getTime() > Date.now()") && endpoint.includes("new Date(expiresAt).getTime() <= Date.now()"), "The backend must reject requests outside the saved publication window");


// Coach and Admin Check-In notifications are independent of the parent-facing Portal.
const staffPushMigration = read("supabase/migrations/20261226120000_admin_club_communication_push.sql");
const roleDispatcher = read("supabase/functions/role_push_dispatch/index.ts");
const roleSubscriptions = read("supabase/functions/role_push_subscriptions/index.ts");
const roleSettings = read("js/role-push-notifications.js");
const inbox = read("js/notification-inbox.js");
const pushClient = read("js/notifications.js");
const auth = read("js/auth.js");
assert.ok(staffPushMigration.includes("admin_club_communication_published"));
assert.ok(staffPushMigration.includes("array['dashboard','push']"));
assert.ok(staffPushMigration.includes("'admin',ura.person_id,'dashboard','sent'"));
assert.ok(staffPushMigration.includes("coach_notification_outbox"), "Existing Coach push outbox must be preserved");
assert.ok(roleDispatcher.includes('admin_club_communication_published: "club_communications"'));
assert.ok(roleDispatcher.includes("event.payload?.communication_id"));
assert.ok(roleSubscriptions.includes("club_communications: true"));
assert.ok(roleSettings.includes('"club_communications", "Club Communications"'));
assert.ok(inbox.includes('key === "admin_club_communication_published"'));
assert.ok(pushClient.includes("storeClubCommunicationNotificationTarget"));
assert.ok(pushClient.includes("openPendingClubCommunicationNotification"));
assert.ok(auth.includes("await openPendingClubCommunicationNotification()"));


console.log("Club Communications contract checks passed: Admin-only publishing, Coach read-only sharing, private attachments, section grouping, archive separation and filters.");
