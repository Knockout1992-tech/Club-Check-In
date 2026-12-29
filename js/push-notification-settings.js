// Shared push-preference and registered-device settings UI.
// Role-specific modules supply only their preference schema and API adapters.
function renderSharedPushNotificationSettings(config) {
    const host = document.getElementById(config.hostId);
    if (!host) return;
    const preferences = config.preferences || {};
    const devices = Array.isArray(config.devices) ? config.devices : [];
    const rows = config.categoryRows || [];
    const masterEnabled = config.masterEnabled(preferences);
    const masterAttr = config.masterAttribute;
    const categoryAttr = config.categoryAttribute;
    const activeDevices = devices.filter(device => device.active);
    const permission = config.permission || "Not yet allowed";
    host.innerHTML = `
        <section class="coach-notification-settings-panel">
            <div class="coach-notification-panel-heading"><div><h3>Push preferences</h3><p>These choices control browser push only. Your in-app Notification Centre remains available.</p></div></div>
            <label class="coach-notification-preference-row"><span><strong>Enable push notifications</strong><small>Allow ${config.roleLabel} push notifications on your registered devices.</small></span>
                <input type="checkbox" ${masterAttr} ${masterEnabled ? "checked" : ""} aria-label="Enable push notifications"></label>
            <div class="coach-notification-permission"><span>Browser permission</span><strong>${escapeHTML(permission)}</strong></div>
            ${rows.map(([key,title,description]) => `
                <label class="coach-notification-preference-row"><span><strong>${escapeHTML(title)}</strong><small>${escapeHTML(description)}</small></span>
                    <input type="checkbox" ${categoryAttr(key)} ${config.categoryEnabled(preferences,key) ? "checked" : ""} aria-label="Push notifications for ${escapeHTML(title)}"></label>
            `).join("")}
            ${!config.supported ? '<p class="coach-notification-settings-note">Push is not supported in this browser or installation. Your in-app Notification Centre remains available.</p>' : ""}
        </section>
        <section class="coach-notification-settings-panel">
            <div class="coach-notification-panel-heading"><div><h3>Your devices</h3><p>${escapeHTML(config.deviceDescription)}</p></div><span class="coach-notification-device-count">${activeDevices.length} registered</span></div>
            ${activeDevices.length ? '<div class="coach-notification-device-list">' + activeDevices.map(device => `
                <article class="coach-notification-device"><div class="coach-notification-device-main">
                    <strong>${escapeHTML(device.current ? config.currentDeviceLabel() : (device.label || "Registered device"))}${device.current ? ' <span class="coach-notification-current">THIS DEVICE</span>' : ""}</strong>
                    <small>Last active: ${escapeHTML(config.formatDate(device.last_seen_at))}</small>
                    <small>Added: ${escapeHTML(config.formatDate(device.created_at))}</small>
                </div><div class="coach-notification-device-actions">
                    <span class="coach-notification-device-state ${device.active ? "is-active" : "is-revoked"}">${device.active ? "Subscription registered" : "Subscription removed"}</span>
                    <button type="button" class="coach-notification-remove-device" onclick="${config.removeHandler}('${encodeURIComponent(device.id)}')">Remove</button>
                </div></article>`).join("") + '</div>' : '<p class="coach-notification-empty-devices">' + escapeHTML(config.emptyDevicesText) + '</p>'}
            ${devices.some(device => device.status === "endpoint_invalid") ? '<p class="coach-notification-settings-note">A browser push endpoint expired or was rejected by the provider. This is not a device you manually removed. Enable push on that browser to register a fresh endpoint.</p>' : ""}
            <p class="coach-notification-settings-note">${escapeHTML(config.removalNote)}</p>
        </section>`;
}

function sharedPushBrowserPermission() {
    return !("Notification" in window) ? "Not supported" :
        Notification.permission === "granted" ? "Allowed" :
        Notification.permission === "denied" ? "Blocked in browser settings" : "Not yet allowed";
}

async function saveSharedPushNotificationPreferences(config) {
    if (config.isBusy?.()) return;
    config.setBusy?.(true);
    try {
        const values = config.readValues();
        if (config.isEnabled(values)) await config.ensureSubscription();
        const persisted = await config.persist(values);
        if (!config.persistedMatches(values, persisted)) {
            throw new Error(config.persistError || "The server did not confirm the saved notification preferences.");
        }
        const verified = await config.reloadFromServer();
        if (!config.verifiedMatches(values, verified)) {
            throw new Error(config.verifyError || "The saved notification preferences could not be verified. Please try again.");
        }
        await config.refreshStatus();
        await appAlert("Preferences updated", "Preferences updated", "success");
        await config.refreshSettings();
    } catch (error) {
        await appAlert(error.message || config.failureMessage || "Unable to save notification preferences.", "Save failed", "danger");
    } finally {
        config.setBusy?.(false);
    }
}

function updateSharedPushNotificationToggle(button, enabled, label) {
    if (!button) return;
    const state = button.querySelector("[data-notification-state], [data-role-push-state]");
    if (!state) return;
    button.dataset.state = enabled ? "on" : "off";
    state.textContent = enabled ? "ON" : "OFF";
    button.setAttribute("aria-label", label + " push notifications " + (enabled ? "on" : "off") + ". Open notification settings.");
    button.setAttribute("aria-haspopup", "dialog");
}

function markSharedPushNotificationToggleUnavailable(button) {
    if (!button) return;
    const state = button.querySelector("[data-notification-state], [data-role-push-state]");
    if (!state) return;
    button.dataset.state = "unavailable";
    state.textContent = "?";
    button.setAttribute("aria-label", "Push notification status unavailable");
}
