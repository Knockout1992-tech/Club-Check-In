// Navigation =====================================


let deferredInstallPrompt = null;

// Keep the active Admin Dashboard tab available while a child page is open.
let adminDashboardActiveSection = "overview";

function returnToAdminDashboard(section) {
    const allowed = ["overview", "players", "people", "planning"];
    const destination = allowed.includes(section) ? section : adminDashboardActiveSection;
    currentRole = "senior";
    showSeniorDashboard();
    setTimeout(() => showAdminDashboardSection(destination), 0);
}

window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
});

function isIOSDevice() {
    return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function installClubCheckIn() {
    if (deferredInstallPrompt) {
        deferredInstallPrompt.prompt();

        deferredInstallPrompt.userChoice.then(() => {
            deferredInstallPrompt = null;
            showWelcome();
        });

        return;
    }

    if (isIOSDevice()) {
        appAlert(
            "To install Club Check-In:\n\n" +
            "1. Open this website in Safari.\n" +
            "2. Tap the Share button.\n" +
            "3. Select 'Add to Home Screen'.\n" +
            "4. Tap 'Add'.",
            "Install Club Check-In",
            "info"
        );
        return;
    }

    appAlert(
        "To install Club Check-In, open your browser menu and look for " +
        "'Install app' or 'Add to Home screen'.",
        "Install Club Check-In",
        "info"
    );
}

// Get Install Button ==================================

function getInstallButtonHTML() {

    const isInstalledApp =
        window.matchMedia("(display-mode: standalone)").matches ||
        window.navigator.standalone === true;

    if (isInstalledApp) {
        return "";
    }

    return `
        <button
            class="role-button"
            onclick="installClubCheckIn()">
            Install Club Check-In
        </button>
    `;
}

// Return to dashboard ==============================================

function goHome() {

    if (currentRole === "first_aider") {
        showFirstAiderManagement();
        return;
    }


    if (
        currentRole === "coach"
    ) {

        currentAgeGroup = null;
        selectedAgeGroups = [];

        showCoachAgeGroups();

        return;

    }

    if (
        currentRole === "senior"
    ) {

        showSeniorDashboard();

        return;

    }

    showWelcome();

}

// Remember the exact dashboard context used to open First-Aider Management.
let firstAiderReturnContext = null;

function openFirstAiderManagement() {
    if (!Array.isArray(currentUserRoles) || !currentUserRoles.includes("first_aider")) return;

    if (currentRole !== "first_aider") {
        firstAiderReturnContext = {
            role: currentRole,
            adminSection: currentRole === "senior" ? adminDashboardActiveSection : null,
            ageGroup: currentAgeGroup ?? null,
            selectedAgeGroups: Array.isArray(selectedAgeGroups) ? [...selectedAgeGroups] : []
        };
    }

    currentRole = "first_aider";
    showFirstAiderManagement();
}

function firstAiderReturnLabel() {
    if (firstAiderReturnContext?.role === "coach") return "← Coach dashboard";
    if (firstAiderReturnContext?.role === "senior") return "← Admin dashboard";
    if (currentUserRoles?.includes("coach")) return "← Coach dashboard";
    if (currentUserRoles?.includes("admin")) return "← Admin dashboard";
    return "← Dashboard";
}

function returnToPrimaryRole() {
    if (!Array.isArray(currentUserRoles) || !currentUserRoles.includes("first_aider")) return;

    const destination = firstAiderReturnContext;
    firstAiderReturnContext = null;

    if (destination?.role === "coach" && currentUserRoles.includes("coach")) {
        currentRole = "coach";
        currentAgeGroup = destination.ageGroup;
        selectedAgeGroups = Array.isArray(destination.selectedAgeGroups)
            ? [...destination.selectedAgeGroups]
            : [];

        // Return to the active Coach dashboard, not the age-group selection screen.
        showCoachDashboard();
        return;
    }

    if (destination?.role === "senior" && currentUserRoles.includes("admin")) {
        returnToAdminDashboard(destination.adminSection || "overview");
        return;
    }

    if (currentUserRoles.includes("coach")) {
        currentRole = "coach";
        selectedAgeGroups = getAssignedCoachAgeGroups();
        currentAgeGroup = selectedAgeGroups[0] || null;
        showCoachDashboard();
        return;
    }

    if (currentUserRoles.includes("admin")) {
        currentRole = "senior";
        showSeniorDashboard();
        return;
    }

    currentRole = "first_aider";
    showFirstAiderManagement();
}

// Logout ==========================================

async function logout() {

    if (typeof stopAppSessionTimeout === "function") {
        stopAppSessionTimeout();
    }

    // Clear sensitive data immediately, without waiting for the network
    // session-revocation request to finish.
    if (typeof clearSensitiveAppData === "function") {
        clearSensitiveAppData();
    }

    if (typeof revokePersonalSession === "function") {
        await revokePersonalSession();
    }

    currentRole = null;

    currentAgeGroup = null;

    selectedAgeGroups = [];

    showWelcome();

}

//Show welcome page ====================================


function showWelcome() {

    // Clear the current session credentials
    currentAccessPIN = null;
    currentSeniorPIN = null;

    // Reset the current session selections
    currentRole = null;
    currentAgeGroup = null;
    selectedAgeGroups = [];

    document.getElementById(
        "app"
    ).innerHTML = `

        <div class="welcome">

            <div class="welcome-card">

                <img
                    src="RHRFC.jpg"
                    class="welcome-logo"
                    alt="Rushden & Higham RUFC">

                <div class="welcome-title">
                    CLUB CHECK-IN
                </div>

                <div class="welcome-club">
                    Rushden & Higham RUFC
                </div>

                <button
                    class="role-button"
                    onclick="showPIN('coach')">

                    Coach

                </button>

                <button
                    class="role-button"
                    onclick="showPIN('senior')">

                    Admin

                </button>
${getInstallButtonHTML()}

                <a class="policy-link" href="https://rhrufc-mini.pages.dev/policies/" target="_blank" rel="noopener noreferrer">Privacy &amp; Data Protection</a>

                <div class="welcome-version">
                    ${APP_VERSION}
                </div>

            </div>

        </div>

    `;

}
