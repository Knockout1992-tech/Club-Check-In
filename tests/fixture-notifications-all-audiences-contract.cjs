const fs = require("node:fs");
const assert = require("node:assert/strict");

const migration = fs.readFileSync("supabase/migrations/20261226160000_fixture_notifications_all_audiences.sql", "utf8");
const coachDispatcher = fs.readFileSync("supabase/functions/coach_push_dispatch/index.ts", "utf8");
const roleDispatcher = fs.readFileSync("supabase/functions/role_push_dispatch/index.ts", "utf8");
const roleSubscriptions = fs.readFileSync("supabase/functions/role_push_subscriptions/index.ts", "utf8");
const roleUi = fs.readFileSync("js/role-push-notifications.js", "utf8");
const inbox = fs.readFileSync("js/notification-inbox.js", "utf8");
const notifications = fs.readFileSync("js/notifications.js", "utf8");
const auth = fs.readFileSync("js/auth.js", "utf8");

for (const kind of ["published", "updated", "cancelled"]) {
  assert.match(migration, new RegExp("admin_fixture_" + kind));
  assert.match(migration, new RegExp("coach_fixture_" + kind));
  assert.match(migration, new RegExp("admin_club_event_" + kind));
}
assert.match(migration, /coach-fixture-dashboard:/);
assert.match(migration, /admin-fixture-dashboard:/);
assert.match(migration, /coach-planner-fixture-dashboard:/);
assert.match(migration, /admin-planner-fixture-dashboard:/);
assert.match(migration, /'coach',a\.person_id,'dashboard','sent'/);
assert.match(migration, /'admin',r\.person_id,'dashboard','sent'/);
assert.match(roleDispatcher, /admin_fixture_published: "fixtures"/);
assert.match(roleDispatcher, /admin_club_event_published: "fixtures"/);
assert.match(roleSubscriptions, /admin: \{ parent_verification: true, club_communications: true, fixtures: true \}/);
assert.match(roleUi, /\["fixtures", "Fixtures"/);
assert.match(inbox, /key\.startsWith\("admin_fixture_"\)/);
assert.match(inbox, /key\.startsWith\("coach_fixture_"\)/);
assert.match(inbox, /key\.startsWith\("admin_club_event_"\)/);
assert.match(inbox, /openDashboardEvent\(eventId, destinationRole\)/);
assert.match(notifications, /target\.source === "match_fixture"/);
assert.match(notifications, /viewMatchFixture\(eventId\)/);
assert.match(auth, /await openPendingCoachNotification\(\)/);

assert.match(notifications, /target\.source === "season_planner" && isAdmin/);
console.log("Fixture notification all-audience contract passed.");
