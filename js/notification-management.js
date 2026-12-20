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
    if (host) host.innerHTML = '<section class="fa-section"><p class="subtitle">Loading notification settings…</p></section>';
    const { data, error } = await supabaseClient.rpc("get_notification_management_data", {
        p_system_admin_pin: currentSystemAdminPIN
    });
    if (error || !data) {
        const previewMode = new URLSearchParams(window.location.search).get("notificationPreview") === "1";
        if (previewMode) {
            notificationManagementData = {
                preview_only: true,
                rules: [
                    {rule_key:"coach_fixture_published",category:"coach",title:"New fixture published",description:"Notify Coaches assigned to the fixture age groups.",enabled:true,recipient_roles:["coach"],channel:"push",timing_mode:"immediate",timing_offset_days:0,delivery_time:"08:00",frequency_mode:"once",grouping_enabled:false,grouping_window_minutes:0},
                    {rule_key:"admin_parent_verification",category:"admin",title:"Parent verification pending",description:"Notify Admin when a parent registration needs review.",enabled:true,recipient_roles:["admin"],channel:"dashboard",timing_mode:"immediate",timing_offset_days:0,delivery_time:"08:00",frequency_mode:"once",grouping_enabled:true,grouping_window_minutes:15},
                    {rule_key:"system_security_incident",category:"security",title:"Security incident",description:"Protected System Admin alert for suspicious activity.",enabled:true,protected:true,recipient_roles:["system_admin"],channel:"dashboard",timing_mode:"immediate",timing_offset_days:0,delivery_time:"08:00",frequency_mode:"milestone",grouping_enabled:true,grouping_window_minutes:0},
                    {rule_key:"system_privacy_action",category:"privacy",title:"Privacy action requires attention",description:"Overdue privacy actions and reviews requiring intervention.",enabled:true,recipient_roles:["system_admin"],channel:"dashboard",timing_mode:"immediate",timing_offset_days:0,delivery_time:"08:00",frequency_mode:"once",grouping_enabled:true,grouping_window_minutes:15},
                    {rule_key:"first_aid_check_due_soon",category:"first_aid",title:"Equipment check due soon",description:"Notify relevant First Aiders 30 days before a scheduled bag check.",enabled:true,recipient_roles:["first_aider","system_admin"],channel:"dashboard",timing_mode:"before",timing_offset_days:30,delivery_time:"08:00",frequency_mode:"once",grouping_enabled:true,grouping_window_minutes:15}
                ],
                delivery_summary:{queued:2,sent:18,failed:0},
                recent_deliveries:[],
                audit:[]
            };
            renderNotificationManagement();
            return;
        }
        if (host) host.innerHTML = '<section class="fa-section"><h3>Unable to load notification settings</h3><p>Please check your System Admin session and try again.</p></section>';
        console.error("Notification management load failed:", error);
        return;
    }
    notificationManagementData = data;
    renderNotificationManagement();
}

function notificationRuleCategoryLabel(category) {
    return ({coach:"Coach notifications",admin:"Admin notifications",security:"Security alerts",privacy:"Privacy & GDPR",first_aid:"First-aider equipment"})[category] || "Other";
}

function notificationRuleCard(rule) {
    const roles = rule.recipient_roles || [];
    const allowed = {
        coach:["coach"], admin:["admin"], security:["system_admin"],
        privacy:["system_admin"], first_aid:["first_aider","system_admin"]
    }[rule.category] || [];
    const roleOptions = allowed.map(role =>
        '<option value="' + role + '"' + (roles.includes(role) ? ' selected' : '') + '>' +
        ({coach:"Coaches",admin:"Admins",system_admin:"System Admin",first_aider:"First Aiders"}[role]) + '</option>'
    ).join("");
    const channelOptions = (rule.category === "coach" ? ["push"] : ["dashboard"])
        .map(channel => '<option value="' + channel + '"' + (rule.channel === channel ? ' selected' : '') + '>' +
            (channel === "push" ? "Push notification" : "Dashboard alert") + '</option>').join("");
    const timingOptions = ["immediate","before","on","after","persistent"].map(value =>
        '<option value="' + value + '"' + (rule.timing_mode === value ? ' selected' : '') + '>' +
        ({immediate:"Immediately",before:"Before event/date",on:"On event/date",after:"After event/date",persistent:"Persistent indicator"}[value]) +
        '</option>'
    ).join("");
    const frequencyOptions = ["once","milestone","persistent"].map(value =>
        '<option value="' + value + '"' + (rule.frequency_mode === value ? ' selected' : '') + '>' +
        ({once:"Once per event",milestone:"Once per milestone",persistent:"Remain until resolved"}[value]) +
        '</option>'
    ).join("");
    const disabled = rule.protected ? " disabled" : "";
    return '<article class="fa-equipment-card notification-rule-card" data-rule-key="' + notificationEscape(rule.rule_key) + '">' +
        '<div class="fa-equipment-card-head"><div><h4>' + notificationEscape(rule.title) + '</h4><p>' + notificationEscape(rule.description) + '</p></div>' +
        '<label class="notification-enabled"><input type="checkbox" data-field="enabled" ' + (rule.enabled ? "checked" : "") + disabled + '> <span>' + (rule.enabled ? "ON" : "OFF") + '</span></label></div>' +
        '<div class="notification-rule-fields">' +
        '<label>Recipients<select data-field="roles" multiple size="' + Math.max(1, allowed.length) + '"' + disabled + '>' + roleOptions + '</select></label>' +
        '<label>Delivery<select data-field="channel"' + disabled + '>' + channelOptions + '</select></label>' +
        '<label>When<select data-field="timing"' + disabled + '>' + timingOptions + '</select></label>' +
        '<label>Days offset<input data-field="offset" type="number" min="0" max="365" value="' + Number(rule.timing_offset_days || 0) + '"' + disabled + '></label>' +
        '<label>Delivery time<input data-field="delivery-time" type="time" value="' + notificationEscape(String(rule.delivery_time || "08:00").slice(0,5)) + '"' + disabled + '></label>' +
        '<label>Frequency<select data-field="frequency"' + disabled + '>' + frequencyOptions + '</select></label>' +
        '<label class="notification-check"><input type="checkbox" data-field="grouping" ' + (rule.grouping_enabled ? "checked" : "") + disabled + '> Group related alerts</label>' +
        '<label>Group window (minutes)<input data-field="group-window" type="number" min="0" max="120" value="' + Number(rule.grouping_window_minutes || 0) + '"' + disabled + '></label>' +
        '<label class="notification-check"><input type="checkbox" data-field="quiet-hours" ' + (rule.quiet_hours_enabled ? "checked" : "") + disabled + '> Apply quiet hours</label>' +
        '<label>Quiet hours start<input data-field="quiet-start" type="time" value="' + notificationEscape(String(rule.quiet_hours_start || "21:00").slice(0,5)) + '"' + disabled + '></label>' +
        '<label>Quiet hours end<input data-field="quiet-end" type="time" value="' + notificationEscape(String(rule.quiet_hours_end || "08:00").slice(0,5)) + '"' + disabled + '></label>' +
        '</div>' +
        (rule.protected ? '<p class="notification-protected-note">Protected critical security rule · always enabled · immediate System Admin alert · quiet hours bypassed.</p>' : '') +
        '<div class="fa-equipment-footer"><span class="fa-equipment-state">' + (rule.enabled ? "Enabled" : "Disabled") + '</span>' +
        '<button class="primary-button small-button" onclick="saveNotificationRule(\'' + notificationEscape(rule.rule_key) + '\')"' + (rule.protected ? ' disabled' : '') + '>Save rule</button></div>' +
        '</article>';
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
    const sections = groups.map(category => '<section class="fa-section"><div class="fa-section-heading"><div><span class="fa-hero-kicker">' +
        notificationEscape(notificationRuleCategoryLabel(category)) + '</span><h3>' +
        notificationEscape(notificationRuleCategoryLabel(category)) + '</h3></div><span>' +
        filtered.filter(rule => rule.category === category).length + ' rules</span></div><div class="notification-rule-list">' +
        filtered.filter(rule => rule.category === category).map(notificationRuleCard).join("") + '</div></section>').join("");
    const recent = (notificationManagementData.recent_deliveries || []).slice(0,10);
    const deliveryRows = recent.map(item => '<div class="fa-catalogue-row"><div><strong>' +
        notificationEscape(item.recipient_role + " · " + item.channel) + '</strong><p>' +
        notificationEscape(item.status + " · " + new Date(item.created_at).toLocaleString("en-GB")) +
        (item.last_error ? " · " + notificationEscape(item.last_error) : "") + '</p></div></div>').join("");
    host.innerHTML =
        (notificationManagementData.preview_only ? '<p class="notification-capability-note">Preview mode · sample settings only. No live notification settings are read or changed.</p>' : '') +
        '<div class="notification-management"><div class="fa-summary notification-summary">' +
        '<div class="fa-summary-card"><strong>' + Number(rules.filter(r=>r.enabled).length) + '</strong><span>Rules enabled</span></div>' +
        '<div class="fa-summary-card"><strong>' + Number(summary.queued || 0) + '</strong><span>Queued · 30 days</span></div>' +
        '<div class="fa-summary-card"><strong>' + Number(summary.sent || 0) + '</strong><span>Sent · 30 days</span></div>' +
        '<div class="fa-summary-card"><strong>' + Number(summary.failed || 0) + '</strong><span>Failed · 30 days</span></div></div>' +
        '<section class="fa-section"><div class="fa-section-heading"><div><h3>Notification rules</h3><p>Choose what is sent, who receives it and when.</p></div></div>' +
        '<label class="notification-filter-label">Filter rules<select id="notification-rule-filter" onchange="setNotificationManagementFilter(this.value)">' + options + '</select></label>' +
        '<p class="notification-capability-note">Dashboard alerts and existing Coach push are available. Other push/email channels are not enabled by this foundation.</p></section>' +
        sections +
        '<section class="fa-section"><div class="fa-section-heading"><div><h3>Recent delivery activity</h3><p>Delivery history for the notification service.</p></div></div>' +
        '<div class="fa-catalogue-list">' + (deliveryRows || '<p class="fa-empty">No notification deliveries have been recorded yet.</p>') + '</div></section>' +
        '<section class="fa-section"><div class="fa-section-heading"><div><h3>Configuration history</h3><p>Recent System Admin rule changes.</p></div></div>' +
        '<div class="fa-catalogue-list">' + ((notificationManagementData.audit || []).map(item =>
            '<div class="fa-catalogue-row"><div><strong>' + notificationEscape(item.rule_key) + '</strong><p>' +
            notificationEscape(item.change_type + " · " + new Date(item.changed_at).toLocaleString("en-GB")) +
            '</p></div></div>').join("") || '<p class="fa-empty">No configuration changes yet.</p>') + '</div></section>';
}

function setNotificationManagementFilter(value) {
    if (!["all","coach","admin","security","privacy","first_aid"].includes(value)) return;
    notificationManagementFilter = value;
    renderNotificationManagement();
}

async function saveNotificationRule(ruleKey) {
    if (!requireSystemAdminSession() || notificationManagementData?.preview_only) return;
    const rule = (notificationManagementData?.rules || []).find(item => item.rule_key === ruleKey);
    const card = document.querySelector('[data-rule-key="' + CSS.escape(ruleKey) + '"]');
    if (!rule || !card) return;
    const field = name => card.querySelector('[data-field="' + name + '"]');
    const roles = [...field("roles").selectedOptions].map(option => option.value);
    const args = {
        p_system_admin_pin: currentSystemAdminPIN,
        p_rule_key: ruleKey,
        p_enabled: field("enabled").checked,
        p_recipient_roles: roles,
        p_recipient_age_group_ids: rule.recipient_age_group_ids || [],
        p_channel: field("channel").value,
        p_timing_mode: field("timing").value,
        p_timing_offset_days: Number(field("offset").value),
        p_delivery_time: field("delivery-time").value || "08:00",
        p_frequency_mode: field("frequency").value,
        p_frequency_interval_days: Number(rule.frequency_interval_days || 0),
        p_grouping_enabled: field("grouping").checked,
        p_grouping_window_minutes: Number(field("group-window").value || 0),
        p_quiet_hours_enabled: field("quiet-hours").checked,
        p_quiet_hours_start: field("quiet-start").value || null,
        p_quiet_hours_end: field("quiet-end").value || null
    };
    const { data, error } = await supabaseClient.rpc("save_notification_rule", args);
    if (error || !data) {
        await appAlert(error?.message || "The notification rule could not be saved.", "Save failed", "danger");
        return;
    }
    await loadNotificationManagement();
    await appAlert("Notification rule saved.", "Settings updated", "success");
}
