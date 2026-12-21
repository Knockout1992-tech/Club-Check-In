const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const admin = fs.readFileSync(path.join(root, "js/retention-admin.js"), "utf8");
const privacy = fs.readFileSync(path.join(root, "js/privacy-gdpr-admin.js"), "utf8");
const security = fs.readFileSync(path.join(root, "js/security-overview-admin.js"), "utf8");
const panels = admin + security;
const nav = ["assurance", "security", "data", "notifications", "recovery", "operations", "audit"];
for (const tab of nav) {
  assert.match(admin, new RegExp('data-system-admin-nav="' + tab + '"'), "missing nav item: " + tab);
  assert.match(panels, new RegExp('data-system-admin-panel="' + tab + '"'), "missing panel: " + tab);
}
assert.match(admin, /setSystemAdminTab\('assurance'\)/, "System Admin should open on Overview");
assert.match(admin, /loadSystemAdminAuditLog\(null, 'reset'\)/, "Audit tab must open the existing protected audit log");
assert.match(admin, /NOT VERIFIED/, "Recovery panel must not claim unverified backup evidence is healthy");
assert.match(privacy, /Advanced privacy governance/, "Advanced governance tools must remain available in the Security area");
console.log("System Admin navigation smoke checks passed.");
