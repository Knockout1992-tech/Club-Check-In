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
    if (new URLSearchParams(window.location.search).get("notificationPreview") === "1") {
        notificationManagementData = {
            preview_only: true,
            rules: [
                {rule_key:"coach_fixture_published",category:"coach",title:"New fixture published",description:"Notify Coaches assigned to the fixture age groups.",enabled:true,recipient_roles:["coach"],channel:"push",timing_mode:"immediate",timing_offset_days:0,delivery_time:"08:00",frequency_mode:"once",grouping_enabled:false,grouping_window_minutes:0},
                {rule_key:"coach_club_event_published",category:"coach",title:"New club event published",description:"Notify Coaches assigned to the relevant age groups.",enabled:true,recipient_roles:["coach"],channel:"push",timing_mode:"immediate",timing_offset_days:0,delivery_time:"08:00",frequency_mode:"once",grouping_enabled:false,grouping_window_minutes:0},
                {rule_key:"coach_fixture_updated",category:"coach",title:"Fixture materially updated",description:"Notify assigned Coaches when key fixture details change.",enabled:true,recipient_roles:["coach"],channel:"push",timing_mode:"immediate",timing_offset_days:0,delivery_time:"08:00",frequency_mode:"once",grouping_enabled:false,grouping_window_minutes:0},
                {rule_key:"coach_fixture_cancelled",category:"coach",title:"Fixture cancelled",description:"Notify assigned Coaches when a fixture is cancelled.",enabled:true,recipient_roles:["coach"],channel:"push",timing_mode:"immediate",timing_offset_days:0,delivery_time:"08:00",frequency_mode:"once",grouping_enabled:false,grouping_window_minutes:0},
                {rule_key:"coach_club_event_updated",category:"coach",title:"Club event materially updated",description:"Notify assigned Coaches when key event details change.",enabled:true,recipient_roles:["coach"],channel:"push",timing_mode:"immediate",timing_offset_days:0,delivery_time:"08:00",frequency_mode:"once",grouping_enabled:false,grouping_window_minutes:0},
                {rule_key:"coach_club_event_cancelled",category:"coach",title:"Club event cancelled",description:"Notify assigned Coaches when a club event is cancelled.",enabled:true,recipient_roles:["coach"],channel:"push",timing_mode:"immediate",timing_offset_days:0,delivery_time:"08:00",frequency_mode:"once",grouping_enabled:false,grouping_window_minutes:0},
                {rule_key:"admin_players_to_review",category:"admin",title:"Players to review",description:"Persistent Admin dashboard indicator until the archive review is resolved.",enabled:true,recipient_roles:["admin"],channel:"dashboard",timing_mode:"persistent",timing_offset_days:0,delivery_time:"08:00",frequency_mode:"persistent",grouping_enabled:false,grouping_window_minutes:0},
                {rule_key:"admin_parent_verification",category:"admin",title:"Parent verification pending",description:"Notify Admin when a parent registration needs review.",enabled:true,recipient_roles:["admin"],channel:"dashboard",timing_mode:"immediate",timing_offset_days:0,delivery_time:"08:00",frequency_mode:"once",grouping_enabled:true,grouping_window_minutes:15},
                {rule_key:"system_security_incident",category:"security",title:"Security incident",description:"Protected System Admin alert for suspicious activity.",enabled:true,protected:true,recipient_roles:["system_admin"],channel:"dashboard",timing_mode:"immediate",timing_offset_days:0,delivery_time:"08:00",frequency_mode:"milestone",grouping_enabled:true,grouping_window_minutes:0},
                {rule_key:"system_privacy_action",category:"privacy",title:"Privacy action requires attention",description:"Overdue privacy actions and reviews requiring intervention.",enabled:true,recipient_roles:["system_admin"],channel:"dashboard",timing_mode:"immediate",timing_offset_days:0,delivery_time:"08:00",frequency_mode:"once",grouping_enabled:true,grouping_window_minutes:15},
                {rule_key:"first_aid_check_due_soon",category:"first_aid",title:"Equipment check due soon",description:"Notify relevant First Aiders 30 days before a scheduled bag check.",enabled:true,recipient_roles:["first_aider","system_admin"],channel:"dashboard",timing_mode:"before",timing_offset_days:30,delivery_time:"08:00",frequency_mode:"once",grouping_enabled:true,grouping_window_minutes:15},
                {rule_key:"first_aid_check_overdue",category:"first_aid",title:"Equipment check overdue",description:"Notify on the first day a scheduled bag check is overdue.",enabled:true,recipient_roles:["first_aider","system_admin"],channel:"dashboard",timing_mode:"after",timing_offset_days:1,delivery_time:"08:00",frequency_mode:"once",grouping_enabled:true,grouping_window_minutes:15},
                {rule_key:"first_aid_expiry_approaching",category:"first_aid",title:"Equipment expiry approaching",description:"Notify 30 days before an item expiry date.",enabled:true,recipient_roles:["first_aider","system_admin"],channel:"dashboard",timing_mode:"before",timing_offset_days:30,delivery_time:"08:00",frequency_mode:"once",grouping_enabled:true,grouping_window_minutes:15},
                {rule_key:"first_aid_item_expired",category:"first_aid",title:"Equipment item expired",description:"Notify on the item expiry date.",enabled:true,recipient_roles:["first_aider","system_admin"],channel:"dashboard",timing_mode:"on",timing_offset_days:0,delivery_time:"08:00",frequency_mode:"once",grouping_enabled:true,grouping_window_minutes:15},
                {rule_key:"first_aid_remains_expired",category:"first_aid",title:"Item remains expired",description:"Notify once 30 days after expiry if the item has not been replaced or corrected.",enabled:true,recipient_roles:["first_aider","system_admin"],channel:"dashboard",timing_mode:"after",timing_offset_days:30,delivery_time:"08:00",frequency_mode:"once",grouping_enabled:true,grouping_window_minutes:15}
            ],
            delivery_summary:{queued:2,sent:18,failed:0},
            recent_deliveries:[],
            audit:[]
        };
        renderNotificationManagement();
        return;
    }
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
}

function notificationRuleCategoryLabel(category) {
    return ({coach:"Coach notifications",admin:"Admin notifications",security:"Security alerts",privacy:"Privacy & GDPR",first_aid:"First-aider equipment"})[category] || "Other";
}

function notificationRuleRow(rule) {
    const state = rule.protected ? "Protected" : (rule.enabled ? "Enabled" : "Disabled");
    const summary = rule.protected ? "System Admin · immediate" :
        (rule.recipient_roles || []).map(role => ({coach:"Coaches",admin:"Admins",system_admin:"System Admin",first_aider:"First Aiders"}[role] || role).join(", ") || "No recipients") +
        " · " + (rule.channel === "push" ? "Push" : "Dashboard");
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
        admin_players_to_review: "Persistent dashboard indicator while player archive reviews remain outstanding.",
        admin_parent_verification: "Immediately when a parent registration is awaiting Admin verification.",
        system_security_incident: "Immediately on a security milestone. Critical incidents bypass quiet hours.",
        system_privacy_action: "Daily planner for overdue personal-data requests, compliance controls and processing reviews.",
        first_aid_check_due_soon: "30 days before the scheduled equipment-bag check. If entered inside that window, the reminder is raised immediately.",
        first_aid_check_overdue: "On the first day after the scheduled equipment-bag check becomes overdue.",
        first_aid_expiry_approaching: "30 days before an item's expiry date. If entered inside that window, the reminder is raised immediately.",
        first_aid_item_expired: "On the item's expiry date.",
        first_aid_remains_expired: "30 days after expiry if the item remains serviceable and in the issued bag."
    };
    return fixed[rule.rule_key] || "Managed by the source workflow.";
}

function notificationRuleFrequencySummary(rule) {
    if (rule.category === "coach") return "One outbox event per source change. Failed deliveries use bounded retries with backoff.";
    if (rule.category === "security") return "One event per security milestone; escalation to critical creates a separate protected event.";
    if (rule.category === "privacy") return "One outstanding event per source record and due date; it remains active until the source is resolved or its deadline changes.";
    if (rule.category === "first_aid") return "One event per bag/item milestone. Obsolete pending events are cancelled and completed milestones remain in the audit history.";
    if (rule.rule_key === "admin_players_to_review") return "Persistent indicator until the underlying review is resolved.";
    return "One event per source record; resolved when the source no longer requires action.";
}

function notificationRuleGroupingSummary(rule) {
    if (rule.rule_key === "admin_parent_verification") return "Combined into the Admin dashboard's parent-verification summary.";
    if (rule.category === "first_aid") return "Grouped by equipment bag and reminder type in the First-Aider dashboard.";
    if (rule.category === "coach") return "The existing push dispatcher uses a stable event tag to collapse repeat display of the same event.";
    if (rule.category === "security") return "Critical security incidents remain separate protected System Admin alerts.";
    if (rule.category === "privacy") return "Related overdue records share a daily System Admin event group.";
    return "Managed by the destination workflow.";
}

function openNotificationRule(ruleKey) {
    if (!requireSystemAdminSession()) return;
    const rule = (notificationManagementData?.rules || []).find(item => item.rule_key === ruleKey);
    if (!rule) return;
    const locked = rule.protected || notificationManagementData?.preview_only;
    const allowed = {coach:["coach"],admin:["admin"],security:["system_admin"],privacy:["system_admin"],first_aid:["first_aider","system_admin"]}[rule.category] || [];
    const roleOptions = allowed.map(role => '<label class="um-create-check-row"><input type="checkbox" data-field="role" value="' + role + '"' +
        ((rule.recipient_roles || []).includes(role) ? ' checked' : '') + (locked ? ' disabled' : '') + '> ' +
        ({coach:"Coaches",admin:"Admins",system_admin:"System Admin",first_aider:"First Aiders"}[role]) + '</label>').join("");
    const channelOptions = (rule.category === "coach" ? ["push"] : ["dashboard"]).map(channel =>
        '<option value="' + channel + '"' + (rule.channel === channel ? ' selected' : '') + '>' +
        (channel === "push" ? "Push notification" : "Dashboard alert") + '</option>').join("");
    const timingOptions = ["immediate","before","on","after","persistent"].map(value =>
        '<option value="' + value + '"' + (rule.timing_mode === value ? ' selected' : '') + '>' +
        ({immediate:"Immediately",before:"Before event/date",on:"On event/date",after:"After event/date",persistent:"Persistent indicator"}[value]) + '</option>').join("");
    const frequencyOptions = ["once","milestone","persistent"].map(value =>
        '<option value="' + value + '"' + (rule.frequency_mode === value ? ' selected' : '') + '>' +
        ({once:"Once per event",milestone:"Once per milestone",persistent:"Remain until resolved"}[value]) + '</option>').join("");
    const disabled = locked ? " disabled" : "";
    openClubFormModal({
        id:"notificationRuleModal", kicker:"SYSTEM ADMIN · NOTIFICATION RULE", title:rule.title,
        description:rule.description,
        body:
            notificationHelpField("Rule status","enabled","Switch this notification on or off. Protected critical security alerts cannot be disabled.",'<label class="um-create-check-row"><input type="checkbox" data-field="enabled" ' + (rule.enabled ? "checked" : "") + disabled + '> Enable this notification</label>',true) +
            notificationHelpField("Recipients","recipients","Choose who receives the alert. Coach notifications must remain limited to Coaches assigned to the relevant age groups. Security and privacy alerts are restricted to System Admin.",'<div class="um-create-check-list">' + roleOptions + '</div><p class="um-create-hint">Recipient choices are restricted to the roles permitted for this notification.</p>',true) +
            notificationHelpField("Delivery method","channel","How the alert is delivered. This rule only offers channels currently supported for its category; unavailable channels must not be presented as active.",'<select class="um-create-select" id="notification-channel" data-field="channel"' + disabled + '>' + channelOptions + '</select>') +
            notificationHelpField("Trigger schedule","timing","Timing is controlled by the source workflow so reminders stay aligned with the real event, due date or security milestone.",'<p class="um-create-hint">' + notificationEscape(notificationRuleTimingSummary(rule)) + '</p>',true) +
            notificationHelpField("Frequency","frequency","The source workflow controls deduplication, milestone repetition and when an outstanding alert is resolved.",'<p class="um-create-hint">' + notificationEscape(notificationRuleFrequencySummary(rule)) + '</p>',true) +
            notificationHelpField("Notification grouping","grouping","Grouping is applied by the destination workflow. Separate security incidents are never merged.",'<p class="um-create-hint">' + notificationEscape(notificationRuleGroupingSummary(rule)) + '</p>',true) +
            (rule.protected ? '<p class="notification-protected-note">Protected critical security rule · always enabled · immediate System Admin alert · quiet hours bypassed.</p>' : '') +
            (notificationManagementData?.preview_only ? '<p class="notification-capability-note">Preview only · sample settings cannot be changed or saved.</p>' : ''),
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
    const deliveryRows = recent.map(item => '<div class="fa-catalogue-row"><div><strong>' +
        notificationEscape(item.recipient_role + " · " + item.channel) + '</strong><p>' +
        notificationEscape(item.status + " · " + new Date(item.created_at).toLocaleString("en-GB")) +
        (item.last_error ? " · " + notificationEscape(item.last_error) : "") + '</p></div></div>').join("");
    const globalSettings = notificationManagementData.global_settings || {};
    const quietEnabled = globalSettings.quiet_hours_enabled !== false;
    const quietStart = String(globalSettings.quiet_hours_start || "21:00").slice(0,5);
    const quietEnd = String(globalSettings.quiet_hours_end || "08:00").slice(0,5);
    host.innerHTML =
        (notificationManagementData.preview_only ? '<p class="notification-capability-note">Preview mode · sample settings only. No live notification settings are read or changed.</p>' : '') +
        '<div class="notification-management"><section class="fa-section notification-global-settings"><div class="fa-section-heading"><div><span class="fa-hero-kicker">GLOBAL DELIVERY SETTINGS</span><h3>Quiet hours</h3><p>Hold non-urgent notifications during these hours. Critical security alerts always bypass this setting.</p></div></div>' +
        '<div class="notification-global-time-grid"><label>From<input id="notification-global-quiet-start" type="time" value="' + notificationEscape(quietStart) + '"' + (notificationManagementData.preview_only ? ' disabled' : '') + '></label><label>Until<input id="notification-global-quiet-end" type="time" value="' + notificationEscape(quietEnd) + '"' + (notificationManagementData.preview_only ? ' disabled' : '') + '></label></div>' +
        '<label class="notification-global-toggle"><input id="notification-global-quiet-enabled" type="checkbox"' + (quietEnabled ? ' checked' : '') + (notificationManagementData.preview_only ? ' disabled' : '') + '> Apply quiet hours to non-critical notifications</label>' +
        (notificationManagementData.preview_only ? '<p class="notification-capability-note">Preview only · global quiet-hours controls are illustrative.</p>' : '<button type="button" class="primary-button" onclick="saveGlobalNotificationQuietHours()">Save quiet hours</button>') + '</section><div class="fa-summary notification-summary">' +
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
        '<section class="fa-section"><div class="fa-section-heading"><div><h3>Notification event history</h3><p>Source events, milestones and current resolution state.</p></div></div>' +
        '<div class="fa-catalogue-list">' + ((notificationManagementData.recent_events || []).map(item =>
            '<div class="fa-catalogue-row"><div><strong>' + notificationEscape(item.title || item.rule_key) + '</strong><p>' +
            notificationEscape(item.rule_key + " · " + item.status + " · " + new Date(item.occurred_at || item.created_at).toLocaleString("en-GB")) +
            (item.resolved_at ? " · Resolved " + new Date(item.resolved_at).toLocaleString("en-GB") : "") +
            '</p></div></div>').join("") || '<p class="fa-empty">No notification events have been recorded yet.</p>') + '</div></section>' +
        '<section class="fa-section"><div class="fa-section-heading"><div><h3>Configuration history</h3><p>Recent System Admin rule changes.</p></div></div>' +
        '<div class="fa-catalogue-list">' + ((notificationManagementData.audit || []).map(item =>
            '<div class="fa-catalogue-row"><div><strong>' + notificationEscape(item.rule_key) + '</strong><p>' +
            notificationEscape(item.change_type + " · " + new Date(item.changed_at).toLocaleString("en-GB")) +
            '</p></div></div>').join("") || '<p class="fa-empty">No configuration changes yet.</p>') + '</div></section>';
}


async function saveGlobalNotificationQuietHours() {
    if (!requireSystemAdminSession() || notificationManagementData?.preview_only) return;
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
    if (!requireSystemAdminSession() || notificationManagementData?.preview_only) return;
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
        p_quiet_hours_enabled: false,
        p_quiet_hours_start: null,
        p_quiet_hours_end: null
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
