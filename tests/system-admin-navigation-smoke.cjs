const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const admin = fs.readFileSync(path.join(root, "js/retention-admin.js"), "utf8");
const privacy = fs.readFileSync(path.join(root, "js/privacy-gdpr-admin.js"), "utf8");
const notifications = fs.readFileSync(path.join(root, "js/notification-management.js"), "utf8");
const security = fs.readFileSync(path.join(root, "js/security-overview-admin.js"), "utf8");
const panels = admin + security;
const nav = ["assurance", "security", "data", "notifications", "recovery", "operations", "audit"];
for (const tab of nav) {
  assert.match(admin, new RegExp('data-system-admin-nav="' + tab + '"'), "missing nav item: " + tab);
  assert.match(panels, new RegExp('data-system-admin-panel="' + tab + '"'), "missing panel: " + tab);
}
assert.match(admin, /setSystemAdminTab\('assurance'\)/, "System Admin should open on Overview");
assert.ok(admin.includes("loadSystemAdminAuditLog(null,"), "Audit tab must open the existing protected audit log");
assert.match(admin, /NOT VERIFIED/, "Recovery panel must not claim unverified backup evidence is healthy");
assert.doesNotMatch(privacy, /Advanced privacy governance|pgc-advanced-governance/, "The Security workspace must stay focused and must not expose a full GDPR governance suite");

assert.match(admin, /class="policy-module"/, "Club privacy editor should group related fields into modular sections.");
assert.match(admin, /Document control/, "The modular privacy editor should separate document control.");
assert.match(admin, /Controller and contact details/, "The modular privacy editor should separate contact details.");
assert.match(admin, /Access groups/, "The modular privacy editor should separate access groups.");
assert.match(admin, /Roles and responsibilities/, "The modular privacy editor should separate responsibilities.");
assert.match(admin, /Save club privacy information/, "The modular privacy editor should provide one clear save action.");
assert.match(admin, /<details class="retention-hold-manage"><summary>Review or release this hold<\/summary>/, "Retention hold actions should stay collapsed until needed.");
assert.match(notifications, /<details class="notification-form-module" open><summary>Rule and recipients<\/summary>/, "Notification rule editor should open on its primary settings module.");
assert.match(notifications, /<summary>Delivery method<\/summary>/, "Notification delivery method should have its own module.");
assert.match(notifications, /<summary>Timing and behaviour<\/summary>/, "Notification timing and behaviour should be grouped separately.");
assert.match(notifications, /saveNotificationRule\(ruleKey\)/, "Modular notification editor must retain its existing save handler.");
console.log("System Admin navigation smoke checks passed.");
