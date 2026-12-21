const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const admin = fs.readFileSync(path.join(root, "js/retention-admin.js"), "utf8");
const privacy = fs.readFileSync(path.join(root, "js/privacy-gdpr-admin.js"), "utf8");
const notifications = fs.readFileSync(path.join(root, "js/notification-management.js"), "utf8");
const security = fs.readFileSync(path.join(root, "js/security-overview-admin.js"), "utf8");
const panels = admin + security;
const areas = ["overview", "security-data", "configuration", "records", "misc"];
for (const area of areas) {
  assert.ok(admin.includes("id:'" + area + "'"), "missing top-to-bottom System Admin area: " + area);
}
for (const panel of ["assurance", "security", "data", "notifications", "recovery", "operations", "audit"]) {
  assert.match(panels, new RegExp('data-system-admin-panel="' + panel + '"'), "missing retained panel: " + panel);
}
assert.match(admin, /organiseSystemAdminAreas\(\)/, "System Admin should assemble the four simple areas.");
assert.match(admin, /data-system-admin-nav=/, "System Admin should retain its app-style bottom navigation.");
assert.match(admin, /setSystemAdminTab\('overview'\)/, "System Admin should open on the Overview area.");
const initialWorkspace = admin.slice(admin.indexOf("function showRetentionAdmin"), admin.indexOf("function organiseSystemAdminAreas"));
assert.doesNotMatch(initialWorkspace, /showPrivacyGdprCentre\(\)/, "The Security workspace should load only when its navigation destination is selected.");
assert.match(admin, /if\(areaId==='security-data'&&!preserveSecurityContent\)/, "Selecting Security should initialise its content on demand.");
assert.match(initialWorkspace, /setSystemAdminTab\('overview'\)/, "A fresh System Admin launch must select Overview.");
assert.match(initialWorkspace, /system-admin-audit-launch/, "Records & Activity should present the audit log as a clear tool card.");
assert.match(admin, /area\.hidden=index!==0/, "Only the selected System Admin area should be visible.");
assert.match(admin, /root\.querySelectorAll\('\[data-system-admin-area\]'\)/, "Bottom navigation should switch between the four areas.");
assert.ok(admin.includes('<span>Overview</span>'), "Bottom navigation should include Overview.");
assert.ok(admin.includes('<span>Security</span>'), "Bottom navigation should include Security.");
assert.ok(admin.includes('<span>Configure</span>'), "Bottom navigation should include Configure.");
assert.ok(admin.includes('<span>Activity</span>'), "Bottom navigation should include Activity.");
assert.ok(admin.includes('<span>Improvements</span>'), "Bottom navigation should name the improvement register destination.");
assert.match(admin, /title:\x27Improvements\x27|title:\x22Improvements\x22/, "The improvement register area should use its proper page title.");
assert.match(admin, /IMPROVEMENT REGISTER/, "The improvement register should have a clear section label.");
assert.match(admin, /position:sticky;bottom:0/, "System Admin bottom navigation should remain sticky at the bottom.");
assert.match(admin, /System Admin visual system — one consistent navy\/blue application language/, "System Admin should define one shared visual language.");
assert.match(admin, /\.system-admin-home \.system-admin-hero\{background:linear-gradient\(125deg,#102b43/, "System Admin hero should use the navy/blue identity.");
assert.match(admin, /\.system-admin-home \.system-admin-nav button\.is-active\{border-color:#1d5275;background:linear-gradient/, "Active bottom navigation should use the same navy/blue identity.");
assert.match(admin, /\.system-admin-home \.privacy-suite \.pgc-security-card/, "Security cards should inherit the shared System Admin styling.");
assert.match(admin, /\.system-admin-home \.notification-management \.fa-summary-card/, "Configure cards should inherit the shared System Admin styling.");

assert.ok(admin.includes("loadSystemAdminAuditLog(null,"), "Audit tab must open the existing protected audit log");
assert.match(admin, /NOT VERIFIED/, "Recovery panel must not claim unverified backup evidence is healthy");
assert.doesNotMatch(privacy, /Advanced privacy governance|pgc-advanced-governance/, "The Security workspace must stay focused and must not expose a full GDPR governance suite");
assert.doesNotMatch(privacy, /onclick="showPersonalDataManagement\(\)"/, "Detailed personal-data case management must stay parked, not in the active Security workspace.");
assert.doesNotMatch(privacy, /onclick="showRetentionHolds\(\)"/, "Detailed retention-hold case management must stay out of the everyday workspace.");
const activeWorkspace = admin.slice(admin.indexOf("function showRetentionAdmin"), admin.indexOf("function organiseSystemAdminAreas"));
assert.doesNotMatch(activeWorkspace, /renderClubPolicyEditor\(retentionAdminData\.policy_content/, "Detailed club privacy policy editing must not appear in active System Admin.");
assert.doesNotMatch(activeWorkspace, /<summary>Retention rules/, "Detailed retention rule administration must remain parked.");
assert.match(admin, /system-admin-data-snapshot/, "System Admin should retain a compact technical data-safeguard snapshot.");
assert.match(admin, /Configured retention rules enabled/, "The data-safeguard snapshot should show enabled retention rules.");
assert.match(admin, /onclick="showNotificationManagement\(\)">Manage notifications/, "System Configuration should provide a direct entry to notification settings.");
assert.doesNotMatch(privacy, /onclick="loadSystemAdminAuditLog\(\)"/, "Audit access should be consolidated under Records & Activity.");

assert.match(admin, /function showAdvancedRetentionManagement\(/, "Detailed retention administration must remain preserved as an explicitly parked specialist screen.");
assert.match(admin, /function renderClubPolicyEditor\(/, "Detailed club privacy policy editor must be preserved in source for parked future work.");
assert.match(admin, /function showRetentionHolds\(/, "Retention hold safeguards must be preserved in source for future access.");
assert.match(admin, /function saveRetentionPolicy\(/, "Retention policy save handler must remain preserved while the detailed editor is parked.");
assert.match(admin, /function runRetentionDryRun\(/, "Retention preview handler must remain preserved while the detailed workflow is parked.");
assert.match(notifications, /<details class="notification-form-module" open><summary>Rule and recipients<\/summary>/, "Notification rule editor should open on its primary settings module.");
assert.match(notifications, /<summary>Delivery method<\/summary>/, "Notification delivery method should have its own module.");
assert.match(notifications, /<summary>Timing and behaviour<\/summary>/, "Notification timing and behaviour should be grouped separately.");
assert.match(notifications, /<details class="fa-section notification-global-settings">/, "Quiet hours should be tucked into a compact expandable settings section.");
assert.equal((notifications.match(/title: "(?:Recent delivery activity|Notification event history|Configuration history)"/g)||[]).length, 3, "Activity should retain three distinct notification history cards.");
assert.match(notifications, /<details class="system-admin-history-card">/, "Notification histories should remain collapsed in expandable Activity cards.");
assert.match(notifications, /saveNotificationRule\(ruleKey\)/, "Modular notification editor must retain its existing save handler.");
console.log("System Admin four-area workspace smoke checks passed.");
