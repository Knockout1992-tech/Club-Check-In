/* =========================================================
   SYSTEM ADMIN / RETENTION MANAGEMENT
   Separate from the existing Senior PIN.
   ========================================================= */
let currentSystemAdminPIN = null;
let systemAdminExpiresAt = 0;
let retentionAdminData = null;
let systemAdminAuditEntries = [];
let systemAdminAuditCursor = null;
let systemAdminAuditCursorHistory = [];
let systemAdminAuditHasMore = false;
let systemAdminAuditAllEntries = null;
let systemAdminAuditAllLoading = false;
let systemAdminAuditAllPromise = null;

function requireSystemAdminSession() {
    if (!currentSystemAdminPIN || Date.now() > systemAdminExpiresAt) {
        currentSystemAdminPIN = null;
        systemAdminExpiresAt = 0;
        retentionAdminData = null;
        showSystemAdminLogin();
        return false;
    }
    return true;
}

function getFirstAiderManagementCredential() {
    return currentRole === "first_aider" ? currentAuthSessionToken : currentSystemAdminPIN;
}

function requireFirstAiderManagementSession() {
    if (currentRole === "first_aider") {
        if (currentAuthSessionToken && currentUserRoles.includes("first_aider")) return true;
        appAlert("Your First Aider session has expired. Please sign in again.", "Session expired", "warning");
        showWelcome();
        return false;
    }
    return requireSystemAdminSession();
}

function closeSystemAdmin() {
    currentSystemAdminPIN = null;
    systemAdminExpiresAt = 0;
    retentionAdminData = null;
    showSeniorDashboard();
}

function showSystemAdminLogin() {
    if (currentRole !== "senior" || !currentSeniorPIN) {
        appAlert("Please sign in with the existing Admin PIN first.", "Admin access required", "warning");
        return;
    }
    currentSystemAdminPIN = null;
    systemAdminExpiresAt = 0;
    renderShell(`
        <div class="card pin-card">
            <button class="back-button" onclick="showSeniorDashboard()">← Admin Dashboard</button>
            <h2>System Admin</h2>
            <div class="subtitle">Enter the separate System Admin PIN to access retention and system controls.</div>
            <form onsubmit="event.preventDefault(); unlockSystemAdmin();">
                <input id="systemAdminPinInput" class="pin-input" type="password"
                    inputmode="numeric" maxlength="4" autocomplete="off" required
                    placeholder="System Admin PIN">
                <div id="systemAdminPinError" class="error"></div>
                <button class="primary-button" type="submit">Unlock System Admin</button>
            </form>
        </div>`);
    document.getElementById("systemAdminPinInput").focus();
}

async function unlockSystemAdmin() {
    const input = document.getElementById("systemAdminPinInput");
    const errorBox = document.getElementById("systemAdminPinError");
    const pin = input?.value || "";
    errorBox.textContent = "";
    if (!/^\d{4}$/.test(pin)) {
        errorBox.textContent = "Enter your System Admin PIN.";
        return;
    }
    const { data, error } = await supabaseClient.rpc("get_retention_admin_data", {
        system_admin_pin: pin
    });
    if (error || !data) {
        errorBox.textContent = error?.message?.includes("locked")
            ? "System Admin access is temporarily locked. Try again later."
            : "System Admin PIN incorrect.";
        input.value = "";
        return;
    }
    currentSystemAdminPIN = pin;
    systemAdminExpiresAt = Date.now() + 10 * 60 * 1000;
    retentionAdminData = data;
    if (data.must_change_pin) {
        showSystemAdminChangePin(true);
        return;
    }
    showRetentionAdmin();
}

function showSystemAdminChangePin(required = false) {
    if (!currentSystemAdminPIN) return showSystemAdminLogin();
    renderShell(`
        <div class="card pin-card">
            ${required ? "" : '<button class="back-button" onclick="showRetentionAdmin()">← System Admin</button>'}
            <h2>Change System Admin PIN</h2>
            <div class="subtitle">${required ? "Your temporary setup PIN must be changed before using System Admin controls." : "Choose a new private PIN for System Admin access."}</div>
            <form onsubmit="event.preventDefault(); saveSystemAdminPin();">
                <input id="newSystemAdminPin" class="pin-input" type="password" inputmode="numeric"
                    maxlength="4" minlength="4" autocomplete="new-password" placeholder="New 4-digit PIN" required>
                <input id="confirmSystemAdminPin" class="pin-input" type="password" inputmode="numeric"
                    maxlength="4" minlength="4" autocomplete="new-password" placeholder="Confirm new PIN" required>
                <div id="changeSystemAdminPinError" class="error"></div>
                <button class="primary-button" type="submit">Save New PIN</button>
            </form>
        </div>`);
}

async function saveSystemAdminPin() {
    const next = document.getElementById("newSystemAdminPin").value;
    const confirm = document.getElementById("confirmSystemAdminPin").value;
    const box = document.getElementById("changeSystemAdminPinError");
    box.textContent = "";
    if (next !== confirm) { box.textContent = "The PIN entries do not match."; return; }
    if (!/^\d{4}$/.test(next)) { box.textContent = "Use exactly 4 digits."; return; }
    const { data, error } = await supabaseClient.rpc("change_system_admin_pin", {
        current_system_admin_pin: currentSystemAdminPIN,
        new_system_admin_pin: next
    });
    if (error || data !== true) { box.textContent = error?.message || "Unable to change PIN."; return; }
    currentSystemAdminPIN = next;
    systemAdminExpiresAt = Date.now() + 10 * 60 * 1000;
    await appAlert("System Admin PIN changed successfully.", "PIN updated", "success");
    const refreshed = await supabaseClient.rpc("get_retention_admin_data", { system_admin_pin: currentSystemAdminPIN });
    if (refreshed.error || !refreshed.data) { closeSystemAdmin(); return; }
    retentionAdminData = refreshed.data;
    showRetentionAdmin();
}


function retentionFriendlyDate(value) {
    if (!value) return "Date not recorded";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat("en-GB", {day:"numeric",month:"long",year:"numeric",hour:"2-digit",minute:"2-digit"}).format(date);
}
function retentionFriendlyStatus(value) {
    const v=String(value||"").toLowerCase();
    if (["succeeded","success","completed"].includes(v)) return "Completed successfully";
    if (["failed","error"].includes(v)) return "Could not be completed";
    if (["running","started"].includes(v)) return "In progress";
    return v ? v.replace(/[_-]+/g," ").replace(/\b\w/g,c=>c.toUpperCase()) : "Status not recorded";
}
function retentionFriendlyMode(value) {
    const v=String(value||"").toLowerCase();
    if(v==="dry_run") return "Preview check";
    if(v==="scheduled") return "Scheduled check";
    if(v==="enforcement") return "Automatic removal";
    return v.replace(/[_-]+/g," ") || "System check";
}
function retentionHumanLabel(value) {
    return String(value||"").replace(/[_-]+/g," ").replace(/\b\w/g,c=>c.toUpperCase());
}
function retentionPolicyDescription(p) {
    const key=String(p.policy_key||"").toLowerCase()+" "+String(p.record_type||"").toLowerCase();
    const action=String(p.action||"").toLowerCase();
    if(/archiv/.test(key)) return "Automatically anonymise archived player details after the configured number of completed seasons. Player IDs and attendance history remain linked.";
    if(/attendance/.test(key)) return "Remove individual attendance records after the period shown. Season totals and attendance history are kept";
    if(/cancel/.test(key)) return "Keep responses for cancelled matches for the period shown, then remove those responses";
    if(/invitation|invite/.test(key)) return "Remove an invitation after it has been accepted, cancelled or expired";
    if(/availability|match.response/.test(key)) return "Keep match availability responses for the period shown after the fixture date, then remove the responses";
    if(/parent|family|account.link/.test(key)) return "After the configured inactivity period, disable parent accounts for the review period shown. Accounts are only deleted after that review period, with active holds and family-sharing safeguards respected. Successful availability updates and family-sharing changes reset the activity clock; sign-in and failed PIN attempts do not.";
    if(/pdm_case_records/.test(key)) return "Anonymise identifying case details after the configured period from closure. Keep a minimal non-identifying record of the request and its handling; open cases and active holds are excluded.";
    if(/parent_portal_security_audit/.test(key)) return "Keep Parent Portal security and access audit events for the configured period, then automatically delete them. PINs, PIN hashes and authentication tokens must never be recorded.";
    if(/security|audit|log/.test(key)) return "Keep club security records for the period shown, then remove them. Supplier-held records follow the supplier's own settings";
    if(action==="anonymise") return "Remove personal details after the period shown while keeping the remaining record";
    if(action==="review") return "An administrator must check these records before they are removed. They will not be removed automatically";
    if(action==="external") return "These records are managed by the external service and are not removed by this app";
    return "Keep these records for the period shown before the stated action can take place";
}
function retentionSummaryRows(obj,prefix) {
    const rows=[];
    if(!obj||typeof obj!=="object") return rows;
    Object.entries(obj).forEach(([key,val])=>{
        const label=(prefix?prefix+" ":"")+key.replace(/[_-]+/g," ");
        if(typeof val==="number"&&Number.isFinite(val)){if(val>0)rows.push({label:label,value:val});}
        else if(val&&typeof val==="object") rows.push(...retentionSummaryRows(val,label));
    });
    return rows;
}
function renderRetentionRunSummary(summary,mode) {
    summary=summary&&typeof summary==="object"?summary:{};
    const preview=String(mode||"").toLowerCase()==="dry_run";
    const categories=[
        ["Attendance records","attendance_checked"],
        ["Match availability responses","match_availability_checked"],
        ["Cancelled fixture responses","cancelled_responses_checked"],
        ["Invitation tokens","invitation_rows_checked"],
        ["Security logs","security_logs_checked"],
        ["Parent Portal security & access audit","parent_portal_security_audit_checked"],
        ["Parent accounts entering review","parent_accounts_for_review"],
        ["Parent accounts disabled for review","parent_accounts_disabled_for_review"],
        ["Parent accounts due for deletion","inactive_parent_accounts_checked"],
        ["Personal data request cases due for anonymisation","pdm_case_records_checked"],
        ["Archived player records","archived_players_eligible"]
    ];
    const rows=categories.map(([label,key])=>{
        const count=Number(summary[key]??0);
        return '<div class="retention-result-row"><span>'+escapeHTML(label)+'</span><strong>'+count.toLocaleString("en-GB")+'</strong></div>';
    }).join("");
    return '<style>.retention-preview-heading{display:flex;flex-direction:column;gap:5px;margin-bottom:14px;padding-bottom:12px;border-bottom:1px solid var(--border,#ddd)}.retention-preview-heading span{font-size:13px;opacity:.75}.retention-result-grid{display:grid;grid-template-columns:1fr;gap:0;margin-top:10px}.retention-result-row{display:flex;justify-content:space-between;align-items:center;gap:16px;padding:10px 2px;border-bottom:1px solid var(--border,#ddd)}.retention-result-row:last-child{border-bottom:0}.retention-result-row strong{font-variant-numeric:tabular-nums;min-width:34px;text-align:right}</style>'+
      '<div class="retention-result-grid">'+rows+'</div>'+
      '<p class="retention-no-changes">'+(preview?"Preview only — no records were changed or deleted.":"Record changes are shown in the run details.")+'</p>';
}
const systemAdminDashboardStyles = `<style>
.system-admin-home{max-width:920px;margin:0 auto;padding:clamp(14px,3vw,26px)}
.system-admin-hero{position:relative;display:flex;align-items:flex-end;justify-content:space-between;gap:16px;overflow:hidden;margin:4px 0 22px;padding:24px;border:1px solid #292929;border-radius:19px;background:linear-gradient(135deg,#171717 0%,#292929 100%);color:#fff;box-shadow:0 8px 20px rgba(0,0,0,.12)}
.system-admin-hero:after{content:"";position:absolute;right:-45px;top:-76px;width:190px;height:190px;border:1px solid rgba(255,255,255,.08);border-radius:50%;box-shadow:0 0 0 22px rgba(255,255,255,.025),0 0 0 48px rgba(255,255,255,.018);pointer-events:none}
.system-admin-hero-copy,.system-admin-pin-button{position:relative;z-index:1}
.system-admin-kicker,.system-admin-section-kicker{display:block;font-size:9px;font-weight:850;letter-spacing:1.35px;color:#aaa}
.system-admin-hero h2{margin:8px 0 5px;color:#fff;font-size:28px;line-height:1.05;font-weight:850;letter-spacing:-.6px}
.system-admin-hero p{margin:0;color:#c5c5c5;font-size:12px}
.system-admin-pin-button{flex:0 0 auto;padding:10px 13px;border:1px solid #555;border-radius:10px;background:#333;color:#fff;font-size:11px;font-weight:750}
.system-admin-pin-button span{margin-left:8px}
.system-admin-home .system-admin-section{margin:18px 0 0;padding:18px;border:1px solid #e1e1e1;border-radius:16px;background:#fff;box-shadow:0 3px 10px rgba(0,0,0,.035)}
.system-admin-section-heading{margin:0 0 15px}
.system-admin-section-kicker{color:#858585}
.system-admin-section-heading h3{margin:5px 0 3px;font-size:17px;color:#222}
.system-admin-section-heading p{margin:0;color:#888;font-size:11px;line-height:1.45}
.system-admin-tools{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:11px}
.system-admin-tool{display:flex;flex-direction:column;align-items:flex-start;gap:10px;min-width:0;padding:15px;border:1px solid #e5e5e5;border-radius:13px;background:#fafafa}
.system-admin-tool:first-child{grid-column:1/-1}
.system-admin-tool-icon{display:grid;place-items:center;width:38px;height:38px;border:1px solid #e2e2e2;border-radius:11px;background:#f0f0f0;color:#292929}
.system-admin-tool-icon svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.system-admin-tool-copy{flex:1;min-width:0}
.system-admin-tool-copy strong{display:block;font-size:14px;color:#222}
.system-admin-tool-copy p{font-size:11px;line-height:1.5;margin:5px 0 0;color:#777}
.system-admin-tool button{width:100%;min-height:40px;margin-top:auto;display:flex;align-items:center;justify-content:center;gap:7px}
.system-admin-tool-danger{border-color:#eadada;background:#fffafa}
.system-admin-tool-danger .system-admin-tool-icon{border-color:#eadada;background:#f8eeee;color:#9b3434}
.system-admin-home .admin-collapse{margin:10px 0;border:1px solid #e1e1e1;border-radius:11px;overflow:hidden;background:#fff}
.system-admin-home .admin-collapse>summary{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 15px;font-weight:700;cursor:pointer;list-style:none}
.system-admin-home .admin-collapse>summary::-webkit-details-marker{display:none}
.system-admin-home .admin-collapse>summary:after{content:"+";font-size:20px;font-weight:400;opacity:.65}
.system-admin-home .admin-collapse[open]>summary:after{content:"−"}
.system-admin-home .admin-collapse>summary span{display:block;margin-left:auto;text-align:right;font-size:12px;font-weight:400;opacity:.65}
.system-admin-home .admin-collapse-body{padding:0 14px 15px}
.system-admin-home .retention-policy-editor-grid{grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr))}
.system-admin-home .retention-policy-list{display:grid;gap:9px}
.system-admin-home .retention-policy{margin:0}
.system-admin-home .retention-history{padding:12px 0;border-bottom:1px solid #e5e5e5}
.system-admin-home .retention-history:last-child{border-bottom:0}
@media(max-width:560px){
 .system-admin-home{padding:12px}
 .system-admin-hero{align-items:flex-start;flex-direction:column;padding:19px;gap:14px}
 .system-admin-hero h2{font-size:25px}
 .system-admin-pin-button{align-self:flex-start}
 .system-admin-home .system-admin-section{padding:13px}
 .system-admin-tools{grid-template-columns:1fr}
 .system-admin-tool:first-child{grid-column:auto}
 .system-admin-tool{display:grid;grid-template-columns:38px minmax(0,1fr);column-gap:11px;align-items:center;padding:13px}
 .system-admin-tool-icon{grid-row:1;grid-column:1}
 .system-admin-tool-copy{grid-row:1;grid-column:2}
 .system-admin-tool button{grid-column:1/-1}
 .system-admin-home .admin-collapse>summary{align-items:flex-start;flex-wrap:wrap}
 .system-admin-home .admin-collapse>summary span{width:100%;margin:0;text-align:left}
}

/* System Admin — compact app-style bottom navigation */
.system-admin-nav{position:sticky;bottom:0;z-index:5;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;margin:20px -1px -1px;padding:9px 8px calc(9px + env(safe-area-inset-bottom,0px));border:1px solid #dedede;border-radius:15px;background:rgba(255,255,255,.96);box-shadow:0 -5px 18px rgba(0,0,0,.07);backdrop-filter:blur(12px)}
.system-admin-nav button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;min-height:54px;padding:7px 4px;border:1px solid transparent;border-radius:11px;background:transparent;color:#777;font-size:10px;font-weight:750}
.system-admin-nav button svg{width:19px;height:19px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.system-admin-nav button.is-active{border-color:#dedede;background:#242424;color:#fff}
/* Dedicated System Admin notification workspace — use the existing navy/blue system identity. */
.system-admin-home .system-admin-nav button{font-size:9px;letter-spacing:-.15px}
.system-admin-home .system-admin-area[data-system-admin-area="notifications"]>.coach-app-footer{display:flex;justify-content:flex-end;margin:0 0 12px;padding:0}
.system-admin-home .role-push-notification-control .coach-notification-toggle{min-height:42px;padding:9px 13px;border:1px solid #315c79;border-radius:10px;background:linear-gradient(125deg,#102b43,#17496b);color:#fff;box-shadow:0 3px 9px rgba(16,43,67,.16)}
.system-admin-home .role-push-notification-control .coach-notification-toggle>span{color:#d8e8f2}
.system-admin-home .role-push-notification-control .coach-notification-toggle strong{color:#fff}
.system-admin-home .role-push-notification-control .coach-notification-dot{background:#9ed8f0;box-shadow:0 0 0 3px rgba(158,216,240,.16)}

.system-admin-home .notification-management .notification-config-container,
.system-admin-home .notification-management .fa-section,
.system-admin-home .notification-management .notification-category{border-color:#d5e2eb!important;background:linear-gradient(145deg,#fff,#f2f7fa)!important;box-shadow:0 3px 10px rgba(20,48,72,.035)!important}
.system-admin-home .notification-management .notification-config-heading{border-color:#dce6ed!important}
.system-admin-home .notification-management .notification-config-heading strong,
.system-admin-home .notification-management .fa-section-heading h3,
.system-admin-home .notification-management .notification-global-launch h3,
.system-admin-home .notification-management .notification-rule-row-copy strong{color:#1b3e57!important}
.system-admin-home .notification-management .notification-config-heading p,
.system-admin-home .notification-management .fa-section-heading p,
.system-admin-home .notification-management .notification-global-launch p,
.system-admin-home .notification-management .notification-rule-row-copy small{color:#60798b!important}
.system-admin-home .notification-management .notification-global-launch,
.system-admin-home .notification-management .notification-category-heading{border-color:#d5e2eb!important;background:linear-gradient(120deg,#edf5fa,#fff)!important}
.system-admin-home .notification-management .notification-global-launch .fa-hero-kicker,
.system-admin-home .notification-management .fa-hero-kicker{color:#397fa5!important}
.system-admin-home .notification-management .notification-rule-row{border-color:#d8e5ed!important;background:#fff!important;color:#25465d!important}
.system-admin-home .notification-management .notification-rule-row:hover,
.system-admin-home .notification-management .notification-category[open] .notification-category-heading{background:#edf5fa!important}
.system-admin-home .notification-management .notification-rule-row-status.is-enabled{background:#e6f1f7!important;color:#1e5d7e!important}
.system-admin-home .notification-management .notification-rule-row-status.is-disabled{background:#f8eeee!important;color:#8a4141!important}
.system-admin-home .notification-management .notification-filter-label{color:#35566d!important}
.system-admin-home .notification-management select{border-color:#cbdbe6!important;border-radius:8px!important;background:#fff!important;color:#203f56!important}
.system-admin-home .notification-management .notification-capability-note{border-color:#d5e2eb!important;background:#f0f6fa!important;color:#60798b!important}
.system-admin-home .notification-global-dialog .system-admin-audit-heading{background:linear-gradient(125deg,#102b43,#17496b)!important;border-bottom-color:#315c79!important}
.system-admin-home .notification-global-dialog .system-admin-kicker{color:#9ed8f0!important}
.system-admin-home .notification-global-dialog .notification-global-field{border-color:#d8e3ec!important;color:#294b65!important}
.system-admin-home .notification-global-dialog .notification-global-field>label,
.system-admin-home .notification-global-dialog .notification-global-label{color:#294b65!important}
.system-admin-home .notification-global-dialog .notification-capability-note{border-color:#d8e5ed!important;background:#edf4f9!important;color:#60788a!important}
.system-admin-history-grid{display:grid;grid-template-columns:1fr;gap:11px}
.system-admin-history-card{margin:0!important;padding:0!important;border:1px solid #e1e5eb!important;border-radius:14px!important;background:linear-gradient(145deg,#fff 0%,#f7f9fc 100%)!important;overflow:hidden}
.system-admin-history-card>summary{display:grid;grid-template-columns:42px minmax(0,1fr) auto;align-items:center;gap:12px;padding:14px;cursor:pointer;list-style:none}
.system-admin-history-card>summary::-webkit-details-marker{display:none}
.system-admin-history-icon{display:grid;place-items:center;width:40px;height:40px;border:1px solid #dce4ef;border-radius:12px;background:#edf3fb;color:#294d78}
.system-admin-history-icon svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.system-admin-history-copy{min-width:0}
.system-admin-history-copy strong,.system-admin-history-copy small,.system-admin-history-meta small{display:block}
.system-admin-history-copy strong{font-size:13px;color:#202b39}
.system-admin-history-copy small{margin-top:4px;font-size:10px;line-height:1.4;color:#778292}
.system-admin-history-meta{text-align:right;white-space:nowrap}
.system-admin-history-meta>strong{display:block;font-size:18px;line-height:1.1;color:#263f60;font-variant-numeric:tabular-nums}
.system-admin-history-meta>small{margin-top:2px;font-size:9px;color:#8792a0}
.system-admin-history-action{display:block;margin-top:6px;font-size:10px;font-weight:750;color:#315d8d}
.system-admin-history-action b{font-size:15px;margin-left:3px}
.system-admin-history-card[open]>summary{border-bottom:1px solid #e6eaf0;background:#f5f8fc}
.system-admin-history-card>.fa-catalogue-list{padding:3px 14px 10px}
.system-admin-history-card .fa-catalogue-row{padding:11px 2px;border-bottom:1px solid #edf0f4}
.system-admin-history-card .fa-catalogue-row:last-child{border-bottom:0}
.system-admin-audit-launch{position:relative;border-color:#d9e2ee!important;background:linear-gradient(145deg,#fff 0%,#f5f8fc 100%)!important}
.system-admin-audit-launch .system-admin-tool-icon{background:#eaf1fa;border-color:#d7e2f0;color:#294d78}
@media(max-width:420px){.system-admin-history-card>summary{grid-template-columns:38px minmax(0,1fr);gap:10px}.system-admin-history-icon{width:36px;height:36px}.system-admin-history-meta{grid-column:2;display:flex;align-items:center;gap:8px;text-align:left}.system-admin-history-meta>strong,.system-admin-history-meta>small{display:inline;margin:0}.system-admin-history-action{margin:0 0 0 auto}}
.system-admin-home [data-system-admin-panel][hidden]{display:none!important}
@media(max-width:560px){.system-admin-nav{margin:16px -1px -1px;gap:4px}.system-admin-nav button{min-height:51px;font-size:9px}}

/* System Admin visual system — one consistent navy/blue application language */
.system-admin-home{box-sizing:border-box;background:#f2f6fa!important;border:1px solid #d8e3ed!important;border-radius:20px!important;color:#203447!important;box-shadow:0 10px 30px rgba(20,48,72,.08)!important}
.system-admin-home .system-admin-hero{background:linear-gradient(125deg,#102b43 0%,#17496b 62%,#236b91 100%);border:1px solid #173e5b;border-radius:18px;box-shadow:0 9px 22px rgba(16,43,67,.18)}
.system-admin-home .system-admin-kicker{color:#a9c9df}
.system-admin-home .system-admin-hero p{color:#d2e1ec}
.system-admin-home .system-admin-pin-button{border-color:rgba(255,255,255,.24);background:rgba(255,255,255,.12);color:#fff}
.system-admin-home .system-admin-pin-button:hover{background:rgba(255,255,255,.2)}
.system-admin-home .system-admin-area{min-width:0}.system-admin-area[hidden]{display:none!important}
.system-admin-home .system-admin-area>.system-admin-section-heading{padding:4px 2px 12px;margin:0 0 12px}
.system-admin-home .system-admin-area>.system-admin-section-heading .system-admin-section-kicker{color:#39769c}
.system-admin-home .system-admin-area>.system-admin-section-heading h3{color:#17364e;font-size:21px;letter-spacing:-.35px}
.system-admin-home .system-admin-area>.system-admin-section-heading p{color:#657b8d;font-size:12px}
.system-admin-home .system-admin-section{margin:12px 0 0;padding:17px;border:1px solid #dce6ee;border-radius:16px;background:linear-gradient(145deg,#fff 0%,#f8fbfd 100%);box-shadow:0 4px 14px rgba(20,48,72,.045)}
.system-admin-home .system-admin-section-heading h3{color:#1b3b54}
.system-admin-home .system-admin-section-heading p{color:#6b8090}
.system-admin-home .system-admin-section-kicker{color:#4381a5}
.system-admin-home .system-admin-tool{border-color:#dbe5ed;border-radius:14px;background:linear-gradient(145deg,#fff 0%,#f5f9fc 100%);box-shadow:0 3px 10px rgba(20,48,72,.035)}
.system-admin-home .system-admin-tool-icon{border-color:#d5e3ed;background:#eaf3f8;color:#1d6287}
.system-admin-home .system-admin-tool-copy strong{color:#1d3b52}
.system-admin-home .system-admin-tool-copy p{color:#687e8e}
.system-admin-home .system-admin-tool-danger{border-color:#ead8d7;background:#fff9f8}
.system-admin-home .system-admin-tool-danger .system-admin-tool-icon{border-color:#ead8d7;background:#f8e9e8;color:#a13d3a}
.system-admin-home .system-admin-nav{border-color:#cbdbe7;background:rgba(247,251,254,.97);box-shadow:0 -6px 20px rgba(17,50,76,.12)}
.system-admin-home .system-admin-nav button{color:#587184}
.system-admin-home .system-admin-nav button svg{color:inherit}
.system-admin-home .system-admin-nav button.is-active{border-color:#1d5275;background:linear-gradient(135deg,#143a58,#21658a);color:#fff;box-shadow:0 3px 9px rgba(20,58,88,.2)}
.system-admin-home .admin-collapse{border-color:#dce6ee;background:#fff}
.system-admin-home .admin-collapse>summary{color:#24445b}
.system-admin-home .system-admin-history-card{border-color:#d6e3ec!important;background:linear-gradient(145deg,#fff 0%,#f4f8fb 100%)!important}
.system-admin-home .system-admin-history-icon{border-color:#d1e2ed;background:#e8f2f8;color:#1c6388}
.system-admin-home .system-admin-history-copy strong{color:#1d3b52}
.system-admin-home .system-admin-history-meta>strong{color:#1d5275}
.system-admin-home .system-admin-history-action{color:#236b91}
.system-admin-home .system-admin-history-card[open]>summary{border-color:#d8e5ed;background:#edf5fa}
.system-admin-home .system-admin-audit-launch{border-color:#cddfe9!important;background:linear-gradient(145deg,#fff 0%,#f1f7fb 100%)!important}

/* Security workspace: align all existing panels with the same blue palette */
.system-admin-home .privacy-suite{color:#203447}
.system-admin-home .privacy-suite .pgc-intro,
.system-admin-home .privacy-suite .pgc-stat,
.system-admin-home .privacy-suite .ps-stat,
.system-admin-home .privacy-suite .pgc-card{border-color:#dbe5ed;background:linear-gradient(145deg,#fff 0%,#f5f9fc 100%);color:#203447}
.system-admin-home .privacy-suite .pgc-intro h3,
.system-admin-home .privacy-suite .pgc-card h4{color:#1c3d56}
.system-admin-home .privacy-suite .pgc-intro,
.system-admin-home .privacy-suite .pgc-card p,
.system-admin-home .privacy-suite .pgc-stat span,
.system-admin-home .privacy-suite .ps-stat span{color:#657d8e}
.system-admin-home .privacy-suite .pgc-stat strong,
.system-admin-home .privacy-suite .ps-stat strong{color:#1b4e70}
.system-admin-home .privacy-suite .pgc-command-hero,
.system-admin-home .privacy-suite .pgc-dashboard-intro{border-color:#163d5a;background:linear-gradient(125deg,#102b43 0%,#17496b 62%,#236b91 100%);color:#fff}
.system-admin-home .privacy-suite .pgc-command-hero h3,
.system-admin-home .privacy-suite .pgc-dashboard-intro h3{color:#fff}
.system-admin-home .privacy-suite .pgc-command-hero p,
.system-admin-home .privacy-suite .pgc-dashboard-intro p{color:#d2e1ec}
.system-admin-home .privacy-suite .pgc-command-hero .pgc-dashboard-eyebrow,
.system-admin-home .privacy-suite .pgc-dashboard-intro .pgc-dashboard-eyebrow{color:#a9c9df}
.system-admin-home .privacy-suite .pgc-workflow-card,
.system-admin-home .privacy-suite .pgc-security-card,
.system-admin-home .privacy-suite .pgc-record-row{border-color:#d5e2eb;background:linear-gradient(145deg,#fff 0%,#f3f8fb 100%);color:#203447}
.system-admin-home .privacy-suite .pgc-workflow-card>strong,
.system-admin-home .privacy-suite .pgc-security-card-copy strong,
.system-admin-home .privacy-suite .pgc-record-row strong{color:#1b3e57}
.system-admin-home .privacy-suite .pgc-workflow-copy,
.system-admin-home .privacy-suite .pgc-security-card-copy small,
.system-admin-home .privacy-suite .pgc-record-row small{color:#657d8e}
.system-admin-home .privacy-suite .pgc-workflow-action,
.system-admin-home .privacy-suite .pgc-security-card-action{color:#1e668c}
.system-admin-home .privacy-suite .pgc-workflow-icon,
.system-admin-home .privacy-suite .pgc-security-card-icon,
.system-admin-home .privacy-suite .pgc-record-icon{background:#e8f2f8;color:#1e668c;border-color:#d1e2ed}
.system-admin-home .privacy-suite .pgc-essential-metric,
.system-admin-home .privacy-suite .pgc-essential-run{border-color:#d5e2eb;background:linear-gradient(145deg,#fff,#f0f6fa)}
.system-admin-home .privacy-suite .pgc-essential-metric strong,
.system-admin-home .privacy-suite .pgc-essential-run strong{color:#1b4e70}
.system-admin-home .privacy-suite .pgc-essential-rule{border-color:#e0e9ef;background:#fff}
.system-admin-home .privacy-suite .pgc-essential-rule strong{color:#25475e}
.system-admin-home .privacy-suite .pgc-dashboard-status{border-color:#d5e2eb;background:#f0f6fa;color:#547083}
.system-admin-home .privacy-suite .pgc-attention{border-color:#d5e2eb}
.system-admin-home .privacy-suite .pgc-attention-head{border-color:#dce6ed;background:#f2f7fa}
.system-admin-home .privacy-suite .pgc-attention-head h3{color:#1b3e57}
.system-admin-home .privacy-suite .pgc-note{border-color:#d5e2eb;border-left-color:#397fa5;background:#f3f8fb;color:#536d7f}

/* Configure and Activity use the same surface, border and typography treatment */
.system-admin-home .notification-management .fa-section,
.system-admin-home #notification-history-content .system-admin-history-card{border-color:#d5e2eb}
.system-admin-home .notification-management .fa-summary-card{border:1px solid #d8e4ec;border-radius:12px;background:linear-gradient(145deg,#fff,#f2f7fa);color:#1d3e56}
.system-admin-home .notification-management .fa-summary-card strong{color:#1b5275}
.system-admin-home .notification-management .notification-rule-row{border-color:#e0e9ef;background:#fff;color:#25465d}
.system-admin-home .notification-management .notification-rule-row:hover{background:#f1f7fa}
.system-admin-home .notification-management .notification-global-settings{border-color:#d5e2eb;background:#f8fbfd}
.system-admin-home #system-admin-ideas-content{color:#203447}
.system-admin-home #system-admin-ideas-content button{border-radius:9px}
.system-admin-home #system-admin-ideas-content input,
.system-admin-home #system-admin-ideas-content select,
.system-admin-home #system-admin-ideas-content textarea{border-color:#cfdae3;border-radius:9px}
@media(max-width:560px){
 .system-admin-home{padding:12px}
 .system-admin-home .system-admin-area>.system-admin-section-heading h3{font-size:19px}
 .system-admin-home .system-admin-section{padding:13px}
 .system-admin-home .system-admin-nav{padding-left:5px;padding-right:5px}
 .system-admin-home .system-admin-nav button{letter-spacing:-.15px}
}
</style>`;


function showRetentionAdmin() {
    if (!requireSystemAdminSession() || !retentionAdminData) return;
    const policies=retentionAdminData.policies||[], runs=retentionAdminData.runs||[], changes=retentionAdminData.changes||[];
    const activeRetentionPolicies=policies.filter(policy=>policy.enabled===true);
    const latestRetentionRun=runs.filter(run=>String(run.run_mode||"").toLowerCase()!=="dry_run")
        .sort((a,b)=>new Date(b.completed_at||b.started_at||0)-new Date(a.completed_at||a.started_at||0))[0]||null;
    const retentionRunState=!latestRetentionRun||!latestRetentionRun.completed_at?"NOT VERIFIED":
        /fail|error|cancel|abort/i.test(String(latestRetentionRun.status||""))?"ATTENTION":
        /complete|success|succeed/i.test(String(latestRetentionRun.status||""))?"VERIFIED":"NOT VERIFIED";
    renderShell(
      '<div class="card retention-admin system-admin-home">'+systemAdminDashboardStyles+'<style>.system-admin-page-hero{position:relative;display:flex;align-items:center;gap:14px;margin:4px 0 18px;padding:20px 21px;border:1px solid #b9d0e2;border-radius:17px;background:linear-gradient(125deg,#102b43 0%,#17496b 68%,#236b91 100%);color:#f5fbff;box-shadow:0 8px 20px rgba(20,48,72,.12)}.system-admin-page-hero:after{content:"";position:absolute;right:-35px;top:-60px;width:150px;height:150px;border:1px solid rgba(255,255,255,.13);border-radius:50%;box-shadow:0 0 0 18px rgba(255,255,255,.035),0 0 0 38px rgba(255,255,255,.025);pointer-events:none}.system-admin-page-hero>div{position:relative;z-index:1}.system-admin-page-hero span{display:block;font-size:9px;font-weight:850;letter-spacing:1.4px;color:#9ed8f0}.system-admin-page-hero h2{margin:7px 0 4px;color:#fff;font-size:24px;line-height:1.1}.system-admin-page-hero p{margin:0;color:#c9dce9;font-size:11px;line-height:1.45}.system-admin-area{min-width:0}.system-admin-area>.system-admin-section{margin-top:12px}.system-admin-area[data-system-admin-area="overview"]>.system-admin-section{margin-top:14px}.system-admin-area[data-system-admin-area="security-data"]>.system-admin-section{margin-top:12px}.system-admin-area[data-system-admin-area="security-data"]>[data-system-admin-panel="assurance-details"]{padding:14px;border-color:#d3e1eb;background:linear-gradient(145deg,#fff 0%,#f7fafc 100%)}.system-admin-area[data-system-admin-area="security-data"] #system-admin-assurance-details-content{margin:0}.system-admin-area[data-system-admin-area="security-data"] .sa-detail-register{margin:0;border-color:#d5e2eb;border-radius:12px;background:#fff}.system-admin-area[data-system-admin-area="security-data"] .sa-detail-register-heading{padding:14px 15px;color:#244a66}.system-admin-area[data-system-admin-area="security-data"] .sa-detail-register-body{padding:12px;border-top:1px solid #e4edf3;background:#f8fafc}.system-admin-home .sa-check{background:#fff!important;color:#203447!important;border:1px solid #d5e2eb!important;box-shadow:0 2px 8px rgba(20,48,72,.045)}.system-admin-home .sa-check .sa-check-top strong{color:#203f56!important}.system-admin-home .sa-check p{color:#526b7d!important}.system-admin-home .sa-check small{color:#60798b!important;opacity:1!important}.system-admin-home .sa-check .sa-check-status{background:#edf7f1!important;border:1px solid #c9e1d5!important;color:#276344!important}.system-admin-home .system-admin-recovery-snapshot>span{background:#edf4f8!important;border:1px solid #d5e2eb!important;color:#526b7d!important}.system-admin-home .system-admin-recovery-snapshot>span b{color:#203f56!important}.system-admin-home .sa-detail-register{background:#fff!important;border-color:#d5e2eb!important;color:#203447!important}.system-admin-home .sa-detail-register>summary,.system-admin-home .sa-detail-register>summary strong{color:#203f56!important}.system-admin-home .sa-detail-register>summary span{color:#526b7d!important}.system-admin-home .sa-detail-register-body{background:#f5f8fb!important}.system-admin-home .sa-check-detail{background:#fff!important;border:1px solid #d5e2eb!important;color:#203447!important}.system-admin-home .sa-check-detail>summary,.system-admin-home .sa-check-detail>summary span{color:#203f56!important}.system-admin-home .sa-check-detail p{color:#526b7d!important}.system-admin-home .sa-check-detail small{color:#60798b!important;opacity:1!important}.system-admin-home .sa-check-detail .sa-check-status-pass{background:#edf7f1!important;border-color:#c9e1d5!important;color:#276344!important}.system-admin-home .sa-check-detail .sa-check-status-attention{background:#fff4df!important;border-color:#ead3a6!important;color:#805400!important}.system-admin-home .sa-check-detail .sa-check-status-not-verified{background:#edf4fa!important;border-color:#cbdce9!important;color:#315d7a!important}.system-admin-home .sa-overview-clean{color:#203447!important}.system-admin-home .sa-overview-quick-heading strong{color:#1d3e56!important}.system-admin-home .sa-overview-quick-heading button{color:#236b91!important}.system-admin-home .sa-overview-foot{color:#60798b!important}.system-admin-home .sa-overview-row{background:#fff!important;border:1px solid #d5e2eb!important;color:#203447!important;box-shadow:0 2px 8px rgba(20,48,72,.045)!important}.system-admin-home .sa-overview-row-head strong{color:#203f56!important}.system-admin-home .sa-overview-row-summary{color:#526b7d!important}.system-admin-home .sa-overview-row-action:hover{background:#f0f6fa!important;border-color:#a9c7d9!important}.system-admin-home .sa-overview-status{background:linear-gradient(125deg,#102b43 0%,#17496b 100%)!important;color:#fff!important}.system-admin-home .sa-overview-status strong{color:#fff!important}.system-admin-home .sa-overview-status span{color:#d2e1ec!important}.system-admin-home .system-admin-recovery-card{background:#fff!important;border:1px solid #d5e2eb!important;color:#203447!important}.system-admin-home .system-admin-recovery-card p{color:#526b7d!important}.system-admin-home .system-admin-recovery-top>strong{color:#203f56!important}.system-admin-home .system-admin-recovery-snapshot>span{background:#edf4f8!important;border:1px solid #d5e2eb!important;color:#526b7d!important}.system-admin-home .system-admin-recovery-snapshot>span b{color:#203f56!important}.system-admin-home .system-admin-recovery-compact details>summary{color:#236b91!important}.system-admin-home .system-admin-recovery-compact details p{color:#526b7d!important}.system-admin-home [data-system-admin-global-hero][hidden]{display:none!important}.system-admin-audit-launch{align-items:center}.system-admin-audit-launch .system-admin-tool-copy p{max-width:420px}.system-admin-home .system-admin-area>[data-system-admin-panel="notifications"]{padding:0;border:0;background:transparent;box-shadow:none}.system-admin-home .system-admin-area>[data-system-admin-panel="notification-history"],.system-admin-home .system-admin-area>[data-system-admin-panel="audit"]{padding:14px}.system-admin-home .system-admin-area>[data-system-admin-panel="ideas"]{padding:14px} .system-admin-area[data-system-admin-area="configuration"]{display:grid;gap:12px}.system-admin-area[data-system-admin-area="configuration"] [data-system-admin-panel="retention-configuration"]{margin:0;padding:15px;border:1px solid #cbdce8;border-radius:13px;background:linear-gradient(145deg,#fff,#f6f9fc);box-shadow:0 4px 12px rgba(20,48,72,.045)}.system-admin-area[data-system-admin-area="configuration"] [data-system-admin-panel="retention-configuration"] .system-admin-section-heading{margin:0 0 12px}.system-admin-area[data-system-admin-area="configuration"] [data-system-admin-panel="retention-configuration"] .retention-policy-list{display:grid;gap:8px}.system-admin-area[data-system-admin-area="configuration"] [data-system-admin-panel="retention-configuration"] .retention-policy{margin:0;border-radius:10px}.system-admin-area[data-system-admin-area="configuration"] [data-system-admin-panel="retention-configuration"] .retention-policy-title{padding:12px 13px}\n.system-admin-home .system-admin-area[data-system-admin-area="configuration"] [data-system-admin-panel="retention-configuration"] .retention-policy-list{gap:9px;margin:12px 0 0}\n.system-admin-home .system-admin-area[data-system-admin-area="configuration"] [data-system-admin-panel="retention-configuration"] .admin-policy-item{border-color:#d8e5ed;border-radius:12px;background:linear-gradient(145deg,#fff 0%,#f7fafc 100%);box-shadow:0 2px 7px rgba(20,48,72,.035)}\n.system-admin-home .system-admin-area[data-system-admin-area="configuration"] [data-system-admin-panel="retention-configuration"] .admin-policy-item>summary{padding:13px 14px;color:#1d3e56}\n.system-admin-home .system-admin-area[data-system-admin-area="configuration"] [data-system-admin-panel="retention-configuration"] .admin-policy-item>summary strong{font-size:13px;line-height:1.4;color:#1d3e56}\n.system-admin-home .system-admin-area[data-system-admin-area="configuration"] [data-system-admin-panel="retention-configuration"] .admin-policy-item>summary:after{border-color:#cbdde8;background:#f2f7fa;color:#286487}\n.system-admin-home .system-admin-area[data-system-admin-area="configuration"] [data-system-admin-panel="retention-configuration"] .admin-policy-item[open]>summary{border-color:#d8e5ed;background:#edf5fa}\n.system-admin-home .system-admin-area[data-system-admin-area="configuration"] [data-system-admin-panel="retention-configuration"] .retention-status{border:1px solid #d6e4ed;background:#edf4f8;color:#526f82;font-size:10px}\n.system-admin-home .system-admin-area[data-system-admin-area="configuration"] [data-system-admin-panel="retention-configuration"] .retention-status.is-on{border-color:#c9e1d5;background:#edf7f1;color:#276344}\n.system-admin-home .system-admin-area[data-system-admin-area="configuration"] [data-system-admin-panel="retention-configuration"] .retention-description{color:#657b8d;font-size:12px;line-height:1.5}\n.system-admin-home .system-admin-area[data-system-admin-area="configuration"] [data-system-admin-panel="retention-configuration"] .retention-period-line{color:#35566d;font-size:12px;flex-wrap:wrap}\n.system-admin-home .system-admin-area[data-system-admin-area="configuration"] [data-system-admin-panel="retention-configuration"] .retention-period-line label{font-size:12px;color:#35566d}\n.system-admin-home .system-admin-area[data-system-admin-area="configuration"] [data-system-admin-panel="retention-configuration"] .retention-period-line input{border-color:#cbdbe6;border-radius:8px;background:#fff;color:#203f56}\n.system-admin-home .system-admin-area[data-system-admin-area="configuration"] [data-system-admin-panel="retention-configuration"] .retention-unit{color:#60798b;font-size:12px}\n.system-admin-home .system-admin-area[data-system-admin-area="configuration"] [data-system-admin-panel="retention-configuration"] .retention-active{color:#35566d;font-size:12px}\n.system-admin-home .system-admin-area[data-system-admin-area="configuration"] [data-system-admin-panel="retention-configuration"] .retention-actions{gap:8px;margin-bottom:14px}\n.system-admin-home .system-admin-area[data-system-admin-area="configuration"] [data-system-admin-panel="retention-configuration"] .retention-actions button{min-height:39px;border-radius:9px}\n.system-admin-home .system-admin-area[data-system-admin-area="configuration"] [data-system-admin-panel="retention-configuration"] .retention-manual-note{border:1px solid #e6dfc9;background:#fbf8ef;color:#75613a;font-size:11px;line-height:1.45}\n@media(max-width:560px){.system-admin-home .system-admin-area[data-system-admin-area="configuration"] [data-system-admin-panel="retention-configuration"] .retention-policy-title{align-items:flex-start;flex-direction:column;gap:7px}.system-admin-home .system-admin-area[data-system-admin-area="configuration"] [data-system-admin-panel="retention-configuration"] .retention-actions{flex-direction:column}.system-admin-home .system-admin-area[data-system-admin-area="configuration"] [data-system-admin-panel="retention-configuration"] .retention-actions button{width:100%}}.system-admin-workspace-disclosure{margin:10px 0;border:1px solid #cbdce8;border-radius:13px;background:#fff;overflow:hidden}.system-admin-workspace-disclosure>summary{position:relative;display:grid;gap:4px;padding:13px 36px 13px 15px;cursor:pointer;list-style:none;color:#244a66;font-size:12px;font-weight:850}.system-admin-workspace-disclosure>summary::-webkit-details-marker{display:none}.system-admin-workspace-disclosure>summary:after{content:"+";position:absolute;right:16px;font-size:18px;font-weight:400;color:#397b9e}.system-admin-workspace-disclosure[open]>summary:after{content:"−"}.system-admin-workspace-disclosure>summary small{font-size:9px;font-weight:500;color:#71889a}.system-admin-workspace-disclosure>.system-admin-section{margin:0;padding:12px;border:0;border-top:1px solid #e3ebf1;border-radius:0;background:#f8fafc;box-shadow:none}@media(max-width:560px){.system-admin-page-hero{padding:17px}.system-admin-page-hero h2{font-size:22px}.system-admin-home .system-admin-area>[data-system-admin-panel="notification-history"],.system-admin-home .system-admin-area>[data-system-admin-panel="audit"],.system-admin-home .system-admin-area>[data-system-admin-panel="ideas"]{padding:11px}}</style>'+
      '<button class="back-button" onclick="closeSystemAdmin()">← Admin Dashboard</button>'+
      '<header class="system-admin-hero" data-system-admin-global-hero><div class="system-admin-hero-copy"><span class="system-admin-kicker">CLUB CHECK-IN · SYSTEM CONTROL</span><h2>System Admin</h2><p>One place to monitor and manage Club Check-In</p></div><button class="system-admin-pin-button" onclick="showSystemAdminChangePin(false)">Change PIN <span aria-hidden="true">↗</span></button></header>'+
      '<section data-system-admin-panel="security" class="system-admin-section"><div id="system-admin-security-content"><div class="system-admin-section-heading"><span class="system-admin-section-kicker">SECURITY</span><h3>Loading security controls…</h3><p>Preparing access, alerts and data safeguards.</p></div></div></section>'+
      renderSystemAdminAssurancePanel()+
      '<section data-system-admin-panel="assurance-details" hidden class="system-admin-section"><div id="system-admin-assurance-details-content"></div></section>'+
      '<section data-system-admin-panel="ideas" hidden class="system-admin-section"><div id="system-admin-ideas-content"></div></section>'+
      '<section data-system-admin-panel="notifications" hidden class="system-admin-section"><div id="notification-management-content"><p class="subtitle">Loading notification settings…</p></div></section><section data-system-admin-panel="retention-configuration" hidden class="system-admin-section"><div class="system-admin-section-heading"><span class="system-admin-section-kicker">CONFIGURE · DATA RETENTION</span><h3>Retention configuration</h3><p>Review and adjust how long application records are kept, and whether each rule is active.</p></div><div id="system-admin-retention-config-content">'+renderRetentionConfigurationMarkup()+'</div></section>'+
      '<section data-system-admin-panel="recovery" hidden class="system-admin-section"><div class="system-admin-section-heading"><span class="system-admin-section-kicker">OVERVIEW · RECOVERY</span><h3>Backup &amp; recovery</h3><p>Check encrypted backup integrity, artifact retention and isolated restore evidence.</p></div><div id="system-admin-recovery-evidence"><div class="system-admin-recovery-card"><div class="system-admin-recovery-retention"><strong>30 days</strong><span>Configured backup retention</span></div><div class="system-admin-recovery-copy"><strong>Recovery evidence not yet connected</strong><p>The 30-day period is the selected backup retention policy. It does not prove that a backup is complete or recoverable. A passing result requires verified backup integrity and an isolated restore.</p><span class="system-admin-evidence-status">NOT VERIFIED</span></div></div></div></section>'+
      '<section data-system-admin-panel="notification-history" hidden class="system-admin-section"><div id="notification-history-content"><p class="subtitle">Recent notification activity will appear here.</p></div></section>'+
      '<section data-system-admin-panel="audit" hidden class="system-admin-section"><article class="system-admin-tool system-admin-audit-launch"><div class="system-admin-tool-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h8l4 4v14H7zM15 3v5h4M10 12h6M10 16h6"/></svg></div><div class="system-admin-tool-copy"><strong>Protected activity log</strong><p>Search and filter the retained system and administrator history.</p></div><button class="primary-button small-button" type="button" onclick="loadSystemAdminAuditLog(null, \'reset\')">View activity log <span aria-hidden="true">→</span></button></article></section>'+
      '<section data-system-admin-panel="operations" hidden class="system-admin-section"><div class="system-admin-tools system-admin-tools-operations">'+
      '<article class="system-admin-tool"><div class="system-admin-tool-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4"/></svg></div><div class="system-admin-tool-copy"><strong>First-Aider Management</strong><p>Manage volunteer names, main age-group cover, shared cover and pitch allocations.</p></div><button class="primary-button small-button" onclick="showFirstAiderManagement()">Manage first aiders <span aria-hidden="true">→</span></button></article>'+
      '<article class="system-admin-tool system-admin-tool-danger"><div class="system-admin-tool-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 14h10l1-14M9 7V4h6v3"/></svg></div><div class="system-admin-tool-copy"><strong>DUMMY Data</strong><p>Review and clear demonstration records. Access, security, audit and retention records remain protected.</p></div><button class="red-button small-button" onclick="showDummyDataManagement()">Review DUMMY data <span aria-hidden="true">→</span></button></article>'+
      '</div></section>'+
      '<section data-system-admin-panel="data" hidden class="system-admin-section">'+
      '<div class="system-admin-tools system-admin-data-snapshot">'+
      '<article class="system-admin-tool"><div class="system-admin-tool-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 20 6v5c0 5-3.4 8.3-8 10-4.6-1.7-8-5-8-10V6l8-3Z"/><path d="m9 12 2 2 4-4"/></svg></div><div class="system-admin-tool-copy"><strong>'+activeRetentionPolicies.length+' / '+policies.length+'</strong><p>Configured retention rules enabled</p></div></article>'+
      '<article class="system-admin-tool"><div class="system-admin-tool-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></div><div class="system-admin-tool-copy"><strong>'+escapeHTML(retentionRunState)+'</strong><p>Latest processing evidence</p></div></article>'+
      '<article class="system-admin-tool"><div class="system-admin-tool-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg></div><div class="system-admin-tool-copy"><strong>'+escapeHTML(latestRetentionRun?retentionFriendlyDate(latestRetentionRun.completed_at||latestRetentionRun.started_at):'Not recorded')+'</strong><p>Latest processing run</p></div></article>'+
      '</div><p class="subtitle">This confirms the application’s recorded configuration and processing evidence only. It is not a GDPR compliance assessment or approval of the club’s retention decisions.</p></section>'+
      '</div>'
    );
    organiseSystemAdminAreas();
    setSystemAdminTab('overview');
    // Security content is loaded only when its bottom-navigation destination is selected.
}

function renderRetentionConfigurationMarkup() {
    const policies=Array.isArray(retentionAdminData?.policies)?retentionAdminData.policies:[];
    if(!policies.length)return '<p class="subtitle">No retention rules are currently available.</p>';
    return '<p class="subtitle">Each rule shows its current period and status. Open a rule to make a change. Saving a rule does not automatically enable scheduled removal.</p><div class="retention-policy-list">'+policies.map(p=>{
        const key=escapeHTML(p.policy_key);
        const rawKey=String(p.policy_key||"");
        const recordType=String(p.record_type||retentionHumanLabel(rawKey));
        const amount=Number(p.retention_value)||0;
        const unit=String(p.retention_unit||"").replace(/s$/,"")+(amount===1?"":"s");
        const isInvitation=/invitation|invite/i.test(rawKey+" "+recordType);
        const isParentFamily=rawKey==="parent_family_links";
        const manual=String(p.action||"").toLowerCase()==="review"&&!/archiv|parent|family/i.test(rawKey+" "+recordType);
        const enabled=manual?"Manual review only":p.enabled?"Active":"Disabled";
        const enforcement=manual?"":p.enforcement_enabled?" · automatic removal on":" · automatic removal off";
        const period=manual?"No approved period":isInvitation?"Until accepted, cancelled or expired":amount+" "+unit;
        return '<details class="retention-policy admin-policy-item"><summary class="retention-policy-title"><strong>'+escapeHTML(recordType)+'</strong><span class="retention-status '+(manual?"":p.enabled?"is-on":"")+'">'+enabled+enforcement+'</span></summary>'+
          '<p class="retention-description">'+escapeHTML(retentionPolicyDescription(p))+'</p>'+
          '<div class="retention-period-line"><strong>Current period:</strong><span class="retention-unit">'+escapeHTML(period)+'</span></div>'+
          (manual?'<p class="retention-manual-note">No retention period has been approved. This rule remains under manual review; automatic deletion and anonymisation are unavailable until a period is approved and configured.</p>':
            (isInvitation?'':'<div class="retention-period-line"><label for="retention-value-'+key+'">Keep for</label><input type="number" min="0" max="120" step="1" id="retention-value-'+key+'" value="'+amount+'"><span class="retention-unit">'+escapeHTML(unit)+'</span></div>')+
            (isParentFamily?'<div class="retention-period-line"><label for="retention-review-months">Additional review period</label><input type="number" min="1" max="24" step="1" id="retention-review-months" value="'+Number(p.review_period_months||3)+'"><span class="retention-unit">months before deletion</span></div>':'')+
            '<label class="retention-active"><input type="checkbox" id="retention-enabled-'+key+'" '+(p.enabled?"checked":"")+'><span>This rule is active</span></label>'+
            '<div class="retention-actions"><button type="button" class="secondary-button small-button" onclick="saveRetentionPolicy(\''+key+'\')">Save changes</button><button type="button" class="'+(p.enforcement_enabled?"red-button":"secondary-button")+' small-button" onclick="toggleRetentionEnforcement(\''+key+'\','+(!p.enforcement_enabled)+')">'+(p.enforcement_enabled?"Turn automatic removal OFF":"Turn automatic removal ON")+'</button></div>'+
            (/archiv|parent|family/i.test(rawKey+" "+recordType)?'<p class="retention-manual-note">Automatic processing runs daily at 03:15 UTC when enforcement is enabled.</p>':""))+
          '</details>';
    }).join("")+'</div>';
}

function organiseSystemAdminAreas() {
    const root=document.querySelector('.system-admin-home');
    if(!root)return;
    root.querySelector('.system-admin-nav')?.remove();
    const definitions=[
        {id:'overview',title:'Overview',kicker:'CLUB CHECK-IN · SYSTEM CONTROL',description:'Your system position, key checks and recovery assurance.',panels:['assurance','recovery']},
        {id:'security-data',title:'Security',kicker:'SYSTEM ADMIN · PROTECTION & ACCESS',description:'Live security alerts and technical checks, with detailed evidence when needed.',panels:['security','assurance-details']},
        {id:'configuration',title:'Configure',kicker:'SYSTEM ADMIN · CONFIGURATION',description:'Manage system settings, notifications, data retention and club operations.',panels:['notifications','notification-history','retention-configuration','operations']},
        {id:'records',title:'Activity',kicker:'SYSTEM ADMIN · ACTIVITY',description:'Review the protected system and administrator history.',panels:['audit']},
        {id:'misc',title:'Improvements',kicker:'SYSTEM ADMIN · IMPROVEMENTS',description:'A practical register of planned, active and completed work.',panels:['ideas']}
    ];
    const areas=definitions.map((definition,index)=>{
        const area=document.createElement('section');
        area.className='system-admin-area';
        area.dataset.systemAdminArea=definition.id;
        area.hidden=index!==0;
        if(definition.id!=='overview'){
            const hero=document.createElement('header');
            hero.className='system-admin-page-hero';
            hero.innerHTML='<div><span>'+definition.kicker+'</span><h2>'+definition.title+'</h2><p>'+definition.description+'</p></div>';
            area.appendChild(hero);
        }
        definition.panels.forEach(name=>{
            const panel=root.querySelector('[data-system-admin-panel="'+name+'"]');
            if(!panel)return;
            panel.hidden=false;
            panel.removeAttribute('hidden');
            if(definition.id==='security-data'&&name==='data'){
                const disclosure=document.createElement('details');
                disclosure.className='system-admin-workspace-disclosure';
                disclosure.innerHTML='<summary><span>Data safeguard snapshot</span><small>Retention configuration and processing status</small></summary>';
                disclosure.appendChild(panel);
                area.appendChild(disclosure);
            }else if(definition.id==='security-data'&&name==='assurance-details'){
                // Keep the technical-check register as one clear, expandable section.
                area.appendChild(panel);
            }else if(definition.id==='configuration'&&name==='notifications'){
                const disclosure=document.createElement('details');
                disclosure.className='system-admin-workspace-disclosure';
                disclosure.innerHTML='<summary><span>Notification settings</span><small>Push preferences, club notification rules and quiet hours</small></summary>';
                disclosure.appendChild(panel);
                area.appendChild(disclosure);
            }else if(definition.id==='configuration'&&name==='notification-history'){
                const disclosure=document.createElement('details');
                disclosure.className='system-admin-workspace-disclosure';
                disclosure.innerHTML='<summary><span>Notification activity</span><small>Recent delivery and notification history</small></summary>';
                disclosure.appendChild(panel);
                area.appendChild(disclosure);
            }else if(definition.id==='configuration'&&name==='retention-configuration'){
                const disclosure=document.createElement('details');
                disclosure.className='system-admin-workspace-disclosure';
                disclosure.innerHTML='<summary><span>Retention configuration</span><small>Retention periods, active rules and automatic removal</small></summary>';
                disclosure.appendChild(panel);
                area.appendChild(disclosure);
            }else if(definition.id==='configuration'&&name==='operations'){
                const disclosure=document.createElement('details');
                disclosure.className='system-admin-workspace-disclosure';
                disclosure.innerHTML='<summary><span>Club operations</span><small>First-aider management and demonstration data</small></summary>';
                disclosure.appendChild(panel);
                area.appendChild(disclosure);
            }else{
                area.appendChild(panel);
            }
        });
        if(definition.id==="overview" && typeof rolePushNotificationControlMarkup==="function"){
            const pushFooter=document.createElement("footer");
            pushFooter.className="coach-app-footer";
            pushFooter.innerHTML=rolePushNotificationControlMarkup();
            area.appendChild(pushFooter);
        }
        root.appendChild(area);
        return area;
    });
    const nav=document.createElement('nav');
    nav.className='system-admin-nav';
    nav.setAttribute('aria-label','System Admin sections');
    nav.innerHTML=
        '<button type="button" class="is-active" data-system-admin-nav="overview" aria-current="page" onclick="setSystemAdminTab(\'overview\')"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12 12 4l9 8M5 10v10h14V10M9 20v-6h6v6"/></svg><span>Overview</span></button>'+
        '<button type="button" data-system-admin-nav="security-data" onclick="setSystemAdminTab(\'security-data\')"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 20 6v5c0 5-3.4 8.3-8 10-4.6-1.7-8-5-8-10V6l8-3Z"/><path d="m9 12 2 2 4-4"/></svg><span>Security</span></button>'+

        '<button type="button" data-system-admin-nav="configuration" onclick="setSystemAdminTab(\'configuration\')"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 17h16M8 4v6M16 14v6"/></svg><span>Configure</span></button>'+
        '<button type="button" data-system-admin-nav="records" onclick="setSystemAdminTab(\'records\')"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h8l4 4v14H7zM15 3v5h4M10 12h6M10 16h6"/></svg><span>Activity</span></button>'+
        '<button type="button" data-system-admin-nav="misc" onclick="setSystemAdminTab(\'misc\')"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M12 5v14M7 7l10 10M17 7 7 17"/></svg><span>Improvements</span></button>';
    root.appendChild(nav);
}

function setSystemAdminTab(tab, preserveSecurityContent = false) {
    const areaAliases={
        overview:'overview',assurance:'overview',
        'security-data':'security-data',security:'security-data',data:'security-data',recovery:'security-data','assurance-details':'security-data',
        configuration:'configuration',operations:'configuration',
        records:'records',audit:'records',misc:'misc',ideas:'misc'
    };
    const areaId=areaAliases[tab];
    if(!areaId)return;
    const root=document.querySelector('.system-admin-home');
    if(!root)return;
    const globalHero=root.querySelector('[data-system-admin-global-hero]');
    if(globalHero)globalHero.hidden=areaId!=='overview';

    if(areaId==='security-data'&&!preserveSecurityContent){
        const host=root.querySelector('#system-admin-security-content');
        if(host&&!host.querySelector('.privacy-suite')&&typeof showPrivacyGdprCentre==='function')showPrivacyGdprCentre();
    }

    root.querySelectorAll('[data-system-admin-area]').forEach(area=>{
        area.hidden=area.dataset.systemAdminArea!==areaId;
    });
    root.querySelectorAll('[data-system-admin-nav]').forEach(button=>{
        const active=button.dataset.systemAdminNav===areaId;
        button.classList.toggle('is-active',active);
        if(active)button.setAttribute('aria-current','page');
        else button.removeAttribute('aria-current');
    });

    if(areaId==='overview')loadSystemAdminAssurance();
    if(areaId==='configuration'&&typeof showNotificationManagement==='function')showNotificationManagement();
}

/* PARKED: detailed privacy policy editing and per-record retention administration.
   Deliberately not linked from the everyday four-area System Admin workspace.
   Preserve this specialist screen and its existing protected handlers for future,
   separately approved compliance work. */
function showAdvancedRetentionManagement() {
    if (!requireSystemAdminSession() || !retentionAdminData) return;
    const policies=retentionAdminData.policies||[], runs=retentionAdminData.runs||[];
    renderShell('<div class="card retention-admin pdm-page">'+
      '<button class="back-button" onclick="showRetentionAdmin()">← System Admin</button>'+
      '<h2>Advanced retention and privacy configuration</h2>'+
      '<div class="info-box">PARKED — specialist privacy governance and detailed retention administration. This screen is preserved but is not part of the everyday System Admin workflow.</div>'+
      renderClubPolicyEditor(retentionAdminData.policy_content||{})+
      '<details class="admin-collapse" open><summary>Retention rules <span>Configure how long each record type is kept</span></summary><div class="admin-collapse-body"><div class="retention-policy-list">'+
      (policies.map(p=>{
        const key=escapeHTML(p.policy_key);
        const amount=Number(p.retention_value)||0;
        const isInvitation=/invitation|invite/i.test(String(p.policy_key||"")+" "+String(p.record_type||""));
        const isParentFamily=String(p.policy_key||"")==="parent_family_links";
        const unit=String(p.retention_unit||"").replace(/s$/,"")+(amount===1?"":"s");
        const manual=String(p.action||"").toLowerCase()==="review"&&!/archiv|parent|family/i.test(String(p.policy_key||"")+" "+String(p.record_type||""));
        return '<details class="retention-policy admin-policy-item"><summary class="retention-policy-title"><strong>'+escapeHTML(p.record_type||retentionHumanLabel(p.policy_key))+'</strong><span class="retention-status '+(manual?"":p.enforcement_enabled?"is-on":"")+'">'+(manual?"Manual review only":p.enforcement_enabled?"Automatic removal ON":"Automatic removal OFF")+'</span></summary>'+
        '<p class="retention-description">'+escapeHTML(retentionPolicyDescription(p))+'</p>'+
        (manual?'<p class="retention-manual-note">No retention period has been approved. Keep under manual review; automatic deletion and anonymisation are unavailable until a documented period is approved and configured.</p>':
          (isInvitation?'<div class="retention-period-line"><strong>Keep until:</strong><span class="retention-unit">Accepted, revoked/cancelled or expired</span></div>':'<div class="retention-period-line"><label for="retention-value-'+key+'">Keep for</label><input type="number" min="0" max="120" step="1" id="retention-value-'+key+'" value="'+amount+'"><span class="retention-unit">'+escapeHTML(unit)+'</span></div>')+
          (isParentFamily?'<div class="retention-period-line"><label for="retention-review-months">Additional review period</label><input type="number" min="1" max="24" step="1" id="retention-review-months" value="'+Number(p.review_period_months||3)+'"><span class="retention-unit">months before deletion</span></div>':'')+
          '<label class="retention-active"><input type="checkbox" id="retention-enabled-'+key+'" '+(p.enabled?"checked":"")+'><span>This rule is active</span></label>'+
          '<div class="retention-actions"><button class="secondary-button small-button" onclick="saveRetentionPolicy(\''+key+'\')">Save changes</button><button class="'+(p.enforcement_enabled?"red-button":"secondary-button")+' small-button" onclick="toggleRetentionEnforcement(\''+key+'\','+(!p.enforcement_enabled)+')">'+(p.enforcement_enabled?"Turn automatic removal OFF":"Turn automatic removal ON")+'</button></div>'+
          (/archiv|parent|family/i.test(String(p.policy_key||"")+" "+String(p.record_type||""))?'<p class="retention-manual-note">Automatic processing runs daily at 03:15 UTC when enforcement is enabled.</p>':""))+'</details>';
      }).join("")||'<div class="empty">No record-keeping rules are available</div>')+
      '</div></div></details>'+
      '<details class="admin-collapse"><summary>Preview check <span>Check eligibility without changing or deleting records</span></summary><div class="admin-collapse-body"><p>Checks which records meet the rules above. It does not change or delete anything.</p><button class="primary-button" onclick="runRetentionDryRun()">Run preview check</button><div id="retentionDryRunResult"></div></div></details>'+
      '<details class="admin-collapse"><summary>Previous checks <span>View earlier retention runs</span></summary><div class="admin-collapse-body">'+
      (runs.map(r=>'<div class="retention-history"><strong>'+escapeHTML(retentionFriendlyMode(r.run_mode))+' — '+escapeHTML(retentionFriendlyStatus(r.status))+'</strong><div class="subtitle">'+escapeHTML(retentionFriendlyDate(r.started_at))+'</div>'+renderRetentionRunSummary(r.summary,r.run_mode)+'</div>').join("")||'<div class="empty">No checks have been run yet</div>')+
      '</div></details></div>');
}
function retentionHoldTargetOptions() {
    return [
        ["attendance_individual","attendance_records","Individual attendance record"],
        ["match_availability","match_availability","Match availability response"],
        ["cancelled_fixture_responses","match_availability","Cancelled fixture response"],
        ["invitation_tokens","match_parent_family_invitations","Parent family invitation (legacy)"],
        ["invitation_tokens","match_parent_family_invites","Parent family invitation"],
        ["security_logs","installation_access_attempts","Installation security log (all events for installation)"],
        ["parent_portal_security_audit","system_admin_audit_log","Parent Portal security audit event"],
        ["parent_family_links","match_parent_access","Parent account"],
        ["pdm_case_records","personal_data_requests","Personal data request case"],
        ["archived_players","players","Archived player"]
    ];
}
function showRetentionHolds() {
    if (!requireSystemAdminSession() || !retentionAdminData) return;
    const holds=Array.isArray(retentionAdminData.holds)?retentionAdminData.holds:[];
    const overdueHolds=holds.filter(h=>h.status==="active"&&h.review_due_at&&new Date(h.review_due_at).getTime()<Date.now());
    const options=retentionHoldTargetOptions().map(x=>'<option value="'+escapeHTML(x[0]+'|'+x[1])+'">'+escapeHTML(x[2])+'</option>').join("");
    const rows=holds.map(h=>{
        const active=h.status==="active";
        const reviewOverdue=active&&h.review_due_at&&new Date(h.review_due_at).getTime()<Date.now();
        return '<article class="retention-hold-item">'+
          '<div class="retention-hold-heading"><strong>'+escapeHTML(retentionHumanLabel(h.category))+' hold</strong><span class="retention-status '+(active?"is-on":"")+'">'+(reviewOverdue?"Review overdue":active?"Active":"Released")+'</span></div>'+
          '<div class="retention-hold-meta">'+escapeHTML(retentionHumanLabel(h.policy_key))+' · '+escapeHTML(h.target_table)+' · Ref '+escapeHTML(h.target_reference)+'</div>'+
          '<p>'+escapeHTML(h.reason||"No reason recorded")+'</p>'+
          '<div class="retention-hold-meta">Created '+escapeHTML(retentionFriendlyDate(h.created_at))+' · Review due '+escapeHTML(retentionFriendlyDate(h.review_due_at))+(reviewOverdue?' · OVERDUE':'')+'</div>'+
          (h.last_reviewed_at?'<div class="retention-hold-meta">Last reviewed '+escapeHTML(retentionFriendlyDate(h.last_reviewed_at))+' · '+escapeHTML(h.review_notes||"")+'</div>':"")+
          (active?'<details class="retention-hold-manage"><summary>Review or release this hold</summary><div class="retention-hold-actions"><label>Next review date<input type="date" id="hold-review-date-'+h.id+'" min="'+new Date().toISOString().slice(0,10)+'"></label><label>Review note<input type="text" id="hold-review-note-'+h.id+'" maxlength="2000" placeholder="Why the hold remains necessary"></label><button class="secondary-button small-button" onclick="reviewRetentionHold('+h.id+')">Record review</button><label>Release reason<input type="text" id="hold-release-reason-'+h.id+'" maxlength="2000" placeholder="Why the hold can end"></label><button class="red-button small-button" onclick="releaseRetentionHold('+h.id+')">Release hold</button></div></details>':'<div class="retention-hold-meta">Released '+escapeHTML(retentionFriendlyDate(h.released_at))+' · '+escapeHTML(h.release_reason||"")+'</div>')+
          '</article>';
    }).join("");
    renderShell('<div class="card retention-admin"><button class="back-button" onclick="showRetentionAdmin()">← System Admin</button><h2>Retention Holds</h2><p class="subtitle">An active hold prevents the retention process from deleting or anonymising the selected record. Holds remain active until explicitly released, even if the review date passes.</p>'+
      (overdueHolds.length?'<p class="retention-overdue-summary">'+overdueHolds.length+' active hold(s) need review. Their protection remains in place until explicitly released.</p>':'')+
      '<style>.retention-hold-form,.retention-hold-actions{display:grid;grid-template-columns:1fr;gap:10px;margin-top:14px}.retention-hold-form label,.retention-hold-actions label{display:flex;flex-direction:column;gap:5px;font-size:13px;font-weight:600}.retention-hold-form input,.retention-hold-form select,.retention-hold-form textarea,.retention-hold-actions input{width:100%;box-sizing:border-box;padding:10px;border:1px solid var(--border,#ccc);border-radius:7px;background:var(--card,#fff);color:inherit}.retention-hold-item{border:1px solid var(--border,#ddd);border-radius:9px;padding:13px;margin:12px 0}.retention-overdue-summary{padding:11px 13px;border-left:4px solid #b45309;background:rgba(180,83,9,.09);border-radius:6px;font-weight:700}.retention-hold-heading{display:flex;justify-content:space-between;gap:10px}.retention-hold-meta{font-size:12px;opacity:.75;margin-top:6px;overflow-wrap:anywhere}.retention-hold-manage{margin-top:12px;border-top:1px solid var(--border,#ddd);padding-top:10px}.retention-hold-manage>summary{font-size:12px;font-weight:700;cursor:pointer}.retention-hold-manage[open]>summary{margin-bottom:8px}.retention-hold-actions{padding-top:10px}.retention-hold-item p{margin:8px 0;overflow-wrap:anywhere}@media(min-width:650px){.retention-hold-form{grid-template-columns:1fr 1fr}.retention-hold-form .wide{grid-column:1/-1}.retention-hold-actions{grid-template-columns:1fr 1fr}.retention-hold-actions button{align-self:end}}</style>'+
      '<details class="admin-collapse" open><summary>Create a retention hold</summary><div class="admin-collapse-body"><p>Use the record reference shown by the relevant admin screen or audit record. Do not enter PINs, PIN hashes or authentication tokens.</p>'+
      '<div class="retention-hold-form"><label class="wide">Record type<select id="newRetentionHoldTarget">'+options+'</select></label><label>Record reference<input id="newRetentionHoldReference" maxlength="200" placeholder="Record ID or installation ID"></label><label>Reason category<select id="newRetentionHoldCategory"><option value="safeguarding">Safeguarding</option><option value="insurance">Insurance</option><option value="legal">Legal</option><option value="incident">Incident</option></select></label><label class="wide">Reason for retention<textarea id="newRetentionHoldReason" rows="3" maxlength="2000" placeholder="Explain why this record must be retained"></textarea></label><label>Review due date<input id="newRetentionHoldReview" type="date" min="'+new Date().toISOString().slice(0,10)+'"></label></div><button class="primary-button" style="margin-top:14px" onclick="createRetentionHold()">Create hold</button></div></details>'+
      '<h3>Existing holds</h3>'+(rows||'<div class="empty">No retention holds have been recorded.</div>')+
      '<button class="secondary-button" onclick="showRetentionAdmin()">Back to System Admin</button></div>');
}
async function callRetentionHold(args) {
    if(!requireSystemAdminSession())return false;
    const {data,error}=await supabaseClient.rpc("manage_retention_hold",{p_system_admin_pin:currentSystemAdminPIN,...args});
    if(error || data===null){
        await appAlert(error?.message||"System Admin verification failed. Please sign in again.","Retention hold not updated","danger");
        if(data===null)closeSystemAdmin();
        return false;
    }
    if(!data.success){await appAlert(data.message||"The retention hold could not be updated.","Unable to update hold","warning");return false;}
    await appAlert(data.message||"Retention hold updated.","Retention hold updated","success");
    await refreshRetentionAdmin();
    showRetentionHolds();
    return true;
}
async function createRetentionHold() {
    const target=(document.getElementById("newRetentionHoldTarget")?.value||"").split("|");
    const reference=document.getElementById("newRetentionHoldReference")?.value?.trim()||"";
    const category=document.getElementById("newRetentionHoldCategory")?.value||"";
    const reason=document.getElementById("newRetentionHoldReason")?.value?.trim()||"";
    const review=document.getElementById("newRetentionHoldReview")?.value||"";
    if(target.length!==2||!reference||!reason||reason.length<10||!review){await appAlert("Enter a record reference, a reason of at least 10 characters and a review date.","Complete the hold details","warning");return;}
    const reviewDate=new Date(review+"T23:59:00");
    if(Number.isNaN(reviewDate.getTime())||reviewDate<=new Date()){await appAlert("Choose a future review date.","Check review date","warning");return;}
    await callRetentionHold({p_action:"create",p_policy_key:target[0],p_target_table:target[1],p_target_reference:reference,p_category:category,p_reason:reason,p_review_due_at:reviewDate.toISOString()});
}
async function reviewRetentionHold(id) {
    const review=document.getElementById("hold-review-date-"+id)?.value||"";
    const notes=document.getElementById("hold-review-note-"+id)?.value?.trim()||"";
    if(!review||notes.length<10){await appAlert("Choose a future review date and enter a review note of at least 10 characters.","Review details required","warning");return;}
    const date=new Date(review+"T23:59:00");
    if(Number.isNaN(date.getTime())||date<=new Date()){await appAlert("Choose a future review date.","Check review date","warning");return;}
    await callRetentionHold({p_action:"review",p_hold_id:id,p_review_due_at:date.toISOString(),p_review_notes:notes});
}
async function releaseRetentionHold(id) {
    const reason=document.getElementById("hold-release-reason-"+id)?.value?.trim()||"";
    if(reason.length<10){await appAlert("Enter a release reason of at least 10 characters.","Release reason required","warning");return;}
    const ok=await appConfirm("Releasing this hold returns the record to its normal retention rule. If it is already overdue, the next retention run may process it. Continue?","Release retention hold","Release hold");
    if(!ok)return;
    await callRetentionHold({p_action:"release",p_hold_id:id,p_release_reason:reason});
}

async function saveRetentionPolicy(key) {
    if (!requireSystemAdminSession()) return;
    const policy=(retentionAdminData?.policies||[]).find(p=>p.policy_key===key);
    if(!policy){await appAlert("This rule could not be found. Refresh System Admin and try again","Unable to save","danger");return;}
    const valueInput=document.getElementById("retention-value-"+key);
    const value=valueInput?Number(valueInput.value):Number(policy.retention_value)||0;
    const enabled=document.getElementById("retention-enabled-"+key).checked;
    const reviewInput=key==="parent_family_links"?document.getElementById("retention-review-months"):null;
    const reviewMonths=reviewInput?Number(reviewInput.value):null;
    if(valueInput&&(!Number.isInteger(value)||value<0||value>120)){await appAlert("Enter a whole number from 0 to 120","Check the retention period","warning");return;}
    if(reviewInput&&(!Number.isInteger(reviewMonths)||reviewMonths<1||reviewMonths>24)){await appAlert("Enter a review period from 1 to 24 months","Check the review period","warning");return;}
    const {data,error}=await supabaseClient.rpc("update_retention_policy",{system_admin_pin:currentSystemAdminPIN,requested_policy_key:key,requested_retention_value:value,requested_retention_unit:policy.retention_unit,requested_enabled:enabled});
    if(error || data === null){await appAlert(error?.message || "System Admin verification failed. Please sign in again.","Unable to save rule","danger");closeSystemAdmin();return;}
    if(reviewInput){
      const reviewResult=await supabaseClient.rpc("update_parent_retention_review_period",{system_admin_pin:currentSystemAdminPIN,requested_review_period_months:reviewMonths});
      if(reviewResult.error||!reviewResult.data?.success){
        await refreshRetentionAdmin();
        await appAlert(reviewResult.error?.message||"The inactivity rule was saved, but the review period could not be updated. Please check it and retry.","Review period not saved","warning");
        return;
      }
    }
    await refreshRetentionAdmin("Rule saved successfully");
}
async function toggleRetentionEnforcement(key, enabled) {
    if (!requireSystemAdminSession()) return;
    const message = enabled
        ? "This enables scheduled automatic processing for this policy. Only proceed once the rule has been reviewed and approved. Continue?"
        : "Turn off automatic enforcement for this policy?";
    const ok = await appConfirm(message, "Confirm enforcement change", enabled ? "Enable enforcement" : "Disable enforcement");
    if (!ok) return;
    const { data, error } = await supabaseClient.rpc("set_retention_enforcement", {
        system_admin_pin: currentSystemAdminPIN,
        requested_policy_key: key,
        requested_enforcement: enabled
    });
    if (error || data === null) { await appAlert(error?.message || "System Admin verification failed. Please sign in again.", "Unable to change enforcement", "danger"); closeSystemAdmin(); return; }
    await refreshRetentionAdmin("Enforcement setting updated.");
}

async function runRetentionDryRun() {
    if(!requireSystemAdminSession())return;
    const target=document.getElementById("retentionDryRunResult");
    target.innerHTML='<p class="retention-running">Checking records…</p>';
    const {data,error}=await supabaseClient.rpc("run_retention_admin_check",{system_admin_pin:currentSystemAdminPIN});
    if(error || data === null){target.innerHTML='<p class="retention-error">System Admin verification failed or the preview could not be completed. Please sign in again.</p>';closeSystemAdmin();return;}
    const summary=data?.summary||data?.counts||data?.result||data||{};
    target.innerHTML='<div class="retention-preview-result"><div class="retention-preview-heading"><strong>Preview check completed successfully</strong><span>'+escapeHTML(retentionFriendlyDate(new Date().toISOString()))+'</span></div>'+renderRetentionRunSummary(summary,"dry_run")+'</div>';
    await refreshRetentionAdmin();
}
async function refreshRetentionAdmin(message) {
    if (!requireSystemAdminSession()) return;
    const { data, error } = await supabaseClient.rpc("get_retention_admin_data", {
        system_admin_pin: currentSystemAdminPIN
    });
    if (error || !data) { await appAlert(error?.message || "System Admin verification failed. Please sign in again.", "System Admin session ended", "warning"); closeSystemAdmin(); return; }
    retentionAdminData = data;
    showRetentionAdmin();
    if (message) await appAlert(message, "System Admin", "success");
}



function renderClubPolicyEditor(content) {
    const c=content||{};
    const roles=Array.isArray(c.roles)?c.roles:[];
    const accessRoles=Array.isArray(c.access_roles)?c.access_roles:[];
    const field=(id,label,value,multi=false,type="text",hint="")=>'<label class="retention-policy-field"><span>'+label+'</span>'+(multi
      ?'<textarea id="policy-'+id+'" rows="3">'+escapeHTML(value||"")+'</textarea>'
      :'<input id="policy-'+id+'" type="'+type+'" maxlength="1000" value="'+escapeHTML(value||"")+'">')+(hint?'<small>'+hint+'</small>':'')+'</label>';
    const roleRows=roles.map(r=>clubPolicyRoleMarkup(r.role,r.responsibility)).join("");
    return '<style>'+
      '.policy-module-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px}'+
      '.policy-module{margin:10px 0;border:1px solid var(--border,#ddd);border-radius:11px;background:var(--card,#fff);overflow:hidden}'+
      '.policy-module>summary{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:13px 15px;cursor:pointer;font-weight:700;list-style:none}'+
      '.policy-module>summary::-webkit-details-marker{display:none}.policy-module>summary:after{content:"+";font-size:18px;color:var(--muted,#777)}.policy-module[open]>summary:after{content:"−"}'+
      '.policy-module-summary{display:grid;gap:3px}.policy-module-summary small{font-weight:400;color:var(--muted,#777);font-size:11px;line-height:1.4}'+
      '.policy-module-body{padding:0 14px 15px;border-top:1px solid var(--border,#eee)}'+
      '.retention-policy-field,.retention-role-editor label{display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;min-width:0}'+
      '.retention-policy-field small{font-size:11px;font-weight:400;color:var(--muted,#777)}'+
      '.retention-policy-field input,.retention-policy-field textarea,.retention-role-editor input,.retention-role-editor textarea{width:100%;min-width:0;box-sizing:border-box;padding:10px;border:1px solid var(--border,#bbb);border-radius:8px;font:inherit;background:var(--card,#fff);color:var(--text,#111)}'+
      '.retention-role-editor{display:grid;grid-template-columns:minmax(130px,.8fr) minmax(220px,2fr) auto;gap:10px;align-items:end;border:1px solid var(--border,#ddd);border-radius:10px;padding:12px;margin:10px 0;background:var(--surface,#fafafa)}'+
      '.retention-role-editor button{white-space:nowrap}.policy-module-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.policy-editor-save{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:14px;border:1px solid var(--border,#ddd);border-radius:11px;margin-top:14px;background:var(--surface,#fafafa)}.policy-editor-save p{margin:0;font-size:11px;line-height:1.45;color:var(--muted,#777)}'+
      '@media(max-width:600px){.retention-role-editor{grid-template-columns:1fr}.policy-editor-save{align-items:stretch;flex-direction:column}.policy-editor-save button{width:100%}}'+
      '</style>'+
      '<details class="admin-collapse" id="club-policy-editor"><summary>Club privacy information <span>Edit public-facing wording and responsibilities</span></summary><div class="admin-collapse-body">'+
      '<p>These modules keep related information together. Changes update the shared privacy information page and are recorded in the system audit log.</p>'+
      '<details class="policy-module" open><summary><span class="policy-module-summary">Document control<small>Owner, approval state and review dates</small></span></summary><div class="policy-module-body"><div class="policy-module-grid">'+
      field("document_owner","Document owner",c.document_owner)+
      field("approval_status","Approval status",c.approval_status)+
      field("approval_date","Approval date",c.approval_date,false,"date")+
      field("review_frequency","Review frequency",c.review_frequency,true)+
      field("next_review","Next review date / wording",c.next_review,true)+
      field("draft_notice","Draft notice",c.draft_notice,true)+
      '</div></div></details>'+
      '<details class="policy-module"><summary><span class="policy-module-summary">Controller and contact details<small>Who operates the service and how people can get in touch</small></span></summary><div class="policy-module-body"><div class="policy-module-grid">'+
      field("controller_description","Data controller name",c.controller_description)+
      field("privacy_contact","Privacy contact wording",c.privacy_contact,true)+
      field("rights_contact_instruction","Privacy requests wording",c.rights_contact_instruction,true)+
      field("incident_contact_instruction","Incident reporting wording",c.incident_contact_instruction,true)+
      '</div></div></details>'+
      '<details class="policy-module"><summary><span class="policy-module-summary">Access groups<small>Describe which club roles can access information</small></span></summary><div class="policy-module-body"><div id="club-policy-access-roles">'+accessRoles.map(r=>clubPolicyAccessRoleMarkup(r.role,r.description)).join("")+'</div><div class="policy-module-actions"><button class="secondary-button small-button" type="button" onclick="addClubPolicyAccessRole()">Add access group</button></div></div></details>'+
      '<details class="policy-module"><summary><span class="policy-module-summary">Roles and responsibilities<small>Record who is responsible for key activities</small></span></summary><div class="policy-module-body"><div id="club-policy-roles">'+roleRows+'</div><div class="policy-module-actions"><button class="secondary-button small-button" type="button" onclick="addClubPolicyRole()">Add responsibility</button></div></div></details>'+
      '<div class="policy-editor-save"><p>Only System Admin can change this content. Review the relevant modules before saving.</p><button class="primary-button" type="button" onclick="saveClubPolicyContent()">Save club privacy information</button></div>'+
      '</div></details>';
}
function clubPolicyRoleMarkup(role="",responsibility="") {
    return '<div class="retention-role-editor"><label><span>Role / contact</span><input class="policy-role-name" maxlength="100" value="'+escapeHTML(role)+'"></label><label><span>Responsibility</span><textarea class="policy-role-responsibility" rows="3" maxlength="600">'+escapeHTML(responsibility)+'</textarea></label><button class="red-button small-button" type="button" onclick="this.parentElement.remove()">Remove</button></div>';
}
function addClubPolicyRole() {
    if(!requireSystemAdminSession())return;
    const list=document.getElementById("club-policy-roles");
    if(!list)return;
    if(list.querySelectorAll(".retention-role-editor").length>=12){appAlert("A maximum of 12 responsibility entries is allowed.","Role limit","warning");return;}
    list.insertAdjacentHTML("beforeend",clubPolicyRoleMarkup("",""));
}
function clubPolicyAccessRoleMarkup(role="",description="") {
    return '<div class="retention-role-editor"><label><span>Access group</span><input class="policy-access-role-name" maxlength="100" value="'+escapeHTML(role)+'"></label><label><span>What they can access</span><textarea class="policy-access-role-description" rows="3" maxlength="500">'+escapeHTML(description)+'</textarea></label><button class="red-button small-button" type="button" onclick="this.parentElement.remove()">Remove</button></div>';
}
function addClubPolicyAccessRole() {
    if(!requireSystemAdminSession())return;
    const list=document.getElementById("club-policy-access-roles");
    if(!list)return;
    if(list.querySelectorAll(".retention-role-editor").length>=10){appAlert("A maximum of 10 access groups is allowed.","Role limit","warning");return;}
    list.insertAdjacentHTML("beforeend",clubPolicyAccessRoleMarkup("",""));
}
async function saveClubPolicyContent() {
    if(!requireSystemAdminSession())return;
    const get=id=>document.getElementById("policy-"+id)?.value?.trim()||"";
    const roles=[];
    document.querySelectorAll("#club-policy-roles .retention-role-editor").forEach(row=>{
      roles.push({
        role:row.querySelector(".policy-role-name")?.value?.trim()||"",
        responsibility:row.querySelector(".policy-role-responsibility")?.value?.trim()||""
      });
    });
    if(roles.some(r=>!r.role)){await appAlert("Every role needs a name. Remove unused rows before saving.","Check the role list","warning");return;}
    const access_roles=[];
    document.querySelectorAll("#club-policy-access-roles .retention-role-editor").forEach(row=>{
      access_roles.push({
        role:row.querySelector(".policy-access-role-name")?.value?.trim()||"",
        description:row.querySelector(".policy-access-role-description")?.value?.trim()||""
      });
    });
    if(access_roles.some(r=>!r.role)){await appAlert("Every access group needs a name. Remove unused rows before saving.","Check access groups","warning");return;}
    const approvalStatus=get("approval_status");
    const approvalDate=get("approval_date");
    if(/^approved\b/i.test(approvalStatus) && !approvalDate){
      await appAlert("An approval date is required when the status is Approved.","Approval date required","warning");return;
    }
    if(approvalDate && !/^approved\b/i.test(approvalStatus)){
      await appAlert("Set the approval status to Approved before entering an approval date.","Check approval status","warning");return;
    }
    const content={
      access_roles,
      document_owner:get("document_owner"),
      approval_status:approvalStatus,
      approval_date:approvalDate,
      draft_notice:get("draft_notice"),
      privacy_contact:get("privacy_contact"),
      controller_description:get("controller_description"),
      rights_contact_instruction:get("rights_contact_instruction"),
      incident_contact_instruction:get("incident_contact_instruction"),
      review_frequency:get("review_frequency"),
      next_review:get("next_review"),
      roles
    };
    const {data,error}=await supabaseClient.rpc("update_club_policy_content",{
      system_admin_pin:currentSystemAdminPIN,requested_content:content
    });
    if(error || data === null){await appAlert(error?.message || "System Admin verification failed. Please sign in again.","Unable to save policy wording","danger");closeSystemAdmin();return;}
    await refreshRetentionAdmin("Privacy policy wording saved.");
}

 
// =========================================================
// CENTRAL SECURITY AUDIT LOG
// =========================================================

async function loadSystemAdminAuditLog(cursor = null, navigation = "reset") {
    if (!requireSystemAdminSession()) return;
    if (navigation === "reset") {
        systemAdminAuditCursorHistory = [];
        systemAdminAuditAllEntries = null;
        systemAdminAuditAllPromise = null;
        cursor = null;
    } else if (navigation === "next") {
        systemAdminAuditCursorHistory.push(systemAdminAuditCursor);
    } else if (navigation === "previous") {
        cursor = systemAdminAuditCursorHistory.pop() ?? null;
    }
    const { data, error } = await supabaseClient.rpc("get_system_admin_audit_log_page", {
        supplied_pin: currentSystemAdminPIN,
        requested_limit: 201,
        before_occurred_at: cursor?.occurred_at ?? null,
        before_id: cursor?.id ?? null
    });
    if (error || !Array.isArray(data)) {
        console.error("Security audit log load failed:", error);
        await appAlert("The security log could not be loaded. Your System Admin session may have expired.", "Unable to load security log", "warning");
        closeSystemAdmin();
        return;
    }
    systemAdminAuditCursor = cursor;
    systemAdminAuditHasMore = data.length > 200;
    systemAdminAuditEntries = data.slice(0, 200);
    showSystemAdminAuditLog();
}

function closeSystemAdminAuditLog() {
    document.getElementById('systemAdminAuditModal')?.remove();
    document.body.style.overflow='';
}

function showSystemAdminAuditLog() {
    if (!requireSystemAdminSession()) return;
    const entries = Array.isArray(systemAdminAuditEntries) ? systemAdminAuditEntries : [];
    const unique = field => [...new Set(entries.map(item => String(item[field] || "")).filter(Boolean))].sort();
    const options = (values, label) =>
        '<option value="">All ' + label + '</option>' +
        values.map(value => '<option value="' + escapeHTML(value) + '">' +
            escapeHTML(value.replace(/_/g, " ")) + '</option>').join("");

    const auditMarkup =
        '<div class="system-admin-audit-dialog">' +
        '<header class="system-admin-audit-heading"><div><span class="system-admin-kicker">SYSTEM ADMIN · ACTIVITY</span><h2>Activity log</h2><p>Search and review the protected system history.</p></div><div><button class="secondary-button small-button" onclick="loadSystemAdminAuditLog(null, \'reset\')">Refresh</button> <button class="secondary-button small-button" onclick="closeSystemAdminAuditLog()">Close</button></div></header>' +
        '<style>' +
        '.system-admin-audit-modal{position:fixed;inset:0;z-index:10020;display:flex;align-items:center;justify-content:center;padding:12px;background:rgba(5,17,29,.78);backdrop-filter:blur(7px)}.system-admin-audit-dialog{width:min(100%,980px);max-height:92dvh;overflow:auto;padding:18px;border:1px solid #b7d0e2;border-radius:18px;background:#f2f6fa;color:#203447;box-shadow:0 25px 80px rgba(0,0,0,.4)}.system-admin-audit-heading{position:sticky;top:-18px;z-index:2;display:flex;align-items:center;justify-content:space-between;gap:12px;margin:-18px -18px 14px;padding:17px 18px;border-bottom:1px solid #315c79;background:linear-gradient(125deg,#102b43,#17496b);color:#fff}.system-admin-audit-heading h2{margin:5px 0;color:#fff;font-size:22px}.system-admin-audit-heading p{margin:0;color:#c9dce9;font-size:11px}.system-admin-audit-heading .system-admin-kicker{color:#9ed8f0}.system-admin-audit-heading>div:last-child{display:flex;gap:6px}.system-admin-audit-heading button{border-color:rgba(190,220,239,.35);background:rgba(255,255,255,.09);color:#fff}.system-admin-audit-dialog .audit-event{border-color:#d6e2eb;border-radius:12px;background:#fff;box-shadow:0 3px 10px rgba(20,48,72,.045)}.system-admin-audit-dialog .audit-event-title{color:#203d55}.system-admin-audit-dialog .audit-severity{border:1px solid #d9e3eb;background:#edf3f8;color:#34536d}.system-admin-audit-dialog .audit-severity.warning{background:#fff3d8;color:#805400}.system-admin-audit-dialog .audit-severity.critical,.system-admin-audit-dialog .audit-severity.error{background:#fde8e8;color:#922f38}.system-admin-audit-dialog .audit-filter-grid select,.system-admin-audit-dialog .audit-filter-grid input{border-color:#cbd9e4;background:#fff;color:#203447}.system-admin-audit-dialog .audit-event pre{background:#edf3f8;color:#314a5f}.system-admin-audit-dialog .audit-empty{border:1px dashed #c6d7e4;border-radius:12px;background:#fff;color:#60788a}.system-admin-audit-dialog .audit-pagination{padding:10px;border:1px solid #d8e3ec;border-radius:12px;background:#fff}.system-admin-audit-dialog .audit-filter-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px;margin:16px 0}' +
        '.audit-filter-grid label{display:flex;flex-direction:column;gap:5px;font-size:12px;font-weight:600}' +
        '.audit-filter-grid select,.audit-filter-grid input{width:100%;box-sizing:border-box;padding:9px;border:1px solid var(--border,#ccc);border-radius:7px;background:var(--card,#fff);color:inherit}' +
        '.audit-event{border:1px solid var(--border,#ddd);border-radius:9px;padding:12px;margin:10px 0}' +
        '.audit-event-head{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap}' +
        '.audit-event-title{font-weight:700;text-transform:capitalize;overflow-wrap:anywhere}' +
        '.audit-event-meta{font-size:12px;opacity:.75;margin-top:5px;line-height:1.5}' +
        '.audit-severity{display:inline-block;border-radius:20px;padding:3px 8px;font-size:11px;font-weight:700;text-transform:uppercase;background:#e8e8e8;color:#222}' +
        '.audit-severity.warning{background:#fff0c2;color:#704d00}.audit-severity.critical,.audit-severity.error{background:#f8d7da;color:#842029}' +
        '.audit-event details{margin-top:9px}.audit-event pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:11px;background:rgba(127,127,127,.10);padding:9px;border-radius:6px;max-height:220px;overflow:auto}' +
        '.audit-hold-action{display:grid;grid-template-columns:minmax(0,1fr);gap:10px;margin-top:12px;min-width:0}' +
        '.audit-hold-form{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;padding:14px;margin-top:10px;border:1px solid var(--border,#ddd);border-radius:9px;min-width:0;box-sizing:border-box}' +
        '.audit-hold-form label{display:grid!important;grid-template-columns:minmax(0,1fr)!important;grid-auto-flow:row!important;align-items:stretch!important;gap:6px;min-width:0;width:100%;font-size:13px;font-weight:600;line-height:1.4;box-sizing:border-box}' +
        '.audit-hold-form input,.audit-hold-form select,.audit-hold-form textarea{display:block!important;position:static!important;float:none!important;width:100%!important;max-width:100%!important;min-width:0!important;margin:0!important;box-sizing:border-box;padding:11px;border:1px solid var(--border,#ccc);border-radius:7px;background:var(--card,#fff);color:inherit;font:inherit;font-weight:400}' +
        '.audit-hold-form textarea{resize:vertical;min-height:90px}' +
        '.audit-hold-form .wide{grid-column:1/-1}' +
        '.audit-hold-form button{width:100%;min-height:44px;white-space:normal}' +
        '@media(min-width:650px){.audit-hold-form{grid-template-columns:repeat(2,minmax(0,1fr))}.audit-hold-form .wide{grid-column:1/-1}.audit-hold-form button{width:auto;justify-self:start}}' +
        '.audit-empty{padding:20px;text-align:center;opacity:.7}' +
        '.retention-audit-launch{display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap;padding:14px;border:1px solid var(--border,#ddd);border-radius:9px;margin:16px 0}' +
        '.retention-audit-launch p{margin:5px 0 0;font-size:13px;opacity:.75}' +
        '</style>' +
        '<div class="audit-filter-grid">' +
        '<label>Application<select id="auditSourceFilter" onchange="filterSystemAdminAuditLog()">' + options(unique("source_system"), "applications") + '</select></label>' +
        '<label>Severity<select id="auditSeverityFilter" onchange="filterSystemAdminAuditLog()">' + options(unique("severity"), "severities") + '</select></label>' +
        '<label>Outcome<select id="auditOutcomeFilter" onchange="filterSystemAdminAuditLog()">' + options(unique("outcome"), "outcomes") + '</select></label>' +
        '<label>Search event<input id="auditEventSearch" type="search" placeholder="e.g. PIN, fixture" oninput="filterSystemAdminAuditLog()"></label>' +
        '</div>' +
        '<div id="systemAdminAuditResult"></div>' +
        '<div class="audit-pagination" style="display:flex;justify-content:space-between;gap:10px;align-items:center;margin:16px 0;flex-wrap:wrap">' +
        '<button class="secondary-button" onclick="loadSystemAdminAuditLog(null, \'previous\')" ' + (systemAdminAuditCursorHistory.length ? '' : 'disabled') + '>← Newer records</button>' +
        '<span class="subtitle">200 records per page</span>' +
        '<button class="secondary-button" onclick="loadSystemAdminAuditLog({occurred_at: systemAdminAuditEntries[systemAdminAuditEntries.length-1]?.occurred_at, id: systemAdminAuditEntries[systemAdminAuditEntries.length-1]?.id}, \'next\')" ' + (systemAdminAuditHasMore ? '' : 'disabled') + '>Older records →</button>' +
        '</div>' +
        '</div>';
    const root=document.querySelector('.system-admin-home');
    if(!root){appAlert('System Admin is no longer open. Reopen it to view the activity log.','Activity log unavailable','warning');return;}
    closeSystemAdminAuditLog();
    const modal=document.createElement('div');
    modal.id='systemAdminAuditModal';
    modal.className='system-admin-audit-modal';
    modal.setAttribute('role','dialog');
    modal.setAttribute('aria-modal','true');
    modal.setAttribute('aria-label','Protected activity log');
    modal.setAttribute('onclick','if(event.target===this)closeSystemAdminAuditLog()');
    modal.innerHTML=auditMarkup;
    root.appendChild(modal);
    document.body.style.overflow='hidden';
    filterSystemAdminAuditLog();
}


function getAuditRetentionHoldTarget(item) {
    if (!item) return null;

    if (item.source_system === "match_availability_parent_portal") {
        return {
            policyKey: "parent_portal_security_audit",
            targetTable: "system_admin_audit_log",
            targetReference: String(item.id),
            label: "Parent Portal security audit event",
            key: "system_admin_audit_log|" + String(item.id)
        };
    }

    if (
        item.source_system === "club_check_in" &&
        item.actor_type === "installation" &&
        /^INSTALL-[a-f0-9-]{20,}$/i.test(String(item.actor_reference || ""))
    ) {
        return {
            policyKey: "security_logs",
            targetTable: "system_admin_audit_log",
            targetReference: String(item.id),
            label: "Security audit event " + String(item.reference_number || ("SEC-" + String(item.id).padStart(8, "0"))),
            key: "system_admin_audit_log|" + String(item.id)
        };
    }

    return null;
}

async function openAuditRetentionHold(auditId) {
    if (!requireSystemAdminSession()) return;
    const item = (systemAdminAuditAllEntries || systemAdminAuditEntries).find(entry => Number(entry.id) === Number(auditId));
    const targetInfo = getAuditRetentionHoldTarget(item);
    if (!item || !targetInfo) {
        await appAlert("This audit entry is not linked to a record that supports retention holds.", "Cannot place hold", "warning");
        return;
    }

    const existingHold = (retentionAdminData?.holds || []).find(hold =>
        hold.status === "active" &&
        hold.target_table === targetInfo.targetTable &&
        String(hold.target_reference) === targetInfo.targetReference
    );
    if (existingHold) {
        await appAlert("This record is already protected by an active retention hold.", "Already protected", "info");
        return;
    }

    const target = document.getElementById("audit-hold-form-" + Number(auditId));
    if (!target) return;
    target.innerHTML =
        '<div class="retention-hold-form audit-hold-form">' +
        '<p class="subtitle wide">Holding ' + escapeHTML(item.reference_number || ("SEC-" + String(item.id).padStart(8, "0"))) + ' — ' + escapeHTML(targetInfo.label) + '</p>' +
        '<label>Reason category<select id="audit-hold-category-' + Number(auditId) + '">' +
        '<option value="safeguarding">Safeguarding</option><option value="insurance">Insurance</option><option value="legal">Legal</option><option value="incident" selected>Incident</option></select></label>' +
        '<label>Review due date<input type="date" id="audit-hold-date-' + Number(auditId) + '" min="' + new Date().toISOString().slice(0,10) + '"></label>' +
        '<label class="wide">Reason for retaining this record<textarea id="audit-hold-reason-' + Number(auditId) + '" rows="3" maxlength="2000" placeholder="Explain why this record must be retained"></textarea></label>' +
        '<div class="wide"><button class="primary-button small-button" onclick="submitAuditRetentionHold(' + Number(auditId) + ')">Save retention hold</button> ' +
        '<button class="secondary-button small-button" onclick="document.getElementById(\'audit-hold-form-' + Number(auditId) + '\').innerHTML=\'\'">Cancel</button></div></div>';
}

async function submitAuditRetentionHold(auditId) {
    if (!requireSystemAdminSession()) return;
    const item = (systemAdminAuditAllEntries || systemAdminAuditEntries).find(entry => Number(entry.id) === Number(auditId));
    const targetInfo = getAuditRetentionHoldTarget(item);
    if (!item || !targetInfo) return;

    const category = document.getElementById("audit-hold-category-" + auditId)?.value || "";
    const reason = document.getElementById("audit-hold-reason-" + auditId)?.value?.trim() || "";
    const review = document.getElementById("audit-hold-date-" + auditId)?.value || "";
    if (!review || reason.length < 10) {
        await appAlert("Choose a review date and enter a reason of at least 10 characters.", "Complete the hold details", "warning");
        return;
    }
    const reviewDate = new Date(review + "T23:59:00");
    if (Number.isNaN(reviewDate.getTime()) || reviewDate <= new Date()) {
        await appAlert("Choose a future review date.", "Check review date", "warning");
        return;
    }

    const { data, error } = await supabaseClient.rpc("manage_retention_hold", {
        p_system_admin_pin: currentSystemAdminPIN,
        p_action: "create",
        p_policy_key: targetInfo.policyKey,
        p_target_table: targetInfo.targetTable,
        p_target_reference: targetInfo.targetReference,
        p_category: category,
        p_reason: reason,
        p_review_due_at: reviewDate.toISOString()
    });

    if (error || data === null) {
        await appAlert(error?.message || "System Admin verification failed. Please sign in again.", "Retention hold not created", "danger");
        if (data === null) closeSystemAdmin();
        return;
    }
    if (!data.success) {
        await appAlert(data.message || "The retention hold could not be created.", "Unable to create hold", "warning");
        return;
    }

    await refreshRetentionAdmin();
    await appAlert("Retention hold created for " + (item.reference_number || ("SEC-" + String(item.id).padStart(8, "0"))) + ".", "Retention hold created", "success");
    await loadSystemAdminAuditLog(systemAdminAuditCursor, "stay");
}

async function loadAllSystemAdminAuditEntries() {
    if (Array.isArray(systemAdminAuditAllEntries)) return systemAdminAuditAllEntries;
    if (systemAdminAuditAllPromise) return systemAdminAuditAllPromise;

    systemAdminAuditAllLoading = true;
    systemAdminAuditAllPromise = (async () => {
        const all = [];
        let cursor = null;
        while (true) {
            if (!requireSystemAdminSession()) throw new Error("System Admin session expired.");
            const { data, error } = await supabaseClient.rpc("get_system_admin_audit_log_page", {
                supplied_pin: currentSystemAdminPIN,
                requested_limit: 201,
                before_occurred_at: cursor?.occurred_at ?? null,
                before_id: cursor?.id ?? null
            });
            if (error || !Array.isArray(data)) throw new Error(error?.message || "The complete audit history could not be loaded.");
            const page = data.slice(0, 200);
            all.push(...page);
            if (data.length <= 200) break;
            const last = page[page.length - 1];
            if (!last || (cursor && last.id === cursor.id)) throw new Error("Audit history paging stopped unexpectedly.");
            cursor = { occurred_at: last.occurred_at, id: last.id };
        }
        systemAdminAuditAllEntries = all;
        return all;
    })();

    try {
        return await systemAdminAuditAllPromise;
    } finally {
        systemAdminAuditAllLoading = false;
        systemAdminAuditAllPromise = null;
    }
}

function refreshSystemAdminAuditFilterOptions(entries) {
    const update = (id, field, label) => {
        const select = document.getElementById(id);
        if (!select) return;
        const selected = select.value;
        const values = [...new Set(entries.map(item => String(item[field] || "")).filter(Boolean))].sort();
        select.innerHTML = '<option value="">All ' + label + '</option>' +
            values.map(value => '<option value="' + escapeHTML(value) + '">' +
                escapeHTML(value.replace(/_/g, " ")) + '</option>').join("");
        select.value = values.includes(selected) ? selected : "";
    };
    update("auditSourceFilter", "source_system", "applications");
    update("auditSeverityFilter", "severity", "severities");
    update("auditOutcomeFilter", "outcome", "outcomes");
}

async function filterSystemAdminAuditLog() {
    const source = document.getElementById("auditSourceFilter")?.value || "";
    const severity = document.getElementById("auditSeverityFilter")?.value || "";
    const outcome = document.getElementById("auditOutcomeFilter")?.value || "";
    const search = (document.getElementById("auditEventSearch")?.value || "").trim().toLowerCase();
    const target = document.getElementById("systemAdminAuditResult");
    if (!target) return;
    if (!Array.isArray(systemAdminAuditAllEntries)) {
        target.innerHTML = '<div class="audit-empty">Loading all pages of the retained security history…</div>';
        try {
            const all = await loadAllSystemAdminAuditEntries();
            refreshSystemAdminAuditFilterOptions(all);
            const pagination = document.querySelector(".audit-pagination");
            if (pagination) pagination.style.display = "none";
        } catch (error) {
            target.innerHTML = '<div class="audit-empty">Could not search all audit pages. ' + escapeHTML(error.message || "Please refresh and try again.") + '</div>';
            return;
        }
    }
    const filtered = systemAdminAuditAllEntries.filter(item =>
        (!source || item.source_system === source) &&
        (!severity || item.severity === severity) &&
        (!outcome || item.outcome === outcome) &&
        (!search || [item.reference_number, item.event_type, item.actor_reference, item.source_system].some(value => String(value || "").toLowerCase().includes(search)))
    );
    if (!filtered.length) {
        target.innerHTML = '<div class="audit-empty">No security events match these filters.</div>';
        return;
    }
    target.innerHTML = '<div class="subtitle">' + filtered.length + ' matching event(s) across all ' + systemAdminAuditAllEntries.length + ' retained records</div>' +
        filtered.map(item => {
            const title = String(item.event_type || "Unknown event").replace(/[_-]+/g, " ");
            const details = item.details && typeof item.details === "object"
                ? JSON.stringify(item.details, null, 2) : String(item.details || "{}");
            const meta = [
                item.reference_number ? "Record ref: " + item.reference_number : "Record ref: SEC-" + String(item.id).padStart(8, "0"),
                item.source_system,
                item.actor_type ? "Actor: " + item.actor_type : "",
                item.actor_reference ? "Actor reference: " + item.actor_reference : ""
            ].filter(Boolean).join(" · ");
            return '<article class="audit-event">' +
                '<div class="audit-event-head"><div><div class="audit-event-title">' + escapeHTML(title) + '</div>' +
                '<div class="audit-event-meta">' + escapeHTML(retentionFriendlyDate(item.occurred_at)) + '<br>' + escapeHTML(meta) +
                '</div></div><div><span class="audit-severity ' + escapeHTML(String(item.severity || "info").toLowerCase()) + '">' +
                escapeHTML(item.severity || "info") + '</span><div class="audit-event-meta">Outcome: ' + escapeHTML(item.outcome || "unknown") + '</div></div></div>' +
                '<details><summary>Event details</summary><pre>' + escapeHTML(details) + '</pre></details>' +
                (getAuditRetentionHoldTarget(item)
                    ? '<div class="audit-hold-action"><button class="secondary-button small-button" onclick="openAuditRetentionHold(' + Number(item.id) + ')">Place retention hold</button><div id="audit-hold-form-' + Number(item.id) + '"></div></div>'
                    : '') +
                '</article>';
        }).join("");
}
