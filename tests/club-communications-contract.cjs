const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

const migration = read("supabase/migrations/20261221160000_club_communication_board.sql");
const endpoint = read("supabase/functions/manage_club_communications/index.ts");
const adminUi = read("js/club-communications.js");
const html = read("index.html");

for (const table of [
  "club_announcements",
  "club_announcement_attachments",
  "club_announcement_reads",
  "club_announcement_audit"
]) {
  assert.match(migration, new RegExp("alter table public\\." + table + " enable row level security", "i"));
  assert.match(migration, new RegExp("revoke all on public\\." + table + " from anon, authenticated", "i"));
}
assert.match(migration, /public = false/);
assert.match(migration, /file_size_limit/);
assert.match(migration, /application\\/pdf/);
assert.match(migration, /grant all on public\\.club_announcements to service_role/i);

assert.match(endpoint, /get_authenticated_person_id/);
assert.match(endpoint, /role === "admin" \\? "senior" : "coach"/);
assert.match(endpoint, /system_admin_authorised === true/);
assert.match(endpoint, /if \\(role !== "admin"\\)/,
  "All communication mutations must be restricted to the existing Admin role");
assert.match(endpoint, /createSignedUploadUrl/);
assert.match(endpoint, /createSignedUrl/);
assert.match(endpoint, /action === "archive"/);
assert.match(endpoint, /action === "save"/);
assert.match(endpoint, /action === "add_attachment"/);
assert.match(endpoint, /action === "remove_attachment"/);

assert.match(adminUi, /currentAuthSessionToken/);
assert.match(adminUi, /getInstallationID\\(\\)/);
assert.match(adminUi, /currentRole === "coach"/);
assert.match(adminUi, /Share Parent Portal link/);
assert.match(adminUi, /https:\\/\\/rhrufc-mini\\.pages\\.dev\\/\\?communication=/);
assert.match(adminUi, /uploadToSignedUrl/);
assert.match(html, /js\\/club-communications\\.js/);
assert.match(html, /showClubCommunications\\(\\)/);

console.log("Club Communications contract checks passed: Admin-only publishing, Coach read-only sharing, private attachments and existing session enforcement.");
