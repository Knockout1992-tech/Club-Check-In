// =========================================================
// COACH PUSH NOTIFICATIONS
// =========================================================

const COACH_PUSH_VAPID_PUBLIC_KEY = "BNHfhKxifkbC1pa8rGkaBT7FWsTsQe5Z4DGaH4XWWOdG_UgDkp_iGlvA9Zd_Q21yuKnyG2jGPUzfxG5uP78Qz_Q";


function storeCoachNotificationTarget(source, id) {
    const numericId = Number(id);
    if (numericId > 0 && Number.isInteger(numericId) && ["season_planner", "match_fixture"].includes(source)) {
        sessionStorage.setItem("pendingCoachNotification", JSON.stringify({ source, id: numericId }));
        return true;
    }
    return false;
}

(function captureCoachNotificationTarget() {
    try {
        const params = new URLSearchParams(window.location.search);
        if (params.get("notification") === "1") {
            storeCoachNotificationTarget(params.get("source") || "", params.get("id"));
            params.delete("notification");
            params.delete("source");
            params.delete("id");
            const query = params.toString();
            history.replaceState(null, "", window.location.pathname + (query ? "?" + query : "") + window.location.hash);
        }
    } catch (error) {
        console.warn("Could not preserve notification destination:", error);
    }
})();

if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("message", event => {
        if (event.data?.type !== "COACH_NOTIFICATION_OPEN") return;
        try {
            const url = new URL(event.data.url, window.location.href);
            const appPath = new URL("./", window.location.href).pathname;
            if (url.origin !== window.location.origin || !url.pathname.startsWith(appPath)) return;
            if (!storeCoachNotificationTarget(url.searchParams.get("source") || "", url.searchParams.get("id"))) return;
            if (currentRole === "coach" && currentAccessPIN) {
                openPendingCoachNotification();
            } else if (currentPersonID) {
                showWelcome();
            }
        } catch (error) {
            console.warn("Could not process notification click:", error);
        }
    });
}

function coachPushIsSupported() {
    if (!window.isSecureContext ||
        !("serviceWorker" in navigator) ||
        !("PushManager" in window) ||
        !("Notification" in window)) return false;

    // iOS/iPadOS web push requires the app to be installed on the Home Screen.
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const installed = window.matchMedia("(display-mode: standalone)").matches ||
        window.navigator.standalone === true;
    return !(isIOS && !installed);
}

function coachPushBase64UrlToBytes(value) {
    const padded = value + "=".repeat((4 - value.length % 4) % 4);
    const base64 = padded.replace(/-/g, "+").replace(/_/g, "/");
    return Uint8Array.from(atob(base64), char => char.charCodeAt(0));
}

async function coachPushRequest(action, subscription = null, extra = {}) {
    const { data, error } = await supabaseClient.functions.invoke("coach_push_subscriptions", {
        body: {
            action,
            coach_code: currentAuthSessionToken,
            installation_id: getInstallationID(),
            ...(subscription ? { subscription } : {}),
            ...extra
        }
    });
    if (error) {
        console.error("Coach notification request failed:", error);
        throw new Error(data?.error || "Unable to update notification settings.");
    }
    if (!data?.success) throw new Error(data?.error || "Unable to update notification settings.");
    return data;
}

async function enableCoachNotifications() {
    if (currentRole !== "coach" || !currentPersonID || !currentAuthSessionToken) {
        return appAlert("Please sign in to your Coach account first.", "Sign-in required", "warning");
    }
    if (!coachPushIsSupported()) {
        return appAlert("Push notifications are not available in this browser or installation. On iPhone or iPad, add Club Check-In to your Home Screen and open the installed app.", "Not supported", "warning");
    }

    try {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
            return appAlert("Notifications are blocked. Allow notifications for Club Check-In in your browser or device settings.", "Notifications not enabled", "warning");
        }

        const registration = await navigator.serviceWorker.ready;
        let subscription = await registration.pushManager.getSubscription();
        if (!subscription) {
            subscription = await registration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: coachPushBase64UrlToBytes(COACH_PUSH_VAPID_PUBLIC_KEY)
            });
        }

        await coachPushRequest("subscribe", subscription.toJSON(), { device_label: getCoachDeviceLabel() });
        await refreshCoachNotificationButton();
        await appAlert("This device is now set up to receive Coach notifications.", "Notifications enabled", "success");
    } catch (error) {
        console.error("Enable Coach notifications failed:", error);
        await appAlert(error.message || "Unable to enable notifications on this device.", "Notifications unavailable", "danger");
    }
}

async function disableCoachNotifications() {
    if (currentRole !== "coach" || !currentAuthSessionToken) return;
    try {
        await coachPushRequest("unsubscribe");
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        if (subscription) await subscription.unsubscribe();
        await refreshCoachNotificationButton();
        await appAlert("Notifications have been disabled on this device.", "Notifications disabled", "success");
    } catch (error) {
        console.error("Disable Coach notifications failed:", error);
        await appAlert(error.message || "Unable to disable notifications.", "Update failed", "danger");
    }
}

async function showCoachNotificationSettings() {
    // The dashboard control is a status indicator and settings entry point only.
    if (currentRole !== "coach") return;
    return showCoachNotificationPreferences();
}

let coachNotificationStatusCheck = 0;
let coachNotificationToggleInProgress = false;
let coachPreferenceSaveInProgress = false;

async function toggleCoachNotificationFromDashboard() {
    if (currentRole !== "coach" || !currentAuthSessionToken || !currentPersonID || coachNotificationToggleInProgress) return;
    const button = document.getElementById("coachNotificationToggle");
    if (button) button.disabled = true;
    coachNotificationToggleInProgress = true;
    try {
        const current = await coachPushRequest("list");
        const existing = current.preferences || {
            push_enabled: true,
            club_communications_enabled: true,
            fixtures_enabled: true,
            club_events_enabled: true
        };
        const enabled = existing.push_enabled !== true;
        const preferences = {
            push_enabled: enabled,
            club_communications_enabled: existing.club_communications_enabled !== false,
            fixtures_enabled: existing.fixtures_enabled !== false,
            club_events_enabled: existing.club_events_enabled !== false
        };

        if (enabled) {
            if (!coachPushIsSupported()) throw new Error("Push notifications are not available in this browser or installation. On iPhone or iPad, add Club Check-In to your Home Screen and open the installed app.");
            const permission = await Notification.requestPermission();
            if (permission !== "granted") throw new Error("Notifications are blocked. Allow notifications for Club Check-In in your browser or device settings.");
            const registration = await navigator.serviceWorker.ready;
            let subscription = await registration.pushManager.getSubscription();
            if (!subscription) subscription = await registration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: coachPushBase64UrlToBytes(COACH_PUSH_VAPID_PUBLIC_KEY)
            });
            await coachPushRequest("subscribe", subscription.toJSON(), { device_label: getCoachDeviceLabel() });
        }

        await coachPushRequest("update_preferences", null, { preferences });
        const saved = await coachPushRequest("list");
        if (saved.preferences?.push_enabled !== enabled) {
            throw new Error("The notification setting was not confirmed as saved. Please try again.");
        }
        await refreshCoachNotificationButton();
        await appAlert(enabled ? "Push notifications are ON." : "Push notifications are OFF.", "Notification setting saved", "success");
    } catch (error) {
        await refreshCoachNotificationButton();
        await appAlert(error.message || "Unable to update notification settings.", "Update failed", "danger");
    } finally {
        coachNotificationToggleInProgress = false;
        const currentButton = document.getElementById("coachNotificationToggle");
        if (currentButton) currentButton.disabled = false;
    }
}

async function refreshCoachNotificationButton() {
    const button = document.getElementById("coachNotificationToggle");
    const control = document.querySelector(".coach-notification-control");
    if (!button || !control) return;
    control.hidden = false;
    button.hidden = false;
    const state = button.querySelector("[data-notification-state]");
    if (!state) return;
    const checkId = ++coachNotificationStatusCheck;
    try {
        const data = await coachPushRequest("list");
        const enabled = data.preferences?.push_enabled === true;
        if (checkId !== coachNotificationStatusCheck || !button.isConnected) return;
        button.dataset.state = enabled ? "on" : "off";
        state.textContent = enabled ? "ON" : "OFF";
        button.setAttribute("aria-label", "Coach push notifications " + (enabled ? "on" : "off") + ". Activate to turn " + (enabled ? "off" : "on"));
        button.setAttribute("aria-pressed", enabled ? "true" : "false");
    } catch (error) {
        console.warn("Could not refresh Coach push status:", error);
    }
}

async function openPendingCoachNotification() {
    if (currentRole !== "coach" || !currentAccessPIN) return;
    let target = null;
    try {
        target = JSON.parse(sessionStorage.getItem("pendingCoachNotification") || "null");
        sessionStorage.removeItem("pendingCoachNotification");
    } catch (_) {}
    if (!target || !Number.isInteger(Number(target.id)) || Number(target.id) <= 0) return;
    try {
        await showCoachSeasonPlanner();
        const eventId = Number(target.id);
        const matching = (seasonPlannerData?.events || []).find(event =>
            target.source === "season_planner"
                ? Number(event.id) === eventId
                : Number(event.linked_fixture_id || seasonPlannerAvailabilityByEvent?.get(Number(event.id))) === eventId
        );
        if (matching) {
            seasonPlannerShowPast = true;
            seasonPlannerShowCancelled = true;
            seasonPlannerAgeFilter = "all";
            renderSeasonPlanner();
            requestAnimationFrame(() => {
                const row = document.querySelector('[data-event-ids~="' + Number(matching.id) + '"]');
                if (row) {
                    row.classList.add("coach-notification-highlight");
                    row.scrollIntoView({ behavior: "smooth", block: "center" });
                }
            });
        } else if (target.source === "match_fixture") {
            await appAlert("This fixture is not part of the Season Calendar. Please check the Match Availability area for its details.", "Fixture notification", "info");
        } else {
            await appAlert("This event is no longer available in your assigned Coach calendar.", "Event unavailable", "warning");
        }
    } catch (error) {
        console.error("Could not open notification destination:", error);
        await appAlert("The notification was opened, but its event could not be loaded. Please open the Season Calendar.", "Event unavailable", "warning");
    }
}


// Coach Notification Preferences & Device Management =========================

function getCoachDeviceLabel() {
    const ua = navigator.userAgent || "";
    const platform = /iPhone|iPad|iPod/i.test(ua) ? "iPhone/iPad"
        : /Android/i.test(ua) ? "Android"
        : /Windows/i.test(ua) ? "Windows"
        : /Mac OS/i.test(ua) ? "Mac"
        : /Linux/i.test(ua) ? "Linux" : "Device";
    const browser = /Edg\//i.test(ua) ? "Edge"
        : /Firefox\//i.test(ua) ? "Firefox"
        : /CriOS|Chrome\//i.test(ua) ? "Chrome"
        : /Safari\//i.test(ua) ? "Safari" : "Browser";
    return platform + " · " + browser;
}

function coachNotificationDate(value) {
    if (!value) return "Not recorded";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "Not recorded" :
        date.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

async function showCoachNotificationPreferences() {
    if (currentRole !== "coach" || !currentAuthSessionToken || !currentPersonID) {
        return appAlert("Please sign in to your Coach account first.", "Sign-in required", "warning");
    }
    openClubFormModal({
        id: "coachNotificationSettingsModal",
        kicker: "YOUR ACCOUNT · NOTIFICATIONS",
        title: "Notification settings",
        description: "Choose which updates can send push notifications and manage the devices linked to your Coach account.",
        body: `
            <div id="coachNotificationSettingsContent" class="coach-notification-settings-content">
                <div class="coach-notification-settings-loading">Loading your settings…</div>
            </div>
        `,
        submitLabel: "Save preferences",
        onSubmit: saveCoachNotificationPreferences
    });
    try {
        await reloadCoachNotificationPreferences();
    } catch (error) {
        const host = document.getElementById("coachNotificationSettingsContent");
        if (host) host.innerHTML = '<p class="coach-notification-settings-error">Unable to load notification settings. ' + escapeHTML(error.message || "") + '</p>';
    }
}


async function reloadCoachNotificationPreferences() {
    const host = document.getElementById("coachNotificationSettingsContent");
    if (!host) return;
    host.innerHTML = '<div class="coach-notification-settings-loading">Refreshing your settings…</div>';
    try {
        let currentSubscription = null;
        if (coachPushIsSupported()) {
            const registration = await navigator.serviceWorker.ready;
            currentSubscription = await registration.pushManager.getSubscription();
        }
        const data = await coachPushRequest("list", null, {
            current_endpoint: currentSubscription?.endpoint || null,
            current_device_label: currentSubscription ? getCoachDeviceLabel() : null
        });
        renderCoachNotificationPreferences(data);
    } catch (error) {
        host.innerHTML = '<p class="coach-notification-settings-error">Unable to load notification settings. ' + escapeHTML(error.message || "") + '</p>';
    }
}

function renderCoachNotificationPreferences(data) {
    const host = document.getElementById("coachNotificationSettingsContent");
    if (!host) return;
    const preferences = data.preferences || {
        push_enabled: true, club_communications_enabled: true, fixtures_enabled: true, club_events_enabled: true
    };
    const devices = Array.isArray(data.devices) ? data.devices : [];
    const supported = coachPushIsSupported();
    const permission = !("Notification" in window) ? "Not supported"
        : Notification.permission === "granted" ? "Allowed"
        : Notification.permission === "denied" ? "Blocked in browser settings" : "Not yet allowed";
    const preferenceRows = [
        ["club_communications_enabled", "Club communications", "New announcements and messages published by the club."],
        ["fixtures_enabled", "Fixtures", "New fixtures, fixture changes and cancellations."],
        ["club_events_enabled", "Club events", "New events and changes to the club calendar."]
    ];
    host.innerHTML = `
        <section class="coach-notification-settings-panel">
            <div class="coach-notification-panel-heading"><div><h3>Push preferences</h3><p>These choices control browser push only. Your in-app Notification Centre remains available.</p></div></div>
            <label class="coach-notification-preference-row"><span><strong>Enable push notifications</strong><small>Allow Coach push notifications on your registered devices.</small></span><input type="checkbox" data-coach-preference="push_enabled" ${preferences.push_enabled !== false ? "checked" : ""} aria-label="Enable Coach push notifications"></label>
            <div class="coach-notification-permission"><span>Browser permission</span><strong>${escapeHTML(permission)}</strong></div>
            ${preferenceRows.map(([key,title,description]) => `
                <label class="coach-notification-preference-row">
                    <span><strong>${title}</strong><small>${description}</small></span>
                    <input type="checkbox" data-coach-preference="${key}" ${preferences[key] !== false ? "checked" : ""} aria-label="Push notifications for ${title}">
                </label>
            `).join("")}
            ${!supported ? '<p class="coach-notification-settings-note">Push is not supported in this browser. You can still use the in-app Notification Centre.</p>' : ""}
        </section>
        <section class="coach-notification-settings-panel">
            <div class="coach-notification-panel-heading"><div><h3>Your devices</h3><p>Push subscriptions currently linked to your Coach account.</p></div><span class="coach-notification-device-count">${devices.filter(device => device.active).length} active</span></div>
            ${devices.some(device => device.active) ? '<div class="coach-notification-device-list">' + devices.filter(device => device.active).map(device => `
                <article class="coach-notification-device">
                    <div class="coach-notification-device-main">
                        <strong>${escapeHTML(device.label || "Registered device")}${device.current ? ' <span class="coach-notification-current">THIS DEVICE</span>' : ""}</strong>
                        <small>Last active: ${escapeHTML(coachNotificationDate(device.last_seen_at))}</small>
                        <small>Added: ${escapeHTML(coachNotificationDate(device.created_at))}</small>
                    </div>
                    <div class="coach-notification-device-actions">
                        <span class="coach-notification-device-state ${device.active ? "is-active" : "is-revoked"}">${device.active ? "Active" : "Removed"}</span>
                        ${device.active ? '<button type="button" class="coach-notification-remove-device" onclick="revokeCoachNotificationDevice(\'' + encodeURIComponent(device.id) + '\')">Remove</button>' : ""}
                    </div>
                </article>`).join("") + '</div>' : '<p class="coach-notification-empty-devices">No devices have been registered yet. Enable push notifications above to register this device.</p>'}
            <p class="coach-notification-settings-note">Removing a device stops future push delivery to it. It does not affect your account or in-app notifications.</p>
        </section>
    `;
}

async function saveCoachNotificationPreferences() {
    const host = document.getElementById("coachNotificationSettingsContent");
    if (!host || coachPreferenceSaveInProgress) return;
    coachPreferenceSaveInProgress = true;
    const read = key => host.querySelector('[data-coach-preference="' + key + '"]')?.checked === true;
    const preferences = {
        push_enabled: read("push_enabled"),
        club_communications_enabled: read("club_communications_enabled"),
        fixtures_enabled: read("fixtures_enabled"),
        club_events_enabled: read("club_events_enabled")
    };
    try {
        if (preferences.push_enabled) {
            if (!coachPushIsSupported()) throw new Error("Push notifications are not available in this browser or installation. On iPhone or iPad, add Club Check-In to your Home Screen and open the installed app.");
            const permission = await Notification.requestPermission();
            if (permission !== "granted") throw new Error("Notifications are blocked. Allow notifications for Club Check-In in your browser or device settings.");
            const registration = await navigator.serviceWorker.ready;
            let subscription = await registration.pushManager.getSubscription();
            if (!subscription) subscription = await registration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: coachPushBase64UrlToBytes(COACH_PUSH_VAPID_PUBLIC_KEY)
            });
            await coachPushRequest("subscribe", subscription.toJSON(), { device_label: getCoachDeviceLabel() });
        }

        const update = await coachPushRequest("update_preferences", null, { preferences });
        const persisted = update.preferences || {};
        if (Object.keys(preferences).some(key => persisted[key] !== preferences[key])) {
            throw new Error("The server did not confirm all four saved preferences. Your changes have not been confirmed.");
        }
        const verified = await coachPushRequest("list");
        if (Object.keys(preferences).some(key => verified.preferences?.[key] !== preferences[key])) {
            throw new Error("Your preferences did not persist when reloaded. Please try saving again.");
        }

        await refreshCoachNotificationButton();
        await appAlert("Your push notification preferences have been saved.", "Preferences saved", "success");
        await reloadCoachNotificationPreferences();
    } catch (error) {
        await appAlert(error.message || "Unable to save preferences.", "Save failed", "danger");
    } finally {
        coachPreferenceSaveInProgress = false;
    }
}

async function revokeCoachNotificationDevice(encodedId) {
    const deviceId = decodeURIComponent(String(encodedId || ""));
    if (!/^[0-9a-f-]{36}$/i.test(deviceId)) return;
    const confirmed = await appConfirm("Remove this device from your Coach account? It will stop receiving future push notifications.", "Remove device");
    if (!confirmed) return;
    try {
        await coachPushRequest("revoke_device", null, { device_id: deviceId });
        let localSubscription = null;
        if (coachPushIsSupported()) {
            const registration = await navigator.serviceWorker.ready;
            localSubscription = await registration.pushManager.getSubscription();
        }
        // Only unsubscribe the browser's local subscription when the revoked
        // record is the exact subscription held by this browser.
        if (localSubscription) {
            const current = (await coachPushRequest("list", null, {
                current_endpoint: localSubscription.endpoint,
                current_device_label: getCoachDeviceLabel()
            })).devices || [];
            const device = current.find(item => item.id === deviceId);
            if (device?.current) await localSubscription.unsubscribe();
        }
        await reloadCoachNotificationPreferences();
    } catch (error) {
        await appAlert(error.message || "Unable to remove this device.", "Device removal failed", "danger");
    }
}

async function enableCoachNotificationsFromSettings() {
    await enableCoachNotifications();
    await showCoachNotificationPreferences();
}

async function disableCoachNotificationsFromSettings() {
    await disableCoachNotifications();
    await showCoachNotificationPreferences();
}
