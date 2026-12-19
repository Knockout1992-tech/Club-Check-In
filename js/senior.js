
// =========================================================
// ADMIN / SENIOR FUNCTIONS
// =========================================================


// =========================================================
// ANONYMISE ARCHIVED PLAYER
// =========================================================

async function permanentlyRemovePlayer(playerID) {
    const diag = window.clubCheckInDiagnostics;

    if (currentRole !== "senior") {
        await appAlert(
            "Only Admin can anonymise players.",
            "Access denied",
            "danger"
        );
        return;
    }

    const player = findPlayerByID(playerID);

    if (!player || !player.archived) {
        await appAlert(
            "Only archived players can be anonymised.",
            "Action not allowed",
            "warning"
        );
        return;
    }

    const confirmed = await appConfirm(
        "Anonymise " + player.name + "?\n\n" +
        "Their name will be replaced with an anonymous ID.\n" +
        "Their historical attendance will be retained.\n\n" +
        "This cannot be undone.",
        "Anonymise player?",
        "Anonymise player"
    );

    if (!confirmed) return;

    try {
        const { data, error } = await supabaseClient.rpc(
            "anonymise_archived_player",
            {
                supplied_code: currentSeniorPIN,
                requested_player_id: playerID
            }
        );

        if (error) throw error;

        if (typeof data !== "string" || !data) {
            throw new Error(
                "Supabase did not confirm anonymisation. Check the Admin PIN, archived status and whether an active retention hold protects this player."
            );
        }

        ageGroups.forEach(ageGroup => {
            if (players[ageGroup]) {
                players[ageGroup] = players[ageGroup].filter(
                    item => item.id !== playerID
                );
            }
        });

        saveData();

        diag?.log("Archived player anonymised successfully.");

        await appAlert(
            "Player anonymised successfully as " + data + ".",
            "Anonymisation complete",
            "success"
        );

        showArchiveList();

    } catch (error) {
        diag?.error("Anonymisation failed:", error.message);
        console.error("Anonymisation failed:", error.message);

        const message = error?.message?.includes("active retention hold")
            ? "Anonymisation was not completed. Check the Admin PIN and archived status. An active retention hold may be protecting this player."
            : "Anonymisation failed. No local player data was removed.";

        await appAlert(
            message,
            "Anonymisation failed",
            "danger"
        );
    }
}


// =========================================================
// USER MANAGEMENT
// =========================================================

function userManagementStyles() {
    return `
      <style>
        .um-dashboard{padding:20px;border-radius:20px;background:#fff}
        .um-dashboard .um-hero{margin-bottom:16px}
        .um-dashboard .um-hero h2{font-size:24px}
        .um-dashboard .um-hero p{max-width:540px}
        .um-dashboard .um-summary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;margin:0 0 18px}
        .um-dashboard .um-stat{position:relative;isolation:isolate;overflow:hidden;display:flex;min-height:86px;flex-direction:column;justify-content:center;gap:5px;padding:14px;border:1px solid #343434;border-radius:15px;background:#222;color:#fff}
        .um-dashboard .um-stat:after{content:"";position:absolute;z-index:-1;width:76px;height:76px;right:-15px;top:-19px;border:10px solid rgba(255,255,255,.075);border-radius:50%;box-shadow:0 0 0 9px rgba(255,255,255,.035)}
        .um-dashboard .um-stat strong{position:relative;z-index:1;display:block;color:#fff;font-size:29px;line-height:1;font-weight:850;letter-spacing:-.8px}
        .um-dashboard .um-stat span{position:relative;z-index:1;display:block;color:#c3c3c3;font-size:9px;font-weight:800;letter-spacing:.8px;text-transform:uppercase}
        .um-dashboard .um-stat small{position:relative;z-index:1;display:block;max-width:92%;color:#c3c3c3;font-size:9px;line-height:1.35}
        .um-dashboard .um-section{margin:0 0 18px;padding:15px;border:1px solid #e1e3e6;border-radius:15px;background:#fff;box-shadow:0 3px 10px rgba(0,0,0,.035)}
        .um-dashboard .um-section-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0 0 12px}
        .um-dashboard .um-section-head h3{margin:0;color:#171717;font-size:16px;line-height:1.2;font-weight:800;letter-spacing:-.25px}
        .um-dashboard .um-section-head p{margin:4px 0 0;color:#858585;font-size:10px;line-height:1.45}
        .um-dashboard .um-kicker{display:block;margin-bottom:5px;color:#888;font-size:8px;font-weight:850;letter-spacing:1.2px}
        .um-dashboard .um-add{flex:0 0 auto;width:auto;min-height:34px;padding:8px 11px;border:0;border-radius:8px;background:#176b3a;color:#fff;font-size:10px;font-weight:800}
        .um-dashboard .um-list{overflow:hidden;border:1px solid #e8e8e8;border-radius:12px;background:#fff}
        .um-dashboard .um-row{padding:13px 12px;border-bottom:1px solid #ededed;background:#fff}
        .um-dashboard .um-row:last-child{border-bottom:0}
        .um-dashboard .um-row-top{display:flex;align-items:flex-start;justify-content:space-between;gap:9px}
        .um-dashboard .um-name{font-size:12px;font-weight:800;color:#171717;overflow-wrap:anywhere}
        .um-dashboard .um-meta{margin-top:5px;color:#777;font-size:10px;line-height:1.55}
        .um-dashboard .um-tags{display:flex;flex-wrap:wrap;gap:5px;margin-top:8px}
        .um-dashboard .um-tag{display:inline-flex;align-items:center;padding:4px 7px;border-radius:20px;background:#ededed;color:#444;font-size:9px;font-weight:800}
        .um-dashboard .um-tag.active,.um-dashboard .um-tag.device,.um-dashboard .um-tag.protected{background:#e1f2e7;color:#17613a}
        .um-dashboard .um-tag.inactive,.um-dashboard .um-tag.warning{background:#fff2d6;color:#76520a}
        .um-dashboard .um-tag.system{background:#e8eaff;color:#414c9b}
        .um-dashboard .um-actions{display:flex;flex-wrap:wrap;gap:7px;margin-top:10px}
        .um-dashboard .um-btn{width:auto;min-height:32px;padding:7px 10px;border:0;border-radius:8px;background:#f0f0f0;color:#222;font-size:10px;font-weight:750}
        .um-dashboard .um-btn.primary{background:#222;color:#fff}
        .um-dashboard .um-btn.danger{background:#a72b35;color:#fff}
        .um-dashboard .um-empty{padding:24px 10px;text-align:center;color:#777;font-size:11px}
        /* Shared create-form modal foundation for staff and club-management flows. */
        .um-create-overlay{position:fixed;inset:0;z-index:12000;display:flex;align-items:center;justify-content:center;padding:18px;background:rgba(10,12,11,.72);backdrop-filter:blur(5px);-webkit-backdrop-filter:blur(5px);animation:umCreateFade .16s ease-out}
        .um-create-dialog{position:relative;width:100%;max-width:440px;max-height:calc(100dvh - 36px);overflow:auto;border:1px solid rgba(255,255,255,.1);border-radius:20px;background:#fff;box-shadow:0 24px 70px rgba(0,0,0,.32);animation:umCreateRise .2s ease-out}
        .um-create-head{position:relative;overflow:hidden;padding:22px 22px 20px;background:#222;color:#fff}
        .um-create-head:after{content:"";position:absolute;width:150px;height:150px;right:-48px;top:-82px;border:18px solid rgba(255,255,255,.055);border-radius:50%;box-shadow:0 0 0 14px rgba(255,255,255,.025)}
        .um-create-kicker{position:relative;z-index:1;display:block;margin-bottom:8px;color:#c5c5c5;font-size:9px;font-weight:850;letter-spacing:1.35px}
        .um-create-title{position:relative;z-index:1;margin:0;color:#fff;font-size:23px;line-height:1.15;font-weight:850;letter-spacing:-.45px}
        .um-create-description{position:relative;z-index:1;margin:7px 0 0;color:#c9c9c9;font-size:11px;line-height:1.5}
        .um-create-close{position:absolute;z-index:2;right:14px;top:14px;display:flex;width:32px;height:32px;align-items:center;justify-content:center;border:1px solid rgba(255,255,255,.18);border-radius:9px;background:rgba(255,255,255,.08);color:#fff;font-size:19px;line-height:1}
        .um-create-body{padding:22px}
        .um-create-field-label{display:block;margin:0 0 8px;color:#292929;font-size:11px;font-weight:800}
        .um-create-input{display:block;width:100%;height:48px;padding:0 13px;border:1px solid #d9ddda;border-radius:10px;background:#fafbfa;color:#171717;font:600 15px Arial,Helvetica,sans-serif;outline:none;transition:border-color .15s,box-shadow .15s}
        .um-create-input:focus{border-color:#555;box-shadow:0 0 0 3px rgba(0,0,0,.08);background:#fff}
        .um-create-hint{margin:8px 0 0;color:#818781;font-size:10px;line-height:1.45}
        .um-create-message{display:none;margin:13px 0 0;padding:10px 11px;border:1px solid #f0d7a0;border-radius:9px;background:#fff8e8;color:#76520a;font-size:11px;line-height:1.45}
        .um-create-message.error{display:block;border-color:#f0c4c4;background:#fff1f1;color:#9b2525}
        .um-create-footer{display:flex;justify-content:flex-end;gap:8px;padding:0 22px 22px}
        .um-create-cancel,.um-create-submit{display:inline-flex;min-height:40px;align-items:center;justify-content:center;padding:0 15px;border:0;border-radius:9px;font-size:11px;font-weight:800}
        .um-create-cancel{background:#ededed;color:#333}
        .um-create-submit{background:#222;color:#fff;box-shadow:0 3px 8px rgba(0,0,0,.14)}
        .um-create-submit:disabled{opacity:.55;cursor:wait}
        @keyframes umCreateFade{from{opacity:0}to{opacity:1}}
        @keyframes umCreateRise{from{opacity:0;transform:translateY(9px) scale(.985)}to{opacity:1;transform:translateY(0) scale(1)}}
        @media(max-width:560px){.um-create-overlay{align-items:center;padding:10px}.um-create-dialog{max-width:none;border-radius:18px}.um-create-head{padding:20px 18px 18px}.um-create-body{padding:19px 18px}.um-create-footer{padding:0 18px 18px}.um-create-title{font-size:21px}}
        @media(prefers-reduced-motion:reduce){.um-create-overlay,.um-create-dialog{animation:none}.um-create-input{transition:none}}
        @media(max-width:560px){.um-dashboard{padding:15px;border-radius:16px}.um-dashboard .um-hero{padding:16px;border-radius:15px}.um-dashboard .um-section{padding:13px}.um-dashboard .um-stat{min-height:76px;padding:11px}.um-dashboard .um-stat strong{font-size:26px}.um-dashboard .um-section-head{align-items:flex-start}}
      </style>`;
}


/* Shared modal shell for add/edit forms across club management. */
function openClubFormModal(config) {
    const modalId = config.id || "clubFormModal";
    closeClubFormModal(modalId);

    const overlay = document.createElement("div");
    overlay.id = modalId;
    overlay.className = "um-create-overlay";
    overlay.setAttribute("role", "presentation");
    overlay.innerHTML = `
        <section class="um-create-dialog" role="dialog" aria-modal="true" aria-labelledby="${modalId}Title" aria-describedby="${modalId}Description">
            <header class="um-create-head">
                <span class="um-create-kicker">${config.kicker || "CLUB MANAGEMENT"}</span>
                <h2 class="um-create-title" id="${modalId}Title">${config.title || "Details"}</h2>
                ${config.description ? `<p class="um-create-description" id="${modalId}Description">${config.description}</p>` : ""}
                <button type="button" class="um-create-close" aria-label="Close" data-close-club-modal>×</button>
            </header>
            <div class="um-create-body">${config.body || ""}</div>
            <footer class="um-create-footer">
                <button type="button" class="um-create-cancel" data-close-club-modal>Cancel</button>
                ${config.submitLabel ? `<button type="button" class="um-create-submit" id="${modalId}Submit" onclick="${config.onSubmit}">${config.submitLabel}</button>` : ""}
            </footer>
        </section>`;

    document.body.appendChild(overlay);

    const close = () => {
        if (!overlay.isConnected) return;
        overlay.remove();
        document.removeEventListener("keydown", handleKeydown);
        if (typeof config.onClose === "function") config.onClose();
    };
    overlay.__closeClubFormModal = close;
    const handleKeydown = event => {
        if (event.key === "Escape") close();
        if (event.key === "Enter" && config.submitOnEnter && event.target?.tagName === "INPUT") {
            event.preventDefault();
            if (typeof config.onEnter === "function") config.onEnter();
        }
    };

    overlay.querySelectorAll("[data-close-club-modal]").forEach(button => button.addEventListener("click", close));
    overlay.addEventListener("click", event => { if (event.target === overlay) close(); });
    document.addEventListener("keydown", handleKeydown);
    const focus = document.getElementById(config.focusId || "");
    if (focus) {
        focus.focus();
        if (config.selectText && typeof focus.select === "function") focus.select();
    }
    return overlay;
}

function closeClubFormModal(modalId = "clubFormModal") {
    const overlay = document.getElementById(modalId);
    if (!overlay) return;
    if (typeof overlay.__closeClubFormModal === "function") {
        overlay.__closeClubFormModal();
    } else {
        overlay.remove();
    }
}

async function showUserManagement() {

    const installationID = getInstallationID();

    const { data: users, error } = await supabaseClient.rpc(
        "get_user_access_management",
        {
            current_senior_code: currentSeniorPIN,
            supplied_installation_id: installationID
        }
    );

    if (error || !Array.isArray(users)) {
        console.error("User access management load failed:", error);
        await appAlert(
            "Unable to load access assignments. Your Admin and System Admin permissions may not have been recognised.",
            "Unable to load user management",
            "danger"
        );
        return;
    }

    const { data: installations, error: installationError } =
        await supabaseClient.rpc("get_installation_status", {
            current_senior_code: currentSeniorPIN
        });

    if (installationError || !Array.isArray(installations)) {
        console.error("Installation status load failed:", installationError);
        await appAlert(
            "Unable to load device registration status.",
            "Unable to load devices",
            "danger"
        );
        return;
    }

    const { data: ageGroups, error: ageGroupError } = await supabaseClient
        .from("age_groups")
        .select("id, display_name, age_group, sort_order, active")
        .eq("active", true)
        .order("sort_order");

    if (ageGroupError || !Array.isArray(ageGroups)) {
        console.error("Unable to load the age group list.", ageGroupError);
        await appAlert(
            "Unable to load the age group list.",
            "Unable to load age groups",
            "danger"
        );
        return;
    }

    const installationSummary = {};
    installations.forEach(item => {
        installationSummary[item.person_id] = {
            activeCount: Number(item.active_installations || 0),
            lastSeen: item.last_seen_at || null
        };
    });

    const groupNames = {};
    ageGroups.forEach(group => {
        groupNames[Number(group.id)] = group.display_name || group.age_group;
    });

    const activeUsersWithoutRole = users.filter(user =>
        user.active && (!Array.isArray(user.roles) || user.roles.length === 0)
    ).length;
    const activeCoachesWithoutAgeGroup = users.filter(user =>
        user.active &&
        Array.isArray(user.roles) &&
        user.roles.includes("coach") &&
        (!Array.isArray(user.age_group_ids) || user.age_group_ids.length === 0)
    ).length;

    const formatLastSeen = value => {
        if (!value) return "Not available";
        const date = new Date(value);
        return Number.isNaN(date.getTime())
            ? "Not available"
            : date.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
    };

    renderShell(`
      ${userManagementStyles()}
      <div class="card admin-dashboard um-dashboard">
        <button class="back-button" onclick="showSeniorDashboard();setTimeout(()=>showAdminDashboardSection('people'),0)">← Back to People &amp; access</button>
        <header class="fa-hero admin-panel-hero um-hero">
          <div>
            <span class="fa-hero-kicker">CLUB MANAGEMENT · ACCESS</span>
            <h2>User management</h2>
            <p>Manage staff accounts, role permissions, team access and registered devices.</p>
          </div>
        </header>

        <div class="um-summary" aria-label="Access assignment checks">
          <div class="um-stat">
            <strong>${activeUsersWithoutRole}</strong>
            <span>Active users without a role</span>
            <small>account(s) need a role assignment review.</small>
          </div>
          <div class="um-stat">
            <strong>${activeCoachesWithoutAgeGroup}</strong>
            <span>Active Coaches without an age group</span>
            <small>Coach account(s) need team access assigned.</small>
          </div>
        </div>

        <section class="um-section">
          <div class="um-section-head">
            <div><span class="um-kicker">ACCESS CONTROL</span><h3>Staff accounts</h3><p>Review account status, permissions and device access.</p></div>
            <button type="button" class="um-add" onclick="showAddCoach()">+ Add Coach</button>
          </div>
          <div class="um-list">
            ${users.length ? users.map((user, index) => {
                const device = installationSummary[user.person_id] || { activeCount: 0, lastSeen: null };
                const roles = Array.isArray(user.roles) ? user.roles : [];
                const groups = Array.isArray(user.age_group_ids) ? user.age_group_ids.map(Number) : [];
                const roleLabels = [...new Set(roles)].map(role => ({ admin: "Admin", coach: "Coach", first_aider: "First-Aider Management" }[role] || role));
                const groupLabels = groups.map(id => groupNames[id]).filter(Boolean);
                const tags = [
                    `<span class="um-tag ${user.active ? "active" : "inactive"}">${user.active ? "Active" : "Inactive"}</span>`,
                    `<span class="um-tag ${device.activeCount > 0 ? "device" : ""}">${device.activeCount > 0 ? `Device registered · ${device.activeCount}` : "No active device"}</span>`,
                    user.protected_user ? '<span class="um-tag protected">Protected account</span>' : "",
                    user.system_admin_authorised ? '<span class="um-tag system">System Admin</span>' : "",
                    device.activeCount > 1 ? '<span class="um-tag warning">Multiple active installations</span>' : ""
                ].filter(Boolean).join("");
                return `
                  <article class="um-row">
                    <div class="um-row-top">
                      <div>
                        <div class="um-name">${escapeHTML(user.name)}</div>
                        <div class="um-tags">${tags}</div>
                      </div>
                    </div>
                    <div class="um-meta"><strong>Roles:</strong> ${roleLabels.length ? roleLabels.map(escapeHTML).join(", ") : "Not assigned"}<br><strong>Age groups:</strong> ${groupLabels.length ? groupLabels.map(escapeHTML).join(", ") : "None assigned"}<br><strong>Last seen:</strong> ${formatLastSeen(device.lastSeen)}</div>
                    ${user.protected_user ? "" : `
                      <div class="um-actions">
                        <button type="button" class="um-btn primary invite-user-button" data-user-index="${index}">Invite User</button>
                        <button type="button" class="um-btn primary edit-user-access-button" data-user-index="${index}">Manage Access</button>
                        <button type="button" class="um-btn ${user.active ? "danger" : "primary"} user-active-button" data-user-index="${index}">${user.active ? "Deactivate" : "Activate"}</button>
                        <button type="button" class="um-btn reset-installation-button" data-user-index="${index}">Reset Installation</button>
                        <button type="button" class="um-btn change-user-name-button" data-user-index="${index}">Change Name</button>
                      </div>`}
                  </article>`;
            }).join("") : '<div class="um-empty">No approved staff accounts have been added yet.</div>'}
          </div>
        </section>

      </div>
    `);

    document.querySelectorAll(".invite-user-button").forEach(button => {
        button.addEventListener("click", () => {
            const user = users[Number(button.dataset.userIndex)];
            if (user) showUserInvitationForUser(user);
        });
    });

    document.querySelectorAll(".edit-user-access-button").forEach(button => {
        button.addEventListener("click", () => {
            const user = users[Number(button.dataset.userIndex)];
            if (user) showEditUserAccess(user.person_id);
        });
    });

    document.querySelectorAll(".user-active-button").forEach(button => {
        button.addEventListener("click", async () => {
            const user = users[Number(button.dataset.userIndex)];
            if (!user) return;
            await setUserActive(user.person_id, !user.active);
        });
    });

    document.querySelectorAll(".reset-installation-button").forEach(button => {
        button.addEventListener("click", async () => {
            const user = users[Number(button.dataset.userIndex)];
            if (user) await resetUserInstallation(user.person_id);
        });
    });

    document.querySelectorAll(".change-user-name-button").forEach(button => {
        button.addEventListener("click", () => {
            const user = users[Number(button.dataset.userIndex)];
            if (user) showChangeUserName(user.person_id);
        });
    });
}


// =========================================================
// COACH INVITATION (PER USER)
// =========================================================

function showUserInvitationForUser(user) {
    if (currentRole !== "senior" || !currentSeniorPIN) {
        appAlert("Admin access is required to create a user invitation.", "Access denied", "danger");
        return;
    }
    if (!user) {
        appAlert("Select a valid user account to create an invitation.", "User not found", "warning");
        return;
    }

    const userName = String(user.name || "").trim();
    const accessLink = "https://rhrufc-mini.pages.dev/club-check-in/";

    renderShell(`
        <div class="card">
            <button class="back-button" onclick="showUserManagement()">← Back to User Management</button>
            <h2>Invite User</h2>
            <p class="subtitle">Invitation for <strong>${escapeHTML(userName)}</strong></p>

            <div class="info-box">
                <strong>Access details</strong>
                <p><strong>Registered name:</strong> ${escapeHTML(userName)}</p>
                <label for="inviteInitialAccessCode">Initial access code</label>
                <input type="text" id="inviteInitialAccessCode" placeholder="Enter initial access code" autocomplete="off">
                <label for="inviteSharedSetupPIN" style="display:block;margin-top:10px;">Shared setup PIN</label>
                <input type="text" id="inviteSharedSetupPIN" placeholder="Enter shared setup PIN" autocomplete="off">
                <button type="button" class="primary-button" onclick="generateUserInvitationMessage()" style="width:100%;margin-top:12px">Generate / Update Invitation</button>
            </div>

            <div class="info-box">
                <strong>Message to send</strong>
                <textarea id="coachInviteMessage" rows="12" readonly style="width:100%;box-sizing:border-box;resize:vertical">${escapeHTML("Enter the access code and shared setup PIN above, then select Generate / Update Invitation.")}</textarea>
                <button type="button" class="primary-button" onclick="copyCoachInvitationMessage()" style="width:100%;margin-top:10px">Copy Invitation Message</button>
            </div>
            <input type="hidden" id="inviteRegisteredUserName" value="${escapeHTML(userName)}">
            <input type="hidden" id="inviteAccessLink" value="${accessLink}">
        </div>
    `);
}

function generateUserInvitationMessage() {
    const userName = document.getElementById("inviteRegisteredUserName")?.value || "";
    const accessLink = document.getElementById("inviteAccessLink")?.value || "";
    const initialAccessCode = document.getElementById("inviteInitialAccessCode")?.value.trim() || "";
    const sharedSetupPIN = document.getElementById("inviteSharedSetupPIN")?.value.trim() || "";
    const messageField = document.getElementById("coachInviteMessage");

    if (!initialAccessCode || !sharedSetupPIN) {
        appAlert("Enter both the initial access code and shared setup PIN before generating the invitation.", "Missing access details", "warning");
        return;
    }

    const message = `Hi ${userName},

You have been invited to use Rushden & Higham RUFC Club Check-In.

Open: ${accessLink}
Registered name: ${userName}
Initial access code: ${initialAccessCode}
Shared setup PIN: ${sharedSetupPIN}

To get started:
1. Open the link and enter your registered name and initial access code.
2. Enter the shared setup PIN when prompted.
3. Create your personal PIN (6–12 digits) and keep it private.
4. If device approval is requested, contact the Admin.
5. Sign in using your personal PIN.`;

    if (messageField) messageField.value = message;
}

async function copyCoachInvitationMessage() {
    const field = document.getElementById("coachInviteMessage");
    if (!field) return;

    try {
        field.focus();
        field.select();
        if (navigator.clipboard && window.isSecureContext) {
            await navigator.clipboard.writeText(field.value);
        } else {
            const copied = document.execCommand("copy");
            if (!copied) throw new Error("Copy command was not accepted.");
        }
        await appAlert("Invitation message copied. Replace the code placeholders before sending.", "Invitation copied", "success");
    } catch (error) {
        console.error("Coach invitation copy failed:", error);
        await appAlert("Copy was blocked. Select the invitation text and copy it manually.", "Unable to copy", "warning");
    }
}

// =========================================================
// USER ROLE AND AGE-GROUP ASSIGNMENTS
// =========================================================

async function showEditUserAccess(personID) {

    const { data: users, error } = await supabaseClient.rpc(
        "get_user_access_management",
        {
            current_senior_code: currentSeniorPIN,
            supplied_installation_id: getInstallationID()
        }
    );

    if (error || !Array.isArray(users)) {
        await appAlert("Unable to load user access details.", "Load failed", "danger");
        return;
    }

    const user = users.find(item => item.person_id === personID);
    if (!user || user.protected_user) {
        await appAlert("This account cannot be edited through ordinary User Management.", "Protected account", "warning");
        return;
    }

    const { data: groups, error: groupError } = await supabaseClient
        .from("age_groups")
        .select("id, display_name, age_group, sort_order, active")
        .eq("active", true)
        .order("sort_order");

    if (groupError || !Array.isArray(groups)) {
        await appAlert("Unable to load age groups.", "Load failed", "danger");
        return;
    }

    const roles = Array.isArray(user.roles) ? user.roles : [];
    const assignedGroups = (user.age_group_ids || []).map(Number);

    renderShell(`
        <div class="card">
            <button class="back-button" onclick="showUserManagement()">← Back to User Management</button>
            <h2>Manage Access</h2>
            <h3>${escapeHTML(user.name)}</h3>
            <p class="subtitle">Person ID: ${escapeHTML(user.person_id)}</p>

            <div class="info-box">
                <strong>Role assignments</strong>
                <p>Users can hold multiple roles. Coach access requires at least one assigned age group. First-Aider Management access covers the first-aider management areas only; it does not grant System Admin access.</p>
                <label style="display:flex;gap:10px;align-items:center;margin:12px 0;">
                    <input type="checkbox" id="accessRoleCoach" ${roles.includes("coach") ? "checked" : ""}>
                    Coach
                </label>
                <label style="display:flex;gap:10px;align-items:center;margin:12px 0;">
                    <input type="checkbox" id="accessRoleAdmin" ${roles.includes("admin") ? "checked" : ""}>
                    Admin
                </label>
                <label style="display:flex;gap:10px;align-items:center;margin:12px 0;">
                    <input type="checkbox" id="accessRoleFirstAider" ${roles.includes("first_aider") ? "checked" : ""}>
                    First-Aider Management
                </label>
            </div>

            <div class="info-box" id="accessAgeGroupPanel">
                <strong>Permitted age groups</strong>
                <p>Select every age group this user is allowed to access.</p>
                ${groups.map(group => `
                    <label style="display:flex;gap:10px;align-items:center;margin:12px 0;">
                        <input type="checkbox" class="access-age-group" value="${Number(group.id)}" ${assignedGroups.includes(Number(group.id)) ? "checked" : ""}>
                        ${escapeHTML(group.display_name || group.age_group)}
                    </label>
                `).join("")}
            </div>

            <div class="info-box">
                <strong>System Admin</strong>
                <p>${user.system_admin_authorised ? "This account has separate System Admin authorisation." : "This account does not have System Admin authorisation."} This setting is managed separately and cannot be changed here.</p>
            </div>

            <button class="primary-button" id="saveUserAccessButton" data-system-admin-authorised="${user.system_admin_authorised ? "true" : "false"}" onclick="saveUserAccessAssignments('${escapeHTML(user.person_id)}')">Save Access Assignments</button>
            <button class="user-action-button user-action-neutral" onclick="showUserManagement()">Cancel</button>
            <div id="userAccessMessage" class="info-box" style="display:none;"></div>
        </div>
    `);

 }


async function saveUserAccessAssignments(personID) {

    const message = document.getElementById("userAccessMessage");
    const saveButton = document.getElementById("saveUserAccessButton");
    const roles = [];

    if (document.getElementById("accessRoleCoach").checked) roles.push("coach");
    if (document.getElementById("accessRoleAdmin").checked) roles.push("admin");
    if (document.getElementById("accessRoleFirstAider").checked) roles.push("first_aider");

    const ageGroupIDs = Array.from(
        document.querySelectorAll(".access-age-group:checked")
    ).map(input => Number(input.value));

     if (roles.includes("coach") && ageGroupIDs.length === 0) {
        message.style.display = "block";
        message.textContent = "A Coach must have at least one age group assigned.";
        return;
    }

     const confirmed = await appConfirm(
        "Save these access assignments?\n\nThe selected roles and age groups will replace the current assignments. System Admin authorisation is not changed.",
        "Confirm access changes",
        "Save assignments"
    );
    if (!confirmed) return;

    saveButton.disabled = true;
    message.style.display = "block";
    message.textContent = "Saving access assignments…";

    const { data, error } = await supabaseClient.rpc(
        "save_user_access_assignments",
        {
            current_senior_code: currentSeniorPIN,
            supplied_installation_id: getInstallationID(),
            requested_person_id: personID,
            requested_role_keys: roles,
            requested_age_group_ids: ageGroupIDs,
            requested_system_admin_authorised: saveButton.dataset.systemAdminAuthorised === "true"
        }
    );

    if (error || data !== true) {
        console.error("Access assignment save failed:", error);
        saveButton.disabled = false;
        message.textContent = "Access assignments were not saved. Check your permissions and try again.";
        return;
    }

    await appAlert("Access assignments have been saved and recorded in the audit log.", "Access updated", "success");
    await showUserManagement();
}


// =========================================================
// ADD COACH
// =========================================================

function showAddCoach() {
    if (currentRole !== "senior" || !currentSeniorPIN) {
        appAlert("Admin access is required to add a coach.", "Access denied", "danger");
        return;
    }

    // Keep User Management in place; the create flow is a focused overlay.
    document.getElementById("umAddCoachOverlay")?.remove();

    const overlay = document.createElement("div");
    overlay.id = "umAddCoachOverlay";
    overlay.className = "um-create-overlay";
    overlay.setAttribute("role", "presentation");
    overlay.innerHTML = `
        <section class="um-create-dialog" role="dialog" aria-modal="true" aria-labelledby="umAddCoachTitle" aria-describedby="umAddCoachDescription">
            <header class="um-create-head">
                <span class="um-create-kicker">STAFF ACCOUNTS · NEW MEMBER</span>
                <h2 class="um-create-title" id="umAddCoachTitle">Add a coach</h2>
                <p class="um-create-description" id="umAddCoachDescription">Create the staff account first. You can assign roles and age-group access from Manage Access.</p>
                <button type="button" class="um-create-close" aria-label="Close" data-close-add-coach>×</button>
            </header>
            <div class="um-create-body">
                <label class="um-create-field-label" for="newCoachName">Coach's full name</label>
                <input class="um-create-input" type="text" id="newCoachName" placeholder="e.g. Alex Smith" maxlength="100" autocomplete="off" autocapitalize="words">
                <p class="um-create-hint">Use the name the coach will be recognised by when signing in.</p>
                <div id="addCoachMessage" class="um-create-message" role="alert" aria-live="polite"></div>
            </div>
            <footer class="um-create-footer">
                <button type="button" class="um-create-cancel" data-close-add-coach>Cancel</button>
                <button type="button" class="um-create-submit" id="addCoachSubmit" onclick="addCoach()">Create coach account</button>
            </footer>
        </section>
    `;

    document.body.appendChild(overlay);

    const close = () => {
        overlay.remove();
        document.removeEventListener("keydown", handleKeydown);
    };
    const handleKeydown = event => {
        if (event.key === "Escape") close();
        if (event.key === "Enter" && event.target?.id === "newCoachName") {
            event.preventDefault();
            addCoach();
        }
    };

    overlay.querySelectorAll("[data-close-add-coach]").forEach(button =>
        button.addEventListener("click", close)
    );
    overlay.addEventListener("click", event => {
        if (event.target === overlay) close();
    });
    document.addEventListener("keydown", handleKeydown);
    overlay.querySelector("#newCoachName")?.focus();
}

async function addCoach() {

    const input = document.getElementById("newCoachName");
    const message = document.getElementById("addCoachMessage");
    const submit = document.getElementById("addCoachSubmit");

    if (!input || !message || !submit) return;

    const name = input.value.trim();
    message.classList.remove("error");
    message.style.display = "block";

    if (!name) {
        message.textContent = "Please enter the coach's name.";
        message.classList.add("error");
        input.focus();
        return;
    }

    if (name.length > 100) {
        message.textContent = "The name cannot exceed 100 characters.";
        message.classList.add("error");
        message.classList.add("error");
        input.focus();
        return;
    }

    submit.disabled = true;
    submit.textContent = "Creating account…";

    const { data, error } = await supabaseClient.rpc(
        "add_manageable_user",
        {
            current_senior_code: currentSeniorPIN,
            requested_name: name
        }
    );

    if (error) {
        console.error("Add coach failed:", error);
        message.textContent = "Unable to add coach. Please try again.";
        message.classList.add("error");
        submit.disabled = false;
        submit.textContent = "Create coach account";
        return;
    }

    if (!data) {
        message.textContent = "A user with that name may already exist. Check the name and try again.";
        message.classList.add("error");
        submit.disabled = false;
        submit.textContent = "Create coach account";
        input.focus();
        return;
    }

    document.getElementById("umAddCoachOverlay")?.remove();
    await showUserManagement();
}


// =========================================================
// CHANGE USER NAME
// =========================================================

async function showChangeUserName(personID) {

    const { data: users, error } = await supabaseClient.rpc(
        "get_manageable_users",
        {
            current_senior_code: currentSeniorPIN
        }
    );

    if (error || !Array.isArray(users)) {
        console.error("Unable to load user for renaming:", error);

        await appAlert(
            "Unable to load the user's details.",
            "Unable to load user",
            "danger"
        );

        return;
    }

    const user = users.find(item => item.person_id === personID);

    if (!user) {
        await appAlert(
            "User could not be found.",
            "User not found",
            "danger"
        );
        return;
    }

    openClubFormModal({
        id: "umChangeUserNameModal",
        kicker: "USER MANAGEMENT · ACCOUNT DETAILS",
        title: "Change name",
        description: "Update the name displayed for this account.",
        body: `
            <div class="um-create-field">
                <label class="um-create-field-label" for="updatedUserName">User name</label>
                <input class="um-create-input" type="text" id="updatedUserName" maxlength="100" autocomplete="off" placeholder="Enter user name">
            </div>
            <div id="changeUserNameMessage" class="um-create-message" role="alert" aria-live="polite"></div>`,
        submitLabel: "Save name",
        onSubmit: "saveUserName(" + JSON.stringify(personID) + ")",
        focusId: "updatedUserName",
        selectText: true,
        submitOnEnter: true,
        onEnter: () => saveUserName(personID)
    });

    const nameInput = document.getElementById("updatedUserName");
    if (nameInput) nameInput.value = user.name;
}


async function saveUserName(personID) {

    const input = document.getElementById("updatedUserName");
    const message = document.getElementById("changeUserNameMessage");

    if (!input || !message) return;

    const name = input.value.trim();

    if (!name) {
        message.textContent = "Please enter a name.";
        message.classList.add("error");
        return;
    }

    if (name.length > 100) {
        message.textContent = "The name cannot exceed 100 characters.";
        return;
    }

    const { data, error } = await supabaseClient.rpc(
        "rename_manageable_user",
        {
            current_senior_code: currentSeniorPIN,
            requested_person_id: personID,
            requested_name: name
        }
    );

    if (error) {
        console.error("Rename user failed:", error);
        message.textContent = "Unable to change the name. Please try again.";
        message.classList.add("error");
        return;
    }

    if (!data) {
        message.textContent =
            "A user with that name may already exist, or the name could not be changed.";
        message.classList.add("error");
        return;
    }

    closeClubFormModal("umChangeUserNameModal");
    await showUserManagement();
}


// =========================================================
// ACTIVATE / DEACTIVATE USER
// =========================================================

async function setUserActive(personID, active) {

    const action = active ? "activate" : "deactivate";

    const confirmed = await appConfirm(
        `Are you sure you want to ${action} this user?`,
        `${active ? "Activate" : "Deactivate"} user`,
        active ? "Activate user" : "Deactivate user"
    );

    if (!confirmed) return;

    const { data, error } = await supabaseClient.rpc(
        "set_manageable_user_active",
        {
            current_senior_code: currentSeniorPIN,
            requested_person_id: personID,
            requested_active: active,
            supplied_installation_id: getInstallationID()
        }
    );

    if (error) {
        console.error("User status update failed:", error);

        await appAlert(
            "Unable to update user status.",
            "Update failed",
            "danger"
        );
        return;
    }

    if (!data) {
        await appAlert(
            "User status could not be changed.",
            "Update unsuccessful",
            "danger"
        );
        return;
    }

    await showUserManagement();
}


// =========================================================
// RESET USER INSTALLATION
// =========================================================

async function resetUserInstallation(personID) {

    const confirmed = await appConfirm(
        "Reset this user's installation?\n\n" +
        "Their current device registration will be revoked, " +
        "and they will need to activate the replacement device.",
        "Reset installation?",
        "Reset installation"
    );

    if (!confirmed) return;

    const { data, error } = await supabaseClient.rpc(
        "reset_installation",
        {
            current_senior_code: currentSeniorPIN,
            requested_person_id: personID,
            supplied_installation_id: getInstallationID()
        }
    );

    if (error) {
        console.error("Installation reset failed:", error);

        await appAlert(
            "Unable to reset installation.",
            "Reset failed",
            "danger"
        );
        return;
    }

    if (!data) {
        await appAlert(
            "Installation could not be reset.",
            "Reset unsuccessful",
            "danger"
        );
        return;
    }

    await appAlert(
        "Installation reset successfully.",
        "Installation reset",
        "success"
    );

    await showUserManagement();
}


// =========================================================
// MATCH AVAILABILITY - ADMIN
// =========================================================

let matchFixtureRefreshTimer = null;
let matchFixtureRefreshBusy = false;

let matchAdminAgeGroups = [];
let latestCreatedFixtureLink = null;

const MATCH_AVAILABILITY_URL =
    "https://rhrufc-mini.pages.dev/";

const PARENT_PORTAL_URL =
    "https://rhrufc-mini.pages.dev/";


function matchAdminEscape(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}


function matchAdminDate(value) {
    if (!value) return "";

    const parts = String(value).split("-");

    if (parts.length !== 3) return value;

    return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function matchAdminFixtureType(value, status) {
    if (String(status || "").toLowerCase() === "cancelled") return "Cancelled";
    return ({
        home: "Home match",
        away: "Away match",
        training: "Training",
        other: "Other event"
    })[String(value || "").toLowerCase()] || "Club event";
}



async function matchAdminCall(functionName, body) {

    const credentials =
        currentRole === "senior"
        ? { senior_code: currentSeniorPIN }
        : { coach_code: currentAccessPIN };

    const { data, error } =
        await supabaseClient.functions.invoke(
            functionName,
            {
                body: {
                    installation_id: getInstallationID(),
                    ...credentials,
                    ...(currentRole === "coach"
                        ? { selected_age_groups: selectedAgeGroups }
                        : {}),
                    ...body
                }
            }
        );

    if (error) {
        console.error(
            `Match Availability ${functionName} error:`,
            error
        );

        let message = error.message || "Unable to contact the server.";

        // Supabase wraps non-2xx Edge Function responses in an error.
        // Read the function's own message so lock conflicts are clear to coaches.
        try {
            const responseBody = await error.context?.clone?.().json();
            if (responseBody?.error) message = responseBody.error;
        } catch (_) {
            // Keep the original error message if no response body is available.
        }

        if (error.context?.status === 401) {
            message = "Your sign-in session is no longer valid. Please log out and sign in again.";
        }

        throw new Error(message);
    }

    if (!data?.success) {
        throw new Error(
            data?.error || "The request could not be completed."
        );
    }

    return data;
}

// =========================================================
// OPEN ADMIN FIXTURE SCREEN
// =========================================================


async function showMatchAvailabilityAdmin() {

    // Compatibility route: Season Planner is the single master interface.
    if (currentRole === "senior" && currentSeniorPIN) {
        return showSeasonPlanner();
    }

    if (currentRole === "coach" && currentAccessPIN) {
        return showCoachSeasonPlanner();
    }

    await appAlert(
        "Please log in to access the Season Planner.",
        "Access required",
        "warning"
    );
}

// =========================================================
// LOAD FIXTURES
// =========================================================

async function loadMatchAdminFixtures() {

    const container = document.getElementById(
        "matchAdminFixtures"
    );

    if (!container) return;

    container.innerHTML = "Loading fixtures...";

    try {

        const result = await matchAdminCall(
            "admin_fixtures",
            {
                action: "list"
            }
        );

        // Active age groups supplied by the Edge Function
        matchAdminAgeGroups = result.available_age_groups || [];

        const allFixtures = result.fixtures || [];

        // Filter fixtures for Coaches using their dashboard selection
        const fixtures =
            currentRole === "coach" &&
            selectedAgeGroups.length > 0
            ? allFixtures.filter(fixture => {

                const fixtureGroups = (fixture.age_groups || [])
                    .map(group =>
                        group.display_name || group.age_group
                    );

                return selectedAgeGroups.some(ageGroup =>
                    fixtureGroups.includes(ageGroup)
                );

            })
            : allFixtures;

        const canManageFixtures =
            (currentRole === "senior" && currentSeniorPIN) ||
            (currentRole === "coach" && currentAccessPIN);

        if (!fixtures.length) {
            container.innerHTML = `
                <p>
                    ${
                        currentRole === "coach"
                        ? "No fixtures found for your selected age groups."
                        : "No fixtures have been created yet."
                    }
                </p>
            `;
            return;
        }

        container.innerHTML = fixtures.map(fixture => {

            const groups = (fixture.age_groups || [])
                .map(group =>
                    group.display_name || group.age_group
                )
                .join(", ");

            const status = String(
                fixture.status || ""
            ).toLowerCase();

            const statusLabel =
                status.charAt(0).toUpperCase() +
                status.slice(1);

            return `
                <div class="card" style="margin:12px 0;">

                    <h3>
                        ${matchAdminEscape(fixture.opposition)}
                    </h3>

                    <p>
                        <strong>Date:</strong>
                        ${matchAdminEscape(
                            matchAdminDate(fixture.fixture_date)
                        )}
                    </p>

                    <p>
                        <strong>Type:</strong>
                        ${matchAdminEscape(matchAdminFixtureType(fixture.fixture_type, status))}
                    </p>

                    <p>
                        <strong>Age groups:</strong>
                        ${matchAdminEscape(groups || "None")}
                    </p>

                    <p>
                        <strong>Status:</strong>
                        ${matchAdminEscape(statusLabel)}
                    </p>

                    ${fixture.calendar_managed ? '<p class="user-status">Managed in Season Planner</p>' : ''}

                    <p>
                        <strong>Responses:</strong>
                        ${Number(fixture.response_count || 0)}
                        parents /
                        ${Number(fixture.children_count || 0)}
                        children
                    </p>

                    <div class="fixture-actions" style="display:flex;flex-wrap:wrap;gap:12px;margin-top:20px;">

                    ${
                        canManageFixtures && status === "draft"
                        ? `
                            <button class="primary-button"
                                onclick="publishMatchFixture(${Number(fixture.id)})">
                                Publish Fixture
                            </button>
                        `
                        : ""
                    }

                    ${
                        canManageFixtures && !fixture.calendar_managed && ["draft", "open"].includes(status)
                        ? `
                            <button class="secondary-button"
                                onclick="editMatchFixture(${Number(fixture.id)})">
                                Edit Fixture
                            </button>

                            <button class="secondary-button"
                                onclick="cancelMatchFixture(${Number(fixture.id)})">
                                Cancel Fixture
                            </button>
                        `
                        : ""
                    }

                    ${
                        status !== "draft"
                        ? `
                            <button class="secondary-button"
                                onclick="copyMatchFixtureLink(${Number(fixture.id)})">
                                Copy Fixture Link
                            </button>
                            <button class="secondary-button"
                                onclick="viewMatchFixture(${Number(fixture.id)})">
                                View Responses
                            </button>
                        `
                        : ""
                    }

                    </div>

                </div>
            `;

        }).join("");

    } catch (error) {

        console.error(error);

        container.innerHTML = `
            <p class="error">
                ${matchAdminEscape(error.message)}
            </p>

            <button class="secondary-button"
                onclick="loadMatchAdminFixtures()">
                Try Again
            </button>
        `;
    }
}
// =========================================================
// CREATE FIXTURE FORM
// =========================================================

function showMatchFixtureForm(fixture = null) {

    const container = document.getElementById("matchAdminFixtures");
    if (!container) return;

    const isEditing = Boolean(fixture);
    const hasResponses = Number(fixture?.response_count || 0) > 0;

    const selectedIDs = new Set(
        (fixture?.age_groups || []).map(group => Number(group.age_group_id))
    );

    const ageGroupHTML = matchAdminAgeGroups.map(group => {
        const checked = selectedIDs.has(Number(group.id)) ? "checked" : "";
        const outsideCoachGroups =
            currentRole === "coach" &&
            !selectedAgeGroups.includes(group.display_name || group.age_group);
        const disabled = hasResponses || outsideCoachGroups ? "disabled" : "";

        return `
            <label style="
                display:flex;
                align-items:center;
                gap:10px;
                margin:10px 0;
            ">
                <input
                    type="checkbox"
                    class="matchFixtureAgeGroup"
                    value="${Number(group.id)}"
                    ${checked}
                    ${disabled}>

                ${matchAdminEscape(group.display_name || group.age_group)}
            </label>
        `;
    }).join("");

    const deadlineDate = fixture?.response_deadline
        ? new Date(fixture.response_deadline)
        : null;
    const deadline = deadlineDate && !Number.isNaN(deadlineDate.getTime())
        ? [
            deadlineDate.getFullYear(),
            String(deadlineDate.getMonth() + 1).padStart(2, "0"),
            String(deadlineDate.getDate()).padStart(2, "0")
        ].join("-") + "T" + [
            String(deadlineDate.getHours()).padStart(2, "0"),
            String(deadlineDate.getMinutes()).padStart(2, "0")
        ].join(":")
        : "";

    container.innerHTML = `
        <div class="card">

            <h3>${isEditing ? "Edit Fixture" : "Create Fixture"}</h3>

            ${hasResponses ? `
                <div class="info-box">
                    Age groups are locked because parents have already responded.
                    All other fixture details can still be changed.
                </div>
            ` : ""}

            <form onsubmit="
                event.preventDefault();
                ${isEditing
                    ? `updateMatchFixtureFromForm(${Number(fixture.id)})`
                    : "createMatchFixtureFromForm()"};
            ">

                <label>Opposition</label>
                <input
                    id="matchOpposition"
                    type="text"
                    required
                    maxlength="150"
                    value="${matchAdminEscape(fixture?.opposition || "")}"
                    placeholder="e.g. Northampton RFC">

                <label style="display:block;margin-top:15px;">
                    Fixture date
                </label>
                <input
                    id="matchFixtureDate"
                    type="date"
                    required
                    value="${matchAdminEscape(fixture?.fixture_date || "")}">

                <label style="display:block;margin-top:15px;">
                    Fixture type
                </label>
                <select id="matchFixtureType">
                    <option value="home" ${fixture?.fixture_type === "home" ? "selected" : ""}>Home</option>
                    <option value="away" ${fixture?.fixture_type === "away" ? "selected" : ""}>Away</option>
                </select>

                <label style="display:block;margin-top:15px;">
                    Kick-off time
                </label>
                <input
                    id="matchKickOff"
                    type="time"
                    value="${matchAdminEscape(fixture?.kick_off_time || "")}">

                <label style="display:block;margin-top:15px;">
                    Venue
                </label>
                <textarea
                    id="matchVenue"
                    rows="3"
                    maxlength="500"
                    style="width:100%;min-height:96px;padding:11px 12px;border:1px solid #ccc;border-radius:8px;font:inherit;"
                    placeholder="Enter venue name">${matchAdminEscape(fixture?.venue || "")}</textarea>

                <label style="display:block;margin-top:15px;">
                    Venue address
                </label>
                <textarea
                    id="matchVenueAddress"
                    rows="3"
                    maxlength="500"
                    style="width:100%;min-height:96px;padding:11px 12px;border:1px solid #ccc;border-radius:8px;font:inherit;"
                    placeholder="Enter full address for Google Maps">${matchAdminEscape(fixture?.venue_address || "")}</textarea>

                <label style="display:block;margin-top:15px;">
                    Response deadline
                </label>
                <input
                    id="matchResponseDeadline"
                    type="datetime-local"
                    value="${deadline}">

                <h3 style="margin-top:20px;">Age Groups</h3>

                ${ageGroupHTML}

                <div style="margin-top:25px;">

                    <button class="primary-button" type="submit">
                        ${isEditing ? "Save Fixture Changes" : "Create Draft Fixture"}
                    </button>

                    <button class="secondary-button"
                        type="button"
                        onclick="loadMatchAdminFixtures()">
                        Cancel
                    </button>

                </div>

            </form>

        </div>
    `;
}

async function editMatchFixture(fixtureId) {
    try {
        const result = await matchAdminCall("admin_fixtures", {
            action: "detail",
            fixture_id: Number(fixtureId)
        });

        const fixture = result.fixtures?.[0];
        if (!fixture) throw new Error("Fixture details could not be found.");

        if (!["draft", "open"].includes(String(fixture.status).toLowerCase())) {
            throw new Error("Only draft or open fixtures can be edited.");
        }

        showMatchFixtureForm(fixture);
    } catch (error) {
        await appAlert(error.message || "Unable to load fixture for editing.", "Edit unavailable", "danger");
    }
}

async function updateMatchFixtureFromForm(fixtureId) {
    const opposition = document.getElementById("matchOpposition").value.trim();
    const fixtureDate = document.getElementById("matchFixtureDate").value;
    const fixtureType = document.getElementById("matchFixtureType").value;
    const ageGroupIds = Array.from(
        document.querySelectorAll(".matchFixtureAgeGroup:checked")
    ).map(input => Number(input.value));

    if (!ageGroupIds.length) {
        await appAlert("Please select at least one age group.", "Age groups required", "warning");
        return;
    }

    const deadlineValue = document.getElementById("matchResponseDeadline").value;
    let deadline = null;

    if (deadlineValue) {
        const deadlineDate = new Date(deadlineValue);
        if (Number.isNaN(deadlineDate.getTime())) {
            await appAlert("Please enter a valid response deadline.", "Invalid deadline", "warning");
            return;
        }
        deadline = deadlineDate.toISOString();
    }

    try {
        await matchAdminCall("admin_fixtures", {
            action: "update",
            fixture_id: Number(fixtureId),
            opposition,
            fixture_date: fixtureDate,
            fixture_type: fixtureType,
            kick_off_time: document.getElementById("matchKickOff").value || null,
            venue: document.getElementById("matchVenue").value.trim(),
            venue_address: document.getElementById("matchVenueAddress").value.trim(),
            response_deadline: deadline,
            age_group_ids: ageGroupIds
        });

        await appAlert("Fixture details have been updated.", "Fixture updated", "success");
        await loadMatchAdminFixtures();
    } catch (error) {
        console.error("Fixture update failed:", error);
        await appAlert(error.message || "Unable to update fixture.", "Update failed", "danger");
    }
}

async function cancelMatchFixture(fixtureId) {
    const confirmed = await appConfirm(
        "Cancel this fixture?\n\nExisting parent responses will be retained, but parents will no longer be able to submit or update availability.",
        "Cancel fixture",
        "Cancel fixture"
    );

    if (!confirmed) return;

    try {
        await matchAdminCall("admin_fixtures", {
            action: "cancel",
            fixture_id: Number(fixtureId)
        });

        await appAlert("The fixture has been cancelled. Existing responses have been retained.", "Fixture cancelled", "success");
        await loadMatchAdminFixtures();
    } catch (error) {
        console.error("Fixture cancellation failed:", error);
        await appAlert(error.message || "Unable to cancel fixture.", "Cancellation failed", "danger");
    }
}

// =========================================================
// CREATE FIXTURE
// =========================================================

async function createMatchFixtureFromForm() {

    const hasAccess =
        (currentRole === "senior" && currentSeniorPIN) ||
        (currentRole === "coach" && currentAccessPIN);

    if (!hasAccess) {
        await appAlert(
            "You do not have permission to create fixtures.",
            "Access required",
            "danger"
        );
        return;
    }

    const opposition =
        document.getElementById("matchOpposition").value.trim();

    const fixtureDate =
        document.getElementById("matchFixtureDate").value;

    const fixtureType =
        document.getElementById("matchFixtureType").value;

    const ageGroupIds = Array.from(
        document.querySelectorAll(".matchFixtureAgeGroup:checked")
    ).map(input => Number(input.value));

    if (!ageGroupIds.length) {
        await appAlert(
            "Please select at least one age group.",
            "Age groups required",
            "warning"
        );
        return;
    }

    const deadlineValue =
        document.getElementById("matchResponseDeadline").value;

    let deadline = null;

    if (deadlineValue) {
        const deadlineDate = new Date(deadlineValue);

        if (Number.isNaN(deadlineDate.getTime())) {
            await appAlert(
                "Please enter a valid response deadline.",
                "Invalid deadline",
                "warning"
            );
            return;
        }

        deadline = deadlineDate.toISOString();
    }

    try {

        const result = await matchAdminCall(
            "create_fixture",
            {
                opposition,
                fixture_date: fixtureDate,
                fixture_type: fixtureType,
                age_group_ids: ageGroupIds,
                kick_off_time:
                    document.getElementById("matchKickOff").value || null,
                venue:
                    document.getElementById("matchVenue").value.trim(),
                venue_address:
                    document.getElementById("matchVenueAddress").value.trim(),
                response_deadline: deadline
            }
        );

        // Keep both sharing options: central home and direct fixture.
        latestCreatedFixtureLink = result.parent_token
            ? MATCH_AVAILABILITY_URL + "?fixture=" + encodeURIComponent(result.parent_token)
            : null;

        const container =
            document.getElementById("matchAdminFixtures");

        if (!container) return;

        container.innerHTML = `
            <div class="card">

                <h3>Fixture Created</h3>

                <p>
                    ${matchAdminEscape(opposition)}
                    has been saved as a draft.
                </p>

                <p>
                    This fixture is saved as a draft. Parents will see it on the central home page once it is published.
                </p>

                <button class="secondary-button"
                    onclick="publishMatchFixture(${Number(result.fixture_id)})">
                    Publish Fixture
                </button>

                <button class="secondary-button"
                    onclick="loadMatchAdminFixtures()">
                    Back to Fixtures
                </button>

            </div>
        `;

    } catch (error) {

        console.error("Fixture creation failed:", error);

        await appAlert(
            error.message || "Unable to create fixture.",
            "Fixture creation failed",
            "danger"
        );
    }
}
// =========================================================
// COPY PARENT LINK
// =========================================================

async function copyTextToClipboard(value) {
    const text = String(value ?? "");

    // Use the modern clipboard API when the browser permits it.
    if (navigator.clipboard && window.isSecureContext) {
        try {
            await navigator.clipboard.writeText(text);
            return;
        } catch (error) {
            console.warn("Clipboard API unavailable; trying compatibility fallback.", error);
        }
    }

    // Fallback for installed PWAs and mobile browsers that block clipboard.writeText.
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "0";
    textarea.style.left = "-9999px";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);

    let copied = false;
    try {
        copied = document.execCommand("copy");
    } finally {
        document.body.removeChild(textarea);
    }

    if (!copied) {
        throw new Error("This browser could not copy the link. Please copy it manually.");
    }
}

async function copyLatestCentralParentLink() {
    try {
        await copyTextToClipboard(PARENT_PORTAL_URL);
        await appAlert("The central parent home link has been copied.", "Link copied", "success");
    } catch (error) {
        console.error("Copy central link failed:", error);
        await appAlert("Unable to copy the link on this device.", "Copy failed", "danger");
    }
}

async function copyLatestMatchFixtureLink() {
    if (!latestCreatedFixtureLink) {
        await appAlert("The individual fixture link is not available.", "Link unavailable", "warning");
        return;
    }
    try {
        await copyTextToClipboard(latestCreatedFixtureLink);
        await appAlert("The direct link for this fixture has been copied.", "Fixture link copied", "success");
    } catch (error) {
        console.error("Copy fixture link failed:", error);
        await appAlert("Unable to copy the link on this device.", "Copy failed", "danger");
    }
}

// =========================================================
// PUBLISH FIXTURE
// =========================================================

async function publishMatchFixture(fixtureId) {

    const hasAccess =
        (currentRole === "senior" && currentSeniorPIN) ||
        (currentRole === "coach" && currentAccessPIN);

    if (!hasAccess) {
        await appAlert(
            "You do not have permission to publish fixtures.",
            "Access required",
            "danger"
        );
        return;
    }

    const confirmed = await appConfirm(
        "Publish this fixture? Parents will be able to submit availability.",
        "Publish fixture"
    );

    if (!confirmed) return;

    try {

        await matchAdminCall(
            "publish_fixture",
            {
                fixture_id: Number(fixtureId)
            }
        );

        await appAlert(
            "The fixture has been published.",
            "Fixture published",
            "success"
        );

        await loadMatchAdminFixtures();

    } catch (error) {

        console.error("Fixture publishing failed:", error);

        await appAlert(
            error.message || "Unable to publish fixture.",
            "Publish failed",
            "danger"
        );
    }
}

/* =========================================================
   MATCH FIXTURE - VIEW RESPONSES
   ========================================================= */


async function viewMatchFixture(fixtureId, silentRefresh = false) {

    try {

        if (!silentRefresh && matchFixtureRefreshTimer) {
            clearInterval(matchFixtureRefreshTimer);
            matchFixtureRefreshTimer = null;
        }

        if (silentRefresh && (document.activeElement?.closest?.("#matchFixtureDetailScreen select") || matchFixtureRefreshBusy)) return;
        if (silentRefresh) matchFixtureRefreshBusy = true;

        const previouslyOpen = new Set(
            Array.from(
                document.querySelectorAll(
                    "#matchFixtureDetailScreen details[data-age-group-id]"
                )
            )
            .filter(details => details.open)
            .map(details => details.dataset.ageGroupId)
        );

        const result = await matchAdminCall("admin_fixtures", {
            action: "detail",
            fixture_id: Number(fixtureId)
        });

        const fixture = result.fixtures?.[0];

        if (!fixture) {
            throw new Error("Fixture details could not be found.");
        }

        const submissions = fixture.submissions || [];
        const allAgeGroups = fixture.age_groups || [];

        // Coaches only see their selected age groups.
        // Seniors continue to see every age group.
        const ageGroups =
            currentRole === "coach"
            ? allAgeGroups.filter(group =>
                selectedAgeGroups.includes(
                    group.display_name || group.age_group
                )
            )
            : allAgeGroups;

        // Count responses and children only within the visible groups.
        const visibleAgeGroupIDs = new Set(
            ageGroups.map(group => Number(group.age_group_id))
        );

        const visibleSubmissions = submissions.filter(submission =>
            (submission.children || []).some(child =>
                visibleAgeGroupIDs.has(Number(child.age_group_id))
            )
        );

        const visibleChildren = ageGroups.reduce(
            (total, group) =>
                total + submissions.reduce(
                    (groupTotal, submission) =>
                        groupTotal +
                        (submission.children || []).filter(child =>
                            Number(child.age_group_id) ===
                            Number(group.age_group_id)
                        ).length,
                    0
                ),
            0
        );

        const totalAvailable = ageGroups.reduce(
            (sum, group) => sum + Number(group.available || 0), 0
        );

        const totalUnavailable = ageGroups.reduce(
            (sum, group) => sum + Number(group.unavailable || 0), 0
        );

        const totalUnsure = ageGroups.reduce(
            (sum, group) => sum + Number(group.unsure || 0), 0
        );

        const statusLabel = status =>
            status === "available" ? "Available" :
            status === "unavailable" ? "Unavailable" :
            status === "unsure" ? "Unsure" : "Unknown";

        const statusClass = status =>
            status === "available" ? "user-status-active" :
            status === "unavailable" ? "user-status-inactive" :
            "user-status";

        let html = `
            <div class="card" id="matchFixtureDetailScreen">

                <button class="back-button"
                    onclick="returnToMatchAdminFixtures()">
                    ← Back to Fixtures
                </button>

                <h2>${matchAdminEscape(fixture.opposition)}</h2>

                <div class="subtitle">
                    ${matchAdminEscape(matchAdminDate(fixture.fixture_date))}
                    · ${matchAdminEscape(
                        matchAdminFixtureType(fixture.fixture_type, fixture.status)
                    )}
                </div>

                <div class="info-box">
                    <strong>Parent Availability Link</strong>

                    <p>
                        Share the direct link for this fixture with parents.
                    </p>

                    <div class="user-management-actions">
                        <button class="primary-button"
                            onclick="copyMatchFixtureLink(${Number(fixture.id)}, '${matchAdminEscape(fixture.parent_token || "")}')"
                            ${fixture.parent_token ? "" : "disabled"}>
                            Copy Individual Fixture Link
                        </button>
                    </div>
                </div>

                <div class="info-box">
                    <strong>Fixture Summary</strong>

                    <p>
                        ${visibleSubmissions.length}
                        parent responses ·
                        ${visibleChildren}
                        children registered
                    </p>

                    <div class="user-management-actions">

                        <span class="user-status user-status-active">
                            ${totalAvailable} Available
                        </span>

                        <span class="user-status user-status-inactive">
                            ${totalUnavailable} Unavailable
                        </span>

                        <span class="user-status">
                            ${totalUnsure} Unsure
                        </span>

                    </div>

                    ${
                        Number(fixture.duplicate_review_count || 0) > 0 &&
                        currentRole === "senior"
                        ? `
                            <p>
                                <span class="user-status user-status-inactive">
                                    ${Number(fixture.duplicate_review_count)}
                                    Potential duplicates to review
                                </span>
                            </p>
                        `
                        : ""
                    }

                    <small>
                        Responses refresh automatically every 15 seconds.
                    </small>
                </div>

                <h3>Age Group Responses</h3>
        `;

        if (!ageGroups.length) {
            html += `
                <p>
                    No responses found for your selected age groups.
                </p>
            `;
        }

        ageGroups.forEach((group, index) => {

            const groupID = String(group.age_group_id);

            const children = submissions.flatMap(submission =>
                (submission.children || [])
                    .filter(child =>
                        Number(child.age_group_id) ===
                        Number(group.age_group_id)
                    )
                    .map(child => ({
                        ...child,
                        parent_name: submission.parent_name,
                        edit_locked: submission.edit_locked
                    }))
            );

            const isOpen = silentRefresh
                ? previouslyOpen.has(groupID)
                : index === 0;

            html += `
                <details class="info-box"
                    data-age-group-id="${matchAdminEscape(groupID)}"
                    ${isOpen ? "open" : ""}>

                    <summary style="cursor:pointer;font-weight:bold;">
                        ${matchAdminEscape(
                            group.display_name || group.age_group
                        )}

                        (${children.length})
                    </summary>

                    <div class="user-management-actions"
                        style="margin:12px 0;">

                        <span class="user-status user-status-active">
                            ${group.available} Available
                        </span>

                        <span class="user-status user-status-inactive">
                            ${group.unavailable} Unavailable
                        </span>

                        <span class="user-status">
                            ${group.unsure} Unsure
                        </span>

                    </div>

                    ${
                        children.length
                        ? children.map(child => {

                            const duplicate =
                                currentRole === "senior" &&
                                child.duplicate_review_status === "pending";

                            const childID = Number(child.id);

                            return `
                                <div style="
                                    padding:12px 0;
                                    border-top:1px solid var(--border-color, #ddd);
                                ">

                                    <div style="
                                        display:flex;
                                        justify-content:space-between;
                                        align-items:center;
                                        gap:10px;
                                        flex-wrap:wrap;
                                    ">

                                        <strong>
                                            ${matchAdminEscape(child.child_name)}
                                        </strong>

                                        <span class="user-status ${
                                            statusClass(child.availability)
                                        }">
                                            ${statusLabel(child.availability)}
                                        </span>

                                    </div>

                                    <small>
                                        Parent:
                                        ${matchAdminEscape(child.parent_name || "Not provided")}
                                        ${
                                            child.school_year
                                            ? " · School Year " +
                                                matchAdminEscape(child.school_year)
                                            : ""
                                        }
                                    </small>

                                    <div style="margin-top:10px;">

                                        <label for="matchAvailability-${childID}">
                                            ${child.edit_locked ? "Parent currently editing" : "Change availability"}
                                        </label>

                                        <select
                                            id="matchAvailability-${childID}"
                                            ${child.edit_locked ? 'disabled title="Parent is editing this response"' : ""}
                                            style="width:100%;padding:10px;margin-top:5px;"
                                            onchange="updateMatchChildAvailability(
                                                ${childID},
                                                this.value,
                                                ${Number(fixture.id)}
                                            )">

                                            <option value="available"
                                                ${child.availability === "available" ? "selected" : ""}>
                                                Available
                                            </option>

                                            <option value="unavailable"
                                                ${child.availability === "unavailable" ? "selected" : ""}>
                                                Unavailable
                                            </option>

                                            <option value="unsure"
                                                ${child.availability === "unsure" ? "selected" : ""}>
                                                Unsure
                                            </option>

                                        </select>

                                    </div>

                                    ${
                                        duplicate
                                        ? `
                                            <div style="margin-top:10px;">

                                                <span class="user-status user-status-inactive">
                                                    Potential duplicate - review
                                                </span>

                                                <br><br>

                                                <button
                                                    class="user-action-button user-action-danger"
                                                    onclick="deleteMatchDuplicate(
                                                        ${childID},
                                                        ${Number(fixture.id)}
                                                    )" ${child.edit_locked ? "disabled" : ""}>

                                                    Delete Duplicate

                                                </button>

                                            </div>
                                        `
                                        : ""
                                    }

                                </div>
                            `;

                        }).join("")
                        : "<p>No responses yet.</p>"
                    }

                </details>
            `;

        });

        html += `</div>`;

        renderShell(html);

        if (!silentRefresh) {

            matchFixtureRefreshTimer = setInterval(() => {

                if (!document.getElementById("matchFixtureDetailScreen")) {
                    clearInterval(matchFixtureRefreshTimer);
                    matchFixtureRefreshTimer = null;
                    return;
                }

                if (document.visibilityState === "visible") viewMatchFixture(fixtureId, true);

            }, 15000);
        }
        matchFixtureRefreshBusy = false;

    } catch (error) {
        matchFixtureRefreshBusy = false;
        console.error("Unable to load fixture responses:", error);

        if (!silentRefresh) {
            await appAlert(
                error.message || "Unable to load responses.",
                "Unable to load responses",
                "danger"
            );
        }
    }
}

// =========================================================
// UPDATE CHILD AVAILABILITY
// =========================================================

async function updateMatchChildAvailability(
    childId,
    availability,
    fixtureId
) {

    const select = document.getElementById(
        `matchAvailability-${childId}`
    );

    if (select) select.disabled = true;

    try {

        await matchAdminCall("manage_match_child", {
            action: "update_availability",
            child_id: Number(childId),
            availability: availability
        });

        await viewMatchFixture(fixtureId, false);

    } catch (error) {

        console.error("Availability update failed:", error);

        await appAlert(
            error.message || "Unable to update availability.",
            "Update failed",
            "danger"
        );

        await viewMatchFixture(fixtureId, false);
    }
}


// =========================================================
// DELETE POTENTIAL DUPLICATE
// =========================================================

async function deleteMatchDuplicate(childId, fixtureId) {

    const confirmed = await appConfirm(
        "Are you sure you want to delete this child entry?\n\n" +
        "This will permanently remove this individual entry. " +
        "The parent's other children and submission will remain.",
        "Delete duplicate?",
        "Delete duplicate"
    );

    if (!confirmed) return;

    try {

        await matchAdminCall("manage_match_child", {
            action: "delete_duplicate",
            child_id: Number(childId)
        });

        await appAlert(
            "The duplicate child entry has been deleted.",
            "Duplicate deleted",
            "success"
        );

        await viewMatchFixture(fixtureId, false);

    } catch (error) {

        console.error("Duplicate deletion failed:", error);

        const parentEditingMessage =
            "This parent is currently editing their response. " +
            "The child entry cannot be deleted until they have finished. " +
            "Please try again later.";

        await appAlert(
            /currently editing this response/i.test(error.message || "")
                ? parentEditingMessage
                : (error.message || "Unable to delete duplicate."),
            /currently editing this response/i.test(error.message || "")
                ? "Cannot delete response"
                : "Deletion failed",
            "danger"
        );
    }
}

// =========================================================
// BACK TO ADMIN FIXTURES
// =========================================================

async function returnToMatchAdminFixtures() {

    if (matchFixtureRefreshTimer) {
        clearInterval(matchFixtureRefreshTimer);
        matchFixtureRefreshTimer = null;
    }

    await showMatchAvailabilityAdmin();
}


// =========================================================
// COPY PARENT FIXTURE LINK
// =========================================================


async function copyCentralMatchParentLink() {
    try {
        await copyTextToClipboard(MATCH_AVAILABILITY_URL);
        await appAlert("The central parent home link has been copied.", "Link copied", "success");
    } catch (error) {
        console.error("Unable to copy central parent link:", error);
        await appAlert("Unable to copy parent home link.", "Copy failed", "danger");
    }
}

async function copyMatchFixtureLink(fixtureId, parentToken = null) {
    try {
        if (!parentToken) {
            const result = await matchAdminCall("admin_fixtures", {
                action: "detail",
                fixture_id: Number(fixtureId)
            });
            parentToken = result.fixtures?.[0]?.parent_token || null;
        }
        if (!parentToken) {
            await appAlert("The individual fixture link is unavailable. Publish the fixture first.", "Link unavailable", "warning");
            return;
        }
        const fixtureLink = MATCH_AVAILABILITY_URL + "?fixture=" + encodeURIComponent(parentToken);
        await copyTextToClipboard(fixtureLink);
        await appAlert("The direct parent link for this fixture has been copied.", "Fixture link copied", "success");
    } catch (error) {
        console.error("Unable to copy individual fixture link:", error);
        await appAlert(error.message || "Unable to copy fixture link.", "Copy failed", "danger");
    }
}


// =========================================================
// ATTENDANCE INSIGHTS
// =========================================================


let attendanceInsightsRows = [];
let attendanceInsightsPeriod = "this-month";

function attendanceDateKey(date) {
    return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
}

function attendanceStartOfWeek(date) {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return d;
}

function filterAttendanceInsights(period) {
    attendanceInsightsPeriod = period;
    renderAttendanceInsights();
}

function applyAttendanceCustomRange() {
    const from = document.getElementById("attendanceCustomFrom")?.value;
    const to = document.getElementById("attendanceCustomTo")?.value;
    if (!from || !to || from > to) {
        appAlert("Choose a valid start and end date.", "Check date range", "warning");
        return;
    }
    attendanceInsightsPeriod = "custom";
    renderAttendanceInsights(from, to);
}

function renderAttendanceInsights(customFrom = null, customTo = null) {
    const host = document.getElementById("attendanceInsightsContent");
    if (!host || !attendanceInsightsRows.length) return;

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    let from = null, to = attendanceDateKey(today), periodLabel = "All available history";

    if (attendanceInsightsPeriod === "today") {
        from = attendanceDateKey(today);
        periodLabel = "Today";
    } else if (attendanceInsightsPeriod === "this-week") {
        from = attendanceDateKey(attendanceStartOfWeek(today));
        periodLabel = "This week";
    } else if (attendanceInsightsPeriod === "last-week") {
        const monday = attendanceStartOfWeek(today);
        monday.setDate(monday.getDate() - 7);
        const sunday = new Date(monday);
        sunday.setDate(sunday.getDate() + 6);
        from = attendanceDateKey(monday); to = attendanceDateKey(sunday);
        periodLabel = "Last week";
    } else if (attendanceInsightsPeriod === "this-month") {
        from = attendanceDateKey(new Date(today.getFullYear(), today.getMonth(), 1));
        periodLabel = "This month";
    } else if (attendanceInsightsPeriod === "last-month") {
        from = attendanceDateKey(new Date(today.getFullYear(), today.getMonth() - 1, 1));
        to = attendanceDateKey(new Date(today.getFullYear(), today.getMonth(), 0));
        periodLabel = "Last month";
    } else if (attendanceInsightsPeriod === "last-3-months") {
        const d = new Date(today.getFullYear(), today.getMonth() - 2, 1);
        from = attendanceDateKey(d);
        periodLabel = "Last 3 months";
    } else if (attendanceInsightsPeriod === "year-to-date") {
        from = attendanceDateKey(new Date(today.getFullYear(), 0, 1));
        periodLabel = "Year to date";
    } else if (attendanceInsightsPeriod === "custom") {
        from = customFrom || document.getElementById("attendanceCustomFrom")?.value;
        to = customTo || document.getElementById("attendanceCustomTo")?.value || attendanceDateKey(today);
        periodLabel = "Custom dates";
    }

    const rows = attendanceInsightsRows.filter(r => (!from || r.date >= from) && r.date <= to);
    const dateLabel = value => new Date(value + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
    const sum = values => values.reduce((a, b) => a + b, 0);
    const totalPotential = sum(rows.map(r => r.potential));
    const totalPresent = sum(rows.map(r => r.present));
    const totalAbsent = Math.max(0, totalPotential - totalPresent);
    const overallPct = totalPotential ? Math.round(totalPresent / totalPotential * 100) : 0;

    const periods = [
        ["today", "Today"], ["this-week", "This week"], ["last-week", "Last week"],
        ["this-month", "This month"], ["last-month", "Last month"],
        ["last-3-months", "Last 3 months"], ["year-to-date", "Year to date"],
        ["all-time", "All time"]
    ];
    const filters = periods.map(([key, label]) => `<button type="button" class="attendance-filter-btn ${attendanceInsightsPeriod === key ? "active" : ""}" onclick="filterAttendanceInsights('${key}')">${label}</button>`).join("");

    if (!rows.length) {
        host.innerHTML = `
            <div class="attendance-filter-panel">
                <div class="attendance-filter-buttons">${filters}</div>
                <div class="attendance-custom-range">
                    <label>From <input type="date" id="attendanceCustomFrom" value="${customFrom || ""}"></label>
                    <label>To <input type="date" id="attendanceCustomTo" value="${customTo || ""}"></label>
                    <button type="button" class="attendance-custom-apply" onclick="applyAttendanceCustomRange()">Apply</button>
                </div>
            </div>
            <div class="attendance-insights-empty">No attendance registers were recorded for <strong>${periodLabel.toLowerCase()}</strong>.</div>
        `;
        return;
    }

    const groupTotals = {}, weekTotals = {};
    rows.forEach(row => {
        if (!groupTotals[row.group]) groupTotals[row.group] = { potential: 0, present: 0, sessions: 0 };
        groupTotals[row.group].potential += row.potential;
        groupTotals[row.group].present += row.present;
        groupTotals[row.group].sessions++;
        const d = attendanceStartOfWeek(new Date(row.date + "T12:00:00"));
        const key = attendanceDateKey(d);
        if (!weekTotals[key]) weekTotals[key] = { potential: 0, present: 0 };
        weekTotals[key].potential += row.potential;
        weekTotals[key].present += row.present;
    });

    const knownOrder = ["U6", "U7", "U8", "U9", "U10", "U11", "U12"];
    const groupNames = Object.keys(groupTotals).sort((a, b) => {
        const ai = knownOrder.indexOf(a), bi = knownOrder.indexOf(b);
        return ai < 0 && bi < 0 ? a.localeCompare(b) : ai < 0 ? 1 : bi < 0 ? -1 : ai - bi;
    });
    const groupHtml = groupNames.map(name => {
        const item = groupTotals[name], pct = Math.round(item.present / item.potential * 100);
        return `<div class="attendance-group-row">
            <div class="attendance-group-top"><strong>${escapeHTML(name)}</strong><span><b>${pct}%</b><small>${item.present} / ${item.potential}</small></span></div>
            <div class="attendance-progress-track"><div class="attendance-progress-fill" style="width:${Math.min(100, pct)}%"></div></div>
            <div class="attendance-group-foot">${item.sessions} register${item.sessions === 1 ? "" : "s"} recorded</div>
        </div>`;
    }).join("");

    const weeks = Object.entries(weekTotals).sort((a, b) => a[0].localeCompare(b[0])).slice(-8);
    const weekHtml = weeks.map(([week, item], index) => {
        const pct = Math.round(item.present / item.potential * 100);
        const previousItem = index > 0 ? weeks[index - 1][1] : null;
        const previousPct = previousItem
            ? Math.round(previousItem.present / previousItem.potential * 100)
            : null;
        const trend = previousPct === null ? "is-first"
            : pct > previousPct ? "is-up"
            : pct < previousPct ? "is-down"
            : "is-steady";
        const arrow = trend === "is-up" ? "↑"
            : trend === "is-down" ? "↓"
            : trend === "is-steady" ? "→" : "–";
        const end = new Date(week + "T12:00:00"); end.setDate(end.getDate() + 6);
        return `<div class="attendance-week-row">
            <div class="attendance-week-label">${dateLabel(week).replace(/, \\d{4}$/, "")} – ${dateLabel(attendanceDateKey(end)).replace(/, \\d{4}$/, "")}</div>
            <div class="attendance-week-track"><div class="attendance-week-fill" style="width:${Math.min(100, pct)}%"></div></div>
            <strong class="attendance-week-result ${trend}"><span class="attendance-week-arrow" aria-hidden="true">${arrow}</span>${pct}%</strong>
            <small>${item.present}/${item.potential}</small>
        </div>`;
    }).join("");

    const customSelected = attendanceInsightsPeriod === "custom";
    host.innerHTML = `
        <div class="attendance-filter-panel">
            <div class="attendance-filter-caption">SHOWING: <strong>${periodLabel.toUpperCase()}</strong></div>
            <div class="attendance-filter-buttons">${filters}</div>
            <div class="attendance-custom-range ${customSelected ? "is-open" : ""}">
                <label>From <input type="date" id="attendanceCustomFrom" value="${customFrom || (customSelected ? from : "")}"></label>
                <label>To <input type="date" id="attendanceCustomTo" value="${customTo || (customSelected ? to : "")}"></label>
                <button type="button" class="attendance-custom-apply" onclick="applyAttendanceCustomRange()">Apply</button>
            </div>
        </div>
        <section class="attendance-overview">
            <div class="attendance-overview-main"><span>CLUB ATTENDANCE</span><strong>${overallPct}<small>%</small></strong><div>${totalPresent.toLocaleString("en-GB")} present from ${totalPotential.toLocaleString("en-GB")} player places</div></div>
            <div class="attendance-overview-side">
                <div><strong>${totalPresent.toLocaleString("en-GB")}</strong><span>Present</span></div>
                <div><strong>${totalAbsent.toLocaleString("en-GB")}</strong><span>Not present</span></div>
                <div><strong>${rows.length}</strong><span>Registers</span></div>
            </div>
        </section>
        <div class="attendance-insights-section">
            <div class="attendance-section-heading"><h3>By age group</h3><p>Attendance across registers in the selected period</p></div>
            <div class="attendance-groups-list">${groupHtml}</div>
        </div>
        <div class="attendance-insights-section">
            <div class="attendance-section-heading"><h3>Weekly trend</h3><p>Monday–Sunday · up to eight weeks in the selected period</p></div>
            <div class="attendance-week-list">${weekHtml}</div>
        </div>
        <div class="attendance-insights-footnote">Based on saved register snapshots from 1 November 2026. Figures represent player-session attendance, not unique children. Showing ${dateLabel(rows[0].date)} to ${dateLabel(rows[rows.length - 1].date)}.</div>
    `;
}


async function loadAdminAttendanceSnapshot() {
    const percentHost = document.getElementById("adminAttendancePercent");
    const detailHost = document.getElementById("adminAttendanceDetail");
    if (!percentHost || !detailHost || currentRole !== "senior" || !currentSeniorPIN) return;

    try {
        const { data, error } = await supabaseClient.rpc("get_attendance_insights", {
            supplied_code: currentSeniorPIN,
            from_date: "2026-11-01"
        });
        if (error) throw error;

        const rows = Array.isArray(data) ? data : [];
        const totalPotential = rows.reduce((sum, row) => sum + Math.max(0, Number(row.total_players) || 0), 0);
        const totalPresent = rows.reduce((sum, row) => sum + Math.max(0, Number(row.present_count) || 0), 0);
        const totalRegisters = rows.length;
        const percent = totalPotential ? Math.round(totalPresent / totalPotential * 100) : 0;

        percentHost.textContent = totalPotential ? percent + "%" : "—%";
        detailHost.textContent = totalPotential
            ? totalPresent.toLocaleString("en-GB") + " present · " + totalPotential.toLocaleString("en-GB") + " player places · " + totalRegisters.toLocaleString("en-GB") + " registers"
            : "No saved attendance yet";
    } catch (error) {
        console.error("Admin attendance snapshot load failed:", error);
        percentHost.textContent = "—%";
        detailHost.textContent = "Attendance snapshot unavailable";
    }
}


async function loadAdminPeopleSnapshot() {
    const adminHost = document.getElementById("adminPeopleAdminCount");
    const coachHost = document.getElementById("adminPeopleCoachCount");
    const firstAidHost = document.getElementById("adminPeopleFirstAidCount");
    const parentReviewHost = document.getElementById("adminPeopleParentReviewCount");
    const parentVerificationHost = document.getElementById("adminPeopleParentVerificationCount");
    if (!adminHost || !coachHost || !firstAidHost || !currentSeniorPIN) return;

    // Load Club Check-In staff counts independently. Parent Portal failures
    // must never blank these established counts.
    try {
        const { data: users, error } = await supabaseClient.rpc(
            "get_user_access_management",
            {
                current_senior_code: currentSeniorPIN,
                supplied_installation_id: getInstallationID()
            }
        );
        if (error || !Array.isArray(users)) throw error || new Error("Unexpected user access response");

        const activeUsers = users.filter(user => user.active);
        const countRole = role => activeUsers.filter(user =>
            Array.isArray(user.roles) && user.roles.includes(role)
        ).length;

        adminHost.textContent = countRole("admin").toLocaleString("en-GB");
        coachHost.textContent = countRole("coach").toLocaleString("en-GB");
        firstAidHost.textContent = countRole("first_aider").toLocaleString("en-GB");
    } catch (error) {
        console.error("Admin staff counts load failed:", error);
        adminHost.textContent = "—";
        coachHost.textContent = "—";
        firstAidHost.textContent = "—";
    }

    // Parent Portal counts have their own failure boundary.
    if (!parentReviewHost || !parentVerificationHost) return;
    if (!currentAuthSessionToken) {
        console.warn("Parent access counts unavailable: no active Admin session token.");
        parentReviewHost.textContent = "—";
        parentVerificationHost.textContent = "—";
        return;
    }

    try {
        const { data: parentCounts, error: parentCountsError } = await supabaseClient.functions.invoke("manage_parent_governance", {
            body: {
                action: "dashboard_counts",
                session_token: currentAuthSessionToken,
                installation_id: getInstallationID(),
                dashboard_context: "admin"
            }
        });
        if (parentCountsError || !parentCounts?.success) {
            throw parentCountsError || new Error(parentCounts?.error || "Parent counts unavailable");
        }
        parentReviewHost.textContent = Number(parentCounts.pending_review ?? 0).toLocaleString("en-GB");
        parentVerificationHost.textContent = Number(parentCounts.pending_verification ?? 0).toLocaleString("en-GB");
    } catch (error) {
        console.error("Parent access counts load failed:", error);
        parentReviewHost.textContent = "—";
        parentVerificationHost.textContent = "—";
    }
}

async function showAttendanceInsights(initialPeriod = "this-month") {
    if (currentRole !== "senior" || !currentSeniorPIN) {
        await appAlert("Admin access is required to view attendance insights.", "Access denied", "warning");
        return;
    }

    renderShell(`
        <div class="card attendance-insights-page">
            <button class="back-button" onclick="showSeniorDashboard()">← Back to Dashboard</button>
            <div class="attendance-insights-heading">
                <div>
                    <div class="attendance-insights-eyebrow">CLUB PERFORMANCE</div>
                    <h2>Attendance Insights</h2>
                    <div class="subtitle">Explore attendance across the club over time.</div>
                </div>
            </div>
            <div id="attendanceInsightsContent"><div class="info-box">Loading attendance history…</div></div>
        </div>
    `);

    const host = document.getElementById("attendanceInsightsContent");
    if (!host) return;
    try {
        const { data, error } = await supabaseClient.rpc("get_attendance_insights", {
            supplied_code: currentSeniorPIN,
            from_date: "2026-11-01"
        });
        if (error) throw error;
        attendanceInsightsRows = (Array.isArray(data) ? data : []).map(row => ({
            date: String(row.register_date).slice(0, 10),
            group: String(row.age_group || "Other"),
            potential: Math.max(0, Number(row.total_players) || 0),
            present: Math.max(0, Number(row.present_count) || 0)
        })).filter(row => row.date && row.potential > 0).sort((a, b) => a.date.localeCompare(b.date));
        if (!attendanceInsightsRows.length) {
            host.innerHTML = '<div class="info-box">There is no saved attendance history from November 2026 onwards yet.</div>';
            return;
        }
        attendanceInsightsPeriod = ["all-time", "this-month"].includes(initialPeriod) ? initialPeriod : "this-month";
        renderAttendanceInsights();
    } catch (error) {
        console.error("Attendance insights load failed:", error);
        host.innerHTML = '<div class="info-box warning-box">Attendance history could not be loaded. Please try again.</div>';
    }
}
