// =========================================================
// ROLE-SCOPED PUSH SETTINGS — Admin, System Admin workspace and First Aider
// Dashboard Notification Centre delivery is independent of push settings.
// =========================================================

const ROLE_PUSH_VAPID_PUBLIC_KEY = "BNHfhKxifkbC1pa8rGkaBT7FWsTsQe5Z4DGaH4XWWOdG_UgDkp_iGlvA9Zd_Q21yuKnyG2jGPUzfxG5uP78Qz_Q";

function activeRolePushKey() {
    if (currentRole === "senior" && currentUserRoles?.includes("admin")) return "admin";
    if (currentRole === "first_aider" && currentUserRoles?.includes("first_aider")) return "first_aider";
    return null;
}

function rolePushNotificationControlMarkup() {
    const role = activeRolePushKey();
    if (!role || !currentPersonID || !currentAuthSessionToken) return "";
    const isSystemAdminWorkspace = role === "admin" && !!currentSystemAdminPIN && !!document.querySelector(".system-admin-home");
    const label = isSystemAdminWorkspace ? "System Admin" : role === "admin" ? "Admin" : "First Aider";
    return '<div class="coach-notification-control role-push-notification-control"><button type="button" id="rolePushNotificationToggle" class="coach-notification-toggle" data-state="checking" onclick="showRolePushNotificationPreferences()" aria-label="' +
        label + ' notification status checking"><span class="coach-notification-dot" aria-hidden="true"></span><span>Notifications</span><strong data-role-push-state>…</strong></button></div>';
}

function rolePushIsSupported() {
    if (!window.isSecureContext || !("serviceWorker" in navigator) ||
        !("PushManager" in window) || !("Notification" in window)) return false;
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const installed = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
    return !(ios && !installed);
}

function rolePushBase64UrlToBytes(value) {
    const padded = value + "=".repeat((4 - value.length % 4) % 4);
    return Uint8Array.from(atob(padded.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
}

function rolePushDeviceLabel() {
    const ua = navigator.userAgent || "";
    const platform = /iPhone|iPad|iPod/i.test(ua) ? "iPhone/iPad" : /Android/i.test(ua) ? "Android" :
        /Windows/i.test(ua) ? "Windows" : /Mac OS/i.test(ua) ? "Mac" : /Linux/i.test(ua) ? "Linux" : "Device";
    const browser = /Edg\//i.test(ua) ? "Edge" : /Firefox\//i.test(ua) ? "Firefox" :
        /CriOS|Chrome\//i.test(ua) ? "Chrome" : /Safari\//i.test(ua) ? "Safari" : "Browser";
    return platform + " · " + browser;
}

function rolePushDate(value) {
    if (!value) return "Not recorded";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "Not recorded" :
        date.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

async function rolePushRequest(action, extra = {}) {
    const role = activeRolePushKey();
    if (!role || !currentAuthSessionToken || !currentPersonID) throw new Error("Your personal role session is not available.");
    const { data, error } = await supabaseClient.functions.invoke("role_push_subscriptions", {
        body: {
            action,
            role_key: role,
            session_token: currentAuthSessionToken,
            installation_id: getInstallationID(),
            ...extra
        }
    });
    if (error || !data?.success) throw new Error(data?.error || error?.message || "Unable to update push settings.");
    return data;
}

let rolePushStatusCheck = 0;

async function refreshRolePushNotificationButton() {
    const button = document.getElementById("rolePushNotificationToggle");
    if (!button) return;
    const state = button.querySelector("[data-role-push-state]");
    if (!state) return;
    const checkId = ++rolePushStatusCheck;
    try {
        const data = await rolePushRequest("list");
        if (checkId !== rolePushStatusCheck || !button.isConnected) return;
        const hasActiveDevice = (data.devices || []).some(device => device.active);
        const enabled = data.preferences?.push_enabled === true && hasActiveDevice;
        button.dataset.state = enabled ? "on" : "off";
        state.textContent = enabled ? "ON" : "OFF";
        button.setAttribute("aria-label", (currentSystemAdminPIN && document.querySelector(".system-admin-home") ? "System Admin" : activeRolePushKey() === "admin" ? "Admin" : "First Aider") + " push notifications " + (enabled ? "on" : "off"));
    } catch (error) {
        if (checkId === rolePushStatusCheck && button.isConnected) {
            button.dataset.state = "unavailable";
            state.textContent = "?";
            button.setAttribute("aria-label", "Push notification status unavailable");
        }
        console.warn("Could not refresh role push status:", error);
    }
}

function rolePushPreferenceRows(role) {
    if (role === "admin") return [
        ["parent_verification", "Parent verification", "A parent registration is waiting for Admin review."]
    ];
    return [
        ["bag_check_due", "Equipment check due soon", "A scheduled equipment-bag check is approaching."],
        ["bag_check_overdue", "Equipment check overdue", "A scheduled equipment-bag check is overdue."],
        ["expiry_approaching", "Equipment expiry approaching", "An item is approaching its expiry date."],
        ["item_expired", "Equipment item expired", "An item has reached its expiry date."],
        ["remains_expired", "Item remains expired", "An expired item remains unresolved."]
    ];
}

async function showRolePushNotificationPreferences() {
    const role = activeRolePushKey();
    if (!role || !currentAuthSessionToken || !currentPersonID) {
        return appAlert("Please sign in to the relevant personal account first.", "Sign-in required", "warning");
    }
    const isSystemAdminWorkspace = role === "admin" && !!currentSystemAdminPIN && !!document.querySelector(".system-admin-home");
    const title = isSystemAdminWorkspace ? "System Admin notification settings" : role === "admin" ? "Admin notification settings" : "First Aider notification settings";
    openClubFormModal({
        id: "rolePushNotificationSettingsModal",
        kicker: "YOUR ACCOUNT · PUSH NOTIFICATIONS",
        title,
        description: "Manage optional push notifications and the devices linked to this role. Dashboard notifications remain available in the Notification Centre.",
        body: '<div id="rolePushNotificationSettingsContent" class="coach-notification-settings-content"><div class="coach-notification-settings-loading">Loading your settings…</div></div>',
        submitLabel: "Save preferences",
        onSubmit: saveRolePushNotificationPreferences
    });
    await reloadRolePushNotificationPreferences();
}

async function reloadRolePushNotificationPreferences() {
    const host = document.getElementById("rolePushNotificationSettingsContent");
    if (!host) return;
    host.innerHTML = '<div class="coach-notification-settings-loading">Refreshing your settings…</div>';
    try {
        let subscription = null;
        if (rolePushIsSupported()) {
            const registration = await navigator.serviceWorker.ready;
            subscription = await registration.pushManager.getSubscription();
        }
        const data = await rolePushRequest("list", { current_endpoint: subscription?.endpoint || null });
        renderRolePushNotificationPreferences(data);
        await refreshRolePushNotificationButton();
    } catch (error) {
        host.innerHTML = '<p class="coach-notification-settings-error">' + escapeHTML(error.message || "Unable to load settings.") + '</p>';
    }
}

function renderRolePushNotificationPreferences(data) {
    const host = document.getElementById("rolePushNotificationSettingsContent");
    const role = activeRolePushKey();
    if (!host || !role) return;
    const preferences = data.preferences || { push_enabled: true, categories: {} };
    const devices = Array.isArray(data.devices) ? data.devices : [];
    const supported = rolePushIsSupported();
    const permission = !("Notification" in window) ? "Not supported" :
        Notification.permission === "granted" ? "Allowed" :
        Notification.permission === "denied" ? "Blocked in browser settings" : "Not yet allowed";
    const currentActive = devices.some(device => device.current && device.active);
    const rows = rolePushPreferenceRows(role);
    host.innerHTML = `
        <section class="coach-notification-settings-panel">
            <div class="coach-notification-panel-heading"><div><h3>Push preferences</h3><p>These settings affect push only. Your in-app Notification Centre is not switched off.</p></div></div>
            <label class="coach-notification-preference-row"><span><strong>Enable push notifications</strong><small>Allow this role to send push notifications to your registered devices.</small></span>
                <input type="checkbox" data-role-push-master ${preferences.push_enabled === true ? "checked" : ""} aria-label="Enable push notifications"></label>
            <div class="coach-notification-permission"><span>Browser permission</span><strong>${escapeHTML(permission)}</strong></div>
            ${rows.map(([key,title,description]) => `
                <label class="coach-notification-preference-row"><span><strong>${title}</strong><small>${description}</small></span>
                    <input type="checkbox" data-role-push-category="${key}" ${preferences.categories?.[key] !== false ? "checked" : ""} aria-label="Push notifications for ${title}"></label>
            `).join("")}
            <div class="coach-notification-settings-actions">
                ${supported ? (currentActive
                    ? '<button type="button" class="secondary-button" onclick="disableRolePushNotificationsFromSettings()">Disable this device</button>'
                    : '<button type="button" class="secondary-button" onclick="enableRolePushNotificationsFromSettings()">Enable this device</button>')
                    : '<p class="coach-notification-settings-note">Push is not supported in this browser or installation. Dashboard notifications remain available.</p>'}
            </div>
        </section>
        <section class="coach-notification-settings-panel">
            <div class="coach-notification-panel-heading"><div><h3>Your devices</h3><p>Push subscriptions linked to this role on your account.</p></div><span class="coach-notification-device-count">${devices.filter(device => device.active).length} active</span></div>
            ${devices.some(device => device.active) ? '<div class="coach-notification-device-list">' + devices.filter(device => device.active).map(device => `
                <article class="coach-notification-device"><div class="coach-notification-device-main">
                    <strong>${escapeHTML(device.label || "Registered device")}${device.current ? ' <span class="coach-notification-current">THIS DEVICE</span>' : ""}</strong>
                    <small>Last active: ${escapeHTML(rolePushDate(device.last_seen_at))}</small>
                    <small>Added: ${escapeHTML(rolePushDate(device.created_at))}</small>
                </div><div class="coach-notification-device-actions">
                    <span class="coach-notification-device-state is-active">Active</span>
                    <button type="button" class="coach-notification-remove-device" onclick="revokeRolePushNotificationDevice('${encodeURIComponent(device.id)}')">Remove</button>
                </div></article>`).join("") + '</div>' : '<p class="coach-notification-empty-devices">No devices have been registered yet. Enable push on this device to get started.</p>'}
            <p class="coach-notification-settings-note">Removing a device stops future push delivery to it. It does not affect dashboard notifications.</p>
        </section>`;
}

async function saveRolePushNotificationPreferences() {
    const host = document.getElementById("rolePushNotificationSettingsContent");
    if (!host) return;
    const categories = {};
    host.querySelectorAll("[data-role-push-category]").forEach(input => {
        categories[input.dataset.rolePushCategory] = input.checked === true;
    });
    const master = host.querySelector("[data-role-push-master]");
    try {
        await rolePushRequest("update_preferences", { preferences: { push_enabled: master?.checked === true, categories } });
        await appAlert("Your push notification preferences have been saved.", "Preferences saved", "success");
        await reloadRolePushNotificationPreferences();
    } catch (error) {
        await appAlert(error.message || "Unable to save preferences.", "Save failed", "danger");
    }
}

async function enableRolePushNotificationsFromSettings() {
    if (!rolePushIsSupported()) return appAlert("Push notifications are not supported in this browser or installation.", "Not supported", "warning");
    try {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") return appAlert("Allow notifications in your browser or device settings, then try again.", "Permission not granted", "warning");
        const registration = await navigator.serviceWorker.ready;
        let subscription = await registration.pushManager.getSubscription();
        if (!subscription) subscription = await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: rolePushBase64UrlToBytes(ROLE_PUSH_VAPID_PUBLIC_KEY)
        });
        await rolePushRequest("subscribe", { subscription: subscription.toJSON(), device_label: rolePushDeviceLabel() });
        // Enabling a device is an explicit opt-in: switch on the role master
        // preference as well, while preserving the recipient's category choices.
        const current = await rolePushRequest("list");
        const categories = current.preferences?.categories || Object.fromEntries(
            rolePushPreferenceRows(activeRolePushKey()).map(([key]) => [key, true])
        );
        await rolePushRequest("update_preferences", {
            preferences: { push_enabled: true, categories }
        });
        await reloadRolePushNotificationPreferences();
    } catch (error) {
        await appAlert(error.message || "Unable to enable push on this device.", "Enable failed", "danger");
    }
}

async function disableRolePushNotificationsFromSettings() {
    try {
        await rolePushRequest("unsubscribe");
        if (rolePushIsSupported()) {
            const registration = await navigator.serviceWorker.ready;
            const subscription = await registration.pushManager.getSubscription();
            if (subscription) await subscription.unsubscribe();
        }
        await reloadRolePushNotificationPreferences();
    } catch (error) {
        await appAlert(error.message || "Unable to disable this device.", "Update failed", "danger");
    }
}

async function revokeRolePushNotificationDevice(encodedId) {
    const deviceId = decodeURIComponent(String(encodedId || ""));
    if (!/^[0-9a-f-]{36}$/i.test(deviceId)) return;
    if (!await appConfirm("Remove this device from this role? It will stop receiving future push notifications.", "Remove device")) return;
    try {
        const before = await rolePushRequest("list");
        const device = (before.devices || []).find(item => item.id === deviceId);
        await rolePushRequest("revoke_device", { device_id: deviceId });
        if (device?.current && rolePushIsSupported()) {
            const registration = await navigator.serviceWorker.ready;
            const localSubscription = await registration.pushManager.getSubscription();
            if (localSubscription) await localSubscription.unsubscribe();
        }
        await reloadRolePushNotificationPreferences();
    } catch (error) {
        await appAlert(error.message || "Unable to remove this device.", "Device removal failed", "danger");
    }
}
