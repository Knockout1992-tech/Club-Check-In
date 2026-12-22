const fs = require("node:fs");
const assert = require("node:assert/strict");

const migration = fs.readFileSync("supabase/migrations/20261222090000_coach_club_communication_push.sql", "utf8");
const dispatcher = fs.readFileSync("supabase/functions/coach_push_dispatch/index.ts", "utf8");
const settings = fs.readFileSync("js/notification-management.js", "utf8");

assert.match(migration, /coach_club_communication_published/);
assert.match(migration, /trg_queue_club_communication_coach_push/);
assert.match(migration, /new\.status <> 'published'/);
assert.match(migration, /on conflict \(event_key\) do nothing/);
assert.match(dispatcher, /event\.source_type === "club_communication"/);
assert.match(dispatcher, /eq\("role_key", "coach"\)/);
assert.match(dispatcher, /New club communication/);
assert.match(settings, /coach_club_communication_published: "Immediately when a Club Communication is first published/);

console.log("Club communication Coach push contract passed.");
