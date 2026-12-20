// =====================================================
// PERSONAL DASHBOARD NOTIFICATION INBOX
// =====================================================

async function fetchPersonalNotificationInbox() {
    if (!currentAuthSessionToken || !currentPersonID || typeof getInstallationID !== "function") return [];
    const { data, error } = await supabaseClient.rpc("get_personal_notification_inbox", {
        supplied_session_token: currentAuthSessionToken,
        supplied_installation_id: getInstallationID()
    });
    if (error || !data?.success) {
        if (error) console.warn("Notification inbox could not be loaded:", error);
        return [];
    }
    return Array.isArray(data.notifications) ? data.notifications : [];
}

async function markPersonalNotificationRead(deliveryId) {
    if (!currentAuthSessionToken || !deliveryId) return;
    const { error } = await supabaseClient.rpc("mark_personal_notification_read", {
        supplied_session_token: currentAuthSessionToken,
        supplied_installation_id: getInstallationID(),
        supplied_delivery_id: deliveryId
    });
    if (error) console.warn("Notification read state could not be saved:", error);
}

async function refreshAdminNotificationInbox() {
    if (currentRole !== "senior" || !currentUserRoles?.includes("admin")) return;
    const overview = document.querySelector(".admin-dashboard-panel[data-admin-panel='overview']");
    const summary = overview?.querySelector(".fa-summary");
    if (!overview || !summary) return;
    const notifications = (await fetchPersonalNotificationInbox()).filter(item =>
        item.rule_key === "admin_parent_verification"
    );
    overview.querySelector("#admin-parent-notification-inbox")?.remove();
    if (!notifications.length) return;

    const deliveryIds = encodeURIComponent(JSON.stringify(notifications.map(item => item.delivery_id)));
    const count = notifications.length;
    const title = count === 1 ? "Parent verification pending" : count + " parent registrations pending";
    const body = count === 1
        ? (notifications[0].body || "A parent registration needs review.")
        : count + " parent registrations are awaiting Admin verification. Review the pending list.";
    const rows = '<button type="button" class="admin-parent-notification-row" onclick="openAdminParentNotification(\\'' +
        deliveryIds + '\\')">' +
        '<span class="admin-parent-notification-icon" aria-hidden="true">!</span>' +
        '<span class="admin-parent-notification-copy"><strong>' + escapeHTML(title) +
        '</strong><small>' + escapeHTML(body) + '</small></span>' +
        '<span class="admin-parent-notification-arrow" aria-hidden="true">›</span></button>';

    summary.insertAdjacentHTML("afterend",
        '<section id="admin-parent-notification-inbox" class="admin-parent-notification-inbox" aria-label="Parent verification notifications">' +
        '<div class="admin-parent-notification-heading"><div><h3>Parent verification</h3><p>' +
        notifications.length + ' pending registration' + (notifications.length === 1 ? '' : 's') +
        ' requiring review</p></div><span>' + notifications.length + '</span></div>' +
        rows + '</section><style>' +
        '.admin-parent-notification-inbox{margin:0 0 16px;padding:14px;border:1px solid #dedede;border-radius:14px;background:#f1f1f1}' +
        '.admin-parent-notification-heading{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:8px}' +
        '.admin-parent-notification-heading h3{margin:0;color:#222;font-size:15px}.admin-parent-notification-heading p{margin:3px 0 0;color:#777;font-size:10px}' +
        '.admin-parent-notification-heading>span{display:flex;width:30px;height:30px;align-items:center;justify-content:center;border:2px solid #777;border-radius:50%;font-size:12px;font-weight:850;color:#333}' +
        '.admin-parent-notification-row{display:flex;align-items:center;gap:10px;width:100%;padding:10px 2px;border:0;border-top:1px solid #ddd;background:transparent;text-align:left;cursor:pointer;color:#222}' +
        '.admin-parent-notification-icon{display:flex;flex:0 0 28px;width:28px;height:28px;align-items:center;justify-content:center;border-radius:50%;background:#292929;color:#fff;font-weight:900}' +
        '.admin-parent-notification-copy{display:block;flex:1;min-width:0}.admin-parent-notification-copy strong,.admin-parent-notification-copy small{display:block}.admin-parent-notification-copy strong{font-size:12px}.admin-parent-notification-copy small{margin-top:3px;color:#777;font-size:10px;line-height:1.4}.admin-parent-notification-arrow{font-size:20px;color:#888}' +
        '</style>'
    );
}

async function openAdminParentNotification(encodedDeliveryIds) {
    try {
        const deliveryIds = JSON.parse(decodeURIComponent(encodedDeliveryIds));
        for (const deliveryId of deliveryIds) await markPersonalNotificationRead(deliveryId);
    } catch (error) {
        console.warn("Could not mark parent verification notifications as read:", error);
    }
    if (typeof showParentGovernance === "function") {
        showParentGovernance("admin");
    } else {
        await appAlert("Open Parent Verification from the Admin dashboard to review pending registrations.", "Parent verification");
    }
}
