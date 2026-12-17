/* =========================================================
   FIRST-AIDER MANAGEMENT
   System Admin only. Volunteers are not app users.
   Presentation refresh only; existing RPCs and safeguards retained.
   ========================================================= */

let firstAiderAdminData = null;
let firstAiderActivePanel = "coverage";

function firstAiderEscape(value) {
    return escapeHTML(String(value ?? ""));
}

async function loadFirstAiderAdminData() {
    if (!requireSystemAdminSession()) return false;
    const { data, error } = await supabaseClient.rpc("get_first_aider_admin_data", {
        system_admin_pin: currentSystemAdminPIN
    });
    if (error || !data) {
        await appAlert("Unable to load first-aider information. Please try again.", "First-aider data unavailable", "danger");
        return false;
    }
    firstAiderAdminData = data;
    return true;
}

async function showFirstAiderManagement() {
    if (!requireSystemAdminSession()) return;
    if (!await loadFirstAiderAdminData()) return;
    renderFirstAiderManagement();
}

function firstAiderGroupLabel(group) {
    return group.display_name || group.age_group || "";
}

function setFirstAiderPanel(panel) {
    if (!requireSystemAdminSession()) return;
    if (!["coverage", "volunteers"].includes(panel)) return;
    firstAiderActivePanel = panel;
    renderFirstAiderManagement();
}

function renderFirstAiderManagement() {
    if (!requireSystemAdminSession() || !firstAiderAdminData) return;

    const groups = (firstAiderAdminData.age_groups || []).filter(g => g.active);
    const volunteers = firstAiderAdminData.volunteers || [];
    const activeVolunteers = volunteers.filter(v => v.active);
    const inactiveVolunteers = volunteers.filter(v => !v.active);
    const coverage = groups.map(group => {
        const main = [], shared = [];
        activeVolunteers.forEach(volunteer => (volunteer.assignments || []).forEach(assignment => {
            if (Number(assignment.age_group_id) !== Number(group.id)) return;
            (assignment.is_main ? main : shared).push(volunteer.name);
        }));
        return { group, main, shared };
    });
    const coveredCount = coverage.filter(item => item.main.length > 0).length;
    const gapCount = coverage.length - coveredCount;
    const sharedCount = coverage.filter(item => item.shared.length > 0).length;
    const dummyCount = volunteers.filter(v => v.is_dummy).length;

    const coverageCards = coverage.map(item => {
        const covered = item.main.length > 0;
        return '<article class="fa-coverage-card ' + (covered ? 'is-covered' : 'is-gap') + '">' +
            '<div class="fa-coverage-card-top"><div class="fa-group-name">' +
            firstAiderEscape(firstAiderGroupLabel(item.group)) + '</div>' +
            '<span class="fa-status ' + (covered ? 'fa-status-covered' : 'fa-status-gap') + '">' +
            (covered ? 'Covered' : 'Gap') + '</span></div>' +
            '<div class="fa-shared-line"><span>Main</span><strong>' +
            (covered ? item.main.map(firstAiderEscape).join(', ') : 'No coverage') + '</strong></div>' +
            (item.shared.length ? '<div class="fa-shared-line"><span>Shared</span><strong>' +
            item.shared.map(firstAiderEscape).join(', ') + '</strong></div>' : '') +
            '</article>';
    }).join('');

    const volunteerCard = volunteer => {
        const assignments = volunteer.assignments || [];
        const main = assignments.find(a => a.is_main);
        const additional = assignments.filter(a => !a.is_main);
        return '<div class="fa-volunteer-row ' + (volunteer.active ? '' : 'is-inactive') + '">' +
            '<div class="fa-volunteer-name"><span class="fa-avatar" aria-hidden="true">' +
            firstAiderEscape((volunteer.name || '?').trim().charAt(0).toUpperCase()) + '</span><div><strong>' +
            firstAiderEscape(volunteer.name) + '</strong>' +
            '</div></div><div class="fa-volunteer-cell">' +
            (main ? firstAiderEscape(firstAiderGroupLabel(main)) : '<span class="fa-unassigned">Not assigned</span>') +
            '</div><div class="fa-volunteer-cell fa-shared-cell">' +
            (additional.length ? additional.map(a => firstAiderEscape(firstAiderGroupLabel(a))).join(', ') : '—') +
            '</div><div class="fa-volunteer-cell fa-volunteer-state">' + (volunteer.active ? 'Active' : 'Inactive') +
            '</div><div class="fa-volunteer-actions">' +
            '<button class="secondary-button small-button" onclick="editFirstAider(' + Number(volunteer.id) + ')">Edit</button>' +
            '<button class="secondary-button small-button" onclick="toggleFirstAiderActive(' + Number(volunteer.id) + ',' + (!volunteer.active) + ')">' +
            (volunteer.active ? 'Deactivate' : 'Reactivate') + '</button></div></div>';
    };

    const activeCards = activeVolunteers.map(volunteerCard).join('');
    const inactiveCards = inactiveVolunteers.map(volunteerCard).join('');

    renderShell(
        '<div class="card system-admin-home fa-admin">' + systemAdminDashboardStyles + '<style>' +
        '.fa-admin{max-width:960px;margin:0 auto;padding:clamp(14px,3vw,26px)}' +
        '.fa-admin .fa-hero{position:relative;overflow:hidden;padding:22px;border-radius:17px;background:linear-gradient(135deg,#171717,#303030);color:#fff;margin:4px 0 18px}' +
        '.fa-admin .fa-hero:after{content:"";position:absolute;right:-45px;top:-85px;width:190px;height:190px;border:1px solid rgba(255,255,255,.1);border-radius:50%;box-shadow:0 0 0 22px rgba(255,255,255,.035),0 0 0 48px rgba(255,255,255,.025);pointer-events:none}' +
        '.fa-admin .fa-hero-kicker{font-size:10px;font-weight:800;letter-spacing:1.5px;color:#bdbdbd;text-transform:uppercase}' +
        '.fa-admin .fa-hero h2{position:relative;z-index:1;color:#fff;margin:7px 0 5px;font-size:25px}' +
        '.fa-admin .fa-hero p{position:relative;z-index:1;color:#d0d0d0;margin:0;font-size:13px;line-height:1.45}' +
        '.fa-admin .fa-summary{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:0 0 18px}' +
        '.fa-admin .fa-summary-card{padding:14px 12px;border:1px solid #303030;border-radius:13px;background:#222;color:#fff;min-width:0}' +
        '.fa-admin .fa-summary-card strong{display:block;font-size:27px;line-height:1.05;font-weight:850;font-variant-numeric:tabular-nums}' +
        '.fa-admin .fa-summary-card span{display:block;margin-top:6px;color:#c3c3c3;font-size:10px;font-weight:800;letter-spacing:.55px;text-transform:uppercase}' +
        '.fa-admin .fa-summary-card.is-gap{background:#fff7f7;border-color:#f1caca;color:#b42318}.fa-admin .fa-summary-card.is-gap span{color:#9b3b3b}' +
        '.fa-admin .fa-section{margin:18px 0 0;padding:18px;border:1px solid #e1e1e1;border-radius:16px;background:#fff;box-shadow:0 3px 10px rgba(0,0,0,.035)}.fa-admin .fa-section-heading{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;margin-bottom:12px}' +
        '.fa-admin .fa-section-heading h3{margin:5px 0 3px;font-size:17px;color:#222}.fa-admin .fa-section-heading p{margin:0;color:#888;font-size:11px;line-height:1.45}' +
        '.fa-admin .fa-section-heading .primary-button{width:auto;white-space:nowrap;padding:11px 14px;font-size:13px;border-radius:10px}' +
        '.fa-admin .fa-coverage-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:14px}' +
        '.fa-admin .fa-coverage-card{min-width:0;padding:17px;border:1px solid #e5e5e5;border-radius:14px;background:#fff;box-shadow:0 3px 10px rgba(0,0,0,.035)}' +
        '.fa-admin .fa-coverage-card.is-gap{border-color:#efcaca;background:#fffafa}' +
        '.fa-admin .fa-coverage-card-top{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:13px;padding-bottom:10px;border-bottom:1px solid #ededed}' +
        '.fa-admin .fa-group-name{font-size:16px;font-weight:850;color:#171717;line-height:1.2}' +
        '.fa-admin .fa-status{display:inline-flex;align-items:center;gap:5px;padding:5px 8px;border-radius:20px;font-size:9px;font-weight:850;white-space:nowrap}' +
        '.fa-admin .fa-status:before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor}' +
        '.fa-admin .fa-status-covered{background:#e6f4eb;color:#176b37}.fa-admin .fa-status-gap{background:#fde8e8;color:#b42318}' +
        '.fa-admin .fa-cover-label,.fa-admin .fa-assignment-label{display:block;color:#858585;font-size:9px;font-weight:850;letter-spacing:.8px}' +
        '.fa-admin .fa-cover-names{color:#222;font-size:13px;font-weight:750;line-height:1.35;overflow-wrap:anywhere}' +
        '.fa-admin .fa-shared-line{display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-start;gap:5px;margin-top:11px;padding-top:10px;border-top:1px solid #ededed;color:#858585;font-size:10px;font-weight:800;letter-spacing:.55px;text-transform:uppercase}' +
        '.fa-admin .fa-shared-line strong{display:block;width:100%;color:#333;font-size:13px;font-weight:650;line-height:1.45;text-align:left;letter-spacing:0;text-transform:none;overflow-wrap:anywhere}' +
        '.fa-admin .fa-volunteer-list{display:block;border:1px solid #e5e5e5;border-radius:13px;overflow:hidden;background:#fff}' +
        '.fa-admin .fa-admin-nav{grid-template-columns:repeat(2,minmax(0,1fr));margin-top:20px}' +
        '.fa-admin .fa-volunteer-table-head,.fa-admin .fa-volunteer-row{display:grid;grid-template-columns:minmax(160px,1.25fr) minmax(90px,.7fr) minmax(110px,1fr) 72px 150px;align-items:center;gap:12px;padding:11px 13px}' +
        '.fa-admin .fa-volunteer-table-head{background:#242424;color:#fff;font-size:9px;font-weight:850;letter-spacing:.7px;text-transform:uppercase}' +
        '.fa-admin .fa-volunteer-row{border-top:1px solid #ededed;color:#333;font-size:11px;min-height:64px}' +
        '.fa-admin .fa-volunteer-name{display:flex;align-items:center;gap:9px;min-width:0}.fa-admin .fa-volunteer-name>div{min-width:0}.fa-admin .fa-volunteer-name strong{font-size:12px;color:#191919;overflow-wrap:anywhere}' +
        '.fa-admin .fa-volunteer-cell{min-width:0;overflow-wrap:anywhere}.fa-admin .fa-shared-cell{color:#555}.fa-admin .fa-volunteer-state{font-weight:750;color:#176b37}.fa-admin .fa-unassigned{color:#b42318;font-weight:700}.fa-admin .fa-volunteer-row.is-inactive{background:#f7f7f7}.fa-admin .fa-volunteer-row.is-inactive .fa-volunteer-state{color:#777}' +
        
        
        
        '.fa-admin .fa-avatar{display:flex;flex:0 0 39px;width:39px;height:39px;align-items:center;justify-content:center;border-radius:12px;background:#222;color:#fff;font-size:16px;font-weight:850}' +
        
        '.fa-admin .fa-dummy{display:inline-block;margin-left:6px;padding:3px 6px;border-radius:20px;background:#fff0d8;color:#865400;font-size:9px;font-weight:850}' +
        
        
        '.fa-admin .fa-volunteer-actions{display:flex;gap:5px;justify-content:flex-end}.fa-admin .fa-volunteer-actions button{width:auto;min-width:0;min-height:30px;padding:6px 8px;font-size:10px;white-space:nowrap}' +
        '.fa-admin .fa-inactive-toggle{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;margin-top:18px;padding:12px 14px;border:1px solid #e4e4e4;border-radius:11px;background:#f7f7f7;color:#333;font-size:12px;font-weight:800;text-align:left}' +
        '.fa-admin .fa-inactive-toggle span:last-child{color:#777;font-size:11px}' +
        '.fa-admin .fa-dummy-note{margin:0 0 12px;padding:11px 13px;border:1px solid #ead7ad;border-radius:10px;background:#fffaf0;color:#70551c;font-size:12px;line-height:1.45}' +
        '.fa-admin .fa-empty{padding:20px;border:1px dashed #d8d8d8;border-radius:12px;color:#777;font-size:12px;text-align:center}' +
        '@media(max-width:760px){.fa-admin .fa-volunteer-table-head{display:none}.fa-admin .fa-volunteer-row{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px;padding:15px}.fa-admin .fa-volunteer-name{grid-column:1/-1;padding-bottom:10px;border-bottom:1px solid #eee}.fa-admin .fa-volunteer-cell{padding:2px 0}.fa-admin .fa-volunteer-actions{grid-column:1/-1;justify-content:flex-start;padding-top:10px;border-top:1px solid #eee}.fa-admin .fa-volunteer-actions button{min-height:36px;padding:8px 13px;font-size:11px}.fa-admin .fa-volunteer-state{text-align:left}.fa-admin .fa-volunteer-row .fa-volunteer-cell:before{display:block;margin-bottom:5px;color:#888;font-size:8px;font-weight:850;letter-spacing:.5px;text-transform:uppercase}.fa-admin .fa-volunteer-row .fa-volunteer-cell:nth-child(2):before{content:"Main group"}.fa-admin .fa-volunteer-row .fa-volunteer-cell:nth-child(3):before{content:"Shared groups"}.fa-admin .fa-volunteer-row .fa-volunteer-state:before{content:"Status"}}' +
        '@media(max-width:480px){.fa-admin .fa-volunteer-list{grid-template-columns:1fr}.fa-admin{padding:12px}.fa-admin .fa-hero{padding:18px}.fa-admin .fa-summary{gap:7px}.fa-admin .fa-summary-card{padding:12px 9px}.fa-admin .fa-summary-card strong{font-size:23px}.fa-admin .fa-summary-card span{font-size:8px}.fa-admin .fa-coverage-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.fa-admin .fa-coverage-card{padding:10px}.fa-admin .fa-group-name{font-size:14px}.fa-admin .fa-status{padding:4px 6px;font-size:8px}.fa-admin .fa-section-heading{align-items:flex-start}.fa-admin .fa-section-heading .primary-button{padding:10px;font-size:12px}}' +
        '</style><button class="back-button" onclick="showRetentionAdmin()">← System Admin</button>' +
        '<header class="system-admin-hero"><div class="system-admin-hero-copy"><span class="system-admin-kicker">CLUB OPERATIONS</span><h2>First-Aider Management</h2><p>Manage volunteers and age-group cover.</p></div></header>' +
        '<div class="fa-summary">' +
        '<div class="fa-summary-card"><strong>' + activeVolunteers.length + '</strong><span>Active volunteers</span></div>' +
        '<div class="fa-summary-card"><strong>' + coveredCount + '<small style="font-size:14px;color:#bdbdbd"> / ' + groups.length + '</small></strong><span>Groups covered</span></div>' +
        '<div class="fa-summary-card ' + (gapCount ? 'is-gap' : '') + '"><strong>' + gapCount + '</strong><span>Gaps</span></div>' +
        '</div>' +
        (firstAiderActivePanel === "coverage" ?
            '<section class="fa-section"><div class="fa-section-heading"><div><h3>Age groups</h3><p>Main cover and additional shared support.</p></div></div>' +
            '<div class="fa-coverage-grid">' + (coverageCards || '<div class="fa-empty">No active age groups found.</div>') + '</div></section>' :
            '<section class="fa-section"><div class="fa-section-heading"><div><h3>Volunteer directory</h3>' +
            '<p>' + activeVolunteers.length + ' active volunteer' + (activeVolunteers.length === 1 ? '' : 's') + '</p></div>' +
            '<button class="primary-button" onclick="showFirstAiderForm()">＋ Add first aider</button></div>' +
            (dummyCount ? '<div class="fa-dummy-note"><b>Sample records are present.</b> DUMMY entries are demonstration data only. They can be edited here and are cleared from the System Admin DUMMY Data tool.</div>' : '') +
            '<div class="fa-volunteer-list">' + (activeCards ? '<div class="fa-volunteer-table-head"><span>Volunteer</span><span>Main group</span><span>Shared groups</span><span>Status</span><span style="text-align:right">Actions</span></div>' + activeCards : '<div class="fa-empty">No active first-aider volunteers have been added.</div>') + '</div>' +
            (inactiveVolunteers.length ? '<button class="fa-inactive-toggle" type="button" onclick="toggleFirstAiderInactiveList()"><span>Inactive volunteers</span><span>' +
            inactiveVolunteers.length + ' · Show / hide</span></button><div id="fa-inactive-list" class="fa-volunteer-list" style="display:none;margin-top:10px">' +
            '<div class="fa-volunteer-table-head"><span>Volunteer</span><span>Main group</span><span>Shared groups</span><span>Status</span><span style="text-align:right">Actions</span></div>' + inactiveCards + '</div>' : '') +
            '</section>') +
        '<nav class="system-admin-nav fa-admin-nav" aria-label="First-aider sections">' +
        '<button type="button" class="' + (firstAiderActivePanel === "coverage" ? "is-active" : "") + '" onclick="setFirstAiderPanel(\'coverage\')">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="8" height="7" rx="1"></rect><rect x="13" y="4" width="8" height="7" rx="1"></rect><rect x="3" y="13" width="8" height="7" rx="1"></rect><rect x="13" y="13" width="8" height="7" rx="1"></rect></svg><span>Coverage</span></button>' +
        '<button type="button" class="' + (firstAiderActivePanel === "volunteers" ? "is-active" : "") + '" onclick="setFirstAiderPanel(\'volunteers\')">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3"></circle><path d="M3 20v-1a6 6 0 0 1 12 0v1"></path><path d="M16 5a3 3 0 0 1 0 6M18 14a5 5 0 0 1 3 5v1"></path></svg><span>Volunteers</span></button>' +
        '</nav></div>'
    );
}

function toggleFirstAiderInactiveList() {
    const list = document.getElementById("fa-inactive-list");
    if (!list) return;
    list.style.display = list.style.display === "none" ? "block" : "none";
}

function showFirstAiderForm(volunteer) {
    if (!requireSystemAdminSession() || !firstAiderAdminData) return;
    const groups = (firstAiderAdminData.age_groups || []).filter(g => g.active);
    if (!groups.length) {
        appAlert("There are no active age groups available.", "No age groups", "warning");
        return;
    }
    const assignments = volunteer ? (volunteer.assignments || []) : [];
    const main = assignments.find(a => a.is_main);
    const mainId = main ? Number(main.age_group_id) : Number(groups[0].id);
    const options = groups.map(g => '<option value="' + Number(g.id) + '" ' +
        (Number(g.id) === mainId ? "selected" : "") + '>' +
        firstAiderEscape(firstAiderGroupLabel(g)) + '</option>').join("");
    const additionalRows = groups.filter(g => Number(g.id) !== mainId).map(g => {
        const existing = assignments.find(a => Number(a.age_group_id) === Number(g.id) && !a.is_main);
        const groupId = Number(g.id);
        return '<label class="fa-additional-row" for="fa-extra-' + groupId + '">' +
            '<input type="checkbox" id="fa-extra-' + groupId + '" ' + (existing ? "checked" : "") + '>' +
            '<span>' + firstAiderEscape(firstAiderGroupLabel(g)) + '</span></label>';
    }).join("");
    renderShell(
        '<div class="card season-planner-shell sp-event-editor-page fa-editor-page">' +
        '<button class="back-button" onclick="renderFirstAiderManagement()">← First-Aider Management</button>' +
        '<div class="sp-editor-page-heading"><div><h2>' + (volunteer ? "Edit first aider" : "Add first aider") +
        '</h2><p>Set the volunteer’s main age group and any additional/shared cover.</p></div></div>' +
        '<section class="sp-form-panel"><div class="form-group"><label for="fa-name">Volunteer name</label>' +
        '<input id="fa-name" type="text" maxlength="80" autocomplete="off" value="' +
        firstAiderEscape(volunteer ? volunteer.name : "") + '" placeholder="Enter volunteer name"></div>' +
        '<div class="form-group"><label for="fa-main-group">Main age group</label><select id="fa-main-group">' +
        options + '</select></div><div class="form-group fa-additional-section"><label>Additional/shared cover</label>' +
        '<p class="sp-field-hint">Select any additional age groups this volunteer can cover.</p>' +
        '<div class="fa-additional-list">' + (additionalRows || '<div class="sp-empty">No other active age groups.</div>') +
        '</div></div><div class="sp-editor-actions"><button class="primary-button" onclick="saveFirstAider(' +
        (volunteer ? Number(volunteer.id) : "null") + ')">Save first aider</button>' +
        '<button class="secondary-button" onclick="renderFirstAiderManagement()">Cancel</button></div></section></div>'
    );
}

function editFirstAider(id) {
    if (!requireSystemAdminSession() || !firstAiderAdminData) return;
    const volunteer = (firstAiderAdminData.volunteers || []).find(v => Number(v.id) === Number(id));
    if (!volunteer) return;
    showFirstAiderForm(volunteer);
}

async function saveFirstAider(id) {
    if (!requireSystemAdminSession()) return;
    let name = (document.getElementById("fa-name")?.value || "").trim();
    const existingVolunteer = id === null ? null : (firstAiderAdminData?.volunteers || []).find(v => Number(v.id) === Number(id));
    if (existingVolunteer?.is_dummy && !/^DUMMY\b/i.test(name)) name = "DUMMY - " + name;
    const mainGroup = Number(document.getElementById("fa-main-group")?.value);
    if (!name || name.length > 80 || !mainGroup) {
        await appAlert("Enter a volunteer name and select a main age group.", "Check the details", "warning");
        return;
    }
    const additional = [];
    (firstAiderAdminData.age_groups || []).filter(g => g.active && Number(g.id) !== mainGroup).forEach(g => {
        const check = document.getElementById("fa-extra-" + Number(g.id));
        if (check?.checked) additional.push({ age_group_id: Number(g.id), pitch: "" });
    });
    const { data, error } = await supabaseClient.rpc("save_first_aider", {
        system_admin_pin: currentSystemAdminPIN,
        requested_id: id === null ? null : Number(id),
        requested_name: name,
        requested_main_age_group_id: mainGroup,
        requested_main_pitch: "",
        requested_additional_assignments: additional
    });
    if (error || !data || data.success !== true) {
        await appAlert("The first-aider details could not be saved. Please check the information and try again.", "Save failed", "danger");
        return;
    }
    await appAlert("First-aider details saved.", "Saved", "success");
    await showFirstAiderManagement();
}

async function toggleFirstAiderActive(id, active) {
    if (!requireSystemAdminSession()) return;
    const action = active ? "reactivate" : "deactivate";
    if (!await appConfirm("Are you sure you want to " + action + " this first aider?", "Confirm " + action, action === "deactivate" ? "Deactivate" : "Reactivate")) return;
    const { data, error } = await supabaseClient.rpc("set_first_aider_active", {
        system_admin_pin: currentSystemAdminPIN,
        requested_id: Number(id),
        requested_active: Boolean(active)
    });
    if (error || !data || data.success !== true) {
        await appAlert("The first-aider status could not be changed.", "Update failed", "danger");
        return;
    }
    await showFirstAiderManagement();
}

window.showFirstAiderManagement = showFirstAiderManagement;
