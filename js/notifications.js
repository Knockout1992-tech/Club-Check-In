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

function storeClubCommunicationNotificationTarget(id) {
    const communicationId = String(id || "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(communicationId)) return false;
    sessionStorage.setItem("pendingClubCommunicationNotification", communicationId);
    return true;
}

async function openPendingClubCommunicationNotification() {
    const communicationId = sessionStorage.getItem("pendingClubCommunicationNotification");
    if (!communicationId) return;
    if (!currentPersonID || !["coach", "senior"].includes(currentRole)) return;
    if (currentRole === "senior" && !currentUserRoles?.includes("admin")) return;
    try {
        await showClubCommunications();
        const target = document.getElementById("club-communication-" + communicationId);
        if (!target) throw new Error("The announcement could not be found in Club Communications.");
        target.scrollIntoView({ behavior: "smooth", block: "center" });
        target.classList.add("is-notification-target");
        sessionStorage.removeItem("pendingClubCommunicationNotification");
    } catch (error) {
        console.error("Could not open Club Communication notification:", error);
        await appAlert(error.message || "Club Communications could not be opened.", "Communication unavailable", "warning");
    }
}

(function captureCoachNotificationTarget() {
    try {
        const params = new URLSearchParams(window.location.search);
        if (params.get("notification") === "1") {
            const source = params.get("source") || "";
            if (source === "club_communication") storeClubCommunicationNotificationTarget(params.get("id"));
            else storeCoachNotificationTarget(source, params.get("id"));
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
            const source = url.searchParams.get("source") || "";
            if (source === "club_communication") {
                if (!storeClubCommunicationNotificationTarget(url.searchParams.get("id"))) return;
                if (currentPersonID) openPendingClubCommunicationNotification();
                else if (typeof showWelcome === "function") showWelcome();
                return;
            }
            if (!storeCoachNotificationTarget(source, url.searchParams.get("id"))) return;
            if (currentRole === "coach" && currentAccessPIN) {
                openPendingCoachNotification();
            } else if (currentRole === "senior" && currentUserRoles?.includes("admin")) {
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
        if (subscription) {
            const health = await coachPushRequest("list", null, { current_endpoint: subscription.endpoint });
            if (health.current_endpoint_invalidated === true) {
                await subscription.unsubscribe();
                subscription = null;
            }
        }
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

// Backwards-compatible global handler for dashboard buttons rendered by older cached HTML.
async function toggleCoachNotificationFromDashboard() {
    return showCoachNotificationSettings();
}

let coachNotificationStatusCheck = 0;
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
        if (!coachPushIsSupported() || Notification.permission !== "granted") {
            if (checkId === coachNotificationStatusCheck && button.isConnected) {
                updateSharedPushNotificationToggle(button, false, "Coach");
            }
            return;
        }
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        const data = await coachPushRequest("list", null, {
            current_endpoint: subscription?.endpoint || null
        });
        const registeredHere = !!subscription &&
            data.devices?.some(device => device.current === true && device.active === true);
        const enabled = data.preferences?.push_enabled === true && registeredHere;
        if (checkId !== coachNotificationStatusCheck || !button.isConnected) return;
        updateSharedPushNotificationToggle(button, enabled, "Coach");
    } catch (error) {
        if (checkId === coachNotificationStatusCheck && button.isConnected) {
            markSharedPushNotificationToggleUnavailable(button);
        }
        console.warn("Could not refresh Coach push status:", error);
    }
}

async function openPendingCoachNotification() {
    const isCoach = currentRole === "coach" && !!currentAccessPIN;
    const isAdmin = currentRole === "senior" && !!currentSeniorPIN && currentUserRoles?.includes("admin");
    if (!isCoach && !isAdmin) return;
    let target = null;
    try {
        target = JSON.parse(sessionStorage.getItem("pendingCoachNotification") || "null");
        sessionStorage.removeItem("pendingCoachNotification");
    } catch (_) {}
    if (!target || !Number.isInteger(Number(target.id)) || Number(target.id) <= 0) return;
    try {
        const eventId = Number(target.id);
        if (target.source === "match_fixture") {
            if (isAdmin && typeof showMatchAvailabilityAdmin === "function") await showMatchAvailabilityAdmin();
            if (typeof viewMatchFixture !== "function") throw new Error("The fixture details screen is unavailable.");
            await viewMatchFixture(eventId);
            return;
        }
        if (target.source === "season_planner" && isAdmin) {
            if (typeof openDashboardEvent !== "function") throw new Error("The Season Planner destination is unavailable.");
            await openDashboardEvent(eventId, "senior");
            return;
        }
        if (!isCoach) return;
        await showCoachSeasonPlanner();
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
    const preferences = data.preferences || {
        push_enabled: true, club_communications_enabled: true, fixtures_enabled: true, club_events_enabled: true
    };
    renderSharedPushNotificationSettings({
        hostId: "coachNotificationSettingsContent",
        preferences,
        devices: data.devices,
        roleLabel: "Coach",
        masterAttribute: 'data-coach-preference="push_enabled"',
        categoryAttribute: key => 'data-coach-preference="' + key + '"',
        categoryRows: [
            ["club_communications_enabled", "Club communications", "New announcements and messages published by the club."],
            ["fixtures_enabled", "Fixtures", "New fixtures, fixture changes and cancellations."],
            ["club_events_enabled", "Club events", "New events and changes to the club calendar."]
        ],
        masterEnabled: prefs => prefs.push_enabled !== false,
        categoryEnabled: (prefs,key) => prefs[key] !== false,
        supported: coachPushIsSupported(),
        permission: sharedPushBrowserPermission(),
        currentDeviceLabel: getCoachDeviceLabel,
        formatDate: coachNotificationDate,
        removeHandler: "revokeCoachNotificationDevice",
        deviceDescription: "Push subscriptions currently linked to your Coach account.",
        emptyDevicesText: "No devices have been registered yet. Enable push notifications above to register this device.",
        removalNote: "Removing a device stops future push delivery to it. It does not affect your account or in-app notifications."
    });
}

let coachPreferenceSaveInProgress = false;

async function saveCoachNotificationPreferences() {
    const host = document.getElementById("coachNotificationSettingsContent");
    if (!host) return;
    return saveSharedPushNotificationPreferences({
        isBusy: () => coachPreferenceSaveInProgress,
        setBusy: value => { coachPreferenceSaveInProgress = value; },
        readValues: () => {
            const read = key => host.querySelector('[data-coach-preference="' + key + '"]')?.checked === true;
            return {
                push_enabled: read("push_enabled"),
                club_communications_enabled: read("club_communications_enabled"),
                fixtures_enabled: read("fixtures_enabled"),
                club_events_enabled: read("club_events_enabled")
            };
        },
        isEnabled: values => values.push_enabled,
        ensureSubscription: async () => {
            if (!coachPushIsSupported()) throw new Error("Push notifications are not available in this browser or installation. On iPhone or iPad, add Club Check-In to your Home Screen and open the installed app.");
            const permission = await Notification.requestPermission();
            if (permission !== "granted") throw new Error("Notifications are blocked. Allow notifications for Club Check-In in your browser or device settings.");
            const registration = await navigator.serviceWorker.ready;
            let subscription = await registration.pushManager.getSubscription();
            if (subscription) {
                const health = await coachPushRequest("list", null, { current_endpoint: subscription.endpoint });
                if (health.current_endpoint_invalidated === true) {
                    await subscription.unsubscribe();
                    subscription = null;
                }
            }
            if (!subscription) subscription = await registration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: coachPushBase64UrlToBytes(COACH_PUSH_VAPID_PUBLIC_KEY)
            });
            await coachPushRequest("subscribe", subscription.toJSON(), { device_label: getCoachDeviceLabel() });
        },
        persist: async values => (await coachPushRequest("update_preferences", null, { preferences: values })).preferences,
        persistedMatches: (values, saved) => !!saved && Object.keys(values).every(key => saved[key] === values[key]),
        reloadFromServer: () => coachPushRequest("list"),
        verifiedMatches: (values, result) => !!result?.preferences && Object.keys(values).every(key => result.preferences[key] === values[key]),
        refreshStatus: refreshCoachNotificationButton,
        refreshSettings: reloadCoachNotificationPreferences,
        successMessage: "Your push notification preferences have been saved.",
        persistError: "The server did not confirm all four saved preferences. Your changes have not been confirmed.",
        verifyError: "Your preferences did not persist when reloaded. Please try saving again."
    });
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
