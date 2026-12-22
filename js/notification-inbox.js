// =====================================================
// CENTRAL HEADER NOTIFICATION CENTRE
// Dashboard notifications only. Coach push delivery remains separate.
// =====================================================

let headerNotificationItems = [];
let headerNotificationLoadError = false;
let headerNotificationOpen = false;

function notificationBellMarkup() {
    const systemAdmin = !!currentSystemAdminPIN && Date.now() <= systemAdminExpiresAt;
    const personal = !!(currentAuthSessionToken && currentPersonID && typeof getInstallationID === "function" && activePersonalNotificationRole());
    if (!systemAdmin && !personal) return "";
    return '<div class="header-notification-wrap">' +
        '<button type="button" class="header-notification-button" id="header-notification-button" onclick="toggleNotificationBell()" aria-label="Notifications" aria-expanded="false" aria-controls="header-notification-panel">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg>' +
        '<span class="header-notification-count" id="header-notification-count" hidden>0</span></button>' +
        '<section class="header-notification-panel" id="header-notification-panel" hidden aria-label="Notifications">' +
        '<div class="header-notification-panel-head"><div><strong>Notifications</strong><small id="header-notification-summary">Loading…</small></div>' +
        '<button type="button" class="header-notification-close" onclick="toggleNotificationBell(false)" aria-label="Close notifications">×</button></div>' +
        '<div class="header-notification-list" id="header-notification-list"><p class="header-notification-empty">Loading notifications…</p></div>' +
        '<div class="header-notification-panel-foot"><button type="button" id="header-notification-mark-all" onclick="markAllHeaderNotificationsRead()">Mark all as read</button></div>' +
        '</section></div>';
}

function activePersonalNotificationRole() {
    if (!Array.isArray(currentUserRoles)) return null;
    if (currentRole === "senior" && currentUserRoles.includes("admin")) return "admin";
    if (currentRole === "coach" && currentUserRoles.includes("coach")) return "coach";
    if (currentRole === "first_aider" && currentUserRoles.includes("first_aider")) return "first_aider";
    return null;
}

function notificationRoleForRule(ruleKey) {
    if (ruleKey === "admin_parent_verification" || ruleKey.startsWith("admin_")) return "admin";
    if (ruleKey.startsWith("first_aid_")) return "first_aider";
    if (ruleKey.startsWith("coach_")) return "coach";
    if (ruleKey.startsWith("system_") || ruleKey.startsWith("critical_")) return "system_admin";
    return null;
}

async function fetchPersonalNotificationInbox() {
    if (!currentAuthSessionToken || !currentPersonID || typeof getInstallationID !== "function") return [];
    const { data, error } = await supabaseClient.rpc("get_personal_notification_inbox", {
        supplied_session_token: currentAuthSessionToken,
        supplied_installation_id: getInstallationID()
    });
    if (error || !data?.success) {
        console.warn("Notification inbox could not be loaded:", error || data?.message);
        throw new Error("Your notifications could not be loaded. Please try again.");
    }
    return Array.isArray(data.notifications) ? data.notifications : [];
}

async function markPersonalNotificationRead(deliveryId) {
    if (!currentAuthSessionToken || !deliveryId) return false;
    const { data, error } = await supabaseClient.rpc("mark_personal_notification_read", {
        supplied_session_token: currentAuthSessionToken,
        supplied_installation_id: getInstallationID(),
        supplied_delivery_id: deliveryId
    });
    if (error || data !== true) {
        console.warn("Notification read state could not be saved:", error || data);
        return false;
    }
    return true;
}

async function fetchSystemAdminNotificationInbox() {
    if (typeof requireSystemAdminSession !== "function" || !requireSystemAdminSession()) throw new Error("Your System Admin session has expired. Sign in again.");
    const { data, error } = await supabaseClient.rpc("get_system_admin_notification_inbox", {
        p_system_admin_pin: currentSystemAdminPIN
    });
    if (error || !data?.success) {
        console.warn("System Admin notification inbox failed:", error || data?.message);
        throw new Error("System Admin notifications could not be loaded. Please try again.");
    }
    return Array.isArray(data.notifications) ? data.notifications : [];
}

async function refreshHeaderNotificationBell() {
    const list = document.getElementById("header-notification-list");
    const count = document.getElementById("header-notification-count");
    const summary = document.getElementById("header-notification-summary");
    if (!count) return;
    try {
        const isSystemAdmin = !!currentSystemAdminPIN && Date.now() <= systemAdminExpiresAt;
        if (isSystemAdmin) headerNotificationItems = (await fetchSystemAdminNotificationInbox()).filter(item => !["cancelled","resolved"].includes(String(item.event_status || "").toLowerCase()));
        else {
            const role = activePersonalNotificationRole();
            const all = role ? await fetchPersonalNotificationInbox() : [];
            headerNotificationItems = all.filter(item => notificationRoleForRule(String(item.rule_key || "")) === role);
        }
        headerNotificationLoadError = false;
        renderHeaderNotificationBell();
    } catch (error) {
        headerNotificationLoadError = true;
        if (list) list.innerHTML = '<p class="header-notification-error">' + escapeHTML(error.message || "Notifications could not be loaded.") + '</p>';
        if (summary) summary.textContent = "Unable to load";
        count.hidden = true;
    }
}

function renderHeaderNotificationBell() {
    const list = document.getElementById("header-notification-list");
    const count = document.getElementById("header-notification-count");
    const summary = document.getElementById("header-notification-summary");
    const markAll = document.getElementById("header-notification-mark-all");
    if (!list || !count || !summary) return;
    const unread = headerNotificationItems.filter(item => !item.read_at).length;
    count.textContent = unread > 99 ? "99+" : String(unread);
    count.hidden = unread === 0;
    summary.textContent = unread ? unread + " unread" : "You're all caught up";
    if (markAll) markAll.disabled = unread === 0;
    const ordered = [...headerNotificationItems].sort((a,b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
    list.innerHTML = ordered.length ? ordered.map(item => {
        const id = String(item.delivery_id || "");
        const title = escapeHTML(item.title || "Notification");
        const body = escapeHTML(item.body || "");
        const when = item.created_at ? new Date(item.created_at).toLocaleString("en-GB") : "";
        const category = escapeHTML(String(item.rule_key || "notification").replaceAll("_"," "));
        const testLabel = item.is_test === true ? '<small class="header-notification-test">TEST DATA</small>' : "";
        return '<button type="button" class="header-notification-item' + (item.read_at ? ' is-read' : ' is-unread') +
            '" onclick="openHeaderNotification(\'' + encodeURIComponent(id) + '\')">' +
            '<span class="header-notification-item-top"><strong>' + title + '</strong><span>' + (item.read_at ? 'Read' : 'New') + '</span></span>' +
            '<small class="header-notification-category">' + category + '</small>' + testLabel + '<span class="header-notification-body">' + body + '</span>' +
            '<small class="header-notification-date">' + escapeHTML(when) + '</small></button>';
    }).join("") : '<p class="header-notification-empty">' + (headerNotificationLoadError ? "Notifications are unavailable." : "No notifications to show.") + '</p>';
}

async function toggleNotificationBell(forceOpen) {
    const panel = document.getElementById("header-notification-panel");
    const button = document.getElementById("header-notification-button");
    if (!panel || !button) return;
    headerNotificationOpen = typeof forceOpen === "boolean" ? forceOpen : !headerNotificationOpen;
    panel.hidden = !headerNotificationOpen;
    button.setAttribute("aria-expanded", String(headerNotificationOpen));
    if (headerNotificationOpen) {
        const list = document.getElementById("header-notification-list");
        if (list) list.innerHTML = '<p class="header-notification-empty">Loading notifications…</p>';
        await refreshHeaderNotificationBell();
    }
}

async function navigateToNotification(item) {
    const key = String(item.rule_key || "");
    const app = document.getElementById("app");
    if (!app) throw new Error("The app view is unavailable. Your notification has not been marked as read.");
    if (key === "admin_parent_verification") {
        if (activePersonalNotificationRole() !== "admin" || typeof showParentGovernance !== "function") throw new Error("Parent Verification is not available in your current Admin session.");
        await showParentGovernance("admin");
        if (!document.querySelector(".pg-dashboard")) {
            throw new Error("Parent Verification did not open. Your notification has been left unread. Please try again from the Admin dashboard.");
        }
        return;
    }
    if (key.startsWith("first_aid_")) {
        if (activePersonalNotificationRole() !== "first_aider" || typeof showFirstAiderManagement !== "function") throw new Error("First-Aider Management is not available in your current role.");
        await showFirstAiderManagement();
        if (typeof setFirstAiderPanel === "function") setFirstAiderPanel("equipment");
        if (!document.querySelector(".fa-admin")) throw new Error("First-Aider Management did not open. Your notification has been left unread. Please try again from the app menu.");
        return;
    }
    if (key.startsWith("system_") || key.startsWith("critical_")) {
        if (!currentSystemAdminPIN || typeof requireSystemAdminSession !== "function" || !requireSystemAdminSession()) throw new Error("A valid System Admin session is required to open this alert.");
        if (!document.querySelector(".system-admin-home") && typeof showRetentionAdmin === "function") await showRetentionAdmin();
        if (typeof setSystemAdminTab !== "function") throw new Error("System Admin Security is unavailable.");
        setSystemAdminTab("security-data");
        if (!document.querySelector(".system-admin-home [data-system-admin-area='security-data']:not([hidden])")) {
            throw new Error("System Admin Security did not open. Your notification has been left unread. Please reopen System Admin and try again.");
        }
        return;
    }
    if (key === "coach_club_communication_published") {
        if (activePersonalNotificationRole() !== "coach") throw new Error("This Coach notification is not available in the active role.");
        if (typeof showClubCommunications !== "function") throw new Error("Club Communications is unavailable.");
        await showClubCommunications();
        if (!document.querySelector(".club-communications-page")) {
            throw new Error("Club Communications did not open. Your notification has been left unread.");
        }
        const communicationId = item.payload?.communication_id;
        if (communicationId) {
            const target = document.getElementById("club-communication-" + String(communicationId));
            if (!target) throw new Error("The relevant communication could not be found. Your notification has been left unread.");
            target.scrollIntoView({ behavior: "smooth", block: "center" });
            target.classList.add("is-notification-target");
        }
        return;
    }
    if (key.startsWith("coach_")) {
        if (activePersonalNotificationRole() !== "coach") throw new Error("This Coach notification is not available in the active role.");
        if (typeof showCoachDashboard !== "function") throw new Error("The Coach destination is unavailable.");
        await showCoachDashboard();
        if (!document.querySelector(".coach-dashboard, .coach-home, [data-coach-dashboard]")) {
            throw new Error("The Coach dashboard did not open. Your notification has been left unread.");
        }
        return;
    }
    throw new Error("There is no configured destination for this notification yet. It has been left unread.");
}

async function openHeaderNotification(encodedDeliveryId) {
    const id = decodeURIComponent(encodedDeliveryId || "");
    const item = headerNotificationItems.find(row => String(row.delivery_id) === id);
    if (!item) {
        await appAlert("This notification is no longer available. Refresh the list and try again.", "Notification unavailable", "warning");
        return;
    }
    try {
        await navigateToNotification(item);
    } catch (error) {
        await appAlert(error.message || "The destination could not be opened. Your notification has not been marked as read.", "Could not open notification", "danger");
        return;
    }
    const systemAdmin = !!currentSystemAdminPIN && Date.now() <= systemAdminExpiresAt;
    let saved = false;
    if (systemAdmin) {
        const { data, error } = await supabaseClient.rpc("mark_system_admin_notifications_read", {
            p_system_admin_pin: currentSystemAdminPIN, p_delivery_ids: [id]
        });
        saved = !error && data?.success === true;
    } else saved = await markPersonalNotificationRead(id);
    if (!saved) await appAlert("The destination opened, but the notification could not be marked as read. It will remain unread until this is resolved.", "Read status not saved", "warning");
    await refreshHeaderNotificationBell();
    toggleNotificationBell(false);
}

async function markAllHeaderNotificationsRead() {
    const unread = headerNotificationItems.filter(item => !item.read_at);
    if (!unread.length) return;
    const systemAdmin = !!currentSystemAdminPIN && Date.now() <= systemAdminExpiresAt;
    let saved = true;
    if (systemAdmin) {
        const { data, error } = await supabaseClient.rpc("mark_system_admin_notifications_read", {
            p_system_admin_pin: currentSystemAdminPIN, p_delivery_ids: unread.map(item => item.delivery_id)
        });
        saved = !error && data?.success === true;
    } else {
        for (const item of unread) if (!(await markPersonalNotificationRead(item.delivery_id))) { saved = false; break; }
    }
    if (!saved) await appAlert("Some notifications could not be marked as read. Please try again.", "Update incomplete", "danger");
    await refreshHeaderNotificationBell();
}

// Legacy screen hooks: all dashboard notifications now live in the header bell.
async function refreshAdminNotificationInbox() { await refreshHeaderNotificationBell(); }
async function openAdminParentNotification() { await appAlert("Open the notification bell in the page header to review this alert.", "Notifications"); }
async function refreshFirstAiderNotificationInbox() { await refreshHeaderNotificationBell(); }
async function openFirstAiderNotification() { await appAlert("Open the notification bell in the page header to review this alert.", "Notifications"); }
