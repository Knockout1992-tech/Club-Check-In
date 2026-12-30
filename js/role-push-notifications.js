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
        if (!rolePushIsSupported() || Notification.permission !== "granted") {
            if (checkId === rolePushStatusCheck && button.isConnected) {
                updateSharedPushNotificationToggle(button, false, "Role");
            }
            return;
        }
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        const data = await rolePushRequest("list", {
            current_endpoint: subscription?.endpoint || null
        });
        if (checkId !== rolePushStatusCheck || !button.isConnected) return;
        const registeredHere = !!subscription &&
            data.devices?.some(device => device.current === true && device.active === true);
        const enabled = data.preferences?.push_enabled === true && registeredHere;
        const label = currentSystemAdminPIN && document.querySelector(".system-admin-home") ? "System Admin" : activeRolePushKey() === "admin" ? "Admin" : "First Aider";
        updateSharedPushNotificationToggle(button, enabled, label);
    } catch (error) {
        if (checkId === rolePushStatusCheck && button.isConnected) {
            markSharedPushNotificationToggleUnavailable(button);
        }
        console.warn("Could not refresh role push status:", error);
    }
}

function rolePushPreferenceRows(role) {
    if (role === "admin") return [
        ["parent_verification", "Parent verification", "A parent registration is waiting for Admin review."],
        ["club_communications", "Club Communications", "A new club announcement has been published."],
        ["fixtures", "Fixtures", "New fixtures, fixture changes and cancellations."]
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
        description: "Choose which updates can send push notifications and manage the devices linked to your account.",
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
    const role = activeRolePushKey();
    if (!role) return;
    const preferences = data.preferences || { push_enabled: false, categories: {} };
    renderSharedPushNotificationSettings({
        hostId: "rolePushNotificationSettingsContent",
        preferences,
        devices: data.devices,
        roleLabel: currentSystemAdminPIN && document.querySelector(".system-admin-home") ? "System Admin" : role === "admin" ? "Admin" : "First Aider",
        masterAttribute: "data-role-push-master",
        categoryAttribute: key => 'data-role-push-category="' + key + '"',
        categoryRows: rolePushPreferenceRows(role),
        masterEnabled: prefs => prefs.push_enabled === true,
        categoryEnabled: (prefs,key) => prefs.categories?.[key] !== false,
        supported: rolePushIsSupported(),
        permission: sharedPushBrowserPermission(),
        currentDeviceLabel: rolePushDeviceLabel,
        formatDate: rolePushDate,
        removeHandler: "revokeRolePushNotificationDevice",
        deviceDescription: "Push subscriptions linked to this role on your account.",
        emptyDevicesText: "No devices have been registered yet. Enable push on this device to get started.",
        removalNote: "Removing a device stops future push delivery to it. It does not affect dashboard notifications."
    });
}

let rolePushPreferenceSaveInProgress = false;

async function saveRolePushNotificationPreferences() {
    const host = document.getElementById("rolePushNotificationSettingsContent");
    if (!host) return;
    return saveSharedPushNotificationPreferences({
        isBusy: () => rolePushPreferenceSaveInProgress,
        setBusy: value => { rolePushPreferenceSaveInProgress = value; },
        readValues: () => {
            const master = host.querySelector("[data-role-push-master]");
            const categories = {};
            host.querySelectorAll("[data-role-push-category]").forEach(input => {
                categories[input.dataset.rolePushCategory] = input.checked === true;
            });
            return { push_enabled: master?.checked === true, categories };
        },
        isEnabled: values => values.push_enabled,
        ensureSubscription: async () => {
            if (!rolePushIsSupported()) throw new Error("Push notifications are not supported in this browser or installation.");
            const permission = await Notification.requestPermission();
            if (permission !== "granted") throw new Error("Allow notifications in your browser or device settings, then try again.");
            const registration = await navigator.serviceWorker.ready;
            let subscription = await registration.pushManager.getSubscription();
            if (!subscription) subscription = await registration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: rolePushBase64UrlToBytes(ROLE_PUSH_VAPID_PUBLIC_KEY)
            });
            await rolePushRequest("subscribe", { subscription: subscription.toJSON(), device_label: rolePushDeviceLabel() });
        },
        persist: async values => (await rolePushRequest("update_preferences", { preferences: values })).preferences,
        persistedMatches: (values, saved) => !!saved && saved.push_enabled === values.push_enabled &&
            Object.keys(values.categories).every(key => saved.categories?.[key] === values.categories[key]),
        reloadFromServer: () => rolePushRequest("list"),
        verifiedMatches: (values, result) => !!result?.preferences &&
            result.preferences.push_enabled === values.push_enabled &&
            Object.keys(values.categories).every(key => result.preferences.categories?.[key] === values.categories[key]),
        refreshStatus: refreshRolePushNotificationButton,
        refreshSettings: reloadRolePushNotificationPreferences,
        successMessage: "Your push notification preferences have been saved.",
        persistError: "The server did not confirm all saved role preferences.",
        verifyError: "Your role preferences did not persist when reloaded. Please try saving again."
    });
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
