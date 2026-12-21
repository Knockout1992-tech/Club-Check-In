const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.setContent(`<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><main><div id="system-admin-assurance-content"></div></main><script>
    window.currentSystemAdminPIN = "TEST-PIN";
    window.requireSystemAdminSession = () => true;
    window.APP_VERSION = "V1.5.4";
    window.retentionAdminData = { runs: [{ run_mode: "enforcement", status: "succeeded", started_at: new Date().toISOString(), completed_at: new Date().toISOString() }] };
    window.escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
    window.__mode = "healthy";
    window.__calls = [];
    window.supabaseClient = { rpc: async (name, args) => {
      window.__calls.push({ name, args });
      if (name === "get_system_admin_assurance") {
        if (window.__mode === "database-error") return { data: null, error: { message: "synthetic failure" } };
        if (window.__mode === "database-incomplete") return { data: {
          checked_at: new Date().toISOString(),
          database: { public_tables: 40, tables_without_rls: 0 },
          ideas: []
        }, error: null };
        return { data: {
          checked_at: new Date().toISOString(),
          database: { public_tables: 40, tables_without_rls: 0, anon_table_grants: 1, definer_without_explicit_search_path: 0, anon_executable_definer_functions: 2, tables: [] },
          ideas: [],
          last_audit_event_at: new Date().toISOString(),
          known_gaps: []
        }, error: null };
      }
      if (name === "list_privacy_security_alerts") {
        if (window.__mode === "alert-error") return { data: null, error: { message: "synthetic alert failure" } };
        return { data: { alerts: window.__mode === "healthy" ? [{ id: 1, severity: "high", title: "Synthetic test alert", summary: "Synthetic only", status: "open" }] : [] }, error: null };
      }
      throw new Error("Unexpected RPC: " + name);
    } };
  </script></body></html>`);
  const adminSource = fs.readFileSync(path.resolve(__dirname, "../js/retention-admin.js"), "utf8");
  assert.ok(adminSource.indexOf('<span>Overview</span>') < adminSource.indexOf('<span>Security &amp; Access</span>'),
    "System Admin should place Overview before Security in its navigation.");
  assert.match(adminSource, /setSystemAdminTab\('assurance'\);/,
    "System Admin should open on the live assurance overview.");
  await page.addScriptTag({ path: path.resolve(__dirname, "../js/security-overview-admin.js") });

  await page.evaluate(() => loadSystemAdminAssurance());
  assert.equal(await page.locator('[data-assurance-key="database"] .sa-check-status').innerText(), "Attention required",
    "Database grants and callable definer functions must remain review items, not be silently marked Pass.");
  assert.equal(await page.locator('[data-assurance-key="security-alerts"] .sa-check-status').innerText(), "Attention required");
  assert.equal(await page.locator('[data-assurance-key="retention"] .sa-check-status').innerText(), "Pass");
  assert.match(await page.locator('[data-assurance-key="retention"]').innerText(), /Run mode: enforcement/);
  assert.match(await page.locator('[data-assurance-key="retention"]').innerText(), /scheduler trigger verification remains separate/);
  for (const key of ["notifications", "backup", "release", "access-boundaries"]) {
    assert.equal(await page.locator('[data-assurance-key="' + key + '"] .sa-check-status').innerText(), "Not verified",
      key + " must not be reported as healthy without an evidence source.");
  }
  assert.match(await page.locator(".sa-overview").innerText(), /System health: Attention required/);
  assert.match(await page.locator(".sa-overview").innerText(), /Running app version\s+V1\.5\.4/);
  assert.equal(await page.locator(".sa-check").count(), 7);
  assert.deepEqual(await page.evaluate(() => window.__calls.map(call => call.name)),
    ["get_system_admin_assurance", "list_privacy_security_alerts"]);
  assert.equal(await page.evaluate(() => window.__calls.every(call => call.args.p_system_admin_pin === "TEST-PIN")), true,
    "Both monitoring RPCs must use the existing System Admin PIN boundary.");
  assert.doesNotMatch(await page.locator(".sa-overview").innerText(), /TEST-PIN/,
    "The System Admin PIN must never appear in dashboard output.");

  await page.evaluate(() => { window.__mode = "alert-error"; return loadSystemAdminAssurance(); });
  assert.equal(await page.locator('[data-assurance-key="security-alerts"] .sa-check-status').innerText(), "Not verified",
    "An unavailable alert feed must not be represented as zero alerts.");

  await page.evaluate(() => { window.__mode = "database-incomplete"; return loadSystemAdminAssurance(); });
  assert.equal(await page.locator('[data-assurance-key="database"] .sa-check-status').innerText(), "Not verified",
    "Missing database metrics must not be treated as zero or Pass.");

  await page.evaluate(() => { window.__mode = "database-error"; return loadSystemAdminAssurance(); });
  assert.match(await page.locator("#system-admin-assurance-content").innerText(), /could not be confirmed/,
    "A failed primary assurance check must fail closed.");

  await page.screenshot({ path: "test-results/system-assurance-dashboard-mobile.png", fullPage: true });
  await browser.close();
  console.log("System Assurance dashboard browser smoke tests passed.");
})().catch(error => { console.error(error); process.exit(1); });
