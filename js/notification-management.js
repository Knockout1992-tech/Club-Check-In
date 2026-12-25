/* Smart Notification Management — System Admin only.
   Uses the existing System Admin PIN/session and the additive notification RPCs.
   Visual language follows First-Aider Management (fa-hero/fa-section/fa-summary). */
let notificationManagementData = null;
let notificationManagementFilter = "all";

function notificationEscape(value) {
    return escapeHTML(String(value ?? ""));
}

async function showNotificationManagement() {
    if (!requireSystemAdminSession()) return;
    await loadNotificationManagement();
}

async function loadNotificationManagement() {
    if (!requireSystemAdminSession()) return;
    const host = document.getElementById("notification-management-content");
    if (!host) return;
    host.innerHTML = '<section class="fa-section"><p class="subtitle">Loading notification settings…</p></section>';
    const { data, error } = await supabaseClient.rpc("get_notification_management_data", {
        p_system_admin_pin: currentSystemAdminPIN
    });
    if (error || !data) {
        host.innerHTML = '<section class="fa-section"><h3>Unable to load notification settings</h3><p>Please check your System Admin session and try again.</p></section>';
        console.error("Notification management load failed:", error);
        return;
    }
    notificationManagementData = data;
    renderNotificationManagement();
    renderNotificationHistory();
}

function setNotificationManagementFilter(value) {
    const allowed = ["all", "coach", "admin", "security", "privacy", "first_aid"];
    const next = String(value || "all").trim().toLowerCase();
    notificationManagementFilter = allowed.includes(next) ? next : "all";
    renderNotificationManagement();
}

function notificationRuleCategoryLabel(category) {
    return ({coach:"Coach notifications",admin:"Admin notifications",security:"Security alerts",privacy:"Data protection alerts",first_aid:"First-aider equipment"})[category] || "Other";
}

function notificationRuleRow(rule) {
    const state = rule.protected ? "Protected" : (rule.enabled ? "Enabled" : "Disabled");
    const recipientRoles = Array.isArray(rule.recipient_roles) ? rule.recipient_roles : [];
    const recipientSummary = recipientRoles
        .map(role => ({coach:"Coaches",admin:"Admins",system_admin:"System Admin",first_aider:"First Aiders"}[role] || String(role)))
        .join(", ") || "No recipients";
    const summary = rule.protected ? "System Admin · immediate" :
        recipientSummary + " · " + (rule.channel === "push" ? "Push" : "Dashboard");
    return '<button type="button" class="notification-rule-row" onclick="openNotificationRule(\'' + notificationEscape(rule.rule_key) + '\')">' +
        '<span class="notification-rule-row-copy"><strong>' + notificationEscape(rule.title) + '</strong><small>' +
        notificationEscape(summary) + '</small></span><span class="notification-rule-row-status ' +
        (rule.enabled ? 'is-enabled' : 'is-disabled') + '">' + state + '</span><span class="notification-rule-row-chevron" aria-hidden="true">›</span></button>';
}
function notificationHelpField(label, key, explanation, control, fullWidth) {
    return '<div class="um-create-field' + (fullWidth ? ' notification-help-full' : '') + '">' +
        '<div class="notification-setting-label-row"><label class="um-create-field-label">' + notificationEscape(label) + '</label>' +
        '<button type="button" class="notification-help-trigger" data-notification-help="' + notificationEscape(key) +
        '" aria-label="Help with ' + notificationEscape(label) + '" aria-expanded="false" title="Explain this setting">?</button></div>' +
        control + '<p class="notification-help-text" data-notification-help-text="' + notificationEscape(key) + '" hidden>' +
        notificationEscape(explanation) + '</p></div>';
}

function notificationRuleTimingSummary(rule) {
    const fixed = {
        coach_fixture_published: "Immediately when the existing Coach dispatcher records a published fixture.",
        coach_club_event_published: "Immediately when the existing Coach dispatcher records a published club event.",
        coach_club_communication_published: "Immediately when a Club Communication is first published. The existing Coach push dispatcher sends it to all active Coaches.",
        coach_fixture_updated: "Immediately when the existing Coach dispatcher records a material fixture update.",
        coach_fixture_cancelled: "Immediately when the existing Coach dispatcher records a fixture cancellation.",
        coach_club_event_updated: "Immediately when the existing Coach dispatcher records a material club-event update.",
        coach_club_event_cancelled: "Immediately when the existing Coach dispatcher records a club-event cancellation.",
        admin_parent_verification: "Immediately when a parent registration is awaiting Admin verification.",
        system_security_incident: "Immediately on a security milestone. Critical incidents bypass quiet hours.",
        system_privacy_action: "Daily reminder for essential privacy actions that require administrator attention.",
        first_aid_check_due_soon: "30 days before the scheduled equipment-bag check. If entered inside that window, the reminder is raised immediately.",
        first_aid_check_overdue: "On the first day after the scheduled equipment-bag check becomes overdue; if it is already overdue when recorded, immediately.",
        first_aid_expiry_approaching: "30 days before an item's expiry date. If entered inside that window, the reminder is raised immediately.",
        first_aid_item_expired: "On the item's expiry date; if it is already expired when recorded, immediately.",
        first_aid_remains_expired: "30 days after expiry if the item remains serviceable and in the issued bag; if first recorded later, immediately."
    };
    return fixed[rule.rule_key] || "Managed by the source workflow.";
}

function notificationRuleFrequencySummary(rule) {
    if (rule.category === "coach") return "One outbox event per source change. Failed deliveries use bounded retries with backoff.";
    if (rule.category === "security") return "One event per security milestone; escalation to critical creates a separate protected event.";
    if (rule.category === "privacy") return "One outstanding reminder per essential privacy action; it remains active until the underlying action is resolved.";
    if (rule.category === "first_aid") return "One event per bag/item milestone. Obsolete pending events are cancelled and completed milestones remain in the audit history.";
    return "One event per source record; resolved when the source no longer requires action.";
}

function notificationRuleGroupingSummary(rule) {
    if (rule.rule_key === "admin_parent_verification") return "Combined into the Admin dashboard's parent-verification summary.";
    if (rule.category === "first_aid") return "Grouped by equipment bag and reminder type in the First-Aider dashboard.";
    if (rule.category === "coach") return "The existing push dispatcher uses a stable event tag to collapse repeat display of the same event.";
    if (rule.category === "security") return "Critical security incidents remain separate protected System Admin alerts.";
    if (rule.category === "privacy") return "Related overdue records carry a shared daily group key in the System Admin event ledger.";
    return "Managed by the destination workflow.";
}

function openNotificationRule(ruleKey) {
    if (!requireSystemAdminSession()) return;
    const rule = (notificationManagementData?.rules || []).find(item => item.rule_key === ruleKey);
    if (!rule) return;
    const locked = rule.protected;
    const configurableBehaviour = ["admin","first_aid","privacy"].includes(rule.category);
    const allowed = {coach:["coach"],admin:["admin"],security:["system_admin"],privacy:["system_admin"],first_aid:["first_aider","system_admin"]}[rule.category] || [];
    const roleOptions = allowed.map(role => '<label class="um-create-check-row"><input type="checkbox" data-field="role" value="' + role + '"' +
        ((rule.recipient_roles || []).includes(role) ? ' checked' : '') + (locked ? ' disabled' : '') + '> ' +
        ({coach:"Coaches",admin:"Admins",system_admin:"System Admin",first_aider:"First Aiders"}[role]) + '</label>').join("");
    const supportedChannels = rule.category === "coach" ? ["push"] :
        ["admin", "first_aid"].includes(rule.category) ? ["dashboard", "push"] : ["dashboard"];
    const selectedChannels = Array.isArray(rule.channels) && rule.channels.length
        ? rule.channels : [rule.channel || "dashboard"];
    const channelOptions = supportedChannels.map(channel =>
        '<label class="um-create-check-row"><input type="checkbox" data-field="channel" value="' + channel + '"' +
        (selectedChannels.includes(channel) ? ' checked' : '') + (locked ? ' disabled' : '') + '> ' +
        (channel === "push" ? "Push notification" : "Dashboard inbox") + '</label>').join("");
    const disabled = locked ? " disabled" : "";
    openClubFormModal({
        id:"notificationRuleModal", kicker:"SYSTEM ADMIN · NOTIFICATION RULE", title:rule.title,
        description:rule.description,
        body:
            '<details class="notification-form-module" open><summary>Rule and recipients</summary><div class="notification-form-module-content">' +
            notificationHelpField("Rule status","enabled","Switch this notification on or off. Protected critical security alerts cannot be disabled.",'<label class="um-create-check-row"><input type="checkbox" data-field="enabled" ' + (rule.enabled ? "checked" : "") + disabled + '> Enable this notification</label>',true) +
            notificationHelpField("Recipients","recipients","Choose who receives the alert. Coach notifications must remain limited to Coaches assigned to the relevant age groups. Security and privacy alerts are restricted to System Admin.",'<div class="um-create-check-list">' + roleOptions + '</div><p class="um-create-hint">Recipient choices are restricted to the roles permitted for this notification.</p>',true) +
            '</div></details><details class="notification-form-module"><summary>Delivery method</summary><div class="notification-form-module-content">' +
            notificationHelpField("Delivery channels","channels","Choose one or both supported channels. Dashboard inbox delivery remains independent of personal push preferences. Push delivery is additionally gated by each recipient's master switch and individual preference. First-Aider push is restricted to First Aiders.",'<div class="um-create-check-list" id="notification-channels">' + channelOptions + '</div>') +
            '</div></details><details class="notification-form-module"><summary>Timing and behaviour</summary><div class="notification-form-module-content">' +
            notificationHelpField("Trigger schedule","timing","Choose when an Admin parent-verification alert is released relative to registration, or adjust First-Aider reminders relative to the bag-check/expiry date. Coach dispatch and protected security signals retain their source timing.",((rule.trigger_type === "event" && rule.category === "admin") || rule.category === "first_aid") ? '<select class="um-create-select" data-field="timing_mode"' + disabled + '><option value="immediate"' + (rule.timing_mode === "immediate" ? " selected" : "") + '>Immediately</option><option value="before"' + (rule.timing_mode === "before" ? " selected" : "") + '>Before the event</option><option value="on"' + (rule.timing_mode === "on" ? " selected" : "") + '>On the event date</option><option value="after"' + (rule.timing_mode === "after" ? " selected" : "") + '>After the event</option></select><label class="um-create-field-label">Offset in days<input class="um-create-input" type="number" min="0" max="365" data-field="timing_offset_days" value="' + Number(rule.timing_offset_days || 0) + '"' + disabled + '></label><label class="um-create-field-label">Delivery time<input class="um-create-input" type="time" data-field="delivery_time" value="' + notificationEscape(String(rule.delivery_time || "08:00").slice(0,5)) + '"' + disabled + '></label>' : '<p class="um-create-hint">' + notificationEscape(notificationRuleTimingSummary(rule)) + ' Timing is retained by the source planner for this scheduled rule.</p>',true) +
            notificationHelpField("Frequency","frequency","Choose whether the source event is sent once, per milestone, or repeated while it remains unresolved. Persistent repeats require an interval in days.",configurableBehaviour ? '<select class="um-create-select" data-field="frequency_mode"' + disabled + '><option value="once"' + (rule.frequency_mode === "once" ? " selected" : "") + '>Once</option><option value="milestone"' + (rule.frequency_mode === "milestone" ? " selected" : "") + '>Each milestone</option><option value="persistent"' + (rule.frequency_mode === "persistent" ? " selected" : "") + '>Repeat while outstanding</option></select><label class="um-create-field-label">Repeat interval (days)<input class="um-create-input" type="number" min="0" max="365" data-field="frequency_interval_days" value="' + Number(rule.frequency_interval_days || 0) + '"' + disabled + '></label>' : '<p class="um-create-hint">' + notificationEscape(notificationRuleFrequencySummary(rule)) + '</p>',true) +
            notificationHelpField("Notification grouping","grouping","Group related notifications within a time window. Protected critical security alerts are never grouped.",configurableBehaviour ? '<label class="um-create-check-row"><input type="checkbox" data-field="grouping_enabled" ' + (rule.grouping_enabled ? "checked" : "") + disabled + '> Enable grouping</label><label class="um-create-field-label">Grouping window (minutes)<input class="um-create-input" type="number" min="0" max="120" data-field="grouping_window_minutes" value="' + Number(rule.grouping_window_minutes || 0) + '"' + disabled + '></label>' : '<p class="um-create-hint">' + notificationEscape(notificationRuleGroupingSummary(rule)) + '</p>',true) +
            '</div></details>' +
            (rule.protected ? '<p class="notification-protected-note">Protected critical security rule · always enabled · immediate System Admin alert · quiet hours bypassed.</p>' : ''),
        submitLabel:locked ? "" : "Save notification", onSubmit:() => saveNotificationRule(ruleKey), focusId:"notification-channels"
    });
    const modal = document.getElementById("notificationRuleModal");
    modal?.querySelectorAll("[data-notification-help]").forEach(button => {
        button.addEventListener("click", () => {
            const key = button.dataset.notificationHelp;
            const panel = modal.querySelector('[data-notification-help-text="' + key + '"]');
            const opening = panel?.hidden;
            modal.querySelectorAll("[data-notification-help-text]").forEach(item => item.hidden = true);
            modal.querySelectorAll("[data-notification-help]").forEach(item => item.setAttribute("aria-expanded", "false"));
            if (panel) panel.hidden = !opening;
            button.setAttribute("aria-expanded", String(!!opening));
        });
    });
}

function renderNotificationManagement() {
    const host = document.getElementById("notification-management-content");
    if (!host || !notificationManagementData) return;
    const rules = notificationManagementData.rules || [];
    const filtered = notificationManagementFilter === "all" ? rules : rules.filter(rule => rule.category === notificationManagementFilter);
    const categories = ["all","coach","admin","security","privacy","first_aid"];
    const options = categories.map(category => '<option value="' + category + '"' +
        (notificationManagementFilter === category ? " selected" : "") + '>' +
        (category === "all" ? "All notification types" : notificationRuleCategoryLabel(category)) + '</option>').join("");
    const summary = notificationManagementData.delivery_summary || {};
    const groups = [...new Set(filtered.map(rule => rule.category))];
    const sections = groups.map(category => '<details class="fa-section notification-category" data-notification-category="' + notificationEscape(category) + '"><summary class="fa-section-heading notification-category-heading"><div><span class="fa-hero-kicker">' +
        notificationEscape(notificationRuleCategoryLabel(category)) + '</span><h3>' +
        notificationEscape(notificationRuleCategoryLabel(category)) + '</h3></div><span class="notification-category-meta">' +
        filtered.filter(rule => rule.category === category).length + ' rules <span class="notification-category-chevron" aria-hidden="true">⌄</span></span></summary><div class="notification-rule-list notification-rule-list-compact">' +
        filtered.filter(rule => rule.category === category).map(notificationRuleRow).join("") + '</div></details>').join("");
    const recent = (notificationManagementData.recent_deliveries || []).slice(0,10);
    const deliveryRows = recent.map(item => {
        const deliveryLabel = item.channel === "dashboard" && item.status === "sent" ? "Available in dashboard inbox" : item.status;
        return '<div class="fa-catalogue-row"><div><strong>' +
        notificationEscape(item.recipient_role + " · " + item.channel) + '</strong><p>' +
        notificationEscape(deliveryLabel + " · " + new Date(item.created_at).toLocaleString("en-GB")) +
        (item.last_error ? " · " + notificationEscape(item.last_error) : "") + '</p></div></div>';
    }).join("");
    const globalSettings = notificationManagementData.global_settings || {};
    const quietEnabled = globalSettings.quiet_hours_enabled !== false;
    const quietStart = String(globalSettings.quiet_hours_start || "21:00").slice(0,5);
    const quietEnd = String(globalSettings.quiet_hours_end || "08:00").slice(0,5);
    host.innerHTML =
        '<div class="notification-management"><style>.notification-config-container{padding:14px;border:1px solid #cbdce8;border-radius:14px;background:linear-gradient(145deg,#fff 0%,#f5f9fc 100%);box-shadow:0 4px 12px rgba(20,48,72,.045)}.notification-config-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin:0 0 12px;padding:2px 1px 11px;border-bottom:1px solid #e2ebf2}.notification-config-heading strong{display:block;color:#1d3e56;font-size:14px}.notification-config-heading p{margin:4px 0 0;color:#718596;font-size:11px;line-height:1.4}.notification-global-launch{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 0 12px;padding:12px 13px;border:1px solid #d5e3ed;border-radius:11px;background:linear-gradient(120deg,#edf5fa,#fff)}.notification-global-launch>div{min-width:0}.notification-global-launch .fa-hero-kicker{color:#397b9e;font-size:9px;font-weight:850;letter-spacing:1px}.notification-global-launch h3{margin:4px 0;font-size:13px;color:#1c3d56}.notification-global-launch p{margin:0;font-size:10px;line-height:1.4;color:#708596}.notification-global-launch button{flex:0 0 auto;min-height:38px;padding:8px 11px;font-size:10px}.notification-management .fa-section{margin-top:10px;padding:13px;border-color:#d8e5ed;border-radius:11px;background:#fff}.notification-management .fa-section-heading h3{font-size:14px}.notification-management .fa-section-heading p{font-size:10px}.notification-management .notification-capability-note{font-size:10px;line-height:1.4}.notification-management .notification-category{margin-top:9px;padding:0;border:1px solid #d8e5ed;border-radius:11px;background:#fff;overflow:hidden}.notification-management .notification-category-heading{padding:12px 13px;margin:0;background:#f6f9fc}.notification-management .notification-category[open] .notification-category-heading{border-bottom:1px solid #e5edf3;background:#edf5fa}.notification-management .notification-rule-list{padding:8px 12px}@media(max-width:520px){.notification-global-launch{align-items:flex-start;flex-direction:column}.notification-global-launch button{width:100%}.notification-config-container{padding:11px}}</style><div class="notification-config-container"><div class="notification-config-heading"><div><strong>Club notifications</strong><p>Manage notification delivery settings and the alerts used across the club.</p></div></div><section class="fa-section notification-global-launch"><div><span class="fa-hero-kicker">GLOBAL DELIVERY SETTINGS</span><h3>Quiet hours</h3><p>Control when non-critical notifications are held.</p></div><button type="button" class="secondary-button" onclick="openGlobalNotificationSettings()">Manage settings</button></section>' +
        '<section class="fa-section"><div class="fa-section-heading"><div><h3>Notification rules</h3><p>Choose which alerts are enabled and who receives them. Source workflows control the exact trigger schedule.</p></div></div>' +
        '<label class="notification-filter-label">Filter rules<select id="notification-rule-filter" onchange="setNotificationManagementFilter(this.value)">' + options + '</select></label>' +
        '<p class="notification-capability-note">Dashboard alerts and push are available for Coach, Admin and First-Aider rules. System Admin security and privacy alerts remain protected dashboard alerts.</p></section>' +
        sections + '</div></div>';
    renderNotificationHistory();
}

function renderNotificationHistory() {
    const host = document.getElementById("notification-history-content");
    if (!host || !notificationManagementData) return;
    const recent = (notificationManagementData.recent_deliveries || []).slice(0, 10);
    const events = notificationManagementData.recent_events || [];
    const changes = notificationManagementData.audit || [];
    const rowsFor = (items, renderRow, empty) => items.length
        ? items.slice(0, 5).map(renderRow).join("")
        : '<p class="fa-empty">' + notificationEscape(empty) + '</p>';
    const deliveryRows = rowsFor(recent, item => {
        const label = item.channel === "dashboard" && item.status === "sent" ? "Available in dashboard inbox" : item.status;
        return '<div class="fa-catalogue-row"><div><strong>' + notificationEscape(item.recipient_role + " · " + item.channel) + '</strong><p>' +
            notificationEscape(label + " · " + new Date(item.created_at).toLocaleString("en-GB")) +
            (item.last_error ? " · " + notificationEscape(item.last_error) : "") + '</p></div></div>';
    }, "No delivery attempts recorded.");
    const eventRows = rowsFor(events, item =>
        '<div class="fa-catalogue-row"><div><strong>' + notificationEscape(item.title || item.rule_key) + '</strong><p>' +
        notificationEscape(item.rule_key + " · " + item.status + " · " + new Date(item.occurred_at || item.created_at).toLocaleString("en-GB")) +
        (item.resolved_at ? " · Resolved " + new Date(item.resolved_at).toLocaleString("en-GB") : "") + '</p></div></div>',
        "No notification events recorded.");
    const auditRows = rowsFor(changes, item =>
        '<div class="fa-catalogue-row"><div><strong>' + notificationEscape(item.rule_key) + '</strong><p>' +
        notificationEscape(item.change_type + " · " + new Date(item.changed_at).toLocaleString("en-GB")) + '</p></div></div>',
        "No configuration changes recorded.");
    const cards = [
        {title:"Delivery attempts",count:recent.length,rows:deliveryRows},
        {title:"Notification events",count:events.length,rows:eventRows},
        {title:"Rule changes",count:changes.length,rows:auditRows}
    ];
    host.innerHTML = '<style>.sa-activity-counts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-bottom:11px}.sa-activity-count{display:grid;gap:4px;padding:12px 9px;border:1px solid #d8e4ed;border-radius:11px;background:linear-gradient(145deg,#fff,#eef4f9)}.sa-activity-count strong{font-size:20px;color:#1e4a69;font-variant-numeric:tabular-nums}.sa-activity-count span{font-size:9px;font-weight:750;color:#718596}.sa-activity-history{display:grid;gap:7px}.sa-activity-history details{overflow:hidden;border:1px solid #d8e4ed;border-radius:11px;background:#fff}.sa-activity-history summary{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:11px 13px;cursor:pointer;list-style:none;font-size:11px;font-weight:800;color:#294b65}.sa-activity-history summary::-webkit-details-marker{display:none}.sa-activity-history summary span{color:#718596;font-size:10px;font-weight:700}.sa-activity-history .fa-catalogue-list{padding:0 12px 8px}.sa-activity-history .fa-catalogue-row{padding:9px 0;border-bottom:1px solid #edf1f4}.sa-activity-history .fa-catalogue-row strong{font-size:10px}.sa-activity-history .fa-catalogue-row p{font-size:9px;line-height:1.4}@media(max-width:400px){.sa-activity-count{padding:10px 7px}.sa-activity-count strong{font-size:18px}.sa-activity-count span{font-size:8px}}</style>'+
      '<div class="sa-activity-counts">' + cards.map(card => '<div class="sa-activity-count"><strong>' + card.count + '</strong><span>' + notificationEscape(card.title) + '</span></div>').join("") + '</div>' +
      '<div class="sa-activity-history">' + cards.map(card => '<details><summary>' + notificationEscape(card.title) + '<span>' + card.count + ' records</span></summary><div class="fa-catalogue-list">' + card.rows + '</div></details>').join("") + '</div>';
}

function openGlobalNotificationSettings() {
    if (!requireSystemAdminSession()) return;
    const settings = notificationManagementData?.global_settings || {};
    const quietEnabled = settings.quiet_hours_enabled !== false;
    const quietStart = String(settings.quiet_hours_start || "21:00").slice(0,5);
    const quietEnd = String(settings.quiet_hours_end || "08:00").slice(0,5);
    const root = document.querySelector(".system-admin-home");
    if (!root) return;
    closeGlobalNotificationSettingsModal();
    const modal = document.createElement("div");
    modal.id = "notificationGlobalSettingsModal";
    modal.className = "system-admin-audit-modal";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-label", "Global delivery settings");
    modal.setAttribute("onclick", "if(event.target===this)closeGlobalNotificationSettingsModal()");
    modal.innerHTML =
        '<div class="system-admin-audit-dialog notification-global-dialog"><header class="system-admin-audit-heading"><div><span class="system-admin-kicker">CLUB NOTIFICATIONS · GLOBAL DELIVERY</span><h2>Global delivery settings</h2><p>Set when non-critical notifications are held.</p></div><div><button class="secondary-button small-button" type="button" onclick="closeGlobalNotificationSettingsModal()">Close</button></div></header>' +
        '<style>.system-admin-audit-modal{position:fixed;inset:0;z-index:10020;display:flex;align-items:center;justify-content:center;padding:12px;background:rgba(5,17,29,.78);backdrop-filter:blur(7px)}.system-admin-audit-dialog{width:min(100%,980px);max-height:92dvh;overflow:auto;padding:18px;border:1px solid #b7d0e2;border-radius:18px;background:#f2f6fa;color:#203447;box-shadow:0 25px 80px rgba(0,0,0,.4)}.system-admin-audit-heading{position:sticky;top:-18px;z-index:2;display:flex;align-items:center;justify-content:space-between;gap:12px;margin:-18px -18px 14px;padding:17px 18px;border-bottom:1px solid #315c79;background:linear-gradient(125deg,#102b43,#17496b);color:#fff}.system-admin-audit-heading h2{margin:5px 0;color:#fff;font-size:22px}.system-admin-audit-heading p{margin:0;color:#c9dce9;font-size:11px}.system-admin-audit-heading .system-admin-kicker{color:#9ed8f0}.system-admin-audit-heading>div:last-child{display:flex;gap:6px}.system-admin-audit-heading button{border-color:rgba(190,220,239,.35);background:rgba(255,255,255,.09);color:#fff}.notification-global-dialog{width:min(100%,620px)}.notification-global-dialog .notification-global-form{display:grid;gap:12px}.notification-global-dialog .notification-global-field{display:grid;gap:7px;padding:13px;border:1px solid #d8e3ec;border-radius:11px;background:#fff;color:#294b65}.notification-global-dialog .notification-global-field>label,.notification-global-dialog .notification-global-label{font-size:12px;font-weight:750;color:#294b65}.notification-global-dialog .notification-global-field input[type=time]{width:100%;box-sizing:border-box;min-height:42px;padding:9px 11px;border:1px solid #cbd9e4;border-radius:8px;background:#fff;color:#203447;font:inherit}.notification-global-dialog .notification-global-toggle{display:flex;align-items:flex-start;gap:10px;font-size:12px;line-height:1.45;font-weight:600}.notification-global-dialog .notification-global-toggle input{width:18px;height:18px;margin:0;accent-color:#176c91}.notification-global-dialog .notification-capability-note{margin:0;padding:11px 12px;border:1px solid #d8e5ed;border-radius:9px;background:#edf4f9;color:#60788a;font-size:11px;line-height:1.45}.notification-global-dialog .notification-global-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:4px}.notification-global-dialog .notification-global-actions button{min-height:42px;padding:9px 15px;border-radius:9px}@media(max-width:560px){.notification-global-dialog{padding:14px}.notification-global-dialog .system-admin-audit-heading{align-items:flex-start;flex-direction:column}.notification-global-dialog .system-admin-audit-heading>div:last-child{width:100%;justify-content:flex-end}.notification-global-dialog .notification-global-actions{flex-direction:column}.notification-global-dialog .notification-global-actions button{width:100%}}</style>' +
        '<div class="notification-global-form"><div class="notification-global-field"><span class="notification-global-label">Quiet hours</span><label class="notification-global-toggle"><input id="notification-global-quiet-enabled" type="checkbox"' + (quietEnabled ? ' checked' : '') + '> <span>Hold non-critical notifications during quiet hours</span></label></div>' +
        '<div class="notification-global-field"><label for="notification-global-quiet-start">From</label><input id="notification-global-quiet-start" type="time" value="' + notificationEscape(quietStart) + '"></div>' +
        '<div class="notification-global-field"><label for="notification-global-quiet-end">Until</label><input id="notification-global-quiet-end" type="time" value="' + notificationEscape(quietEnd) + '"></div>' +
        '<p class="notification-capability-note">Critical security alerts always bypass quiet hours.</p>' +
        '<div class="notification-global-actions"><button class="secondary-button" type="button" onclick="closeGlobalNotificationSettingsModal()">Cancel</button><button class="primary-button" type="button" onclick="saveGlobalNotificationQuietHours()">Save settings</button></div></div></div>';
    root.appendChild(modal);
    document.body.style.overflow = "hidden";
    document.getElementById("notification-global-quiet-start")?.focus();
}

function closeGlobalNotificationSettingsModal() {
    document.getElementById("notificationGlobalSettingsModal")?.remove();
    document.body.style.overflow = "";
}

async function saveGlobalNotificationQuietHours() {
    if (!requireSystemAdminSession()) return;
    const enabled = document.getElementById("notification-global-quiet-enabled")?.checked;
    const start = document.getElementById("notification-global-quiet-start")?.value || null;
    const end = document.getElementById("notification-global-quiet-end")?.value || null;
    if (enabled && (!start || !end || start === end)) {
        await appAlert("Choose a valid start and end time for quiet hours.", "Check quiet hours", "warning");
        return;
    }
    const { data, error } = await supabaseClient.rpc("save_notification_global_settings", {
        p_system_admin_pin: currentSystemAdminPIN,
        p_quiet_hours_enabled: !!enabled,
        p_quiet_hours_start: start,
        p_quiet_hours_end: end
    });
    if (error || !data) {
        await appAlert("Quiet hours could not be saved. " + (error?.message || "Check your System Admin session."), "Save failed", "danger");
        return;
    }
    closeGlobalNotificationSettingsModal();
    await loadNotificationManagement();
    await appAlert("Global delivery settings updated.", "Settings updated", "success");
}

async function saveNotificationRule(ruleKey) {
    if (!requireSystemAdminSession()) return;
    const rule = (notificationManagementData?.rules || []).find(item => item.rule_key === ruleKey);
    const card = document.getElementById("notificationRuleModal");
    if (!rule || !card) return;
    const field = name => card.querySelector('[data-field="' + name + '"]');
    const roles = [...card.querySelectorAll("[data-field=\"role\"]:checked")].map(option => option.value);
    const channels = [...card.querySelectorAll("[data-field=\"channel\"]:checked")].map(option => option.value);
    if (!channels.length) {
        await appAlert("Select at least one delivery channel.", "Delivery channel required", "warning");
        return;
    }
    if (["admin","first_aid"].includes(rule.category) && !channels.includes("dashboard")) {
        await appAlert("Dashboard inbox must remain selected. Push can be added as a second channel.", "Dashboard channel required", "warning");
        return;
    }
    if (channels.includes("push") && rule.category === "first_aid" && roles.includes("system_admin")) {
        await appAlert("First-Aider push can only be sent to First Aiders. Remove System Admin from the recipients or choose Dashboard alert.", "Recipient selection required", "warning");
        return;
    }
    const args = {
        p_system_admin_pin: currentSystemAdminPIN,
        p_rule_key: ruleKey,
        p_enabled: field("enabled").checked,
        p_recipient_roles: roles,
        p_recipient_age_group_ids: rule.recipient_age_group_ids || [],
        p_channels: channels,
        p_timing_mode: field("timing_mode")?.value || rule.timing_mode,
        p_timing_offset_days: Number(field("timing_offset_days")?.value ?? rule.timing_offset_days ?? 0),
        p_delivery_time: field("delivery_time")?.value || rule.delivery_time || "08:00",
        p_frequency_mode: field("frequency_mode")?.value || rule.frequency_mode,
        p_frequency_interval_days: Number(field("frequency_interval_days")?.value ?? rule.frequency_interval_days ?? 0),
        p_grouping_enabled: field("grouping_enabled") ? field("grouping_enabled").checked : Boolean(rule.grouping_enabled),
        p_grouping_window_minutes: Number(field("grouping_window_minutes")?.value ?? rule.grouping_window_minutes ?? 0),
        p_quiet_hours_enabled: Boolean(rule.quiet_hours_enabled),
        p_quiet_hours_start: rule.quiet_hours_start || null,
        p_quiet_hours_end: rule.quiet_hours_end || null
    };
    const { data, error } = await supabaseClient.rpc("save_notification_rule", args);
    if (error || !data) {
        await appAlert(error?.message || "The notification rule could not be saved.", "Save failed", "danger");
        return;
    }
    closeClubFormModal("notificationRuleModal");
    await loadNotificationManagement();
    await appAlert("Notification rule saved.", "Settings updated", "success");
}
