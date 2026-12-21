const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const calls = [];
  await page.exposeFunction("__rpc", async (name, args) => {
    calls.push({ name, args });
    if (name === "list_personal_data_requests") return { data: { success: true, requests: [] }, error: null };
    if (name === "get_privacy_gdpr_dashboard") return { data: {
      open_requests: 0, open_incidents: 0, critical_incidents: 0, active_holds: 0,
      overdue_data_requests: 0, requests_due_7_days: 0, overdue_reviews: 0,
      processing_reviews_due: 0, processor_reviews_due: 0, recent_security_signals: []
    }, error: null };
    if (name === "list_privacy_security_alerts") return { data: { alerts: [] }, error: null };
    if (name === "get_retention_admin_data") return { data: { policies: [{ policy_key: "attendance", record_type: "Attendance records", action: "delete", enabled: true }, { policy_key: "security", record_type: "Security logs", action: "delete", enabled: false }], runs: [{ run_mode: "scheduled", status: "completed", started_at: "2026-12-21T03:15:00Z", completed_at: "2026-12-21T03:16:00Z" }] }, error: null };
    if (name === "list_privacy_security_alert_history") return { data: { alerts: [
      { id: 41, title: "Repeated authentication failures", severity: "high", status: "resolved", summary: "Test alert summary", source_system: "club_check_in", source_event_type: "pin_verification", event_count: 4, first_seen_at: "2026-12-18T10:00:00Z", last_seen_at: "2026-12-18T10:05:00Z", reviewed_by: "System Admin", review_notes: "Reviewed and closed after incident assessment.", reviewed_at: "2026-12-18T10:10:00Z" },
      { id: 42, title: "Repeated personal data bundle access", severity: "high", status: "false_positive", summary: "Test false-positive summary", source_system: "club_check_in", source_event_type: "personal_data_bundle_accessed", event_count: 3, first_seen_at: "2026-12-18T11:00:00Z", last_seen_at: "2026-12-18T11:05:00Z", reviewed_by: "System Admin", review_notes: "Expected administrator activity.", reviewed_at: "2026-12-18T11:10:00Z" }
    ] }, error: null };
    if (name === "list_privacy_incidents") return { data: { incidents: [] }, error: null };
    if (name === "list_privacy_incident_events") return { data: { events: [] }, error: null };
    if (name === "save_privacy_incident") return { data: { success: true, incident_ref: "INC-TEST-001" }, error: null };
    if (name === "list_privacy_compliance_register") return { data: { controls: [
      { id: 1, area: "Accountability", title: "Privacy governance", description: "Test control", status: "needs_review", owner: "", due_at: null, evidence_notes: "", last_reviewed_at: null }
    ] }, error: null };
    if (name === "list_privacy_governance_registers") return { data: { processing: [{ id: 7, processing_key: "PLAYERS", purpose: "Player registration", data_subjects: "Players", data_categories: "Contact details", special_category_data: false, lawful_basis: "Legitimate interests", article9_condition: "", recipients: "Club officials", retention_rule: "Club policy", systems: "Club Check-In", owner: "Test owner", review_due_at: null, status: "needs_review", evidence_notes: "" }], processors: [{ id: 8, processor_name: "Hosting provider", contract_status: "needs_review", security_review_status: "needs_review", owner: "Test owner" }], dpias: [{ id: 9, assessment_ref: "DPIA-01", processing_activity: "Player registration", screening_outcome: "screening_required", owner: "Test owner" }] }, error: null };
    throw new Error("Unexpected privacy RPC: " + name);
  });
  await page.setContent('<html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><main id="app"></main><script>window.currentSystemAdminPIN="TEST-PIN";window.requireSystemAdminSession=()=>true;window.renderShell=html=>{document.getElementById("app").innerHTML=html};window.showRetentionAdmin=()=>{};window.setSystemAdminTab=()=>{};window.showPersonalDataManagement=()=>{};window.showRetentionHolds=()=>{};window.loadSystemAdminAuditLog=()=>{};window.appAlert=async()=>{};window.supabaseClient={rpc:(name,args)=>window.__rpc(name,args)};</script></body></html>');
  await page.evaluate(() => { const root=document.createElement("div");root.className="system-admin-home";root.innerHTML='<header class="system-admin-page-hero"><div><span>SYSTEM ADMIN · SECURITY</span><h2>Security</h2><p>Access, alerts, safeguards and recovery evidence.</p></div></header><div id="system-admin-security-content"></div>';document.getElementById("app").appendChild(root); });
  const systemAdmin = fs.readFileSync(path.resolve(__dirname, "../js/retention-admin.js"), "utf8");
  const securityPanel = systemAdmin.slice(systemAdmin.indexOf('data-system-admin-panel="security"'), systemAdmin.indexOf('renderSystemAdminAssurancePanel()'));
  assert.match(securityPanel, /Loading security controls/, "Security landing should mount the Security Centre directly.");
  assert.match(systemAdmin, /setSystemAdminTab\('overview'\);/, "System Admin should open on Overview rather than loading the Security workspace first");
  assert.match(systemAdmin, /if\(areaId==='security-data'&&!preserveSecurityContent\)/, "System Admin should load the Privacy Centre when Security is selected.");
  assert.ok(systemAdmin.includes("showPrivacyGdprCentre();"), "System Admin should retain the existing Security Centre loader.");
  assert.doesNotMatch(securityPanel, /loadSystemAdminAuditLog\(\)|showPersonalDataManagement\(\)|showRetentionHolds\(\)/,
    "Privacy operations must not be duplicated on the Security landing panel");
  assert.match(systemAdmin, /\.system-admin-nav\{[^}]*position:sticky;bottom:0[^}]*display:grid/, "Existing navigation styling should remain untouched in CSS while the old System Admin tabs are retired");
  assert.equal((systemAdmin.match(/data-system-admin-nav=/g)||[]).length, 5, "System Admin should provide five destinations through its bottom navigation");
  const centre = fs.readFileSync(path.resolve(__dirname, "../js/privacy-gdpr-admin.js"), "utf8");
  const operations = fs.readFileSync(path.resolve(__dirname, "../js/privacy-incident-admin.js"), "utf8");
  await page.evaluate(s => window.eval(s), centre);
  await page.evaluate(s => window.eval(s), operations);

  await page.evaluate(() => window.showPrivacyGdprCentre());
  assert.equal(await page.locator(".system-admin-page-hero h2").count(), 1, "Security workspace should use one System Admin page hero.");
  assert.equal(await page.locator(".system-admin-page-hero h2").innerText(), "Security");
  assert.equal(await page.locator(".privacy-suite > .system-admin-section-heading").count(), 0, "The Security landing should rely on the System Admin tab heading and its single in-panel hero.");
  assert.equal(await page.locator(".pgc-advanced-governance").count(), 0, "The primary Security workspace must not expose a full GDPR governance suite");
  assert.deepEqual(calls.map(x => x.name), ["list_privacy_security_alerts"], "Security landing should not load optional governance or incident registers");
  assert.equal(await page.locator(".pgc-security-workspaces .pgc-security-card").count(), 2, "Security landing should present two distinct app-style workspace cards");
  assert.match(await page.locator(".pgc-attention").innerText(), /No high or critical security alerts/);
  assert.equal(await page.locator(".pgc-kpi").count(), 2, "Security landing should show two live alert indicators");
  assert.equal(await page.locator(".pgc-security-card").filter({ hasText: "Retention & recovery" }).count(), 1,
    "Security workspace should expose the basic technical retention status route");
  assert.equal(await page.locator(".pgc-security-card").filter({ hasText: "Personal Data Management" }).count(), 0,
    "Detailed personal-data case management must remain parked from the everyday workspace");
  assert.equal(await page.locator(".pgc-security-card").filter({ hasText: "Retention Holds" }).count(), 0,
    "Detailed retention-hold case management must remain parked from the everyday workspace");
  assert.equal(await page.locator(".pgc-kpi").evaluateAll(nodes => nodes.every(node => node.tagName === "DIV")), true,
    "Security indicators should be read-only summaries");
  await page.evaluate(() => window.showEssentialDataSafeguards());
  assert.match(await page.locator("#pgc-essential-data-content").innerText(), /1 \/ 2/);
  assert.match(await page.locator("#pgc-essential-data-content").innerText(), /Latest processing: COMPLETED/);
  assert.match(await page.locator("#pgc-essential-data-content").innerText(), /Security logs/);
  assert.ok(calls.some(x => x.name === "get_retention_admin_data"), "Safeguards route must load protected retention evidence");
  await page.evaluate(() => window.showPrivacyGdprCentre());
  await page.evaluate(() => window.showPrivacySecurityMonitoring());
  assert.match(await page.locator("#psm-content").innerText(), /No active security alerts/);
  await page.getByRole("button", { name: "View history" }).click();
  assert.match(await page.locator("#psm-history-content").innerText(), /Repeated authentication failures/);
  assert.match(await page.locator("#psm-history-content").innerText(), /false positive/);
  assert.match(await page.locator("#psm-history-content").innerText(), /Reviewed and closed after incident assessment/);
  assert.ok(calls.some(x => x.name === "list_privacy_security_alert_history"), "Completed alert history should use its PIN-verified RPC");
  await page.evaluate(() => window.showPrivacyIncidentManagement());
  assert.match(await page.locator("#pim-content").innerText(), /Incident register/);
  assert.match(await page.locator("#pim-content").innerText(), /Incident register/);
  await page.evaluate(() => window.newPrivacyIncident());
  assert.equal(await page.locator("#privacy-incident-form .pgc-form-module").count(), 4, "Incident casework should be grouped into four modular sections");
  assert.equal(await page.locator("#privacy-incident-form .pgc-form-module[open]").count(), 1, "Only the incident essentials should be expanded initially");
  assert.equal(await page.locator("#pi-title").count(), 1, "Modular incident form must retain the existing save-field contract");
  await page.locator("#pi-title").fill("Test suspected data incident");
  await page.locator("#pi-description").fill("Synthetic test only; no personal data.");
  await page.locator("#privacy-incident-form .pgc-form-module").nth(2).locator("summary").click();
  await page.locator("#pi-decision").fill("Synthetic test decision.");
  await page.locator("#privacy-incident-form .pgc-form-module").nth(3).locator("summary").click();
  await page.locator("#pi-owner").fill("Test owner");
  await page.locator("#pi-awareness").fill("2026-12-18T10:00");
  await page.locator("#privacy-incident-form").evaluate(form => form.requestSubmit());
  await page.waitForFunction(() => document.querySelector("#pim-content"));
  assert.ok(calls.some(x => x.name === "save_privacy_incident"), "Incident save RPC should be called");
  const saved = calls.find(x => x.name === "save_privacy_incident");
  assert.equal(saved.args.p_title, "Test suspected data incident");
  assert.equal(saved.args.p_awareness_at, "2026-12-18T10:00:00.000Z");

  await page.evaluate(() => window.showPrivacyComplianceRegister());
  assert.match(await page.locator("#pcr-content").innerText(), /Privacy governance/);
  await page.evaluate(() => window.showPrivacyGovernanceRegisters());
  assert.match(await page.locator("#pgv-content").innerText(), /Player registration/);
  await page.getByRole("button", { name: "Review / edit →" }).first().click();
  assert.equal(await page.locator("#pgv-record-form").count(), 1, "Governance editor should open without a missing host reference");
  assert.ok(await page.locator("#pgv-record-form .pgc-form-module").count() >= 3, "Governance editor fields should be grouped into expandable modules");
  assert.equal(await page.locator("#pgv-record-form .pgc-form-module[open]").count(), 1, "Governance editor should open only its first module by default");
  assert.equal(await page.locator("#pgv-record-form input[name=purpose]").inputValue(), "Player registration");
  assert.equal(await page.getByRole("button", { name: "← Privacy & GDPR Centre" }).count(), 1, "Governance page should return to the Centre");
  await page.screenshot({ path: "test-results/privacy-gdpr-centre-mobile.png", fullPage: true });
  await browser.close();
  console.log("Privacy & GDPR browser smoke tests passed.");
})().catch(error => { console.error(error); process.exit(1); });
