/* =========================================================
   FIRST-AIDER MANAGEMENT
   Available to System Admin and the restricted First Aider role.
   Presentation refresh only; existing RPCs and safeguards retained.
   ========================================================= */

let firstAiderAdminData = null;
let firstAiderActivePanel = "overview";
let firstAiderEquipmentFilter = "all";

function firstAiderEscape(value) {
    return escapeHTML(String(value ?? ""));
}

async function loadFirstAiderAdminData() {
    if (!requireFirstAiderManagementSession()) return false;
    const { data, error } = await supabaseClient.rpc("get_first_aider_admin_data", {
        system_admin_pin: getFirstAiderManagementCredential()
    });
    if (error || !data) {
        await appAlert("Unable to load first-aider information. Please try again.", "First-aider data unavailable", "danger");
        return false;
    }
    firstAiderAdminData = data;
    return true;
}

async function showFirstAiderManagement() {
    if (!requireFirstAiderManagementSession()) return;
    if (!await loadFirstAiderAdminData()) return;
    renderFirstAiderManagement();
}

function firstAiderGroupLabel(group) {
    return group.display_name || group.age_group || "";
}

function setFirstAiderPanel(panel) {
    if (!requireFirstAiderManagementSession()) return;
    if (!["overview", "coverage", "volunteers", "equipment", "master"].includes(panel)) return;
    firstAiderActivePanel = panel;
    if (panel === "master") { showFirstAidMasterContents(); return; }
    renderFirstAiderManagement();
}

window.renderFirstAiderNavigation = function (active) {
    return "<nav class='system-admin-nav fa-admin-nav' aria-label='First-aider sections'>" +
        "<button type='button' class='" + (active === 'overview' ? 'is-active' : '') + "' onclick=\"setFirstAiderPanel('overview')\"><svg viewBox='0 0 24 24' aria-hidden='true'><rect x='3' y='3' width='8' height='8' rx='1'></rect><rect x='13' y='3' width='8' height='5' rx='1'></rect><rect x='13' y='10' width='8' height='11' rx='1'></rect><rect x='3' y='13' width='8' height='8' rx='1'></rect></svg><span>Overview</span></button>" +
        "<button type='button' class='" + (active === 'coverage' ? 'is-active' : '') + "' onclick=\"setFirstAiderPanel('coverage')\"><svg viewBox='0 0 24 24' aria-hidden='true'><rect x='3' y='4' width='8' height='7' rx='1'></rect><rect x='13' y='4' width='8' height='7' rx='1'></rect><rect x='3' y='13' width='8' height='7' rx='1'></rect><rect x='13' y='13' width='8' height='7' rx='1'></rect></svg><span>Coverage</span></button>" +
        "<button type='button' class='" + (active === 'volunteers' ? 'is-active' : '') + "' onclick=\"setFirstAiderPanel('volunteers')\"><svg viewBox='0 0 24 24' aria-hidden='true'><circle cx='9' cy='8' r='3'></circle><path d='M3 20v-1a6 6 0 0 1 12 0v1'></path><path d='M16 5a3 3 0 0 1 0 6M18 14a5 5 0 0 1 3 5v1'></path></svg><span>First aiders</span></button>" +
        "<button type='button' class='" + (active === 'equipment' ? 'is-active' : '') + "' onclick=\"setFirstAiderPanel('equipment')\"><svg viewBox='0 0 24 24' aria-hidden='true'><path d='M4 7.5 12 3l8 4.5v9L12 21l-8-4.5z'></path><path d='M4 7.5 12 12l8-4.5M12 12v9'></path></svg><span>Equipment</span></button>" +
        "<button type='button' class='" + (active === 'master' ? 'is-active' : '') + "' onclick=\"setFirstAiderPanel('master')\"><svg viewBox='0 0 24 24' aria-hidden='true'><path d='M5 4.5h14v15H5z'></path><path d='M8 8h8M8 12h8M8 16h5'></path></svg><span>Master contents</span></button></nav>";
};

function renderFirstAiderManagement() {
    if (!requireFirstAiderManagementSession() || !firstAiderAdminData) return;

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
    const dateKey = date => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
    const todayDate = new Date();
    const todayKey = dateKey(todayDate);
    const soonDate = new Date(todayDate.getFullYear(), todayDate.getMonth(), todayDate.getDate() + 30);
    const soonKey = dateKey(soonDate);
    const bagReadiness = bag => {
        const items = bag.contents || [];
        const expired = items.some(item => item.expiry_date && item.expiry_date < todayKey);
        const missingExpiry = items.some(item => item.expiry_required && !item.expiry_date);
        const damaged = items.some(item => item.condition_status === "damaged" || item.condition_status === "missing");
        const unchecked = items.some(item => !item.checked_at);
        const approaching = items.some(item => item.expiry_date && item.expiry_date >= todayKey && item.expiry_date <= soonKey);
        const last = items.map(item => item.checked_at).filter(Boolean).sort().slice(-1)[0] || null;
        const next = items.map(item => item.expiry_date).filter(date => date && date >= todayKey).sort()[0] || null;
        const nextCheck = bag.next_check_due_date || null;
        const checkOverdue = Boolean(bag.issued && nextCheck && nextCheck < todayKey);
        let status = items.length ? "Ready" : "Contents not set";
        let statusClass = "fa-equipment-ready";
        if (!items.length || expired || missingExpiry || damaged || unchecked) {
            status = expired ? "Expired — review" : missingExpiry ? "Expiry missing — review" : damaged ? "Item issue — review" : unchecked ? "Checks required" : "Contents not set";
            statusClass = expired || missingExpiry || damaged ? "fa-equipment-danger" : "fa-equipment-warning";
        } else if (checkOverdue) { status = "Check overdue"; statusClass = "fa-equipment-danger"; }
        else if (approaching) { status = "Expiry approaching"; statusClass = "fa-equipment-warning"; }
        return { status, statusClass, last, next, nextCheck };
    };
    const issuedBags = equipmentBags.filter(b => b.issued);
    const unissuedBags = equipmentBags.filter(b => !b.issued);
    const equipmentCategory = bag => {
        const readiness = bagReadiness(bag);
        if (readiness.status !== "Ready" && readiness.status !== "Expiry approaching") return "attention";
        if (readiness.status === "Expiry approaching" ||
            (bag.next_check_due_date && bag.next_check_due_date >= todayKey && bag.next_check_due_date <= soonKey) ||
            (bag.contents || []).some(item => item.expiry_date && item.expiry_date >= todayKey && item.expiry_date <= soonKey)) return "due";
        return "ready";
    };
    const categoryOrder = { attention: 0, due: 1, ready: 2 };
    const sortedIssuedBags = [...issuedBags].sort((a, b) => categoryOrder[equipmentCategory(a)] - categoryOrder[equipmentCategory(b)]);
    const bagCard = bag => {
        const ageGroupNames = ((bag.issued ? bag.age_groups : (bag.planned_age_groups || bag.age_groups)) || []).map(firstAiderGroupLabel);
        const generatedBagName = ageGroupNames.length ? ageGroupNames.join(" / ") + " First Aid Bag" : "Unallocated First Aid Bag";
        const readiness = bagReadiness(bag);
        const category = bag.issued ? equipmentCategory(bag) : "unissued";
        const categoryLabel = category === "attention" ? "Needs attention" : category === "due" ? "Due soon" : category === "ready" ? "Ready" : "Not issued";
        const dateLabel = value => value ? new Date(value + "T00:00:00").toLocaleDateString('en-GB') : "—";
        return '<article class="fa-equipment-card fa-equipment-card-' + category + '"><div class="fa-equipment-card-head"><div><h4>' + firstAiderEscape(generatedBagName) +
          '</h4><p>' + (ageGroupNames.length ? firstAiderEscape((bag.issued ? 'Covers: ' : 'Planned for: ') + ageGroupNames.join(", ")) : (bag.issued ? 'No age groups allocated' : 'No planned age groups')) + '</p></div><span class="fa-equipment-pill ' +
          (bag.issued ? 'fa-equipment-issued' : 'fa-equipment-not-issued') + '">' + (bag.issued ? 'Issued' : 'Not issued') + '</span></div>' +
          '<div class="fa-equipment-priority fa-equipment-priority-' + category + '">' + categoryLabel + '</div>' +
          '<div class="fa-equipment-meta"><div><span>Bag contact</span><strong>' + firstAiderEscape(bag.bag_contact_name || 'Not assigned') +
          '</strong></div><div><span>Last checked</span><strong>' + (readiness.last ? new Date(readiness.last).toLocaleDateString('en-GB') : 'Not checked') +
          '</strong></div><div><span>Next expiry</span><strong>' + dateLabel(readiness.next) + '</strong></div><div><span>Next check due</span><strong>' + dateLabel(readiness.nextCheck) + '</strong></div></div>' +
          '<div class="fa-equipment-footer"><span class="fa-equipment-state ' + readiness.statusClass + '">' + firstAiderEscape(readiness.status) + '</span>' +
          '<button class="secondary-button small-button" onclick="showFirstAidBagContents(' + Number(bag.id) + ')">Contents</button> ' +
          '<button class="secondary-button small-button" onclick="showFirstAidBagForm(' + Number(bag.id) + ')">Manage bag</button></div></article>';
    };
    const attentionBags = issuedBags.filter(b => equipmentCategory(b) === "attention");
    const dueSoonBags = issuedBags.filter(b => equipmentCategory(b) === "due");
    const readyBags = issuedBags.filter(b => equipmentCategory(b) === "ready");
    const filterBags = firstAiderEquipmentFilter === "all" ? equipmentBags :
        firstAiderEquipmentFilter === "issued" ? sortedIssuedBags :
        firstAiderEquipmentFilter === "attention" ? attentionBags :
        firstAiderEquipmentFilter === "due" ? dueSoonBags : sortedIssuedBags;
    const equipmentCards = filterBags.map(bagCard).join("");


    const expiredBags = issuedBags.filter(b => (b.contents || []).some(item => item.expiry_date && item.expiry_date < todayKey));
    const overdueExpiredBags = issuedBags.filter(b =>
        (b.next_check_due_date && b.next_check_due_date < todayKey) ||
        (b.contents || []).some(item => item.expiry_date && item.expiry_date < todayKey)
    );
    const overdueChecks = issuedBags.filter(b => b.next_check_due_date && b.next_check_due_date < todayKey);
    const upcomingChecks = issuedBags.filter(b => b.next_check_due_date && b.next_check_due_date >= todayKey && b.next_check_due_date <= soonKey);
    const contentReviewBags = issuedBags.filter(b => (b.contents || []).some(item =>
        (item.expiry_date && item.expiry_date < todayKey) ||
        (item.expiry_required && !item.expiry_date) ||
        item.condition_status === "damaged" || item.condition_status === "missing" || !item.checked_at
    ));
    const upcomingExpiryBags = issuedBags.filter(b =>
        (b.contents || []).some(item => item.expiry_date && item.expiry_date >= todayKey && item.expiry_date <= soonKey)
    );
    // Due soon uses the same exclusive category as the equipment filter.
    // Bags already needing attention remain in that higher-priority category.
    const upcomingReviewBags = dueSoonBags;
    const attentionRow = (symbol, title, detail, count, tone, panel) =>
        '<button type="button" class="fa-overview-alert ' + tone + '" onclick="setFirstAiderPanel(\'' + panel + '\')">' +
        '<span class="fa-overview-alert-icon">' + symbol + '</span><span class="fa-overview-alert-copy"><strong>' + title +
        '</strong><small>' + detail + '</small></span><b>' + count + '</b><span class="fa-overview-alert-arrow">›</span></button>';
    const unassignedFirstAiders = activeVolunteers.filter(v => !(v.assignments || []).length);
    const equipmentIssueCount = attentionBags.length;
    const overviewContent =
        '<section class="fa-overview-grid" aria-label="First-aider provision health">' +
          '<button type="button" class="fa-overview-card is-coverage" onclick="setFirstAiderPanel(\'coverage\')"><div class="fa-overview-card-top"><span class="fa-overview-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 7.5 9-4.5 9 4.5-9 4.5-9-4.5ZM3 12l9 4.5 9-4.5M3 16.5 12 21l9-4.5"/></svg></span><span class="fa-overview-label">COVERAGE</span></div>' +
            '<strong class="' + (gapCount ? 'has-issues' : 'is-clear') + '">' + (gapCount || '✓') + '</strong><p>' + (gapCount ? 'Age groups without main cover' : 'All age groups have main cover') + '</p>' +
            '<span class="fa-overview-foot ' + (gapCount ? 'is-warning' : 'is-good') + '">' + (gapCount ? 'Needs attention' : 'Coverage looks good') + '</span></button>' +
          '<button type="button" class="fa-overview-card is-people" onclick="setFirstAiderPanel(\'volunteers\')"><div class="fa-overview-card-top"><span class="fa-overview-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20v-1.5A4.5 4.5 0 0 1 7 14h4a4.5 4.5 0 0 1 4.5 4.5V20M16 5a3.5 3.5 0 0 1 0 6.5M17 14h.5a4 4 0 0 1 4 4v2"/></svg></span><span class="fa-overview-label">FIRST AIDERS</span></div>' +
            '<strong class="' + (unassignedFirstAiders.length ? 'has-issues' : 'is-clear') + '">' + (unassignedFirstAiders.length || '✓') + '</strong><p>' + (unassignedFirstAiders.length ? 'Active first aiders without assignment' : 'All active first aiders assigned') + '</p>' +
            '<span class="fa-overview-foot ' + (unassignedFirstAiders.length ? 'is-warning' : 'is-good') + '">' + (unassignedFirstAiders.length ? 'Needs attention' : 'Assignments look good') + '</span></button>' +
          '<button type="button" class="fa-overview-card is-equipment" onclick="setFirstAiderEquipmentFilter(\'attention\')"><div class="fa-overview-card-top"><span class="fa-overview-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M12 11v6M9 14h6"/></svg></span><span class="fa-overview-label">EQUIPMENT</span></div>' +
            '<strong class="' + (equipmentIssueCount ? 'has-issues' : 'is-clear') + '">' + (equipmentIssueCount || '✓') + '</strong><p>' + (equipmentIssueCount ? 'Issued bags needing attention' : 'No current bag readiness issues') + '</p>' +
            '<span class="fa-overview-foot ' + (equipmentIssueCount ? 'is-warning' : 'is-good') + '">' + (equipmentIssueCount ? 'Check bag readiness' : 'Current checks look good') + '</span></button>' +
          '<button type="button" class="fa-overview-card is-reviews" onclick="setFirstAiderEquipmentFilter(\'due\')"><div class="fa-overview-card-top"><span class="fa-overview-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4.5" width="18" height="17" rx="2"/><path d="M8 2.5v4M16 2.5v4M3 9.5h18M8 14h3M8 17h7"/></svg></span><span class="fa-overview-label">REVIEWS COMING UP</span></div>' +
            '<strong class="' + (upcomingReviewBags.length ? 'has-issues' : 'is-clear') + '">' + (upcomingReviewBags.length || '✓') + '</strong><p>' + (upcomingReviewBags.length ? 'Issued bags with a check or item expiry due in 30 days' : 'No checks or item expiries due in the next 30 days') + '</p>' +
            '<span class="fa-overview-foot ' + (upcomingReviewBags.length ? 'is-warning' : 'is-good') + '">' + (upcomingReviewBags.length ? 'Plan upcoming reviews' : 'Upcoming schedule looks clear') + '</span></button>' +
        '</section>';

    renderShell(
        '<div class="card system-admin-home fa-admin">' + systemAdminDashboardStyles + '<style>' +
        '.fa-admin{max-width:960px;margin:0 auto;padding:clamp(14px,3vw,26px)}' +
        '.fa-admin .fa-overview-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:11px;margin:0 0 18px}' +
        '.fa-admin .fa-overview-card{position:relative;overflow:hidden;min-width:0;padding:16px 15px 15px;border:1px solid #e0e3e8;border-radius:15px;background:#fff;box-shadow:0 4px 13px rgba(22,34,51,.055)}' +
        '.fa-admin button.fa-overview-card{display:block;width:100%;font:inherit;text-align:left;color:inherit;cursor:pointer;appearance:none;-webkit-appearance:none}.fa-admin button.fa-overview-card:focus-visible{outline:3px solid #397fca;outline-offset:3px}.fa-admin button.fa-overview-card:hover{transform:translateY(-1px);box-shadow:0 7px 17px rgba(22,34,51,.10)}' +
        '.fa-admin .fa-overview-card:before{content:"";position:absolute;inset:0 0 auto;height:4px;background:var(--fa-accent)}' +
        '.fa-admin .fa-overview-card.is-coverage{--fa-accent:#3984d6;--fa-tint:#eaf3ff;--fa-ink:#245f9e}' +
        '.fa-admin .fa-overview-card.is-people{--fa-accent:#8a69c7;--fa-tint:#f2edfb;--fa-ink:#6545a2}' +
        '.fa-admin .fa-overview-card.is-equipment{--fa-accent:#239b91;--fa-tint:#e8f7f5;--fa-ink:#16746d}' +
        '.fa-admin .fa-overview-card.is-reviews{--fa-accent:#d49a35;--fa-tint:#fff5e3;--fa-ink:#936318}' +
        '.fa-admin .fa-overview-card.is-alert{--fa-accent:#c43d36;--fa-tint:#fff0ef;--fa-ink:#a52b25}' +
        '.fa-admin .fa-overview-card .fa-overview-dual{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:2px}' +
        '.fa-admin .fa-overview-card .fa-overview-dual>div+div{padding-left:12px;border-left:1px solid #e6e8ec}' +
        '.fa-admin .fa-overview-card .fa-overview-dual strong{display:block;color:#171c25;font-size:27px;line-height:1.05;font-weight:850;font-variant-numeric:tabular-nums}' +
        '.fa-admin .fa-overview-card .fa-overview-dual strong small{font-size:14px;color:#9299a5}' +
        '.fa-admin .fa-overview-card .fa-overview-dual p{margin:5px 0 6px;color:#333b48;font-size:11px;font-weight:750}' +
        '.fa-admin .fa-overview-foot.is-danger{color:#b42318;font-weight:850}' +
        '.fa-admin .fa-overview-card-top{display:flex;align-items:center;gap:9px;margin:2px 0 12px}' +
        '.fa-admin .fa-overview-icon{display:inline-flex;width:36px;height:36px;align-items:center;justify-content:center;border-radius:11px;background:var(--fa-tint);color:var(--fa-ink)}' +
        '.fa-admin .fa-overview-icon svg,.fa-admin .fa-overview-alert-icon svg{display:block;width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}' +
        '.fa-admin .fa-overview-label{font-size:9px;font-weight:850;letter-spacing:.9px;color:var(--fa-ink)}' +
        '.fa-admin .fa-overview-card>strong{display:block;color:#171717;font-size:27px;line-height:1.05;font-weight:850;font-variant-numeric:tabular-nums}' +
        '.fa-admin .fa-overview-card>strong.has-issues{color:#b42318}.fa-admin .fa-overview-card>strong.is-clear{color:#17804f;font-size:30px}' +
        '.fa-admin .fa-overview-card>strong small{font-size:15px;color:#888}.fa-admin .fa-overview-card>p{margin:5px 0 8px;color:#333;font-size:12px;font-weight:750}' +
        '.fa-admin .fa-overview-foot{display:block;color:#777;font-size:10px;line-height:1.35}.fa-admin .fa-overview-foot.is-warning{color:#946200;font-weight:800}.fa-admin .fa-overview-foot.is-good{color:#176b37;font-weight:800}' +
        '.fa-admin .fa-overview-section{margin:0 0 16px;padding:17px;border:1px solid #e1e1e1;border-radius:15px;background:#fff;box-shadow:0 3px 10px rgba(0,0,0,.035)}' +
        '.fa-admin .fa-overview-section-heading h3{margin:0 0 4px;color:#222;font-size:17px}.fa-admin .fa-overview-section-heading p{margin:0 0 12px;color:#888;font-size:11px;line-height:1.45}' +
        '.fa-admin .fa-overview-alert-list{display:grid;gap:8px}.fa-admin .fa-overview-alert{display:flex;align-items:center;gap:10px;width:100%;min-width:0;padding:11px;border:1px solid #e4e4e4;border-radius:11px;background:#fff;color:#222;text-align:left;cursor:pointer}' +
        '.fa-admin .fa-overview-alert.is-danger{border-left:4px solid #b42318}.fa-admin .fa-overview-alert.is-warning{border-left:4px solid #c18a22}' +
        '.fa-admin .fa-overview-alert-icon{display:flex;flex:0 0 32px;width:32px;height:32px;align-items:center;justify-content:center;border-radius:10px;background:#f2f4f7;color:#515c6b;font-weight:900}' +
        '.fa-admin .fa-overview-alert.is-danger .fa-overview-alert-icon{background:#fff0ef;color:#b42318}.fa-admin .fa-overview-alert.is-warning .fa-overview-alert-icon{background:#fff5e4;color:#a66b12}' +
        '.fa-admin .fa-overview-alert-copy{display:block;flex:1;min-width:0}.fa-admin .fa-overview-alert-copy strong,.fa-admin .fa-overview-alert-copy small{display:block}.fa-admin .fa-overview-alert-copy strong{font-size:12px}.fa-admin .fa-overview-alert-copy small{margin-top:3px;color:#777;font-size:10px;line-height:1.35}' +
        '.fa-admin .fa-overview-alert>b{font-size:17px;font-variant-numeric:tabular-nums}.fa-admin .fa-overview-alert-arrow{color:#888;font-size:21px}' +
        '.fa-admin .fa-overview-all-clear{display:flex;flex-direction:column;gap:4px;padding:15px;border:1px solid #cfe3d4;border-radius:11px;background:#f2f8f3;color:#176b37}.fa-admin .fa-overview-all-clear strong{font-size:13px}.fa-admin .fa-overview-all-clear span{font-size:11px;color:#456b50}.fa-admin .fa-overview-note{margin:10px 0 0;color:#946200;font-size:10px;font-weight:750}' +
        '.fa-admin .fa-overview-hero{position:relative;overflow:hidden;border:0;border-radius:19px;background:linear-gradient(135deg,#171717 0%,#292929 100%);box-shadow:none;padding:22px;margin:4px 0 18px;color:#fff}' +
        '.fa-admin .fa-overview-hero:after{content:"";position:absolute;right:-48px;top:-88px;width:210px;height:210px;border:1px solid rgba(255,255,255,.16);border-radius:50%;box-shadow:0 0 0 22px rgba(255,255,255,.045),0 0 0 48px rgba(255,255,255,.03);pointer-events:none}' +
        '.fa-admin .fa-overview-hero .system-admin-hero-copy{position:relative;z-index:1}.fa-admin .fa-overview-hero .system-admin-kicker{color:#bdbdbd}.fa-admin .fa-overview-hero h2{color:#fff}.fa-admin .fa-overview-hero p{color:#d0d0d0}' +
        '.fa-admin .fa-overview-card{isolation:isolate;border:1px solid #343434;border-radius:16px;background:linear-gradient(145deg,#292929,#202020);box-shadow:none;color:#fff;padding:16px 15px 15px}' +
        '.fa-admin .fa-overview-card:before{display:none}.fa-admin .fa-overview-card:after{content:"";position:absolute;z-index:-1;right:-48px;top:-82px;width:185px;height:185px;border:1px solid rgba(255,255,255,.22);border-radius:50%;box-shadow:0 0 0 19px rgba(255,255,255,.075),0 0 0 40px rgba(255,255,255,.045);pointer-events:none}' +
        '.fa-admin button.fa-overview-card:hover{transform:translateY(-1px);border-color:#555;box-shadow:0 7px 18px rgba(0,0,0,.14)}' +
        '.fa-admin .fa-overview-card-top{position:relative;z-index:1}.fa-admin .fa-overview-icon{background:rgba(255,255,255,.09);color:var(--fa-accent);border:1px solid rgba(255,255,255,.08)}' +
        '.fa-admin .fa-overview-label{color:#c5c5c5}.fa-admin .fa-overview-card>strong{position:relative;z-index:1;color:#fff}.fa-admin .fa-overview-card>strong.has-issues{color:#ffb2a9}.fa-admin .fa-overview-card>strong.is-clear{color:#fff}' +
        '.fa-admin .fa-overview-card>p{position:relative;z-index:1;color:#dedede}.fa-admin .fa-overview-foot{position:relative;z-index:1;color:#bdbdbd}.fa-admin .fa-overview-foot.is-warning{color:#f0c36b}.fa-admin .fa-overview-foot.is-good{color:#83d5a4}' +
        '.fa-admin .fa-overview-card.is-coverage{--fa-accent:#72aef5}.fa-admin .fa-overview-card.is-people{--fa-accent:#b69ae8}.fa-admin .fa-overview-card.is-equipment{--fa-accent:#69d0c5}.fa-admin .fa-overview-card.is-reviews{--fa-accent:#edbd65}' +
        '@media(max-width:480px){.fa-admin .fa-overview-grid{gap:8px}.fa-admin .fa-overview-card{padding:12px}.fa-admin .fa-overview-card>strong{font-size:24px}.fa-admin .fa-overview-section{padding:13px}}' +
        '.fa-admin .fa-hero{position:relative;overflow:hidden;padding:22px;border-radius:17px;background:linear-gradient(135deg,#171717,#303030);color:#fff;margin:4px 0 18px}' +
        '.fa-admin .fa-hero:after{content:"";position:absolute;right:-45px;top:-85px;width:190px;height:190px;border:1px solid rgba(255,255,255,.1);border-radius:50%;box-shadow:0 0 0 22px rgba(255,255,255,.035),0 0 0 48px rgba(255,255,255,.025);pointer-events:none}' +
        '.fa-admin .fa-hero-kicker{font-size:10px;font-weight:800;letter-spacing:1.5px;color:#bdbdbd;text-transform:uppercase}' +
        '.fa-admin .fa-hero h2{position:relative;z-index:1;color:#fff;margin:7px 0 5px;font-size:25px}' +
        '.fa-admin .fa-hero p{position:relative;z-index:1;color:#d0d0d0;margin:0;font-size:13px;line-height:1.45}' +
        '.fa-admin .fa-summary{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:0 0 18px}' +
        '.fa-admin .fa-summary-card{display:block;position:relative;overflow:hidden;box-sizing:border-box;padding:14px 12px;border:1px solid #303030;border-radius:13px;background:#222;color:#fff;min-width:0;text-align:left}.fa-admin .fa-summary-card:after{content:"";position:absolute;right:-38px;top:-72px;width:170px;height:170px;border:1.5px solid rgba(255,255,255,.28);border-radius:50%;box-shadow:0 0 0 18px rgba(255,255,255,.10),0 0 0 38px rgba(255,255,255,.075);pointer-events:none}.fa-admin .fa-summary-card strong,.fa-admin .fa-summary-card span{position:relative;z-index:1}' +
        '.fa-admin .fa-summary-card strong{display:block;font-size:27px;line-height:1.05;font-weight:850;font-variant-numeric:tabular-nums}' +
        '.fa-admin .fa-summary-card span{display:block;margin-top:6px;color:#c3c3c3;font-size:10px;font-weight:800;letter-spacing:.55px;text-transform:uppercase}' +
        '.fa-admin .fa-summary-card.is-gap{background:#222;border-color:#303030;color:#fff}.fa-admin .fa-summary-card.is-gap span{color:#c3c3c3}' +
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
        '.fa-admin .fa-admin-nav{grid-template-columns:repeat(5,minmax(0,1fr));margin-top:20px}' +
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
        '@media(max-width:600px){.fa-admin .fa-summary{grid-template-columns:repeat(2,minmax(0,1fr))}}' +
        '@media(max-width:480px){.fa-admin .fa-volunteer-list{grid-template-columns:1fr}.fa-admin{padding:12px}.fa-admin .fa-hero{padding:18px}.fa-admin .fa-summary{gap:7px}.fa-admin .fa-summary-card{padding:12px 9px}.fa-admin .fa-summary-card strong{font-size:23px}.fa-admin .fa-summary-card span{font-size:8px}.fa-admin .fa-coverage-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.fa-admin .fa-coverage-card{padding:10px}.fa-admin .fa-group-name{font-size:14px}.fa-admin .fa-status{padding:4px 6px;font-size:8px}.fa-admin .fa-section-heading{align-items:flex-start}.fa-admin .fa-section-heading .primary-button{padding:10px;font-size:12px}}' +
        '.fa-equipment-summary{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px;margin:8px 0 14px}.fa-equipment-summary>div{padding:12px;border-radius:11px;background:#242424;color:#fff}.fa-equipment-summary strong{display:block;font-size:23px}.fa-equipment-summary span{display:block;color:#c8c8c8;font-size:9px;font-weight:800;text-transform:uppercase}' +
        '.fa-summary-filter{width:100%;min-width:0;border:1px solid #444;text-align:left;cursor:pointer;font:inherit;transition:border-color .15s,background .15s,box-shadow .15s}.fa-admin .fa-summary-card.fa-summary-filter.is-selected{background:#343434;border:2px solid #fff;color:#fff;box-shadow:inset 0 0 0 1px #343434}.fa-admin .fa-summary-card.fa-summary-filter.is-selected span{color:#fff}.fa-summary-filter:focus-visible{outline:2px solid #fff;outline-offset:2px}.fa-equipment-priority{display:inline-flex;margin-top:10px;padding:5px 9px;border-radius:6px;font-size:10px;font-weight:850}.fa-equipment-priority-attention{background:#fde8e8;color:#a52b25}.fa-equipment-priority-due{background:#fff2d9;color:#865600}.fa-equipment-priority-ready{background:#e8f3eb;color:#176b37}.fa-equipment-priority-unissued{background:#eee;color:#555}.fa-equipment-card-attention{border-left:4px solid #b42318}.fa-equipment-card-due{border-left:4px solid #d49a35}.fa-equipment-card-ready{border-left:4px solid #39845a}.fa-equipment-card-unissued{border-left:4px solid #aaa}.fa-unissued-heading{display:flex;justify-content:space-between;align-items:center;gap:10px;margin:22px 0 9px;padding-top:14px;border-top:1px solid #e5e5e5;color:#444}.fa-unissued-heading strong{font-size:13px}.fa-unissued-heading span{font-size:10px;color:#777}.fa-unissued-list{opacity:.88}.fa-equipment-list{display:grid;grid-template-columns:minmax(0,1fr);gap:12px}.fa-equipment-card{border:1px solid #e2e2e2;border-radius:13px;padding:13px}.fa-equipment-card-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}.fa-equipment-card-head>div{flex:1;min-width:0}.fa-equipment-card h4{margin:0;color:#222;font-size:14px;line-height:1.3}.fa-equipment-card p{margin:4px 0;color:#777;font-size:11px;line-height:1.4}.fa-equipment-pill{display:inline-flex;flex:0 0 auto;align-items:center;justify-content:center;white-space:nowrap;min-height:27px;padding:6px 11px;border-radius:20px;font-size:10px;line-height:1;font-weight:850;letter-spacing:.1px}.fa-equipment-issued{background:#e6f4eb;color:#176b37;border:1px solid #b7dfc5}.fa-equipment-not-issued{background:#fff0d9;color:#8a4b08;border:1px solid #f0d19e}' +
        '.fa-catalogue-action{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:13px;margin:0 0 14px;border:1px solid #e2e2e2;border-radius:12px;background:#f8f8f8}.fa-catalogue-action strong,.fa-catalogue-action span{display:block}.fa-catalogue-action strong{font-size:12px;color:#222}.fa-catalogue-action span{font-size:10px;color:#777;margin-top:3px}' +
        '.fa-catalogue-list,.fa-bag-items{display:grid;gap:14px}.fa-catalogue-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px;border:1px solid #e5e5e5;border-radius:11px}.fa-catalogue-row>div:first-child{min-width:0}.fa-catalogue-row strong,.fa-catalogue-row span{display:block}.fa-catalogue-row strong{font-size:12px;color:#222}.fa-catalogue-row span{font-size:10px;color:#777;margin-top:4px}.fa-catalogue-actions{display:flex;gap:6px;flex-shrink:0}.fa-expiry-toggle{display:flex;align-items:flex-start;gap:10px;padding:12px;border:1px solid #ddd;border-radius:10px;margin:12px 0}.fa-expiry-toggle input{margin-top:3px}.fa-expiry-toggle strong,.fa-expiry-toggle small{display:block}.fa-expiry-toggle strong{font-size:12px}.fa-expiry-toggle small{font-size:10px;color:#777;margin-top:3px}.fa-bag-items .fa-bag-item{box-sizing:border-box;width:100%;padding:18px;border:1px solid #d8d8d8;border-radius:14px;background:#fafafa;display:flex!important;flex-direction:column!important;align-items:stretch!important;gap:16px!important}.fa-bag-items .fa-bag-item-head{display:flex!important;flex-direction:column!important;align-items:flex-start!important;justify-content:flex-start!important;gap:8px!important;width:100%;padding:0 0 13px;border-bottom:1px solid #e2e2e2}.fa-bag-items .fa-bag-item-head strong{display:block;width:100%;font-size:15px;color:#222;line-height:1.35;font-weight:800}.fa-bag-items .fa-item-alert,.fa-bag-items .fa-item-ok{display:inline-flex;align-items:center;white-space:nowrap;font-size:10px;font-weight:850;padding:6px 10px;border-radius:20px;background:#fde8e8;color:#b42318}.fa-bag-items .fa-item-ok{background:#e6f4eb;color:#176b37}.fa-bag-items .fa-bag-item-fields{display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:14px!important;width:100%;margin:0!important}.fa-bag-items .fa-bag-item-fields label{display:block!important;width:100%;font-size:12px;font-weight:750;color:#555}.fa-bag-items .fa-bag-item-fields input,.fa-bag-items .fa-bag-item-fields select{box-sizing:border-box;display:block;width:100%;margin-top:7px;min-height:44px;padding:9px 11px;border:1px solid #c9c9c9;border-radius:9px;background:#fff;color:#222;font-size:14px}.fa-bag-items .fa-bag-item-foot{display:flex!important;flex-direction:column!important;align-items:stretch!important;justify-content:flex-start!important;gap:12px!important;width:100%;padding-top:13px;border-top:1px solid #e2e2e2;font-size:12px;color:#666}.fa-bag-items .fa-bag-item-foot>div{display:flex!important;align-items:center;justify-content:flex-start!important;gap:8px!important;flex-wrap:wrap;width:100%}.fa-bag-items .fa-checked-label{display:flex;align-items:center;gap:6px;font-size:12px}.fa-bag-items .fa-checked-label input{margin:0;width:17px;height:17px}.fa-checked-label{display:flex;align-items:center;gap:4px;font-size:10px}.fa-checked-label input{margin:0}.fa-equipment-danger{color:#b42318}' +
        '.fa-equipment-meta{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:14px}.fa-equipment-meta span{display:block;color:#888;font-size:9px;font-weight:800;text-transform:uppercase}.fa-equipment-meta strong{display:block;color:#333;font-size:11px}.fa-equipment-footer{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-top:13px;padding-top:10px;border-top:1px solid #eee}.fa-equipment-state{font-size:10px;font-weight:850}.fa-equipment-ready{color:#176b37}.fa-equipment-warning{color:#946200}.fa-equipment-danger{color:#b42318}' +
        '@media(max-width:480px){.fa-equipment-list{grid-template-columns:minmax(0,1fr);gap:10px}.fa-equipment-card{padding:13px}.fa-equipment-card-head{gap:8px}.fa-equipment-pill{font-size:9px;padding:6px 9px}.fa-equipment-footer{justify-content:flex-start}.fa-equipment-state{flex:1 0 100%}}' +
        '</style>' +
        ((currentUserRoles.includes("coach") || currentUserRoles.includes("admin")) ? '<button type="button" class="back-button fa-return-link" onclick="returnToPrimaryRole()">' + firstAiderReturnLabel() + '</button>' : "") +
        '<header class="system-admin-hero ' + (firstAiderActivePanel === "overview" ? "fa-overview-hero" : "") + '"><div class="system-admin-hero-copy"><span class="system-admin-kicker">CLUB OPERATIONS</span><h2>First-Aider Management</h2><p>Manage first aiders and age-group cover.</p></div></header>' +
        (firstAiderActivePanel === "overview" ? "" : '<div class="fa-summary">' +
        (["equipment","master"].includes(firstAiderActivePanel) ?
            '<button type="button" class="fa-summary-card fa-summary-filter ' + (firstAiderEquipmentFilter === "all" ? 'is-selected' : '') + '" onclick="setFirstAiderEquipmentFilter(\'all\')"><strong>' + equipmentBags.length + '</strong><span>Total bags</span></button>' +
            '<button type="button" class="fa-summary-card fa-summary-filter ' + (firstAiderEquipmentFilter === "issued" ? 'is-selected' : '') + '" onclick="setFirstAiderEquipmentFilter(\'issued\')"><strong>' + issuedBags.length + '</strong><span>Issued</span></button>' +
            '<button type="button" class="fa-summary-card fa-summary-filter ' + (firstAiderEquipmentFilter === "attention" ? 'is-selected' : '') + '" onclick="setFirstAiderEquipmentFilter(\'attention\')"><strong>' + attentionBags.length + '</strong><span>Needs attention</span></button>' +
            '<button type="button" class="fa-summary-card fa-summary-filter ' + (firstAiderEquipmentFilter === "due" ? 'is-selected' : '') + '" onclick="setFirstAiderEquipmentFilter(\'due\')"><strong>' + dueSoonBags.length + '</strong><span>Due soon</span></button>' :
            '<div class="fa-summary-card"><strong>' + activeVolunteers.length + '</strong><span>Active first aiders</span></div>' +
            '<div class="fa-summary-card"><strong>' + coveredCount + '<small style="font-size:14px;color:#bdbdbd"> / ' + groups.length + '</small></strong><span>Groups covered</span></div>' +
            '<div class="fa-summary-card ' + (gapCount ? 'is-gap' : '') + '"><strong>' + gapCount + '</strong><span>Gaps</span></div>') +
        '</div>') +
        (firstAiderActivePanel === "overview" ? overviewContent :
        (firstAiderActivePanel === "coverage" ?
            '<section class="fa-section"><div class="fa-section-heading"><div><h3>Age groups</h3><p>Main cover and additional shared support.</p></div></div><div class="fa-coverage-grid">' +
            (coverageCards || '<div class="fa-empty">No active age groups found.</div>') + '</div></section>' :
            firstAiderActivePanel === "volunteers" ?
            '<section class="fa-section"><div class="fa-section-heading"><div><h3>First aider directory</h3><p>' + activeVolunteers.length + ' active first aiders</p></div><button class="primary-button" onclick="showFirstAiderForm()">＋ Add first aider</button></div>' +
            '<div class="fa-volunteer-list">' + (activeCards ? '<div class="fa-volunteer-table-head"><span>First aider</span><span>Main group</span><span>Shared groups</span><span>Status</span><span style="text-align:right">Actions</span></div>' + activeCards : '<div class="fa-empty">No active first aiders have been added.</div>') + '</div>' +
            (inactiveVolunteers.length ? '<button class="fa-inactive-toggle" type="button" onclick="toggleFirstAiderInactiveList()"><span>Inactive first aiders</span><span>' + inactiveVolunteers.length + ' · Show / hide</span></button><div id="fa-inactive-list" class="fa-volunteer-list" style="display:none;margin-top:10px">' +
            '<div class="fa-volunteer-table-head"><span>First aider</span><span>Main group</span><span>Shared groups</span><span>Status</span><span style="text-align:right">Actions</span></div>' + inactiveCards + '</div>' : '') + '</section>' :
            '<section class="fa-section"><div class="fa-section-heading"><div><h3>Equipment register</h3><p>Issued bags, age-group allocations and check dates.</p></div><button class="primary-button" onclick="showFirstAidBagForm()">＋ Add bag</button></div>' +
            '<div class="fa-equipment-list">' + (equipmentCards || '<div class="fa-empty">No bags match this filter.</div>') + '</div>' +
            '</section>')) +
        window.renderFirstAiderNavigation(firstAiderActivePanel) + '</div>'
    );
    refreshFirstAiderNotificationInbox();
}


async function refreshFirstAiderNotificationInbox() {
    if (!currentAuthSessionToken || !currentPersonID || typeof getInstallationID !== "function") return;
    const root = document.querySelector(".fa-admin");
    if (!root) return;
    try {
        const { data, error } = await supabaseClient.rpc("get_personal_notification_inbox", {
            supplied_session_token: currentAuthSessionToken,
            supplied_installation_id: getInstallationID()
        });
        if (error || !data?.success) return;
        const notifications = (data.notifications || []).filter(item =>
            String(item.rule_key || "").startsWith("first_aid_")
        );
        const existing = root.querySelector("#fa-notification-inbox");
        if (existing) existing.remove();
        if (!notifications.length) return;
        const grouped = new Map();
        notifications.forEach(item => {
            const bagId = Number(item.payload?.bag_id || 0);
            const key = String(item.rule_key) + ":" + bagId;
            if (!grouped.has(key)) grouped.set(key, { bagId, ruleKey: item.rule_key, items: [] });
            grouped.get(key).items.push(item);
        });
        const rows = [...grouped.values()].map(group => {
            const first = group.items[0];
            const count = group.items.length;
            const deliveryIds = encodeURIComponent(JSON.stringify(group.items.map(item => item.delivery_id)));
            let title = first.title || "Equipment reminder";
            let body = first.body || "";
            if (count > 1) {
                title = count + (String(group.ruleKey).includes("expired") ? " items expired" :
                    String(group.ruleKey).includes("expiry_approaching") ? " items approaching expiry" :
                    " equipment reminders");
                body = count + " items in first-aid bag " + group.bagId + " require attention.";
            }
            const date = first.scheduled_for ? new Date(first.scheduled_for).toLocaleDateString("en-GB") : "";
            return '<button type="button" class="fa-notification-row" onclick="openFirstAiderNotification(\\'' +
                deliveryIds + '\\',' + group.bagId + ')">' +
                '<span class="fa-notification-mark" aria-hidden="true">!</span><span class="fa-notification-copy"><strong>' +
                firstAiderEscape(title) + '</strong><small>' +
                firstAiderEscape(body) + (date ? " · " + firstAiderEscape(date) : "") +
                '</small></span><span class="fa-notification-arrow">›</span></button>';
        }).join("");
        const panel = '<section id="fa-notification-inbox" class="fa-notification-inbox" aria-label="Equipment notifications">' +
            '<div class="fa-notification-heading"><div><h3>Equipment notifications</h3><p>' +
            notifications.length + ' outstanding reminder' + (notifications.length === 1 ? '' : 's') +
            '</p></div><span class="fa-notification-count">' + notifications.length + '</span></div>' +
            rows + '</section><style>' +
            '.fa-admin .fa-notification-inbox{margin:0 0 16px;padding:14px;border:1px solid #d8d8d8;border-radius:14px;background:#f4f4f4}' +
            '.fa-admin .fa-notification-heading{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:9px}' +
            '.fa-admin .fa-notification-heading h3{margin:0;color:#222;font-size:15px}.fa-admin .fa-notification-heading p{margin:3px 0 0;color:#777;font-size:10px}' +
            '.fa-admin .fa-notification-count{display:flex;width:30px;height:30px;align-items:center;justify-content:center;border:2px solid #777;border-radius:50%;font-size:12px;font-weight:850;color:#333}' +
            '.fa-admin .fa-notification-row{display:flex;align-items:center;gap:10px;width:100%;padding:10px 2px;border:0;border-top:1px solid #ddd;background:transparent;text-align:left;cursor:pointer;color:#222}' +
            '.fa-admin .fa-notification-mark{display:flex;flex:0 0 28px;width:28px;height:28px;align-items:center;justify-content:center;border-radius:50%;background:#292929;color:#fff;font-weight:900}' +
            '.fa-admin .fa-notification-copy{display:block;flex:1;min-width:0}.fa-admin .fa-notification-copy strong,.fa-admin .fa-notification-copy small{display:block}.fa-admin .fa-notification-copy strong{font-size:12px}.fa-admin .fa-notification-copy small{margin-top:3px;color:#777;font-size:10px;line-height:1.4}.fa-admin .fa-notification-arrow{font-size:20px;color:#888}' +
            '</style>';
        const hero = root.querySelector(".fa-overview-hero");
        if (hero) hero.insertAdjacentHTML("afterend", panel);
        else root.insertAdjacentHTML("afterbegin", panel);
    } catch (error) {
        console.warn("Could not load First-Aider notification inbox:", error);
    }
}

async function openFirstAiderNotification(encodedDeliveryIds, bagId) {
    if (!currentAuthSessionToken || !encodedDeliveryIds) return;
    try {
        const deliveryIds = JSON.parse(decodeURIComponent(encodedDeliveryIds));
        for (const deliveryId of deliveryIds) {
            await supabaseClient.rpc("mark_personal_notification_read", {
                supplied_session_token: currentAuthSessionToken,
                supplied_installation_id: getInstallationID(),
                supplied_delivery_id: deliveryId
            });
        }
    } catch (error) {
        console.warn("Could not mark equipment notification as read:", error);
    }
    if (Number(bagId) > 0) setFirstAiderPanel("equipment");
}

function setFirstAiderEquipmentFilter(filter) {
    if (!["all", "issued", "attention", "due"].includes(filter)) return;
    firstAiderEquipmentFilter = filter;
    firstAiderActivePanel = "equipment";
    renderFirstAiderManagement();
}

function toggleFirstAiderInactiveList() {
    const list = document.getElementById("fa-inactive-list");
    if (!list) return;
    list.style.display = list.style.display === "none" ? "block" : "none";
}

function showFirstAidBagForm(bagId) {
    if (!requireFirstAiderManagementSession() || !firstAiderAdminData) return;
    const bag = bagId == null ? null : (firstAiderAdminData.equipment_bags || []).find(item => Number(item.id) === Number(bagId));
    if (bagId != null && !bag) return;

    const groups = (firstAiderAdminData.age_groups || []).filter(group => group.active);
    const selected = new Set(((bag?.issued ? bag?.age_groups : (bag?.planned_age_groups || bag?.age_groups)) || []).map(group => Number(group.id)));
    const rows = groups.length ? groups.map(group => {
        const id = Number(group.id);
        return '<label class="um-create-check-row" for="fa-bag-group-' + id + '">' +
            '<input type="checkbox" class="fa-bag-group" id="fa-bag-group-' + id + '" value="' + id + '" ' +
            (selected.has(id) ? 'checked' : '') + '><span>' + firstAiderEscape(firstAiderGroupLabel(group)) + '</span></label>';
    }).join("") : '<p class="um-create-hint">No active age groups are available.</p>';

    const contacts = ['<option value="">Not assigned</option>'].concat((firstAiderAdminData.bag_contacts || []).map(contact =>
        '<option value="' + firstAiderEscape(contact.person_id) + '" ' + (contact.person_id === bag?.bag_contact_person_id ? 'selected' : '') + '>' +
        firstAiderEscape(contact.name) + '</option>')).join("");
    const defaultNextCheck = bag?.next_check_due_date || (bag?.last_checked_at
        ? new Date(new Date(bag.last_checked_at).setFullYear(new Date(bag.last_checked_at).getFullYear() + 1)).toISOString().slice(0,10)
        : "");

    openClubFormModal({
        id: "firstAidBagFormModal",
        kicker: bag ? "FIRST-AIDER MANAGEMENT · EQUIPMENT" : "FIRST-AIDER MANAGEMENT · NEW EQUIPMENT",
        title: bag ? "Manage equipment bag" : "Add equipment bag",
        description: "Set the issue status, age-group allocation and bag contact.",
        body: `
            <div class="um-create-field">
                <label class="um-create-field-label" for="fa-bag-issued">Issue status</label>
                <select class="um-create-select" id="fa-bag-issued">
                    <option value="true" ${bag?.issued !== false ? "selected" : ""}>Issued</option>
                    <option value="false" ${bag?.issued === false ? "selected" : ""}>Not issued</option>
                </select>
            </div>
            <div class="um-create-field">
                <label class="um-create-field-label" for="fa-bag-contact">Bag contact</label>
                <select class="um-create-select" id="fa-bag-contact">${contacts}</select>
                <p class="um-create-hint">Point of contact only, not a first-aider or equipment checker.</p>
            </div>
            <div class="um-create-field">
                <label class="um-create-field-label">Age groups covered</label>
                <p class="um-create-hint">Select the age groups this bag is intended for. If the bag is Not issued, this is a planned allocation only and the current issued bag keeps its coverage. Coverage transfers only when this bag is marked Issued.</p>
                <div class="um-create-check-list">${rows}</div>
            </div>
            ${bag ? `
            <div class="um-create-field">
                <label class="um-create-field-label" for="fa-bag-next-check">Next check due</label>
                <input class="um-create-input" id="fa-bag-next-check" type="date" value="${firstAiderEscape(defaultNextCheck)}">
                <p class="um-create-hint">Defaults to 12 months after the last check. Change it here if the bag needs checking sooner or later.</p>
            </div>` : ""}`,
        submitLabel: bag ? "Save changes" : "Add equipment bag",
        onSubmit: () => saveFirstAidBag(bag ? Number(bag.id) : null),
        focusId: "fa-bag-issued"
    });
}
async function saveFirstAidBag(id) {
    if (!requireFirstAiderManagementSession()) return;
    const issued = document.getElementById("fa-bag-issued")?.value === "true";
    const contact = document.getElementById("fa-bag-contact")?.value || null;
    const selected = Array.from(document.querySelectorAll(".fa-bag-group:checked"));
    const { data, error } = await supabaseClient.rpc("save_first_aid_bag", {
        system_admin_pin: getFirstAiderManagementCredential(), requested_id: id == null ? null : Number(id),
        requested_issued: issued, requested_contact_person_id: contact,
        requested_age_group_ids: selected.map(input => Number(input.value))
    });
    if (error || !data || data.success !== true) {
        console.error("Equipment bag save failed:", error || data);
        await appAlert(error?.message || "The equipment bag could not be saved.", "Save failed", "danger"); return;
    }
    const savedBagId = id == null ? Number(data.id || data.bag_id) : Number(id);
    const nextCheckDate = document.getElementById("fa-bag-next-check")?.value;
    if (savedBagId && document.getElementById("fa-bag-next-check")) {
        const dateResult = await supabaseClient.rpc("set_first_aid_bag_next_check_date", {
            system_admin_pin: getFirstAiderManagementCredential(),
            requested_bag_id: savedBagId,
            requested_next_check_due_date: nextCheckDate || null
        });
        if (dateResult.error || !dateResult.data?.success) {
            await appAlert("The bag was saved, but its next check date could not be updated. Please reopen Manage bag and try again.", "Date not saved", "danger");
            return;
        }
    }
    if (!await loadFirstAiderAdminData()) return;
    firstAiderActivePanel = "equipment";
    renderFirstAiderManagement();
}

let firstAiderFormSelectedGroups = new Set();
let firstAiderFormPreviousMainId = null;

function renderFirstAiderAdditionalGroups() {
    const mainGroup = Number(document.getElementById("fa-main-group")?.value);
    const container = document.getElementById("fa-additional-groups");
    if (!container || !mainGroup) return;

    const hasRendered = container.dataset.rendered === "true";
    const selected = hasRendered
        ? new Set(Array.from(container.querySelectorAll("input:checked")).map(input => Number(input.value)))
        : new Set(firstAiderFormSelectedGroups);
    if (hasRendered && firstAiderFormPreviousMainId && firstAiderFormPreviousMainId !== mainGroup) {
        selected.add(firstAiderFormPreviousMainId);
    }
    firstAiderFormSelectedGroups = selected;
    firstAiderFormSelectedGroups.delete(mainGroup);

    const groups = (firstAiderAdminData?.age_groups || []).filter(g => g.active && Number(g.id) !== mainGroup);
    container.innerHTML = groups.length ? groups.map(g => {
        const id = Number(g.id);
        return '<label class="um-create-check-row" for="fa-extra-' + id + '">' +
            '<input type="checkbox" id="fa-extra-' + id + '" value="' + id + '" ' +
            (firstAiderFormSelectedGroups.has(id) ? "checked" : "") + '>' +
            '<span>' + firstAiderEscape(firstAiderGroupLabel(g)) + '</span></label>';
    }).join("") : '<div class="um-create-hint">No other active age groups.</div>';

    container.dataset.rendered = "true";
    firstAiderFormPreviousMainId = mainGroup;
}

function showFirstAiderForm(volunteer) {
    if (!requireFirstAiderManagementSession() || !firstAiderAdminData) return;
    const groups = (firstAiderAdminData.age_groups || []).filter(g => g.active);
    if (!groups.length) {
        appAlert("There are no active age groups available.", "No age groups", "warning");
        return;
    }

    const assignments = volunteer ? (volunteer.assignments || []) : [];
    const main = assignments.find(a => a.is_main);
    const mainId = main ? Number(main.age_group_id) : Number(groups[0].id);
    firstAiderFormSelectedGroups = new Set(assignments.filter(a => !a.is_main).map(a => Number(a.age_group_id)));
    firstAiderFormPreviousMainId = mainId;

    const options = groups.map(g => '<option value="' + Number(g.id) + '" ' +
        (Number(g.id) === mainId ? "selected" : "") + '>' +
        firstAiderEscape(firstAiderGroupLabel(g)) + '</option>').join("");

    openClubFormModal({
        id: "firstAiderFormModal",
        kicker: volunteer ? "FIRST-AIDER MANAGEMENT · UPDATE DETAILS" : "FIRST-AIDER MANAGEMENT · NEW VOLUNTEER",
        title: volunteer ? "Edit first aider" : "Add first aider",
        description: "Set the first aider’s name, main age group and any additional/shared cover.",
        body: `
            <div class="um-create-field">
                <label class="um-create-field-label" for="fa-name">First aider name</label>
                <input class="um-create-input" id="fa-name" type="text" maxlength="80" autocomplete="off" value="${firstAiderEscape(volunteer ? volunteer.name : "")}" placeholder="Enter volunteer name">
            </div>
            <div class="um-create-field">
                <label class="um-create-field-label" for="fa-main-group">Main age group</label>
                <select class="um-create-select" id="fa-main-group" onchange="renderFirstAiderAdditionalGroups()">${options}</select>
            </div>
            <div class="um-create-field">
                <label class="um-create-field-label">Additional/shared cover</label>
                <p class="um-create-hint">Select any additional age groups this first aider can cover.</p>
                <div class="um-create-check-list" id="fa-additional-groups"></div>
            </div>`,
        submitLabel: "Save first aider",
        onSubmit: () => saveFirstAider(volunteer ? Number(volunteer.id) : null),
        focusId: "fa-name",
        submitOnEnter: true,
        onEnter: () => saveFirstAider(volunteer ? Number(volunteer.id) : null)
    });
    renderFirstAiderAdditionalGroups();
}

function editFirstAider(id) {
    if (!requireFirstAiderManagementSession() || !firstAiderAdminData) return;
    const volunteer = (firstAiderAdminData.volunteers || []).find(v => Number(v.id) === Number(id));
    if (!volunteer) return;
    showFirstAiderForm(volunteer);
}

async function saveFirstAider(id) {
    if (!requireFirstAiderManagementSession()) return;
    let name = (document.getElementById("fa-name")?.value || "").trim();
    const existingVolunteer = id === null ? null : (firstAiderAdminData?.volunteers || []).find(v => Number(v.id) === Number(id));
    if (existingVolunteer?.is_dummy && !/^DUMMY\b/i.test(name)) name = "DUMMY - " + name;
    const mainGroup = Number(document.getElementById("fa-main-group")?.value);
    if (!name || name.length > 80 || !mainGroup) {
        await appAlert("Enter a first aider name and select a main age group.", "Check the details", "warning");
        return;
    }
    const additional = [];
    (firstAiderAdminData.age_groups || []).filter(g => g.active && Number(g.id) !== mainGroup).forEach(g => {
        const check = document.getElementById("fa-extra-" + Number(g.id));
        if (check?.checked) additional.push({ age_group_id: Number(g.id), pitch: "" });
    });
    const { data, error } = await supabaseClient.rpc("save_first_aider", {
        system_admin_pin: getFirstAiderManagementCredential(),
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
    closeClubFormModal("firstAiderFormModal");
    await appAlert("First-aider details saved.", "Saved", "success");
    await showFirstAiderManagement();
}

async function toggleFirstAiderActive(id, active) {
    if (!requireFirstAiderManagementSession()) return;
    const action = active ? "reactivate" : "deactivate";
    if (!await appConfirm("Are you sure you want to " + action + " this first aider?", "Confirm " + action, action === "deactivate" ? "Deactivate" : "Reactivate")) return;
    const { data, error } = await supabaseClient.rpc("set_first_aider_active", {
        system_admin_pin: getFirstAiderManagementCredential(),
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

// Deployment trigger: equipment review summary metrics.