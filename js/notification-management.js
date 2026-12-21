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
    const allowed = {coach:["coach"],admin:["admin"],security:["system_admin"],privacy:["system_admin"],first_aid:["first_aider","system_admin"]}[rule.category] || [];
    const roleOptions = allowed.map(role => '<label class="um-create-check-row"><input type="checkbox" data-field="role" value="' + role + '"' +
        ((rule.recipient_roles || []).includes(role) ? ' checked' : '') + (locked ? ' disabled' : '') + '> ' +
        ({coach:"Coaches",admin:"Admins",system_admin:"System Admin",first_aider:"First Aiders"}[role]) + '</label>').join("");
    const channelOptions = (rule.category === "coach" ? ["push"] : ["dashboard"]).map(channel =>
        '<option value="' + channel + '"' + (rule.channel === channel ? ' selected' : '') + '>' +
        (channel === "push" ? "Push notification" : "Dashboard alert") + '</option>').join("");
    const disabled = locked ? " disabled" : "";
    openClubFormModal({
        id:"notificationRuleModal", kicker:"SYSTEM ADMIN · NOTIFICATION RULE", title:rule.title,
        description:rule.description,
        body:
            '<details class="notification-form-module" open><summary>Rule and recipients</summary><div class="notification-form-module-content">' +
            notificationHelpField("Rule status","enabled","Switch this notification on or off. Protected critical security alerts cannot be disabled.",'<label class="um-create-check-row"><input type="checkbox" data-field="enabled" ' + (rule.enabled ? "checked" : "") + disabled + '> Enable this notification</label>',true) +
            notificationHelpField("Recipients","recipients","Choose who receives the alert. Coach notifications must remain limited to Coaches assigned to the relevant age groups. Security and privacy alerts are restricted to System Admin.",'<div class="um-create-check-list">' + roleOptions + '</div><p class="um-create-hint">Recipient choices are restricted to the roles permitted for this notification.</p>',true) +
            '</div></details><details class="notification-form-module"><summary>Delivery method</summary><div class="notification-form-module-content">' +
            notificationHelpField("Delivery method","channel","How the alert is delivered. This rule only offers channels currently supported for its category; unavailable channels must not be presented as active.",'<select class="um-create-select" id="notification-channel" data-field="channel"' + disabled + '>' + channelOptions + '</select>') +
            '</div></details><details class="notification-form-module"><summary>Timing and behaviour</summary><div class="notification-form-module-content">' +
            notificationHelpField("Trigger schedule","timing","Timing is controlled by the source workflow so reminders stay aligned with the real event, due date or security milestone.",'<p class="um-create-hint">' + notificationEscape(notificationRuleTimingSummary(rule)) + '</p>',true) +
            notificationHelpField("Frequency","frequency","The source workflow controls deduplication, milestone repetition and when an outstanding alert is resolved.",'<p class="um-create-hint">' + notificationEscape(notificationRuleFrequencySummary(rule)) + '</p>',true) +
            notificationHelpField("Notification grouping","grouping","Grouping is applied by the destination workflow. Separate security incidents are never merged.",'<p class="um-create-hint">' + notificationEscape(notificationRuleGroupingSummary(rule)) + '</p>',true) +
            '</div></details>' +
            (rule.protected ? '<p class="notification-protected-note">Protected critical security rule · always enabled · immediate System Admin alert · quiet hours bypassed.</p>' : ''),
        submitLabel:locked ? "" : "Save notification", onSubmit:() => saveNotificationRule(ruleKey), focusId:"notification-channel"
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
        '<div class="notification-management"><details class="fa-section notification-global-settings"><summary class="fa-section-heading"><div><span class="fa-hero-kicker">GLOBAL DELIVERY SETTINGS</span><h3>Quiet hours</h3><p>Hold non-urgent notifications during these hours. Critical security alerts always bypass this setting.</p></div><span>Adjust settings ↓</span></summary><div class="notification-global-settings-body">' +
        '<div class="notification-global-time-grid"><label>From<input id="notification-global-quiet-start" type="time" value="' + notificationEscape(quietStart) + '"></label><label>Until<input id="notification-global-quiet-end" type="time" value="' + notificationEscape(quietEnd) + '"></label></div>' +
        '<label class="notification-global-toggle"><input id="notification-global-quiet-enabled" type="checkbox"' + (quietEnabled ? ' checked' : '') + '> Apply quiet hours to non-critical notifications</label>' +
        '<button type="button" class="primary-button" onclick="saveGlobalNotificationQuietHours()">Save quiet hours</button></div></details><div class="fa-summary notification-summary">' +
        '<div class="fa-summary-card"><strong>' + Number(rules.filter(r=>r.enabled).length) + '</strong><span>Rules enabled</span></div>' +
        '<div class="fa-summary-card"><strong>' + Number(summary.queued || 0) + '</strong><span>Queued · 30 days</span></div>' +
        '<div class="fa-summary-card"><strong>' + Number(summary.sent || 0) + '</strong><span>Dispatched · 30 days</span></div>' +
        '<div class="fa-summary-card"><strong>' + Number(summary.failed || 0) + '</strong><span>Failed · 30 days</span></div></div>' +
        '<section class="fa-section"><div class="fa-section-heading"><div><h3>Notification rules</h3><p>Choose which alerts are enabled and who receives them. Source workflows control the exact trigger schedule.</p></div></div>' +
        '<label class="notification-filter-label">Filter rules<select id="notification-rule-filter" onchange="setNotificationManagementFilter(this.value)">' + options + '</select></label>' +
        '<p class="notification-capability-note">Dashboard alerts and existing Coach push are available. Other push/email channels are not enabled by this foundation.</p></section>' +
        sections;
    renderNotificationHistory();
}

function renderNotificationHistory() {
    const host = document.getElementById("notification-history-content");
    if (!host || !notificationManagementData) return;
    const recent = (notificationManagementData.recent_deliveries || []).slice(0, 10);
    const deliveryRows = recent.map(item => {
        const deliveryLabel = item.channel === "dashboard" && item.status === "sent" ? "Available in dashboard inbox" : item.status;
        return '<div class="fa-catalogue-row"><div><strong>' +
            notificationEscape(item.recipient_role + " · " + item.channel) + '</strong><p>' +
            notificationEscape(deliveryLabel + " · " + new Date(item.created_at).toLocaleString("en-GB")) +
            (item.last_error ? " · " + notificationEscape(item.last_error) : "") + '</p></div></div>';
    }).join("");
    const eventRows = (notificationManagementData.recent_events || []).map(item =>
        '<div class="fa-catalogue-row"><div><strong>' + notificationEscape(item.title || item.rule_key) + '</strong><p>' +
        notificationEscape(item.rule_key + " · " + item.status + " · " + new Date(item.occurred_at || item.created_at).toLocaleString("en-GB")) +
        (item.resolved_at ? " · Resolved " + new Date(item.resolved_at).toLocaleString("en-GB") : "") +
        '</p></div></div>').join("");
    const auditRows = (notificationManagementData.audit || []).map(item =>
        '<div class="fa-catalogue-row"><div><strong>' + notificationEscape(item.rule_key) + '</strong><p>' +
        notificationEscape(item.change_type + " · " + new Date(item.changed_at).toLocaleString("en-GB")) +
        '</p></div></div>').join("");
    const historyCards = [
        { title: "Recent delivery activity", description: "Latest delivery attempts from the notification service.", count: recent.length, empty: "No notification deliveries have been recorded yet.", rows: deliveryRows, icon: '<path d="M4 12h4l2-6 4 12 2-6h4"/>' },
        { title: "Notification event history", description: "Source events, milestones and current resolution state.", count: (notificationManagementData.recent_events || []).length, empty: "No notification events have been recorded yet.", rows: eventRows, icon: '<path d="M12 8v4l3 2"/><circle cx="12" cy="12" r="9"/>' },
        { title: "Configuration history", description: "Recent System Admin rule changes.", count: (notificationManagementData.audit || []).length, empty: "No configuration changes yet.", rows: auditRows, icon: '<path d="M4 7h16M4 17h16M8 4v6M16 14v6"/>' }
    ];
    host.innerHTML = '<div class="system-admin-history-grid">' + historyCards.map(card =>
        '<details class="system-admin-history-card"><summary><span class="system-admin-history-icon" aria-hidden="true"><svg viewBox="0 0 24 24">' + card.icon + '</svg></span><span class="system-admin-history-copy"><strong>' + notificationEscape(card.title) + '</strong><small>' + notificationEscape(card.description) + '</small></span><span class="system-admin-history-meta"><strong>' + card.count + '</strong><small>records</small><span class="system-admin-history-action">Open history <b aria-hidden="true">›</b></span></span></summary><div class="fa-catalogue-list">' +
        (card.rows || '<p class="fa-empty">' + notificationEscape(card.empty) + '</p>') + '</div></details>'
    ).join("") + '</div>';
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
    await loadNotificationManagement();
    await appAlert("Global quiet hours updated.", "Settings updated", "success");
}

async function saveNotificationRule(ruleKey) {
    if (!requireSystemAdminSession()) return;
    const rule = (notificationManagementData?.rules || []).find(item => item.rule_key === ruleKey);
    const card = document.getElementById("notificationRuleModal");
    if (!rule || !card) return;
    const field = name => card.querySelector('[data-field="' + name + '"]');
    const roles = [...card.querySelectorAll("[data-field=\"role\"]:checked")].map(option => option.value);
    const args = {
        p_system_admin_pin: currentSystemAdminPIN,
        p_rule_key: ruleKey,
        p_enabled: field("enabled").checked,
        p_recipient_roles: roles,
        p_recipient_age_group_ids: rule.recipient_age_group_ids || [],
        p_channel: field("channel").value,
        p_timing_mode: rule.timing_mode,
        p_timing_offset_days: Number(rule.timing_offset_days || 0),
        p_delivery_time: rule.delivery_time || "08:00",
        p_frequency_mode: rule.frequency_mode,
        p_frequency_interval_days: Number(rule.frequency_interval_days || 0),
        p_grouping_enabled: Boolean(rule.grouping_enabled),
        p_grouping_window_minutes: Number(rule.grouping_window_minutes || 0),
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
