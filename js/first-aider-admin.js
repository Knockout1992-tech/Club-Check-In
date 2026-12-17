/* =========================================================
   FIRST-AIDER MANAGEMENT
   System Admin only. Volunteers are not app users.
   Presentation refresh only; existing RPCs and safeguards retained.
   ========================================================= */

let firstAiderAdminData = null;
let firstAiderActivePanel = "coverage";
let firstAiderEquipmentFilter = "all";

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

async function showFirstAiderManagement(filter) {
    if (!requireSystemAdminSession()) return;
    if (filter && ["all", "issued", "attention", "due"].includes(filter)) {
        firstAiderEquipmentFilter = filter;
        firstAiderActivePanel = "equipment";
    }
    if (!await loadFirstAiderAdminData()) return;
    renderFirstAiderManagement();
}

// Dashboard links use this entry point to open the equipment register
// with the matching issue filter already selected.
async function showFirstAiderEquipmentReview(filter) {
    const validFilter = ["attention", "due"].includes(filter) ? filter : "attention";
    await showFirstAiderManagement(validFilter);
}

function firstAiderGroupLabel(group) {
    return group.display_name || group.age_group || "";
}

function setFirstAiderPanel(panel) {
    if (!requireSystemAdminSession()) return;
    if (!["coverage", "volunteers", "equipment", "master"].includes(panel)) return;
    firstAiderActivePanel = panel;
    if (panel === "master") { showFirstAidMasterContents(); return; }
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
            firstAiderEscape(volunteer.name) + '</strong>' + (volunteer.is_dummy ? '<span class="fa-dummy">DUMMY</span>' : '') +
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
    const equipmentBags = firstAiderAdminData.equipment_bags || [];
    const todayKey = new Date().toISOString().slice(0, 10);
    const soonKey = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    const bagReadiness = bag => {
        const items = bag.contents || [];
        const expired = items.some(item => item.expiry_date && item.expiry_date < todayKey);
        const missingExpiry = items.some(item => item.expiry_required && !item.expiry_date);
        const damaged = items.some(item => item.condition_status === "damaged" || item.condition_status === "missing");
        const unchecked = items.some(item => !item.checked_at);
        const approaching = items.some(item => item.expiry_date && item.expiry_date >= todayKey && item.expiry_date <= soonKey);
        const checkDue = bag.next_check_due_date || null;
        const checkOverdue = !!checkDue && checkDue < todayKey;
        const checkDueSoon = !!checkDue && checkDue >= todayKey && checkDue <= soonKey;
        const last = bag.last_checked_at || items.map(item => item.checked_at).filter(Boolean).sort().pop() || null;
        const next = items.map(item => item.expiry_date).filter(date => date && date >= todayKey).sort()[0] || null;
        const needsAttention = !items.length || expired || missingExpiry || damaged || unchecked || checkOverdue;
        const dueSoon = !needsAttention && (approaching || checkDueSoon);
        let status = "Ready", statusClass = "fa-equipment-ready";
        if (!items.length) { status = "Contents not set"; statusClass = "fa-equipment-warning"; }
        else if (expired) { status = "Expired — review"; statusClass = "fa-equipment-danger"; }
        else if (missingExpiry) { status = "Expiry missing — review"; statusClass = "fa-equipment-danger"; }
        else if (damaged) { status = "Item issue — review"; statusClass = "fa-equipment-danger"; }
        else if (unchecked) { status = "Checks required"; statusClass = "fa-equipment-warning"; }
        else if (checkOverdue) { status = "Check overdue"; statusClass = "fa-equipment-danger"; }
        else if (checkDueSoon) { status = "Check due soon"; statusClass = "fa-equipment-warning"; }
        else if (approaching) { status = "Expiry approaching"; statusClass = "fa-equipment-warning"; }
        return { status, statusClass, last, next, checkDue, expired, approaching, checkOverdue, checkDueSoon, needsAttention, dueSoon };
    };
    const bagReadinessById = new Map(equipmentBags.map(bag => [Number(bag.id), bagReadiness(bag)]));
    const issuedBags = equipmentBags.filter(bag => bag.issued);
    const needsAttentionCount = issuedBags.filter(bag => bagReadinessById.get(Number(bag.id)).needsAttention).length;
    const dueSoonCount = issuedBags.filter(bag => bagReadinessById.get(Number(bag.id)).dueSoon).length;
    const equipmentFilter = firstAiderEquipmentFilter || "all";
    const visibleEquipmentBags = equipmentBags.filter(bag => {
        const readiness = bagReadinessById.get(Number(bag.id));
        if (equipmentFilter === "issued") return !!bag.issued;
        if (equipmentFilter === "attention") return !!bag.issued && readiness.needsAttention;
        if (equipmentFilter === "due") return !!bag.issued && readiness.dueSoon;
        return true;
    });
    const dateLabel = value => value ? new Date(String(value).slice(0,10) + "T00:00:00").toLocaleDateString("en-GB") : "—";
    const equipmentCards = visibleEquipmentBags.map(bag => {
        const ageGroupNames = ((bag.issued ? bag.age_groups : (bag.planned_age_groups || bag.age_groups)) || []).map(firstAiderGroupLabel);
        const generatedBagName = ageGroupNames.length ? ageGroupNames.join(" / ") + " First Aid Bag" : "Unallocated First Aid Bag";
        const readiness = bagReadinessById.get(Number(bag.id));
        const expiryClass = readiness.expired ? "is-danger" : readiness.approaching ? "is-warning" : "";
        const checkClass = readiness.checkOverdue ? "is-danger" : readiness.checkDueSoon ? "is-warning" : "";
        const contentsClass = !bag.contents?.length || readiness.status === "Expiry missing — review" || readiness.status === "Item issue — review" || readiness.status === "Checks required" ? "is-warning" : "";
        return '<article class="fa-equipment-card"><div class="fa-equipment-card-head"><div><h4>' + firstAiderEscape(generatedBagName) +
          '</h4><p>' + (ageGroupNames.length ? firstAiderEscape((bag.issued ? 'Covers: ' : 'Planned for: ') + ageGroupNames.join(", ")) : (bag.issued ? 'No age groups allocated' : 'No planned age groups')) + '</p></div><span class="fa-equipment-pill ' +
          (bag.issued ? 'fa-equipment-issued' : 'fa-equipment-not-issued') + '">' + (bag.issued ? 'Issued' : 'Not issued') + '</span></div>' +
          '<div class="fa-equipment-meta"><div><span>Bag contact</span><strong>' + firstAiderEscape(bag.bag_contact_name || 'Not assigned') +
          '</strong></div><div><span>Last checked</span><strong>' + (readiness.last ? dateLabel(readiness.last) : 'Not checked') +
          '</strong></div><div class="' + expiryClass + '"><span>Next expiry</span><strong>' + dateLabel(readiness.next) + '</strong></div>' +
          '<div class="' + checkClass + '"><span>Next check due</span><strong>' + dateLabel(readiness.checkDue) + '</strong></div></div>' +
          '<div class="fa-equipment-footer"><span class="fa-equipment-state ' + readiness.statusClass + ' ' + contentsClass + '">' + firstAiderEscape(readiness.status) + '</span>' +
          '<button class="secondary-button small-button" onclick="showFirstAidBagContents(' + Number(bag.id) + ')">Contents</button> ' +
          '<button class="secondary-button small-button" onclick="showFirstAidBagForm(' + Number(bag.id) + ')">Manage bag</button></div></article>';
    }).join("");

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
        '.fa-admin .fa-coverage-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:11px}' +
        '.fa-admin .fa-coverage-card{min-width:0;padding:12px;border:1px solid #e5e5e5;border-radius:14px;background:#fff;box-shadow:0 3px 10px rgba(0,0,0,.035)}' +
        '.fa-admin .fa-coverage-card.is-gap{border-color:#efcaca;background:#fffafa}' +
        '.fa-admin .fa-coverage-card-top{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:8px}' +
        '.fa-admin .fa-group-name{font-size:16px;font-weight:850;color:#171717;line-height:1.2}' +
        '.fa-admin .fa-status{display:inline-flex;align-items:center;gap:5px;padding:5px 8px;border-radius:20px;font-size:9px;font-weight:850;white-space:nowrap}' +
        '.fa-admin .fa-status:before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor}' +
        '.fa-admin .fa-status-covered{background:#e6f4eb;color:#176b37}.fa-admin .fa-status-gap{background:#fde8e8;color:#b42318}' +
        '.fa-admin .fa-cover-label,.fa-admin .fa-assignment-label{display:block;color:#858585;font-size:9px;font-weight:850;letter-spacing:.8px}' +
        '.fa-admin .fa-cover-names{color:#222;font-size:13px;font-weight:750;line-height:1.35;overflow-wrap:anywhere}' +
        '.fa-admin .fa-shared-line{display:flex;flex-direction:row;align-items:flex-start;justify-content:space-between;gap:8px;margin-top:9px;padding-top:8px;border-top:1px solid #ededed;color:#777;font-size:10px}' +
        '.fa-admin .fa-shared-line strong{color:#444;font-size:11px;font-weight:650;text-align:right;overflow-wrap:anywhere}' +
        '.fa-admin .fa-volunteer-list{display:block;border:1px solid #e5e5e5;border-radius:13px;overflow:hidden;background:#fff}' +
        '.fa-admin .fa-admin-nav{grid-template-columns:repeat(4,minmax(0,1fr));margin-top:20px}' +
        '.fa-admin .fa-volunteer-table-head,.fa-admin .fa-volunteer-row{display:grid;grid-template-columns:minmax(160px,1.25fr) minmax(90px,.7fr) minmax(110px,1fr) 72px 150px;align-items:center;gap:12px;padding:11px 13px}' +
        '.fa-admin .fa-volunteer-table-head{background:#242424;color:#fff;font-size:9px;font-weight:850;letter-spacing:.7px;text-transform:uppercase}' +
        '.fa-admin .fa-volunteer-row{border-top:1px solid #ededed;color:#333;font-size:11px;min-height:57px}' +
        '.fa-admin .fa-volunteer-name{display:flex;align-items:center;gap:9px;min-width:0}.fa-admin .fa-volunteer-name>div{min-width:0}.fa-admin .fa-volunteer-name strong{font-size:12px;color:#191919;overflow-wrap:anywhere}' +
        '.fa-admin .fa-volunteer-cell{min-width:0;overflow-wrap:anywhere}.fa-admin .fa-shared-cell{color:#555}.fa-admin .fa-volunteer-state{font-weight:750;color:#176b37}.fa-admin .fa-unassigned{color:#b42318;font-weight:700}.fa-admin .fa-volunteer-row.is-inactive{background:#f7f7f7}.fa-admin .fa-volunteer-row.is-inactive .fa-volunteer-state{color:#777}' +
        
        
        
        '.fa-admin .fa-avatar{display:flex;flex:0 0 39px;width:39px;height:39px;align-items:center;justify-content:center;border-radius:12px;background:#222;color:#fff;font-size:16px;font-weight:850}' +
        
        '.fa-admin .fa-dummy{display:inline-block;margin-left:6px;padding:3px 6px;border-radius:20px;background:#fff0d8;color:#865400;font-size:9px;font-weight:850}' +
        
        
        '.fa-admin .fa-volunteer-actions{display:flex;gap:5px;justify-content:flex-end}.fa-admin .fa-volunteer-actions button{width:auto;min-width:0;min-height:30px;padding:6px 8px;font-size:10px;white-space:nowrap}' +
        '.fa-admin .fa-inactive-toggle{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;margin-top:18px;padding:12px 14px;border:1px solid #e4e4e4;border-radius:11px;background:#f7f7f7;color:#333;font-size:12px;font-weight:800;text-align:left}' +
        '.fa-admin .fa-inactive-toggle span:last-child{color:#777;font-size:11px}' +
        '.fa-admin .fa-empty{padding:20px;border:1px dashed #d8d8d8;border-radius:12px;color:#777;font-size:12px;text-align:center}' +
        '@media(max-width:760px){.fa-admin .fa-volunteer-table-head{display:none}.fa-admin .fa-volunteer-row{grid-template-columns:minmax(0,.9fr) minmax(0,1.45fr) auto;gap:8px;padding:12px}.fa-admin .fa-volunteer-name{grid-column:1/-1}.fa-admin .fa-volunteer-cell{align-self:start}.fa-admin .fa-volunteer-state{text-align:right;white-space:nowrap}.fa-admin .fa-volunteer-row .fa-volunteer-cell:before{display:inline;margin:0 4px 0 0;color:#888;font-size:8px;font-weight:850;letter-spacing:.35px;text-transform:uppercase}.fa-admin .fa-volunteer-row .fa-volunteer-cell:nth-child(2):before{content:"Main:"}.fa-admin .fa-volunteer-row .fa-volunteer-cell:nth-child(3):before{content:"Shared:"}.fa-admin .fa-volunteer-row .fa-volunteer-state:before{content:"Status:"}.fa-admin .fa-volunteer-actions{grid-column:1/-1;justify-content:flex-start}}' +
        '@media(max-width:480px){.fa-admin .fa-volunteer-list{grid-template-columns:1fr}.fa-admin{padding:12px}.fa-admin .fa-hero{padding:18px}.fa-admin .fa-summary{gap:7px}.fa-admin .fa-summary-card{padding:12px 9px}.fa-admin .fa-summary-card strong{font-size:23px}.fa-admin .fa-summary-card span{font-size:8px}.fa-admin .fa-coverage-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.fa-admin .fa-coverage-card{padding:10px}.fa-admin .fa-group-name{font-size:14px}.fa-admin .fa-status{padding:4px 6px;font-size:8px}.fa-admin .fa-section-heading{align-items:flex-start}.fa-admin .fa-section-heading .primary-button{padding:10px;font-size:12px}}' +
        '.fa-equipment-summary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;margin:8px 0 14px}.fa-equipment-summary>button{display:block;width:100%;padding:12px;border:1px solid #303030;border-radius:11px;background:#242424;color:#fff;text-align:left;cursor:pointer}.fa-equipment-summary>button.is-active{border-color:#777;background:#363636;box-shadow:inset 0 0 0 1px #777}.fa-equipment-summary>button.is-attention{background:#fff4f4;border-color:#f1caca;color:#b42318}.fa-equipment-summary>button.is-due{background:#fff8e8;border-color:#f0d7a5;color:#946200}.fa-equipment-summary strong{display:block;font-size:23px}.fa-equipment-summary span{display:block;margin-top:2px;color:#c8c8c8;font-size:9px;font-weight:800;text-transform:uppercase}.fa-equipment-summary>button.is-attention span{color:#9b3b3b}.fa-equipment-summary>button.is-due span{color:#946200}.fa-equipment-meta>div{min-width:0;padding:8px;border:1px solid transparent;border-radius:9px}.fa-equipment-meta>div.is-warning{background:#fff8e8;border-color:#f0d7a5}.fa-equipment-meta>div.is-danger{background:#fff1f1;border-color:#efcaca}.fa-equipment-meta>div.is-warning strong{color:#946200}.fa-equipment-meta>div.is-danger strong{color:#b42318}.fa-equipment-footer .fa-equipment-state.is-warning{padding:5px 8px;border-radius:8px;background:#fff8e8}.fa-equipment-footer .fa-equipment-state.is-danger{padding:5px 8px;border-radius:8px;background:#fff1f1}' +
        '.fa-equipment-list{display:grid;grid-template-columns:minmax(0,1fr);gap:12px}.fa-equipment-card{border:1px solid #e2e2e2;border-radius:13px;padding:13px}.fa-equipment-card-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}.fa-equipment-card-head>div{flex:1;min-width:0}.fa-equipment-card h4{margin:0;color:#222;font-size:14px;line-height:1.3}.fa-equipment-card p{margin:4px 0;color:#777;font-size:11px;line-height:1.4}.fa-equipment-pill{display:inline-flex;flex:0 0 auto;align-items:center;justify-content:center;white-space:nowrap;min-height:27px;padding:6px 11px;border-radius:20px;font-size:10px;line-height:1;font-weight:850;letter-spacing:.1px}.fa-equipment-issued{background:#e6f4eb;color:#176b37;border:1px solid #b7dfc5}.fa-equipment-not-issued{background:#fff0d9;color:#8a4b08;border:1px solid #f0d19e}' +
        '.fa-catalogue-action{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:13px;margin:0 0 14px;border:1px solid #e2e2e2;border-radius:12px;background:#f8f8f8}.fa-catalogue-action strong,.fa-catalogue-action span{display:block}.fa-catalogue-action strong{font-size:12px;color:#222}.fa-catalogue-action span{font-size:10px;color:#777;margin-top:3px}' +
        '.fa-catalogue-list,.fa-bag-items{display:grid;gap:14px}.fa-catalogue-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px;border:1px solid #e5e5e5;border-radius:11px}.fa-catalogue-row>div:first-child{min-width:0}.fa-catalogue-row strong,.fa-catalogue-row span{display:block}.fa-catalogue-row strong{font-size:12px;color:#222}.fa-catalogue-row span{font-size:10px;color:#777;margin-top:4px}.fa-catalogue-actions{display:flex;gap:6px;flex-shrink:0}.fa-expiry-toggle{display:flex;align-items:flex-start;gap:10px;padding:12px;border:1px solid #ddd;border-radius:10px;margin:12px 0}.fa-expiry-toggle input{margin-top:3px}.fa-expiry-toggle strong,.fa-expiry-toggle small{display:block}.fa-expiry-toggle strong{font-size:12px}.fa-expiry-toggle small{font-size:10px;color:#777;margin-top:3px}.fa-bag-items .fa-bag-item{box-sizing:border-box;width:100%;padding:18px;border:1px solid #d8d8d8;border-radius:14px;background:#fafafa;display:flex!important;flex-direction:column!important;align-items:stretch!important;gap:16px!important}.fa-bag-items .fa-bag-item-head{display:flex!important;flex-direction:column!important;align-items:flex-start!important;justify-content:flex-start!important;gap:8px!important;width:100%;padding:0 0 13px;border-bottom:1px solid #e2e2e2}.fa-bag-items .fa-bag-item-head strong{display:block;width:100%;font-size:15px;color:#222;line-height:1.35;font-weight:800}.fa-bag-items .fa-item-alert,.fa-bag-items .fa-item-ok{display:inline-flex;align-items:center;white-space:nowrap;font-size:10px;font-weight:850;padding:6px 10px;border-radius:20px;background:#fde8e8;color:#b42318}.fa-bag-items .fa-item-ok{background:#e6f4eb;color:#176b37}.fa-bag-items .fa-bag-item-fields{display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:14px!important;width:100%;margin:0!important}.fa-bag-items .fa-bag-item-fields label{display:block!important;width:100%;font-size:12px;font-weight:750;color:#555}.fa-bag-items .fa-bag-item-fields input,.fa-bag-items .fa-bag-item-fields select{box-sizing:border-box;display:block;width:100%;margin-top:7px;min-height:44px;padding:9px 11px;border:1px solid #c9c9c9;border-radius:9px;background:#fff;color:#222;font-size:14px}.fa-bag-items .fa-bag-item-foot{display:flex!important;flex-direction:column!important;align-items:stretch!important;justify-content:flex-start!important;gap:12px!important;width:100%;padding-top:13px;border-top:1px solid #e2e2e2;font-size:12px;color:#666}.fa-bag-items .fa-bag-item-foot>div{display:flex!important;align-items:center;justify-content:flex-start!important;gap:8px!important;flex-wrap:wrap;width:100%}.fa-bag-items .fa-checked-label{display:flex;align-items:center;gap:6px;font-size:12px}.fa-bag-items .fa-checked-label input{margin:0;width:17px;height:17px}.fa-checked-label{display:flex;align-items:center;gap:4px;font-size:10px}.fa-checked-label input{margin:0}.fa-equipment-danger{color:#b42318}' +
        '.fa-equipment-meta{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:14px}.fa-equipment-meta span{display:block;color:#888;font-size:9px;font-weight:800;text-transform:uppercase}.fa-equipment-meta strong{display:block;color:#333;font-size:11px}.fa-equipment-footer{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-top:13px;padding-top:10px;border-top:1px solid #eee}.fa-equipment-state{font-size:10px;font-weight:850}.fa-equipment-ready{color:#176b37}.fa-equipment-warning{color:#946200}.fa-equipment-danger{color:#b42318}' +
        '@media(max-width:480px){.fa-equipment-list{grid-template-columns:minmax(0,1fr);gap:10px}.fa-equipment-card{padding:13px}.fa-equipment-card-head{gap:8px}.fa-equipment-pill{font-size:9px;padding:6px 9px}.fa-equipment-footer{justify-content:flex-start}.fa-equipment-state{flex:1 0 100%}}' +
        '</style><button class="back-button" onclick="showRetentionAdmin()">← System Admin</button>' +
        '<header class="system-admin-hero"><div class="system-admin-hero-copy"><span class="system-admin-kicker">CLUB OPERATIONS</span><h2>First-Aider Management</h2><p>Manage volunteers and age-group cover.</p></div></header>' +
        '<div class="fa-summary">' +
        '<div class="fa-summary-card"><strong>' + activeVolunteers.length + '</strong><span>Active volunteers</span></div>' +
        '<div class="fa-summary-card"><strong>' + coveredCount + '<small style="font-size:14px;color:#bdbdbd"> / ' + groups.length + '</small></strong><span>Groups covered</span></div>' +
        '<div class="fa-summary-card ' + (gapCount ? 'is-gap' : '') + '"><strong>' + gapCount + '</strong><span>Gaps</span></div>' +
        '</div>' +
        (firstAiderActivePanel === "coverage" ?
            '<section class="fa-section"><div class="fa-section-heading"><div><h3>Age groups</h3><p>Main cover and additional shared support.</p></div></div><div class="fa-coverage-grid">' +
            (coverageCards || '<div class="fa-empty">No active age groups found.</div>') + '</div></section>' :
            firstAiderActivePanel === "volunteers" ?
            '<section class="fa-section"><div class="fa-section-heading"><div><h3>Volunteer directory</h3><p>' + activeVolunteers.length + ' active volunteers</p></div><button class="primary-button" onclick="showFirstAiderForm()">＋ Add first aider</button></div>' +
            '<div class="fa-volunteer-list">' + (activeCards ? '<div class="fa-volunteer-table-head"><span>Volunteer</span><span>Main group</span><span>Shared groups</span><span>Status</span><span style="text-align:right">Actions</span></div>' + activeCards : '<div class="fa-empty">No active first-aider volunteers have been added.</div>') + '</div>' +
            (inactiveVolunteers.length ? '<button class="fa-inactive-toggle" type="button" onclick="toggleFirstAiderInactiveList()"><span>Inactive volunteers</span><span>' + inactiveVolunteers.length + ' · Show / hide</span></button><div id="fa-inactive-list" class="fa-volunteer-list" style="display:none;margin-top:10px">' +
            '<div class="fa-volunteer-table-head"><span>Volunteer</span><span>Main group</span><span>Shared groups</span><span>Status</span><span style="text-align:right">Actions</span></div>' + inactiveCards + '</div>' : '') + '</section>' :
            '<section class="fa-section"><div class="fa-section-heading"><div><h3>Equipment register</h3><p>Issued bags, age-group allocations and check dates.</p></div><button class="primary-button" onclick="showFirstAidBagForm()">＋ Add bag</button></div>' +
            '<div class="fa-equipment-summary">' +
            '<button type="button" class="' + (equipmentFilter === "all" ? "is-active" : "") + '" onclick="setFirstAiderEquipmentFilter(\'all\')"><strong>' + equipmentBags.length + '</strong><span>Total bags</span></button>' +
            '<button type="button" class="' + (equipmentFilter === "issued" ? "is-active" : "") + '" onclick="setFirstAiderEquipmentFilter(\'issued\')"><strong>' + issuedBags.length + '</strong><span>Issued</span></button>' +
            '<button type="button" class="is-attention ' + (equipmentFilter === "attention" ? "is-active" : "") + '" onclick="setFirstAiderEquipmentFilter(\'attention\')"><strong>' + needsAttentionCount + '</strong><span>Needs attention</span></button>' +
            '<button type="button" class="is-due ' + (equipmentFilter === "due" ? "is-active" : "") + '" onclick="setFirstAiderEquipmentFilter(\'due\')"><strong>' + dueSoonCount + '</strong><span>Due soon</span></button>' +
            '</div>' +
            '<div class="fa-equipment-list">' + (equipmentCards || '<div class="fa-empty">' + (equipmentBags.length ? 'No bags match this filter.' : 'No equipment bags have been added.') + '</div>') + '</div></section>') +
        '<nav class="system-admin-nav fa-admin-nav" aria-label="First-aider sections">' +
        '<button type="button" class="' + (firstAiderActivePanel === "coverage" ? "is-active" : "") + '" onclick="setFirstAiderPanel(\'coverage\')">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="8" height="7" rx="1"></rect><rect x="13" y="4" width="8" height="7" rx="1"></rect><rect x="3" y="13" width="8" height="7" rx="1"></rect><rect x="13" y="13" width="8" height="7" rx="1"></rect></svg><span>Coverage</span></button>' +
        '<button type="button" class="' + (firstAiderActivePanel === "volunteers" ? "is-active" : "") + '" onclick="setFirstAiderPanel(\'volunteers\')">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3"></circle><path d="M3 20v-1a6 6 0 0 1 12 0v1"></path><path d="M16 5a3 3 0 0 1 0 6M18 14a5 5 0 0 1 3 5v1"></path></svg><span>Volunteers</span></button>' +
        '<button type="button" class="' + (firstAiderActivePanel === "equipment" ? "is-active" : "") + '" onclick="setFirstAiderPanel(\'equipment\')"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7.5 12 3l8 4.5v9L12 21l-8-4.5z"></path><path d="M4 7.5 12 12l8-4.5M12 12v9"></path></svg><span>Equipment</span></button>' +
        '<button type="button" class="' + (firstAiderActivePanel === "master" ? "is-active" : "") + '" onclick="setFirstAiderPanel(\'master\')"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4.5h14v15H5z"></path><path d="M8 8h8M8 12h8M8 16h5"></path></svg><span>Master contents</span></button>' +
        '</nav></div>'
    );
}

function setFirstAiderEquipmentFilter(filter) {
    if (!requireSystemAdminSession()) return;
    if (!["all", "issued", "attention", "due"].includes(filter)) return;
    firstAiderEquipmentFilter = filter;
    renderFirstAiderManagement();
}

function toggleFirstAiderInactiveList() {
    const list = document.getElementById("fa-inactive-list");
    if (!list) return;
    list.style.display = list.style.display === "none" ? "block" : "none";
}

function showFirstAidBagForm(bagId) {
    if (!requireSystemAdminSession() || !firstAiderAdminData) return;
    const bag = bagId == null ? null : (firstAiderAdminData.equipment_bags || []).find(item => Number(item.id) === Number(bagId));
    if (bagId != null && !bag) return;
    const groups = (firstAiderAdminData.age_groups || []).filter(group => group.active);
    const selected = new Set(((bag?.issued ? bag?.age_groups : (bag?.planned_age_groups || bag?.age_groups)) || []).map(group => Number(group.id)));
    const rows = groups.map(group => '<label class="fa-additional-row"><input type="checkbox" class="fa-bag-group" value="' + Number(group.id) + '" ' +
        (selected.has(Number(group.id)) ? 'checked' : '') + '><span>' + firstAiderEscape(firstAiderGroupLabel(group)) + '</span></label>').join("");
    const contacts = ['<option value="">Not assigned</option>'].concat((firstAiderAdminData.bag_contacts || []).map(contact =>
        '<option value="' + firstAiderEscape(contact.person_id) + '" ' + (contact.person_id === bag?.bag_contact_person_id ? 'selected' : '') + '>' +
        firstAiderEscape(contact.name) + '</option>')).join("");
    renderShell('<div class="card season-planner-shell sp-event-editor-page fa-editor-page"><button class="back-button" onclick="setFirstAiderPanel(\'equipment\')">← Equipment register</button>' +
        '<div class="sp-editor-page-heading"><div><h2>' + (bag ? 'Manage equipment bag' : 'Add equipment bag') + '</h2><p>Issue status, allocation and bag contact.</p></div></div>' +
        '<section class="sp-form-panel"><div class="form-group"><label for="fa-bag-issued">Issue status</label><select id="fa-bag-issued"><option value="true" ' + (bag?.issued !== false ? 'selected' : '') + '>Issued</option><option value="false" ' + (bag?.issued === false ? 'selected' : '') + '>Not issued</option></select></div>' +
        '<div class="form-group"><label for="fa-bag-contact">Bag contact</label><select id="fa-bag-contact">' + contacts + '</select><p class="sp-field-hint">Point of contact only, not a first-aider or equipment checker.</p></div>' +
        '<div class="form-group"><label>Age groups covered</label><p class="sp-field-hint">Select the age groups this bag is intended for. If the bag is Not issued, this is a planned allocation only and the current issued bag keeps its coverage. Coverage transfers only when this bag is marked Issued.</p><div class="fa-additional-list">' + rows + '</div></div>' +
        '<p class="sp-field-hint">Check dates will be calculated automatically from completed bag checks and item expiry requirements. They cannot be entered here.</p>' +
        '<div class="sp-editor-actions"><button class="primary-button" onclick="saveFirstAidBag(' + (bag ? Number(bag.id) : 'null') + ')">Save bag</button><button class="secondary-button" onclick="setFirstAiderPanel(\'equipment\')">Cancel</button></div></section></div>');
}
async function saveFirstAidBag(id) {
    if (!requireSystemAdminSession()) return;
    const issued = document.getElementById("fa-bag-issued")?.value === "true";
    const contact = document.getElementById("fa-bag-contact")?.value || null;
    const selected = Array.from(document.querySelectorAll(".fa-bag-group:checked"));
    const { data, error } = await supabaseClient.rpc("save_first_aid_bag", {
        system_admin_pin: currentSystemAdminPIN, requested_id: id == null ? null : Number(id),
        requested_issued: issued, requested_contact_person_id: contact,
        requested_age_group_ids: selected.map(input => Number(input.value))
    });
    if (error || !data || data.success !== true) {
        console.error("Equipment bag save failed:", error || data);
        await appAlert(error?.message || "The equipment bag could not be saved.", "Save failed", "danger"); return;
    }
    if (!await loadFirstAiderAdminData()) return;
    firstAiderActivePanel = "equipment";
    renderFirstAiderManagement();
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
