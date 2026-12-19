/* =========================================================
   PARENT GOVERNANCE — COACH / ADMIN
   Club governance only. System Admin has no access here.
   ========================================================= */
let parentGovernanceData = null;
let parentGovernanceBusy = false;
let parentGovernanceAccessContext = null;
let parentGovernanceHostId = "pgContent";

function parentGovernanceCanOpen(context = parentGovernanceAccessContext) {
    return !!currentAuthSessionToken &&
        ((context === "admin" && currentUserRoles.includes("admin")) ||
         (context === "coach" && currentUserRoles.includes("coach")));
}

function parentGovernanceIsAdmin() {
    return parentGovernanceAccessContext === "admin";
}

async function parentGovernanceCall(payload = {}) {
    if (!parentGovernanceCanOpen()) throw new Error("You do not have permission to manage parent access.");
    const { data, error } = await supabaseClient.functions.invoke("manage_parent_governance", {
        body: {
            ...payload,
            access_context: parentGovernanceAccessContext,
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

async function showParentGovernance(accessContext) {
    if (!["coach", "admin"].includes(accessContext) || !parentGovernanceCanOpen(accessContext)) {
        await appAlert("Parent verification is available only from an authorised Coach or Admin dashboard.", "Access restricted", "warning");
        return;
    }

    parentGovernanceAccessContext = accessContext;

    if (accessContext === "admin") {
        const mount = document.getElementById("adminParentGovernanceMount");
        if (!mount) {
            await appAlert("The Admin parent-verification area could not be loaded. Return to the Admin Dashboard and try again.", "Page unavailable", "danger");
            return;
        }
        mount.hidden = false;
        parentGovernanceHostId = "pgAdminContent";
        mount.scrollIntoView({ behavior: "smooth", block: "start" });
    } else {
        parentGovernanceHostId = "pgContent";
        renderShell(`
          <div class="card coach-dashboard-card coach-app-dashboard pg-coach-page">
            <header class="coach-app-header">
              <div class="coach-app-heading">
                <span class="coach-app-kicker">COACH HOME · TEAM GOVERNANCE</span>
                <h2 class="coach-dashboard-title">Parent verification</h2>
              </div>
            </header>
            <div class="coach-app-section">
              <div class="coach-app-section-heading">
                <div><span class="coach-app-section-label">YOUR TEAMS</span><h3>Parent access</h3></div>
                <button class="coach-app-text-link" onclick="showCoachDashboard()">Back to dashboard</button>
              </div>
              <p class="subtitle">Parents are shown only when they have added an active Parent Portal child in one of your assigned age groups.</p>
            </div>
            <div id="pgContent" class="pg-loading">Loading parent records…</div>
          </div>`);
    }
    await parentGovernanceRefresh();
}

function parentGovernanceCloseAdmin() {
    const mount = document.getElementById("adminParentGovernanceMount");
    if (mount) mount.hidden = true;
    parentGovernanceAccessContext = null;
    parentGovernanceData = null;
}

async function parentGovernanceRefresh() {
    const host = document.getElementById(parentGovernanceHostId);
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
    const host = document.getElementById(parentGovernanceHostId);
    if (!host || !parentGovernanceData) return;
    const data = parentGovernanceData;
    const summary = data.summary || {};
    const parents = data.parents || [];
    const reviews = data.registration_reviews || [];
    const register = data.rejected_register || [];
    host.innerHTML = `
      <div class="pg-summary">
        <div class="pg-stat"><strong>${summary.total ?? 0}</strong><span>Parents in scope</span></div>
        <div class="pg-stat"><strong>${summary.pending ?? 0}</strong><span>Pending</span></div>
        <div class="pg-stat"><strong>${summary.review ?? 0}</strong><span>Needs review</span></div>
        <div class="pg-stat"><strong>${summary.verified ?? 0}</strong><span>Verified</span></div>
      </div>
      <section class="pg-section">
        <div class="pg-section-head"><div><h3>Parent accounts</h3><p>${data.actor_role === "admin" ? "All Parent Portal accounts across the club, including parents who have not added children." : "Only parents with an active Parent Portal child in one of your assigned age groups."}</p></div><button class="pg-btn" onclick="parentGovernanceRefresh()">Refresh</button></div>
        ${parents.length ? parents.map(parentGovernanceParentRow).join("") : '<div class="pg-empty">No parent accounts found in your access scope.</div>'}
      </section>
      ${data.actor_role === "admin" ? `
        <section class="pg-section">
          <div class="pg-section-head"><div><h3>Registration reviews</h3><p>Possible matches against the rejected-parent register. A name match is not proof of identity.</p></div><span class="pg-pill ${reviews.length ? "review" : "verified"}">${reviews.length} awaiting review</span></div>
          ${reviews.length ? reviews.map(parentGovernanceReviewRow).join("") : '<div class="pg-empty">No registration reviews waiting.</div>'}
        </section>
        <section class="pg-section">
          <div class="pg-section-head"><div><h3>Rejected-parent register</h3><p>Club-wide entries managed by Admins. Only add a person where the club has made a confirmed decision.</p></div></div>
          <form class="pg-form" onsubmit="event.preventDefault();parentGovernanceAddRegister()">
            <label for="pgRegisterName">Parent name</label><input id="pgRegisterName" maxlength="100" required>
            <label for="pgRegisterReason">Reason for the club decision</label><textarea id="pgRegisterReason" maxlength="2000" required></textarea>
            <button class="pg-btn dark" type="submit">Add to rejected-parent register</button>
          </form>
          ${register.length ? register.map(parentGovernanceRegisterRow).join("") : '<div class="pg-empty">No rejected-parent register entries.</div>'}
        </section>` : ""}
      `;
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
