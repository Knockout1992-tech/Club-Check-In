
// Render Shell ====================================


let currentCoachNavTab = "";

function setCoachNavTab(tab) {
    if (["home", "players", "parent-verification", "attendance", "fixtures", "communications"].includes(tab)) {
        currentCoachNavTab = tab;
    }
}

function coachBottomNavMarkup() {
    const active = currentCoachNavTab;
    const destinations = [
        { id: "home", label: "Home", action: "showCoachDashboard()", icon: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"></path>' },
        { id: "players", label: "Players", action: "showRoster()", icon: '<circle cx="9" cy="8" r="3.5"></circle><path d="M2.8 20v-1.2a6.2 6.2 0 0 1 12.4 0V20M16 5.5a3.5 3.5 0 0 0 0 6.8M18 14.5a5.3 5.3 0 0 1 3.2 4.8V20"></path>' },
        { id: "parent-verification", label: "Parents", action: "showParentGovernance('coach')", icon: '<circle cx="9" cy="8" r="3.2"></circle><path d="M2.5 20v-1.2a6.5 6.5 0 0 1 13 0V20M16 5.5a3 3 0 0 1 0 5.8M17 16l2 2 3.5-4"></path>' },
        { id: "attendance", label: "Attend", action: "showSessionHistory()", icon: '<rect x="4" y="3" width="16" height="18" rx="2"></rect><path d="M8 7h8M8 11h3M8 16l2.2 2L16 12"></path>' },
        { id: "fixtures", label: "Fixtures", action: "showCoachSeasonPlanner()", icon: '<rect x="3" y="5" width="18" height="16" rx="2"></rect><path d="M16 3v4M8 3v4M3 10h18M8 14l2 2 5-5"></path>' },
        { id: "communications", label: "Club Comms", action: "showClubCommunications()", icon: '<path d="M4 5.5h16v13H4zM7 9h10M7 12.5h7M7 16h5"></path>' }
    ];
    return '<nav class="system-admin-nav coach-bottom-nav" aria-label="Coach navigation">' +
        destinations.map(item =>
            '<button type="button" class="' + (active === item.id ? 'is-active' : '') + '"' +
            (active === item.id ? ' aria-current="page"' : '') +
            ' onclick="setCoachNavTab(\'' + item.id + '\');' + item.action + '">' +
            '<svg viewBox="0 0 24 24" aria-hidden="true">' + item.icon + '</svg><span>' + item.label + '</span></button>'
        ).join("") +
        '</nav>';
}


function renderShell(
    content,
    showHome = true
) {

    const notificationMarkup = typeof notificationBellMarkup === "function" ? notificationBellMarkup() : "";
    const rolePushMarkup = typeof rolePushNotificationControlMarkup === "function" ? rolePushNotificationControlMarkup() : "";

    document.getElementById(
        "app"
    ).innerHTML = `

        <div class="app-header">

            <div class="brand">

                <img
                    src="RHRFC.jpg"
                    alt="RHRFC">

                <div>

                    <div class="brand-title">
                        CLUB CHECK-IN
                    </div>

                    <div class="brand-season">
                        Season ${currentSeason}
                    </div>

                </div>

            </div>

            ${
                showHome || notificationMarkup
                ? `
                    <div class="header-actions">
                        ${notificationMarkup}
                        ${showHome ? '<button class="header-button" onclick="logout()">Logout</button>' : ""}
                    </div>
                `
                : ""
            }
        </div>

        <main class="page">

            ${content}
            ${rolePushMarkup ? '<footer class="coach-app-footer role-push-notification-footer">' + rolePushMarkup + '</footer>' : ""}
            ${currentRole === "coach" ? coachBottomNavMarkup() : ""}

        </main>

        <footer class="app-policy-footer">
            <a href="https://rhrufc-mini.pages.dev/policies/" target="_blank" rel="noopener noreferrer">Privacy &amp; Data Protection</a>
        </footer>

    `;

    if (document.getElementById("header-notification-button") &&
        typeof refreshHeaderNotificationBell === "function") {
        refreshHeaderNotificationBell();
    }
    if (document.getElementById("rolePushNotificationToggle") &&
        typeof refreshRolePushNotificationButton === "function") {
        refreshRolePushNotificationButton();
    }

}
