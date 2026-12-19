/* =========================================================
   PARENT GOVERNANCE — COACH / ADMIN
   Club governance only. System Admin has no access here.
   ========================================================= */
let parentGovernanceData = null;
let parentGovernanceBusy = false;
let parentGovernanceActiveTab = "parents";

function parentGovernanceCanOpen() {
    return !!currentAuthSessionToken &&
        (currentUserRoles.includes("admin") || currentUserRoles.includes("coach"));
}

function parentGovernanceIsAdmin() {
    return currentUserRoles.includes("admin");
}

async function parentGovernanceCall(payload = {}) {
    if (!parentGovernanceCanOpen()) throw new Error("You do not have permission to manage parent access.");
    const { data, error } = await supabaseClient.functions.invoke("manage_parent_governance", {
        body: {
            ...payload,
            session_token: currentAuthSessionToken,
            installation_id: installationIDForRequests
        }
    });
    if (error) throw new Error(data?.error || error.message || "Parent management request failed.");
    if (!data?.success) throw new Error(data?.error || "Parent management request failed.");
    return data;
}

function parentGovernanceStatus(parent) {
    if (parent.review_blocked_at) return { label: "Review required", cls: "review" };
    if (parent.verification_status === "verified") return { label: "Verified", cls: "verified" };
    if (parent.verification_status === "rejected") return { label: "Rejected", cls: "rejected" };
    return { label: "Pending verification", cls: "pending" };
}

function parentGovernanceDate(value) {
    if (!value) return "Not recorded";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "Not recorded" : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function parentGovernanceStyles() {
    return `
      <style>
        .pg-page{width:100%;max-width:100%;margin:0;padding:0 0 28px}
        .pg-heading{margin-bottom:14px}
        .pg-heading h2{margin:0 0 5px}
        .pg-heading .subtitle{margin:0}
        .pg-summary{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px;margin:0 0 14px}
        .pg-stat{background:#f5f5f5;border:1px solid #e5e5e5;border-radius:10px;padding:12px 8px;text-align:center}
        .pg-stat strong{display:block;font-size:21px}.pg-stat span{display:block;font-size:11px;color:#666;margin-top:3px}
        .pg-tabs{display:flex;gap:7px;overflow-x:auto;padding:3px 1px 12px;margin:0 0 3px;border-bottom:1px solid #e7e7e7}
        .pg-tab{flex:0 0 auto;width:auto;min-height:38px;padding:9px 13px;border:1px solid #dedede;border-radius:9px;background:#f2f2f2;color:#333;font-size:12px;font-weight:700}
        .pg-tab[aria-selected="true"]{background:#111;color:#fff;border-color:#111}
        .pg-panel{padding-top:15px}
        .pg-panel-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin-bottom:12px}
        .pg-panel-head h3{font-size:17px;margin:0 0 4px}.pg-panel-head p{font-size:12px;color:#666;margin:0;line-height:1.45}
        .pg-row{border-top:1px solid #e9e9e9;padding:13px 0}.pg-row:first-child{border-top:0}
        .pg-row-top{display:flex;justify-content:space-between;gap:10px;align-items:flex-start}
        .pg-name{font-weight:800;font-size:14px;overflow-wrap:anywhere}
        .pg-meta{font-size:11px;color:#666;margin-top:4px;line-height:1.5}
        .pg-pill{display:inline-flex;align-items:center;border-radius:20px;padding:5px 8px;font-size:10px;font-weight:800;white-space:nowrap}
        .pg-pill.pending{background:#fff2d6;color:#76520a}.pg-pill.verified{background:#e1f2e7;color:#17613a}
        .pg-pill.rejected{background:#fbe4e5;color:#8d2630}.pg-pill.review{background:#fce7d7;color:#8c4312}
        .pg-actions{display:flex;gap:7px;flex-wrap:wrap;margin-top:10px}
        .pg-btn{width:auto;border:0;border-radius:8px;padding:9px 12px;font-size:12px;font-weight:700;background:#e9e9e9;color:#171717}
        .pg-btn.good{background:#176b3a;color:#fff}.pg-btn.bad{background:#a72b35;color:#fff}.pg-btn.dark{background:#111;color:#fff}
        .pg-form{display:grid;gap:9px;margin-top:12px}.pg-form label{font-size:12px;font-weight:700}
        .pg-form input,.pg-form textarea{width:100%;min-height:44px;padding:11px;border:1px solid #dedede;border-radius:9px;font:14px Arial,sans-serif}
        .pg-form textarea{min-height:80px;resize:vertical}
        .pg-empty{padding:22px 10px;text-align:center;color:#666;font-size:13px}
        .pg-error{padding:12px;border-radius:9px;background:#fff0ef;color:#922b2b;font-size:12px;margin:10px 0}
        .pg-loading{padding:26px 10px;text-align:center;color:#666}
        @media(max-width:520px){.pg-summary{grid-template-columns:repeat(2,minmax(0,1fr))}.pg-panel-head{align-items:center}}
      </style>`;
}

async function showParentGovernance() {
    if (!parentGovernanceCanOpen()) {
        await appAlert("Parent verification is available to Coaches and Admins only.", "Access restricted", "warning");
        return;
    }
    parentGovernanceActiveTab = "parents";
    renderShell(`
      ${parentGovernanceStyles()}
      <div class="pg-page">
        <div class="card">
          <button class="back-button" onclick="${parentGovernanceIsAdmin() ? "showSeniorDashboard();setTimeout(()=>showAdminDashboardSection('people'),0)" : "showCoachDashboard()"}">← Back to ${parentGovernanceIsAdmin() ? "People & access" : "Coach dashboard"}</button>
          <div class="pg-heading">
            <h2>Parent verification</h2>
            <p class="subtitle">Review parent access and manage registration decisions.</p>
          </div>
          <div id="pgContent" class="pg-loading">Loading parent records…</div>
        </div>
      </div>`);
    await parentGovernanceRefresh();
}

async function parentGovernanceRefresh() {
    const host = document.getElementById("pgContent");
    if (!host || parentGovernanceBusy) return;
    parentGovernanceBusy = true;
    host.innerHTML = '<div class="pg-loading">Refreshing parent records…</div>';
    try {
        parentGovernanceData = await parentGovernanceCall({ action: "list" });
        parentGovernanceRender();
    } catch (error) {
        host.innerHTML = '<div class="pg-error">' + escapeHTML(error.message) + '</div><button class="pg-btn dark" onclick="parentGovernanceRefresh()">Try again</button>';
    } finally { parentGovernanceBusy = false; }
}

function parentGovernanceRender() {
    const host = document.getElementById("pgContent");
    if (!host || !parentGovernanceData) return;
    const data = parentGovernanceData;
    const summary = data.summary || {};
    const parents = data.parents || [];
    const reviews = data.registration_reviews || [];
    const register = data.rejected_register || [];
    const admin = data.actor_role === "admin";
    const tabs = [
        { id: "parents", label: "Parent Accounts", count: parents.length },
        ...(admin ? [
            { id: "reviews", label: "Registration Reviews", count: reviews.length },
            { id: "rejected", label: "Rejected Parents", count: register.length }
        ] : [])
    ];
    if (!tabs.some(tab => tab.id === parentGovernanceActiveTab)) parentGovernanceActiveTab = "parents";
    const tabNav = tabs.map(tab => `
        <button type="button" class="pg-tab" role="tab"
          aria-selected="${parentGovernanceActiveTab === tab.id ? "true" : "false"}"
          aria-controls="pgPanel" onclick="parentGovernanceSetTab('${tab.id}')">
          ${tab.label}${tab.id === "reviews" && tab.count ? " · " + tab.count : ""}
        </button>`).join("");
    let panel = "";
    if (parentGovernanceActiveTab === "parents") {
        panel = `
          <div class="pg-panel-head">
            <div><h3>Parent accounts</h3><p>${admin ? "All registered parent accounts across the club." : "Parents who have submitted a child in one of your assigned age groups."}</p></div>
            <button class="pg-btn" onclick="parentGovernanceRefresh()">Refresh</button>
          </div>
          ${parents.length ? parents.map(parentGovernanceParentRow).join("") : '<div class="pg-empty">No parent accounts found in your access scope.</div>'}`;
    } else if (parentGovernanceActiveTab === "reviews" && admin) {
        panel = `
          <div class="pg-panel-head"><div><h3>Registration reviews</h3><p>Possible matches against the rejected-parent register. A name match is not proof of identity.</p></div><span class="pg-pill ${reviews.length ? "review" : "verified"}">${reviews.length} awaiting review</span></div>
          ${reviews.length ? reviews.map(parentGovernanceReviewRow).join("") : '<div class="pg-empty">No registration reviews waiting.</div>'}`;
    } else if (parentGovernanceActiveTab === "rejected" && admin) {
        panel = `
          <div class="pg-panel-head"><div><h3>Rejected-parent register</h3><p>Club-wide entries managed by Admins. Only add a person where the club has made a confirmed decision.</p></div></div>
          <form class="pg-form" onsubmit="event.preventDefault();parentGovernanceAddRegister()">
            <label for="pgRegisterName">Parent name</label><input id="pgRegisterName" maxlength="100" required>
            <label for="pgRegisterReason">Reason for the club decision</label><textarea id="pgRegisterReason" maxlength="2000" required></textarea>
            <button class="pg-btn dark" type="submit">Add to rejected-parent register</button>
          </form>
          ${register.length ? register.map(parentGovernanceRegisterRow).join("") : '<div class="pg-empty">No rejected-parent register entries.</div>'}`;
    }
    host.innerHTML = `
      <div class="pg-summary">
        <div class="pg-stat"><strong>${summary.total ?? 0}</strong><span>Parents in scope</span></div>
        <div class="pg-stat"><strong>${summary.pending ?? 0}</strong><span>Pending</span></div>
        <div class="pg-stat"><strong>${summary.review ?? 0}</strong><span>Needs review</span></div>
        <div class="pg-stat"><strong>${summary.verified ?? 0}</strong><span>Verified</span></div>
      </div>
      <div class="pg-tabs" role="tablist" aria-label="Parent verification sections">${tabNav}</div>
      <section id="pgPanel" class="pg-panel" role="tabpanel">${panel}</section>`;
}

function parentGovernanceSetTab(tab) {
    if (!["parents", "reviews", "rejected"].includes(tab)) return;
    if (!parentGovernanceIsAdmin() && tab !== "parents") return;
    parentGovernanceActiveTab = tab;
    parentGovernanceRender();
}

function parentGovernanceParentRow(parent) {
    const status = parentGovernanceStatus(parent);
    const admin = parentGovernanceIsAdmin();
    const reason = parent.rejection_reason || parent.review_block_reason || parent.verification_note || "";
    return `
      <article class="pg-row">
        <div class="pg-row-top"><div><div class="pg-name">${escapeHTML(parent.parent_name)}</div><div class="pg-meta">Registered ${parentGovernanceDate(parent.created_at)} · Last active ${parentGovernanceDate(parent.last_activity_at)}</div></div><span class="pg-pill ${status.cls}">${status.label}</span></div>
        ${reason ? '<div class="pg-meta">' + escapeHTML(reason) + '</div>' : ""}
        <div class="pg-actions">
          ${parent.verification_status !== "verified" ? '<button class="pg-btn good" onclick="parentGovernanceDecide(' + Number(parent.id) + ',\'verified\')">Verify parent</button>' : '<button class="pg-btn" onclick="parentGovernanceDecide(' + Number(parent.id) + ',\'pending\')">Return to pending</button>'}
          ${parent.verification_status !== "rejected" ? '<button class="pg-btn bad" onclick="parentGovernanceDecide(' + Number(parent.id) + ',\'rejected\')">Reject access</button>' : ""}
          ${parent.review_blocked_at && admin ? '<button class="pg-btn dark" onclick="parentGovernanceClearBlock(' + Number(parent.id) + ')">Clear temporary block</button>' : ""}
        </div>
      </article>`;
}

function parentGovernanceReviewRow(review) {
    return `
      <article class="pg-row">
        <div class="pg-row-top"><div><div class="pg-name">${escapeHTML(review.submitted_parent_name)}</div><div class="pg-meta">Submitted ${parentGovernanceDate(review.submitted_at)} · Register entry #${Number(review.rejected_register_id)}</div></div><span class="pg-pill review">Review required</span></div>
        <form class="pg-form" onsubmit="event.preventDefault();parentGovernanceReview(${Number(review.id)},this)">
          <label>Admin review notes</label><textarea name="notes" minlength="5" maxlength="2000" required></textarea>
          <div class="pg-actions"><button class="pg-btn good" name="decision" value="cleared" type="submit">Clear match – allow registration</button><button class="pg-btn bad" name="decision" value="rejected" type="submit">Confirm rejected individual</button></div>
        </form>
      </article>`;
}

function parentGovernanceRegisterRow(entry) {
    return `
      <article class="pg-row">
        <div class="pg-row-top"><div><div class="pg-name">${escapeHTML(entry.parent_name)}</div><div class="pg-meta">${escapeHTML(entry.reason)} · Added ${parentGovernanceDate(entry.created_at)}</div></div><span class="pg-pill ${entry.active ? "rejected" : "pending"}">${entry.active ? "Active" : "Closed"}</span></div>
        ${entry.active ? '<div class="pg-actions"><button class="pg-btn" onclick="parentGovernanceCloseRegister(' + Number(entry.id) + ')">Close register entry</button></div>' : '<div class="pg-meta">Closed ' + parentGovernanceDate(entry.closed_at) + '</div>'}
      </article>`;
}

async function parentGovernanceDecide(parentId, decision) {
    let reason = "";
    if (decision === "rejected") {
        reason = window.prompt("Enter the reason for rejecting this parent account:");
        if (reason === null) return;
        if (reason.trim().length < 5) return appAlert("Enter a clear reason of at least five characters.", "Reason required", "warning");
    } else if (decision === "pending") {
        reason = window.prompt("Why is this parent's verification being returned to pending?") || "";
    } else {
        reason = window.prompt("Optional verification note:") || "";
    }
    if (decision === "rejected" && !await appConfirm("This will block this parent account from the parent portal. Continue?", "Reject parent access", "Reject access")) return;
    try {
        await parentGovernanceCall({ action: "decide_parent", parent_id: parentId, decision, reason });
        await appAlert("Parent decision saved and recorded.", "Parent access updated", "success");
        await parentGovernanceRefresh();
    } catch (error) { await appAlert(error.message, "Unable to update parent", "danger"); }
}

async function parentGovernanceReview(reviewId, form) {
    const submitter = form.querySelector('button[type="submit"]:focus') || document.activeElement;
    const decision = submitter?.value;
    const notes = form.elements.notes.value.trim();
    if (!["cleared", "rejected"].includes(decision) || notes.length < 5) return appAlert("Select a decision and enter review notes.", "Review required", "warning");
    const title = decision === "cleared" ? "Clear possible name match" : "Confirm rejected individual";
    if (!await appConfirm(title + "? This decision will be recorded.", title, "Confirm decision")) return;
    try {
        await parentGovernanceCall({ action: "review_registration", review_id: reviewId, decision, notes });
        await appAlert("Registration review completed.", "Review saved", "success");
        await parentGovernanceRefresh();
    } catch (error) { await appAlert(error.message, "Unable to complete review", "danger"); }
}

async function parentGovernanceAddRegister() {
    const name = document.getElementById("pgRegisterName")?.value.trim() || "";
    const reason = document.getElementById("pgRegisterReason")?.value.trim() || "";
    if (name.length < 2 || reason.length < 5) return appAlert("Enter a parent name and a clear reason.", "Details required", "warning");
    if (!await appConfirm("Add " + name + " to the club-wide rejected-parent register? Future matching registrations will be held for Admin review.", "Add rejected-parent entry", "Add entry")) return;
    try {
        await parentGovernanceCall({ action: "add_rejected_register", parent_name: name, reason });
        await appAlert("Rejected-parent register updated.", "Entry added", "success");
        await parentGovernanceRefresh();
    } catch (error) { await appAlert(error.message, "Unable to add entry", "danger"); }
}

async function parentGovernanceCloseRegister(registerId) {
    const notes = window.prompt("Enter the reason for closing this register entry:");
    if (notes === null || notes.trim().length < 5) return;
    try {
        await parentGovernanceCall({ action: "close_rejected_register", register_id: registerId, notes: notes.trim() });
        await appAlert("Register entry closed.", "Updated", "success");
        await parentGovernanceRefresh();
    } catch (error) { await appAlert(error.message, "Unable to close entry", "danger"); }
}

async function parentGovernanceClearBlock(parentId) {
    const reason = window.prompt("Explain why the temporary review block is being cleared:");
    if (reason === null || reason.trim().length < 5) return;
    try {
        await parentGovernanceCall({ action: "clear_review_block", parent_id: parentId, notes: reason.trim() });
        await appAlert("Temporary block cleared.", "Access restored", "success");
        await parentGovernanceRefresh();
    } catch (error) { await appAlert(error.message, "Unable to clear block", "danger"); }
}
