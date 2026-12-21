
// Render Shell ====================================

function renderShell(
    content,
    showHome = true
) {

    const notificationMarkup = typeof notificationBellMarkup === "function" ? notificationBellMarkup() : "";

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

        </main>

        <footer class="app-policy-footer">
            <a href="https://rhrufc-mini.pages.dev/policies/" target="_blank" rel="noopener noreferrer">Privacy &amp; Data Protection</a>
        </footer>

    `;

    if (document.getElementById("header-notification-button") &&
        typeof refreshHeaderNotificationBell === "function") {
        refreshHeaderNotificationBell();
    }

}
