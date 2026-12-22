/* =========================================================
   PARENT GOVERNANCE — COACH / ADMIN
   Club governance only. System Admin has no access here.
   ========================================================= */
let parentGovernanceData = null;
let parentGovernanceBusy = false;
let parentGovernanceDashboardContext = null;

function parentGovernanceCanOpen() {
    return !!currentAuthSessionToken &&
        ((parentGovernanceDashboardContext === "admin" && currentUserRoles.includes("admin")) ||
         (parentGovernanceDashboardContext === "coach" && currentUserRoles.includes("coach")));
}

function parentGovernanceIsAdmin() {
    return parentGovernanceDashboardContext === "admin";
}

async function parentGovernanceCall(payload = {}) {
    if (!parentGovernanceCanOpen()) throw new Error("You do not have permission to manage parent access.");
    const { data, error } = await supabaseClient.functions.invoke("manage_parent_governance", {
        body: {
            ...payload,
            session_token: currentAuthSessionToken,
            installation_id: installationIDForRequests,
            dashboard_context: parentGovernanceDashboardContext
        }
    });
    if (error) throw new Error(data?.error || error.message || "Parent management request failed.");
    if (!data?.success) throw new Error(data?.error || "Parent management request failed.");
    return data;
}

function parentGovernanceStatus(parent) {
    if (parent.review_blocked_at || parent.verification_reversal_review) return { label: "Review required", cls: "review" };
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
        .pg-dashboard{padding:20px;border-radius:20px;background:#fff}
        .pg-dashboard .pg-hero{margin-bottom:16px}
        .pg-dashboard .pg-hero h2{font-size:24px}
        .pg-dashboard .pg-hero p{max-width:520px}
        .pg-dashboard .fa-summary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;margin:0 0 18px}
        .pg-dashboard .fa-summary-card{position:relative;isolation:isolate;overflow:hidden;display:flex;min-height:86px;flex-direction:column;justify-content:center;gap:5px;padding:14px;border:1px solid #343434;border-radius:15px;background:#222;color:#fff}
        .pg-dashboard .fa-summary-card::after{content:"";position:absolute;z-index:-1;width:76px;height:76px;right:-15px;top:-19px;border:10px solid rgba(255,255,255,.075);border-radius:50%;box-shadow:0 0 0 9px rgba(255,255,255,.035)}
        .pg-dashboard .fa-summary-card strong{position:relative;z-index:1;display:block;color:#fff;font-size:29px;line-height:1;font-weight:850;letter-spacing:-.8px}
        .pg-dashboard .fa-summary-card span{position:relative;z-index:1;display:block;color:#c3c3c3;font-size:9px;font-weight:800;letter-spacing:.8px;text-transform:uppercase}
        .pg-dashboard .pg-section{margin:0 0 18px;padding:15px;border:1px solid #e1e3e6;border-radius:15px;background:#fff;box-shadow:0 3px 10px rgba(0,0,0,.035)}
        .pg-dashboard .pg-section-head{display:flex;align-items:flex-start;justify-content:space-between;gap:9px;margin:0 0 12px}
        .pg-dashboard .pg-section-head h3{margin:0;color:#171717;font-size:16px;line-height:1.2;font-weight:800;letter-spacing:-.25px}
        .pg-dashboard .pg-section-head p{margin:4px 0 0;color:#858585;font-size:10px;line-height:1.45}
        .pg-dashboard .pg-section-kicker{display:block;margin-bottom:5px;color:#888;font-size:8px;font-weight:850;letter-spacing:1.2px}
        .pg-dashboard .pg-section-list{overflow:hidden;border:1px solid #e8e8e8;border-radius:12px;background:#fff}
        .pg-dashboard .pg-row{padding:13px 12px;border-bottom:1px solid #ededed;background:#fff}
        .pg-dashboard .pg-row:last-child{border-bottom:0}
        .pg-dashboard .pg-row-top{display:flex;align-items:flex-start;justify-content:space-between;gap:9px}
        .pg-dashboard .pg-name{font-size:12px;font-weight:800;color:#171717;overflow-wrap:anywhere}
        .pg-dashboard .pg-meta{margin-top:4px;color:#858585;font-size:10px;line-height:1.5}
        .pg-dashboard .pg-pill{display:inline-flex;align-items:center;flex:0 0 auto;border-radius:20px;padding:5px 8px;font-size:9px;font-weight:800;white-space:nowrap}
        .pg-dashboard .pg-pill.pending{background:#fff2d6;color:#76520a}
        .pg-dashboard .pg-pill.verified{background:#e1f2e7;color:#17613a}
        .pg-dashboard .pg-pill.rejected{background:#fbe4e5;color:#8d2630}
        .pg-dashboard .pg-pill.review{background:#fce7d7;color:#8c4312}
        .pg-dashboard .pg-actions{display:flex;gap:7px;flex-wrap:wrap;margin-top:10px}
        .pg-dashboard .pg-btn{width:auto;min-height:34px;padding:8px 11px;border:0;border-radius:8px;background:#f0f0f0;color:#222;font-size:10px;font-weight:750}
        .pg-dashboard .pg-btn.good{background:#176b3a;color:#fff}
        .pg-dashboard .pg-btn.bad{background:#a72b35;color:#fff}
        .pg-dashboard .pg-btn.dark{background:#222;color:#fff}
        .pg-dashboard .pg-form{display:grid;gap:8px;margin:0 0 12px;padding:12px;border:1px solid #e8e8e8;border-radius:12px;background:#f7f7f7}
        .pg-dashboard .pg-form label{font-size:10px;font-weight:750;color:#333}
        .pg-dashboard .pg-form input,.pg-dashboard .pg-form textarea{width:100%;min-height:40px;padding:10px;border:1px solid #dedede;border-radius:9px;background:#fff;font:13px Arial,sans-serif}
        .pg-dashboard .pg-form textarea{min-height:76px;resize:vertical}
        .pg-dashboard .pg-empty{padding:22px 10px;text-align:center;color:#777;font-size:11px}
        .pg-dashboard .pg-error{padding:12px;border-radius:9px;background:#fff0ef;color:#922b2b;font-size:12px;margin:10px 0}
        .pg-dashboard .pg-loading{padding:24px 10px;text-align:center;color:#777;font-size:12px}
        .pg-dashboard .pg-refresh{width:auto;min-height:30px;padding:6px 10px;border:1px solid #ddd;border-radius:8px;background:#f7f7f7;color:#444;font-size:10px;font-weight:750}
        @media(max-width:560px){.pg-dashboard{padding:15px;border-radius:16px}.pg-dashboard .pg-hero{padding:16px;border-radius:15px}.pg-dashboard .pg-section{padding:13px}.pg-dashboard .fa-summary-card{min-height:76px;padding:11px}.pg-dashboard .fa-summary-card strong{font-size:26px}}
      </style>`;
}

async function showParentGovernance(requestedContext) {
    if (requestedContext === "coach" && typeof setCoachNavTab === "function") setCoachNavTab("parent-verification");
    const entryContext = requestedContext === "admin" || requestedContext === "coach" ? requestedContext : null;
    if (!entryContext || !currentAuthSessionToken ||
        (entryContext === "admin" && !currentUserRoles.includes("admin")) ||
        (entryContext === "coach" && !currentUserRoles.includes("coach"))) {
        await appAlert("Parent verification is available from the Coach or Admin dashboard only.", "Access restricted", "warning");
        return;
    }
    parentGovernanceDashboardContext = entryContext;
    parentGovernanceData = null;
    renderShell(`
      ${parentGovernanceStyles()}
      <div class="card admin-dashboard pg-dashboard">
        <button class="back-button" onclick="${entryContext === "admin" ? "showSeniorDashboard();setTimeout(()=>showAdminDashboardSection('people'),0)" : "showCoachDashboard()"}">← Back to ${entryContext === "admin" ? "People & access" : "Coach dashboard"}</button>
        <header class="fa-hero admin-panel-hero pg-hero">
          <div>
            <span class="fa-hero-kicker">${entryContext === "admin" ? "CLUB MANAGEMENT · ACCESS" : "TEAM MANAGEMENT · ACCESS"}</span>
            <h2>Parent verification</h2>
            <p>${entryContext === "admin" ? "Review parent access, registration matches and club decisions across the club." : "Review parents who have submitted a child in your assigned age groups."}</p>
          </div>
        </header>
        <div id="pgContent" class="pg-loading">Loading parent records…</div>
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
        if (parentGovernanceData.actor_role !== parentGovernanceDashboardContext) {
            parentGovernanceData = null;
            throw new Error("Parent verification returned the wrong dashboard access scope. Return to your dashboard and reopen it.");
        }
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
    const rejectedParents = data.rejected_parents || [];
    const reviews = data.registration_reviews || [];
    host.innerHTML = `
      <div class="fa-summary" aria-label="Parent verification summary">
        <div class="fa-summary-card"><strong>${summary.total ?? 0}</strong><span>Parents in scope</span></div>
        <div class="fa-summary-card"><strong>${summary.pending ?? 0}</strong><span>Pending verification</span></div>
        <div class="fa-summary-card"><strong>${summary.review ?? 0}</strong><span>Needs review</span></div>
        <div class="fa-summary-card"><strong>${summary.verified ?? 0}</strong><span>Verified</span></div>
      </div>
      <section class="pg-section">
        <div class="pg-section-head">
          <div><span class="pg-section-kicker">PARENT ACCESS</span><h3>Parent accounts</h3><p>${data.actor_role === "admin" ? "Club-wide parent access and verification." : "Parents with a submitted child in one of your assigned age groups."}</p></div>
          <button class="pg-refresh" onclick="parentGovernanceRefresh()">Refresh</button>
        </div>
        <div class="pg-section-list">${parents.length ? parents.map(parentGovernanceParentRow).join("") : '<div class="pg-empty">No parent accounts found in your access scope.</div>'}</div>
      </section>
      <section class="pg-section">
        <div class="pg-section-head"><div><span class="pg-section-kicker">PARENT ACCESS</span><h3>Rejected parents</h3><p>Rejected accounts are kept here, separate from active Parent Accounts.</p></div><span class="pg-pill rejected">${rejectedParents.length} rejected</span></div>
        <div class="pg-section-list">${rejectedParents.length ? rejectedParents.map(parentGovernanceRejectedRow).join("") : '<div class="pg-empty">No rejected parent accounts.</div>'}</div>
      </section>
      ${data.actor_role === "admin" ? `
        <section class="pg-section">
          <div class="pg-section-head"><div><span class="pg-section-kicker">IDENTITY CHECKS</span><h3>Registration reviews</h3><p>Possible matches against rejected parent accounts. A name match is not proof of identity.</p></div><span class="pg-pill ${reviews.length ? "review" : "verified"}">${reviews.length} awaiting review</span></div>
          <div class="pg-section-list">${reviews.length ? reviews.map(parentGovernanceReviewRow).join("") : '<div class="pg-empty">No registration reviews waiting.</div>'}</div>
        </section>` : ""}
      `;
}

function parentGovernanceParentRow(parent) {
    const status = parentGovernanceStatus(parent);
    const admin = parentGovernanceIsAdmin();
    const reason = parent.verification_reversal_review
        ? (parent.verification_reversal_reason || "A previous verification decision was reversed. Admin review is required.")
        : (parent.rejection_reason || parent.review_block_reason || parent.verification_note || "");
    return `
      <article class="pg-row">
        <div class="pg-row-top"><div><div class="pg-name">${escapeHTML(parent.parent_name)}</div><div class="pg-meta">Registered ${parentGovernanceDate(parent.created_at)} · Last active ${parentGovernanceDate(parent.last_activity_at)}</div></div><span class="pg-pill ${status.cls}">${status.label}</span></div>
        ${reason ? '<div class="pg-meta">' + escapeHTML(reason) + '</div>' : ""}
        <div class="pg-actions">
          ${parent.verification_status !== "verified" ? '<button class="pg-btn good" onclick="parentGovernanceDecide(' + Number(parent.id) + ',\'verified\')">Verify parent</button>' : '<button class="pg-btn" onclick="parentGovernanceDecide(' + Number(parent.id) + ',\'pending\')">Return to pending</button>'}
          <button class="pg-btn bad" onclick="parentGovernanceDecide(${Number(parent.id)},'rejected')">Reject access</button>
        </div>
      </article>`;
}

function parentGovernanceRejectedRow(parent) {
    const reason = parent.rejection_reason || "No rejection reason was recorded.";
    return `
      <article class="pg-row">
        <div class="pg-row-top"><div><div class="pg-name">${escapeHTML(parent.parent_name)}</div><div class="pg-meta">Rejected ${parentGovernanceDate(parent.rejected_at)} · Registered ${parentGovernanceDate(parent.created_at)}</div></div><span class="pg-pill rejected">Access rejected</span></div>
        <div class="pg-meta">${escapeHTML(reason)}</div>
        <div class="pg-actions"><button class="pg-btn dark" onclick="parentGovernanceDecide(${Number(parent.id)},'pending')">Restore to pending</button></div>
      </article>`;
}

function parentGovernanceReviewRow(review) {
    const original = review.original_parent || {};
    const later = review.later_parent || {};
    const originalName = original.parent_name || "Original account not resolved";
    const laterName = later.parent_name || review.submitted_parent_name || "Later registration not resolved";
    const stamp = value => value ? new Date(value).toLocaleString("en-GB", { day:"numeric", month:"short", year:"numeric", hour:"2-digit", minute:"2-digit" }) : "Creation time unavailable";
    return `
      <article class="pg-row">
        <div class="pg-row-top"><div><div class="pg-name">Possible identity match</div><div class="pg-meta">Flagged ${parentGovernanceDate(review.submitted_at)} · A name match is not proof that these are the same person.</div></div><span class="pg-pill review">Admin decision required</span></div>
        <div class="pg-review-pair" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:12px 0">
          <div style="padding:11px;border:1px solid #ddd;border-radius:10px;background:#f7f7f7"><div class="pg-section-kicker">ORIGINAL ACCOUNT</div><div class="pg-name">${escapeHTML(originalName)}</div><div class="pg-meta">Created ${stamp(original.created_at)}</div></div>
          <div style="padding:11px;border:1px solid #ddd;border-radius:10px;background:#fff8ed"><div class="pg-section-kicker">LATER REGISTRATION</div><div class="pg-name">${escapeHTML(laterName)}</div><div class="pg-meta">Created ${stamp(later.created_at)}</div></div>
        </div>
        <div class="pg-meta">The account created later is the only account affected by the decision. The original account will remain unchanged.</div>
        <form class="pg-form" onsubmit="event.preventDefault();parentGovernanceReview(${Number(review.id)},this)">
          <label>Admin review notes <span class="pg-meta">(optional)</span></label><textarea name="notes" maxlength="2000" placeholder="Add context if needed. If left blank, the selected decision will be recorded automatically."></textarea>
          <div class="pg-actions"><button class="pg-btn good" name="decision" value="cleared" type="submit">Different people — allow ${escapeHTML(laterName)}</button><button class="pg-btn bad" name="decision" value="rejected" type="submit">Same person — reject ${escapeHTML(laterName)}</button></div>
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
    if (!["cleared", "rejected"].includes(decision)) return appAlert("Select a review decision.", "Review required", "warning");
    const recordedNotes = notes || (decision === "cleared" ? "Admin decision: Different people — allow the later registration." : "Admin decision: Same person — reject the later registration.");
    const title = decision === "cleared" ? "Clear possible name match" : "Confirm rejected individual";
    if (!await appConfirm(title + "? This decision will be recorded.", title, "Confirm decision")) return;
    try {
        await parentGovernanceCall({ action: "review_registration", review_id: reviewId, decision, notes: recordedNotes });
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
