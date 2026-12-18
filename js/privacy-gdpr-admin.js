/* Privacy & GDPR Centre — System Admin only.
   Uses existing PIN-verified audit, PDM, retention and assurance services.
   Does not claim automated breach detection or legal compliance certification. */
async function showPrivacyGdprCentre() {
    if (!requireSystemAdminSession()) return;
    const hostId = "privacy-gdpr-centre";
    renderShell(
      '<div class="card retention-admin privacy-gdpr-page">' +
      '<button class="back-button" onclick="showRetentionAdmin()">← System Admin</button>' +
      '<style>' +
      '.pgc-wrap{max-width:960px;margin:0 auto}.pgc-hero{position:relative;overflow:hidden;padding:22px;border-radius:17px;background:radial-gradient(circle at 90% 0,rgba(70,220,230,.2),transparent 38%),linear-gradient(125deg,#101d31,#183b50);color:#f5fbff;margin:8px 0 16px;border:1px solid rgba(75,205,225,.4)}' +
      '.pgc-kicker{font-size:10px;font-weight:850;letter-spacing:1.7px;color:#72e5ef}.pgc-hero h2{font-size:27px;margin:8px 0 5px;color:#fff}.pgc-hero p{font-size:12px;color:#c5dce8;margin:0;line-height:1.5;max-width:640px}' +
      '.pgc-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px;margin:12px 0 18px}.pgc-stat{padding:13px;border:1px solid var(--border,#ddd);border-radius:12px;background:var(--card,#fff)}.pgc-stat strong{display:block;font-size:24px;font-variant-numeric:tabular-nums}.pgc-stat span{font-size:11px;opacity:.72}' +
      '.pgc-section-title{display:flex;justify-content:space-between;align-items:end;gap:10px;margin:20px 0 10px}.pgc-section-title h3{margin:0;font-size:16px}.pgc-section-title p{margin:3px 0 0;font-size:11px;opacity:.68}' +
      '.pgc-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.pgc-card{display:flex;flex-direction:column;gap:9px;padding:15px;border:1px solid var(--border,#ddd);border-radius:13px;background:var(--card,#fff);min-width:0}.pgc-card-top{display:flex;align-items:center;gap:10px}.pgc-icon{width:38px;height:38px;display:grid;place-items:center;border-radius:11px;background:#eaf5f7;color:#176a78;font-size:19px;flex:0 0 38px}.pgc-card h4{font-size:13px;margin:0}.pgc-card p{font-size:11px;line-height:1.5;margin:0;opacity:.72;flex:1}.pgc-card button{width:100%;min-height:40px}.pgc-note{padding:13px;border:1px solid #e6d8ae;background:#fff9e9;color:#674d17;border-radius:11px;font-size:11px;line-height:1.55;margin:16px 0}.pgc-muted{font-size:10px;opacity:.65;margin-top:12px}' +
      '@media(max-width:560px){.pgc-hero{padding:17px}.pgc-hero h2{font-size:23px}.pgc-stats{gap:6px}.pgc-stat{padding:10px}.pgc-stat strong{font-size:21px}.pgc-grid{grid-template-columns:1fr}.pgc-card{display:grid;grid-template-columns:38px minmax(0,1fr);column-gap:10px}.pgc-icon{grid-row:1;grid-column:1}.pgc-card-top{display:contents}.pgc-card h4{align-self:center}.pgc-card p{grid-column:2}.pgc-card button{grid-column:1/-1}}' +
      '</style>' +
      '<div class="pgc-wrap" id="' + hostId + '">' +
      '<header class="pgc-hero"><span class="pgc-kicker">SECURITY · PRIVACY · DATA GOVERNANCE</span><h2>Privacy &amp; GDPR Centre</h2><p>A central place to review security events, manage personal data requests, protect records and oversee the club’s privacy controls.</p></header>' +
      '<div id="pgc-live-summary" class="pgc-stats"><div class="pgc-stat"><strong>—</strong><span>Open data requests</span></div><div class="pgc-stat"><strong>—</strong><span>Active retention holds</span></div><div class="pgc-stat"><strong>—</strong><span>Recent security events</span></div></div>' +
      '<div class="pgc-section-title"><div><h3>Security &amp; privacy operations</h3><p>Open the existing live management tools.</p></div></div>' +
      '<div class="pgc-grid">' +
      '<article class="pgc-card"><div class="pgc-card-top"><span class="pgc-icon">⌁</span><h4>Security Audit Log</h4></div><p>Review recorded security and access events across the connected club systems, filter activity and place eligible retention holds.</p><button class="primary-button small-button" onclick="loadSystemAdminAuditLog()">Open security log →</button></article>' +
      '<article class="pgc-card"><div class="pgc-card-top"><span class="pgc-icon">◎</span><h4>Personal Data Management</h4></div><p>Manage access, erasure, rectification and other individual rights requests, including identity checks and response deadlines.</p><button class="primary-button small-button" onclick="showPersonalDataManagement()">Open data requests →</button></article>' +
      '<article class="pgc-card"><div class="pgc-card-top"><span class="pgc-icon">▣</span><h4>Retention Holds</h4></div><p>Protect records required for safeguarding, legal, insurance or incident reasons, with review and release controls.</p><button class="secondary-button small-button" onclick="showRetentionHolds()">Manage holds →</button></article>' +
      '<article class="pgc-card"><div class="pgc-card-top"><span class="pgc-icon">◈</span><h4>Security Alerts &amp; Monitoring</h4></div><p>Review automated audit-log alerts, investigate suspicious activity and check database security posture.</p><button class="secondary-button small-button" onclick="showPrivacyIncidentManagement()">Open security alerts →</button></article>' +
      '<article class="pgc-card"><div class="pgc-card-top"><span class="pgc-icon">≡</span><h4>Privacy &amp; Retention Controls</h4></div><p>Review the club privacy wording, retention rules, scheduled runs and policy change history.</p><button class="secondary-button small-button" onclick="showRetentionAdmin();setSystemAdminTab(\'data\')">Open governance controls →</button></article>' +
      '<article class="pgc-card"><div class="pgc-card-top"><span class="pgc-icon">⚑</span><h4>Incident &amp; Breach Response</h4></div><p>Create incident records, assess potential personal-data impact, track containment and document notification decisions.</p><button class="secondary-button small-button" onclick="showPrivacyIncidentManagement()">Manage incidents →</button></article>' +
      '<article class="pgc-card"><div class="pgc-card-top"><span class="pgc-icon">✓</span><h4>GDPR Compliance Register</h4></div><p>Track privacy obligations, assign owners, set review dates and retain evidence against each control.</p><button class="secondary-button small-button" onclick="showPrivacyComplianceRegister()">Open compliance register →</button></article>' +
      '<article class="pgc-card"><div class="pgc-card-top"><span class="pgc-icon">▤</span><h4>Processing &amp; DPIA Registers</h4></div><p>Maintain the record of processing activities, supplier processors, international transfers and DPIA screening.</p><button class="secondary-button small-button" onclick="showPrivacyGovernanceRegisters()">Open governance registers →</button></article>' +
      '<article class="pgc-card"><div class="pgc-card-top"><span class="pgc-icon">✓</span><h4>GDPR Compliance Register</h4></div><p>Track privacy obligations, assign owners, set review dates and retain evidence against each control.</p><button class="secondary-button small-button" onclick="showPrivacyComplianceRegister()">Open compliance register →</button></article>' +
      '</div>' +
      '<div class="pgc-note"><strong>Important:</strong> this centre brings together existing controls; it does not certify GDPR compliance or automatically determine whether a personal data breach has occurred. Suspected incidents still require human assessment, a documented decision and escalation where appropriate.</div>' +
      '<p class="pgc-muted">Live counts are retrieved from the current System Admin services. No personal data is displayed on this overview.</p>' +
      '</div></div>'
    );
    const summary = document.getElementById("pgc-live-summary");
    try {
        const [requests, dashboard, alerts] = await Promise.all([
            supabaseClient.rpc("list_personal_data_requests", { p_system_admin_pin: currentSystemAdminPIN }),
            supabaseClient.rpc("get_privacy_gdpr_dashboard", { p_system_admin_pin: currentSystemAdminPIN }),
            supabaseClient.rpc("list_privacy_security_alerts", { p_system_admin_pin: currentSystemAdminPIN })
        ]);
        if (!requireSystemAdminSession()) return;
        if (requests.error || requests.data === null || dashboard.error || !dashboard.data || alerts.error || !alerts.data) {
            if (summary) summary.innerHTML = '<div class="pgc-stat"><strong>!</strong><span>Live summary unavailable — refresh or reopen the centre.</span></div>';
            return;
        }
        const openRequests = Number(dashboard.data.open_requests || 0);
        const openIncidents = Number(dashboard.data.open_incidents || 0);
        const activeHolds = Number(dashboard.data.active_holds || 0);
        const criticalIncidents = Number(dashboard.data.critical_incidents || 0);
        const openAlerts = (alerts.data.alerts || []).length;
        const overdueRequests = Number(dashboard.data.overdue_data_requests || 0);
        const dueSoonRequests = Number(dashboard.data.requests_due_7_days || 0);
        const overdueReviews = Number(dashboard.data.overdue_reviews || 0);
        const governanceReviewsDue = Number(dashboard.data.processing_reviews_due || 0) + Number(dashboard.data.processor_reviews_due || 0);
        if (summary) summary.innerHTML =
            '<div class="pgc-stat"><strong>' + openIncidents + '</strong><span>Open incidents</span></div>' +
            '<div class="pgc-stat"><strong>' + criticalIncidents + '</strong><span>Critical incidents</span></div>' +
            '<div class="pgc-stat"><strong>' + openAlerts + '</strong><span>Open security alerts</span></div>' +
            '<div class="pgc-stat"><strong>' + openRequests + '</strong><span>Open data requests</span></div>' +
            '<div class="pgc-stat"><strong>' + overdueRequests + '</strong><span>Overdue data requests</span></div>' +
            '<div class="pgc-stat"><strong>' + dueSoonRequests + '</strong><span>Requests due in 7 days</span></div>' +
            '<div class="pgc-stat"><strong>' + overdueReviews + '</strong><span>Overdue compliance reviews</span></div>' +
            '<div class="pgc-stat"><strong>' + governanceReviewsDue + '</strong><span>Processing / processor reviews due</span></div>' +
            '<div class="pgc-stat"><strong>' + activeHolds + '</strong><span>Active retention holds</span></div>';
    } catch (error) {
        console.error("Privacy & GDPR Centre summary failed:", error);
        if (summary) summary.innerHTML = '<div class="pgc-stat"><strong>!</strong><span>Live summary unavailable.</span></div>';
    }
}
