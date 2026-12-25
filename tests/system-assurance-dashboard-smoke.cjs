const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.setContent(`<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><main><div id="system-admin-assurance-content"></div><div id="system-admin-assurance-details-content"></div><div id="system-admin-ideas-content"></div><div id="system-admin-recovery-evidence"></div></main><script>
    window.currentSystemAdminPIN = "TEST-PIN";
    window.requireSystemAdminSession = () => true;
    window.APP_VERSION = "V1.5.4";
    window.__tab = null;
    window.setSystemAdminTab = tab => { window.__tab = tab; };
    window.retentionAdminData = { runs: [{ run_mode: "enforcement", status: "succeeded", started_at: new Date().toISOString(), completed_at: new Date().toISOString() }] };
    window.escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
    window.__mode = "healthy";
    window.__backupMode = "not-verified";
    window.__backupStatus = "not-verified";
    window.__calls = [];
    window.__boundaryConclusion = "success";
    window.__boundaryStale = false;
    window.__workflowConclusion = "success";
    window.__liveWorkflowConclusion = "success";
    window.__releaseMode = "match";
    window.__retentionMode = "healthy";
    window.__canonicalSha = "89dec631757d8b72dfcbd41b5eced46bb20d45b8";
    window.fetch = async url => {
      if (String(url).includes("rhrufc-mini.pages.dev/club-check-in/release-manifest.json")) {
        if (window.__releaseMode === "missing") return { ok: false, status: 404 };
        return { ok: true, json: async () => ({
          schema_version: 1,
          canonical_commit: window.__releaseMode === "mismatch" ? "0000000000000000000000000000000000000000" : window.__canonicalSha,
          app_version: "V2.4.6",
          generated_at: new Date().toISOString()
        }) };
      }
      if (String(url).includes("raw.githubusercontent.com/Knockout1992-tech/Club-Match-Availability/system-admin-evidence/live-parent-api-isolation.json")) {
        return { ok: true, json: async () => ({
          conclusion: window.__liveWorkflowConclusion,
          step_conclusion: window.__liveWorkflowConclusion,
          run_number: 19,
          run_url: "https://github.com/Knockout1992-tech/Club-Match-Availability/actions/runs/51321208997",
          updated_at: new Date().toISOString()
        }) };
      }
      if (String(url).includes("raw.githubusercontent.com/Knockout1992-tech/Club-Check-In/release-evidence/production-release.json")) {
        if (window.__releaseMode === "missing-evidence") return { ok: false, status: 404 };
        return { ok: true, json: async () => ({
          schema_version: 1, status: window.__releaseMode === "mismatch" ? "failed" : "verified",
          checked_at: new Date().toISOString(), canonical_sha: window.__canonicalSha,
          mirror_sha: "1234567890123456789012345678901234567890",
          source_sync_sha: window.__releaseMode === "mismatch" ? "0000000000000000000000000000000000000000" : window.__canonicalSha,
          cloudflare_commit_sha: "1234567890123456789012345678901234567890",
          app_version: "V2.4.6", cloudflare_deployment_id: "synthetic-deployment",
          live_http_status: 200, checks: { canonical_source: "pass", source_sync: "pass", cloudflare_deployment: "pass", live_production: "pass" },
          message: "Synthetic release verification."
        }) };
      }
      if (String(url).includes("raw.githubusercontent.com/Knockout1992-tech/Club-Check-In/system-admin-evidence/parent-access-boundary.json")) {
        return { ok: true, json: async () => ({
          branch: "main",
          head_sha: window.__canonicalSha,
          conclusion: window.__workflowConclusion,
          step_conclusion: window.__boundaryConclusion,
          run_number: 151,
          run_url: "https://github.com/Knockout1992-tech/Club-Check-In/actions/runs/51283022051",
          updated_at: window.__boundaryStale ? new Date(Date.now() - 48 * 3600000).toISOString() : new Date().toISOString()
        }) };
      }
      if (String(url).includes("api.github.com/repos/Knockout1992-tech/Club-Check-In/commits/main")) {
        return { ok: true, json: async () => ({ sha: window.__canonicalSha }) };
      }
      if (String(url).includes("Club-Match-Availability/actions/workflows/live-parent-api-isolation.yml/runs?")) {
        return { ok: true, json: async () => ({ workflow_runs: [{
          status: "completed", conclusion: window.__liveWorkflowConclusion, run_number: 19,
          html_url: "https://github.com/Knockout1992-tech/Club-Match-Availability/actions/runs/51321208997",
          head_branch: "main", created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
          jobs_url: "https://api.github.com/repos/Knockout1992-tech/Club-Match-Availability/actions/runs/51321208997/jobs"
        }] }) };
      }
      if (String(url).includes("Club-Match-Availability/actions/runs/51321208997/jobs")) {
        return { ok: true, json: async () => ({ jobs: [{
          name: "live-parent-api-isolation", conclusion: window.__liveWorkflowConclusion, steps: []
        }] }) };
      }
      if (String(url).includes("/actions/workflows/parent-access-boundary-checks.yml/runs?")) {
        return { ok: true, json: async () => ({ workflow_runs: [{
          status: "completed", conclusion: window.__workflowConclusion, run_number: 151,
          html_url: "https://github.com/Knockout1992-tech/Club-Check-In/actions/runs/51283022051",
          head_branch: "test/synthetic-access-boundaries", created_at: window.__boundaryStale ? new Date(Date.now() - 48 * 3600000).toISOString() : new Date().toISOString(),
          jobs_url: "https://api.github.com/repos/Knockout1992-tech/Club-Check-In/actions/runs/51283022051/jobs"
        }] }) };
      }
      if (String(url).includes("/actions/runs/51283022051/jobs")) {
        return { ok: true, json: async () => ({ jobs: [{
          name: "pdm-browser-tests", conclusion: window.__workflowConclusion, steps: [{
            name: "Run synthetic parent, child and role access boundary tests",
            status: "completed", conclusion: window.__boundaryConclusion
          }]
        }] }) };
      }
      throw new Error("Unexpected synthetic fetch: " + url);
    };
    window.supabaseClient = { rpc: async (name, args) => {
      window.__calls.push({ name, args });
      if (name === "get_retention_admin_data") {
        if (window.__retentionMode === "error") return { data: null, error: { message: "synthetic retention failure" } };
        return { data: { runs: [{ run_mode: window.__retentionMode === "unscheduled" ? "enforcement" : "scheduled", status: "succeeded", started_at: new Date().toISOString(), completed_at: new Date().toISOString() }], policies: [] }, error: null };
      }
      if (name === "get_system_admin_assurance") {
        if (window.__mode === "database-error") return { data: null, error: { message: "synthetic failure" } };
        if (window.__mode === "database-incomplete") return { data: {
          checked_at: new Date().toISOString(),
          database: { public_tables: 77, tables_without_rls: 0 },
          ideas: []
        }, error: null };
        if (window.__mode === "database-unexpected") return { data: {
          checked_at: new Date().toISOString(),
          database: { public_tables: 77, tables_without_rls: 0, anon_table_grants: 4, definer_without_explicit_search_path: 0, anon_executable_definer_functions: 114, tables: [] },
          ideas: []
        }, error: null };
        return { data: {
          checked_at: new Date().toISOString(),
          database: { public_tables: 77, tables_without_rls: 0, anon_table_grants: 3, definer_without_explicit_search_path: 0, anon_executable_definer_functions: 114, tables: [] },
          ideas: [],
          last_audit_event_at: new Date().toISOString(),
          known_gaps: []
        }, error: null };
      }
      if (name === "get_system_admin_notification_health") {
        if (window.__mode === "notification-error") return { data: null, error: { message: "synthetic notification failure" } };
        return { data: {
          checked_at: new Date().toISOString(),
          queued_count: window.__mode === "notification-overdue" ? 4 : 2,
          failed_count: window.__mode === "notification-overdue" ? 1 : 0,
          overdue_count: window.__mode === "notification-overdue" ? 2 : 0,
          sent_last_24h: 12,
          failed_last_24h: window.__mode === "notification-overdue" ? 1 : 0,
          pending_event_count: 3,
          overdue_event_count: window.__mode === "notification-overdue" ? 1 : 0
        }, error: null };
      }
      if (name === "list_privacy_security_alerts") {
        if (window.__mode === "alert-error") return { data: null, error: { message: "synthetic alert failure" } };
        return { data: { alerts: window.__mode === "healthy" ? [{ id: 1, severity: "high", title: "Synthetic test alert", summary: "Synthetic only", status: "open" }] : [] }, error: null };
      }
      throw new Error("Unexpected RPC: " + name);
    }, functions: { invoke: async (name, options) => {
      if (name !== "system-admin-backup-evidence") throw new Error("Unexpected function: " + name);
      if (window.__backupMode === "error") return { data: null, error: { message: "synthetic backup feed failure" } };
      return { data: {
        success: true,
        checked_at: new Date().toISOString(),
        backup: {
          status: window.__backupStatus,
          summary: "Synthetic backup evidence summary.",
          run_number: 30,
          run_url: "https://github.com/Knockout1992-tech/Club-Check-In-Backups/actions/runs/50780645054",
          conclusion: "success",
          retention_days: 30,
          artifact_expires_at: "2027-01-20T10:32:09Z",
          integrity_verified: true,
          workflow_current: window.__backupStatus === "pass"
        },
        restore: {
          verified: true,
          run_number: 28,
          run_url: "https://github.com/Knockout1992-tech/Club-Check-In-Backups/actions/runs/50785460210",
          conclusion: "success",
          postgres_version: "17"
        },
        limitations: ["Full clean-room Supabase rebuild and measured recovery time remain outstanding."]
      }, error: null };
    } } };
  </script></body></html>`);
  const adminSource = fs.readFileSync(path.resolve(__dirname, "../js/retention-admin.js"), "utf8");
  const assuranceWorkflow = fs.readFileSync(path.resolve(__dirname, "../.github/workflows/parent-access-boundary-checks.yml"), "utf8");
  assert.ok(assuranceWorkflow.includes("cron: '17 5 * * *'"),
    "The synthetic parent, child and role checks should run automatically every day.");
  assert.ok(adminSource.indexOf("id:'overview'") < adminSource.indexOf("id:'security-data'"),
    "System Admin should place Overview before Security & Data Protection in its top-to-bottom layout.");
  assert.match(adminSource, /id:'overview',[\s\S]*?panels:\['assurance','recovery'\]/,
    "Overview should contain the assurance snapshot and recovery summary.");
  assert.match(adminSource, /id:'misc',[\s\S]*?panels:\['ideas'\]/,
    "The improvement register should have its own Improvements destination.");
  assert.match(adminSource, /id:'security-data',[\s\S]*?panels:\['security','assurance-details'\]/,
    "Security should contain live alerts and expandable technical assurance details.");
  assert.match(adminSource, /data-system-admin-nav="misc"/,
    "Misc should be available in the bottom navigation.");
  assert.match(adminSource, /grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/,
    "The existing bottom navigation should accommodate all five destinations.");
  assert.match(adminSource, /recovery:'security-data'/,
    "Backup links must open Security.");
  assert.match(adminSource, /setSystemAdminTab\('overview'\);/,
    "System Admin should open on the live assurance overview.");
  await page.addScriptTag({ path: path.resolve(__dirname, "../js/security-overview-admin.js") });

  await page.evaluate(() => loadSystemAdminAssurance());
  await page.locator(".sa-detail-register").evaluate(element => { element.open = true; });
  assert.equal(await page.locator('[data-assurance-key="database"].sa-overview-row .sa-check-status').innerText(), "Pass",
    "The reviewed baseline must pass even though intentional public-read grants and guarded callable functions exist.");
  assert.equal(await page.locator('[data-assurance-key="alerts"].sa-overview-row .sa-check-status').innerText(), "Attention required");
  assert.equal(await page.locator('[data-assurance-key="retention"].sa-check-detail .sa-check-status').innerText(), "Pass");
  await page.evaluate(() => { window.__retentionMode = "unscheduled"; return loadSystemAdminAssurance(); });
  await page.locator(".sa-detail-register").evaluate(element => { element.open = true; });
  assert.equal(await page.locator('[data-assurance-key="retention"].sa-check-detail .sa-check-status').innerText(), "Not verified",
    "A recent manual or enforcement run must not substitute for the scheduled retention run.");
  await page.evaluate(() => { window.__retentionMode = "healthy"; return loadSystemAdminAssurance(); });
  await page.evaluate(() => { window.__retentionMode = "error"; return loadSystemAdminAssurance(); });
  await page.locator(".sa-detail-register").evaluate(element => { element.open = true; });
  assert.equal(await page.locator('[data-assurance-key="retention"].sa-check-detail .sa-check-status').innerText(), "Not verified",
    "A failed protected retention refresh must not reuse an earlier successful result.");
  await page.evaluate(() => { window.__retentionMode = "healthy"; return loadSystemAdminAssurance(); });
  await page.locator('[data-assurance-key="retention"].sa-check-detail').evaluate(element => { element.open = true; });
  assert.match(await page.locator("[data-assurance-key=retention]").innerText(), /Latest scheduled retention run/);
  assert.equal(await page.locator('[data-assurance-key="backup"].sa-check-detail .sa-check-status').innerText(), "Not verified",
    "Backup must not be reported as healthy without a verified evidence feed.");
  assert.equal(await page.locator('[data-assurance-key="release"].sa-check-detail .sa-check-status').innerText(), "Pass",
    "The live release must pass when its deployed manifest matches canonical main.");
  assert.match(await page.locator('[data-assurance-key="release"].sa-check-detail').innerText(), /V2\.4\.6/);
  await page.evaluate(() => { window.__releaseMode = "mismatch"; return loadSystemAdminAssurance(); });
  await page.locator(".sa-detail-register").evaluate(element => { element.open = true; });
  assert.equal(await page.locator('[data-assurance-key="release"].sa-check-detail .sa-check-status').innerText(), "Attention required",
    "A production manifest that does not match canonical main must raise attention.");
  await page.evaluate(() => { window.__releaseMode = "missing"; return loadSystemAdminAssurance(); });
  await page.locator(".sa-detail-register").evaluate(element => { element.open = true; });
  assert.equal(await page.locator('[data-assurance-key="release"].sa-check-detail .sa-check-status').innerText(), "Not verified",
    "A missing production manifest must fail closed.");
  await page.evaluate(() => { window.__releaseMode = "missing-evidence"; return loadSystemAdminAssurance(); });
  await page.locator(".sa-detail-register").evaluate(element => { element.open = true; });
  assert.equal(await page.locator('[data-assurance-key="release"].sa-check-detail .sa-check-status').innerText(), "Not verified",
    "Missing joined Cloudflare deployment evidence must fail closed.");
  await page.evaluate(() => { window.__releaseMode = "match"; return loadSystemAdminAssurance(); });
  assert.equal(await page.locator('[data-assurance-key="boundaries"].sa-check-detail .sa-check-status').innerText(), "Pass",
    "The parent access card should pass only when synthetic and fresh live API checks both pass.");
  await page.locator('[data-assurance-key="boundaries"].sa-check-detail').evaluate(element => { element.open = true; });
  assert.match(await page.locator('[data-assurance-key="boundaries"].sa-check-detail').innerText(), /Synthetic parent, child and role database checks passed/);
  assert.match(await page.locator('[data-assurance-key="boundaries"].sa-check-detail').innerText(), /Live Parent Home API isolation passed for both test accounts/);
  assert.match(await page.locator('[data-assurance-key="boundaries"].sa-check-detail').innerText(), /51321208997/);
  assert.match(await page.locator('[data-assurance-key="boundaries"].sa-check-detail').innerText(), /run #151/);
  await page.evaluate(() => { window.__boundaryStale = true; return loadSystemAdminAssurance(); });
  await page.locator(".sa-detail-register").evaluate(element => { element.open = true; });
  assert.equal(await page.locator('[data-assurance-key="boundaries"].sa-check-detail .sa-check-status').innerText(), "Not verified",
    "A stale synthetic access run must not retain Pass.");
  await page.evaluate(() => { window.__boundaryStale = false; return loadSystemAdminAssurance(); });
  assert.match(await page.locator('[data-assurance-key="boundaries"].sa-check-detail').innerText(), /does not prove every other endpoint or production RLS/);
  await page.evaluate(() => { window.__boundaryConclusion = "failure"; return loadSystemAdminAssurance(); });
  await page.locator(".sa-detail-register").evaluate(element => { element.open = true; });
  assert.equal(await page.locator('[data-assurance-key="boundaries"].sa-check-detail .sa-check-status').innerText(), "Attention required",
    "A failing live synthetic access-test step must raise attention without claiming real end-to-end verification.");
  await page.evaluate(() => { window.__boundaryConclusion = "success"; window.__workflowConclusion = "failure"; return loadSystemAdminAssurance(); });
  await page.locator(".sa-detail-register").evaluate(element => { element.open = true; });
  assert.equal(await page.locator('[data-assurance-key="boundaries"].sa-check-detail .sa-check-status').innerText(), "Attention required",
    "A failed workflow/job after a passing boundary test must still raise attention.");
  await page.evaluate(() => { window.__workflowConclusion = "success"; return loadSystemAdminAssurance(); });
  assert.match(await page.locator(".sa-overview-clean").innerText(), /Attention required/);
  assert.match(await page.locator(".sa-overview-clean").innerText(), /App version V1\.5\.4/);
  assert.equal(await page.locator('[data-assurance-key="notifications"].sa-overview-row .sa-check-status').innerText(), "Pass");
  await page.locator('[data-assurance-key="notifications"].sa-check-detail').evaluate(element => { element.open = true; });
  assert.match(await page.locator('[data-assurance-key="notifications"].sa-check-detail').innerText(), /2 queued/);
  await page.locator(".sa-overview-row").filter({ hasText: "Notifications" }).click();
  await page.locator('[data-assurance-key="backup"].sa-check-detail').evaluate(element => { element.open = true; });
  assert.equal(await page.locator('[data-assurance-key="backup"].sa-check-detail .sa-check-status').innerText(), "Not verified");
  assert.match(await page.locator('[data-assurance-key="backup"].sa-check-detail').innerText(), /Artifact retention: 30 days/);
  assert.match(await page.locator('[data-assurance-key="backup"].sa-check-detail').innerText(), /isolated restore/);
  assert.equal(await page.evaluate(() => window.__tab), "configuration",
    "The Overview notification alert must open the existing Notification Management screen.");
  assert.equal(await page.locator(".sa-overview-row").count(), 3, "Overview should show only three concise status cards.");
  assert.equal(await page.locator(".sa-check-detail").count(), 7, "All seven assurance checks should remain available in the collapsed detail register.");

  await page.evaluate(() => { window.__backupStatus = "pass"; return loadSystemAdminBackupEvidence(); });
  await page.locator(".sa-detail-register").evaluate(element => { element.open = true; });
  assert.equal(await page.locator('[data-assurance-key="backup"].sa-check-detail .sa-check-status').innerText(), "Pass",
    "Backup may pass only when the live evidence feed reports current backup integrity, valid retention and an isolated restore.");
  assert.match(await page.locator("#system-admin-recovery-evidence").innerText(), /VERIFIED/);
  assert.match(await page.locator("#system-admin-recovery-evidence").innerText(), /30 days/);
  await page.evaluate(() => { window.__backupMode = "error"; return loadSystemAdminBackupEvidence(); });
  assert.equal(await page.locator('#system-admin-recovery-evidence .system-admin-evidence-status').innerText(), "NOT VERIFIED",
    "An unavailable backup feed must fail closed rather than show Pass.");
  assert.match(await page.locator("#system-admin-recovery-evidence").innerText(), /backup evidence is unavailable/);
  const assuranceCalls = await page.evaluate(() => window.__calls);
  const expectedAssuranceCalls = ["get_system_admin_assurance", "list_privacy_security_alerts", "get_system_admin_notification_health", "get_retention_admin_data"];
  assert.ok(assuranceCalls.length >= expectedAssuranceCalls.length,
    "The dashboard must request all three protected assurance feeds.");
  const assuranceCallNames = assuranceCalls.map(call => call.name);
  assert.equal(assuranceCallNames.length % expectedAssuranceCalls.length, 0,
    "Each dashboard refresh must request one complete assurance-feed group.");
  for (let i = 0; i < assuranceCallNames.length; i++) {
    assert.equal(assuranceCallNames[i], expectedAssuranceCalls[i % expectedAssuranceCalls.length],
      "Dashboard refresh calls must remain in complete assurance-feed groups.");
  }
  assert.equal(assuranceCalls.every(call => (call.name === "get_retention_admin_data" ? call.args.system_admin_pin : call.args.p_system_admin_pin) === "TEST-PIN"), true,
    "Every monitoring RPC call must use the existing System Admin PIN boundary.");
  assert.doesNotMatch(await page.locator(".sa-overview-clean").innerText(), /TEST-PIN/,
    "The System Admin PIN must never appear in dashboard output.");

  await page.evaluate(() => { window.__mode = "notification-overdue"; return loadSystemAdminAssurance(); });
  assert.equal(await page.locator(' .sa-overview-row[data-assurance-key="notifications"] .sa-check-status').innerText(), "Attention required",
    "Failed and overdue notification work must raise an actionable attention state.");
  await page.locator(".sa-detail-register").evaluate(element => { element.open = true; });
  await page.locator('[data-assurance-key="notifications"].sa-check-detail').evaluate(element => { element.open = true; });
  assert.match(await page.locator('[data-assurance-key="notifications"].sa-check-detail').evaluate(element => element.textContent), /1 failed · 2 overdue deliveries/);

  await page.evaluate(() => { window.__mode = "notification-error"; return loadSystemAdminAssurance(); });
  assert.equal(await page.locator(' .sa-overview-row[data-assurance-key="notifications"] .sa-check-status').innerText(), "Not verified",
    "An unavailable notification health RPC must not be shown as a healthy empty queue.");

  await page.evaluate(() => { window.__mode = "alert-error"; return loadSystemAdminAssurance(); });
  assert.equal(await page.locator(' .sa-overview-row[data-assurance-key="alerts"] .sa-check-status').innerText(), "Not verified",
    "An unavailable alert feed must not be represented as zero alerts.");

  await page.evaluate(() => { window.__mode = "database-incomplete"; return loadSystemAdminAssurance(); });
  assert.equal(await page.locator(' .sa-overview-row[data-assurance-key="database"] .sa-check-status').innerText(), "Not verified",
    "Missing database metrics must not be treated as zero or Pass.");

  await page.evaluate(() => { window.__mode = "database-unexpected"; return loadSystemAdminAssurance(); });
  assert.equal(await page.locator(' .sa-overview-row[data-assurance-key="database"] .sa-check-status').innerText(), "Attention required",
    "A new anonymous grant or changed catalogue count must trigger review rather than being silently accepted.");

  await page.evaluate(() => { window.__mode = "database-error"; return loadSystemAdminAssurance(); });
  assert.match(await page.locator("#system-admin-assurance-content").innerText(), /could not be confirmed/,
    "A failed primary assurance check must fail closed.");

  await page.screenshot({ path: "test-results/system-assurance-dashboard-mobile.png", fullPage: true });
  await browser.close();
  console.log("System Assurance dashboard browser smoke tests passed.");
})().catch(error => { console.error(error); process.exit(1); });
