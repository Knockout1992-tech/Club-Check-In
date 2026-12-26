/* =========================================================
   CLUB COMMUNICATIONS
   Admin publishing; Coach read-only sharing.
   ========================================================= */

let clubCommunications = [];
let clubCommunicationReadOnly = false;
let editingClubCommunicationId = null;

// Send Communications activity to the existing app-wide diagnostics panel.
function clubCommunicationDiagnostic(level, ...details) {
    const diagnostics = window.clubCheckInDiagnostics;
    if (diagnostics && typeof diagnostics[level] === "function") {
        diagnostics[level]("Club Communications |", ...details);
    }
}
function clubCommunicationRole() {
    if (currentRole === "senior" && currentUserRoles?.includes("admin")) return "admin";
    if (currentRole === "coach" && currentUserRoles?.includes("coach")) return "coach";
    return null;
}

function showClubCommunicationsAdminSection(section) {
    if (section === "communications") {
        showClubCommunications();
        return;
    }
    showSeniorDashboard();
    if (typeof showAdminDashboardSection === "function") {
        showAdminDashboardSection(section);
    }
}

function clubCommunicationsAdminNavigationMarkup() {
    const destinations = [
        { id: "overview", label: "Overview", action: "showClubCommunicationsAdminSection('overview')", icon: '<rect x="3" y="3" width="8" height="8" rx="1"></rect><rect x="13" y="3" width="8" height="5" rx="1"></rect><rect x="13" y="10" width="8" height="11" rx="1"></rect><rect x="3" y="13" width="8" height="8" rx="1"></rect>' },
        { id: "players", label: "Player Mgmt", action: "showClubCommunicationsAdminSection('players')", icon: '<circle cx="9" cy="8" r="3.5"></circle><path d="M2.8 20v-1.2a6.2 6.2 0 0 1 12.4 0V20M16 5.5a3.5 3.5 0 0 0 0 6.8M18 14.5a5.3 5.3 0 0 1 3.2 4.8V20"></path>' },
        { id: "people", label: "People", action: "showClubCommunicationsAdminSection('people')", icon: '<circle cx="9" cy="8" r="3"></circle><path d="M3 20v-1a6 6 0 0 1 12 0v1M16 5a3 3 0 0 1 0 6M18 14a5 5 0 0 1 3 5v1"></path>' },
        { id: "planning", label: "Planning", action: "showClubCommunicationsAdminSection('planning')", icon: '<rect x="3" y="5" width="18" height="16" rx="2"></rect><path d="M16 3v4M8 3v4M3 10h18M8 14l2 2 5-5"></path>' },
        { id: "communications", label: "Club Comms", action: "showClubCommunicationsAdminSection('communications')", icon: '<path d="M4 5.5h16v13H4zM7 9h10M7 12.5h7M7 16h5"></path>' }
    ];
    return '<nav class="system-admin-nav fa-admin-nav club-communications-admin-nav" aria-label="Club management sections">' +
        destinations.map(item =>
            '<button type="button" class="' + (item.id === "communications" ? "is-active" : "") + '"' +
            (item.id === "communications" ? ' aria-current="page"' : "") +
            ' onclick="' + item.action + '">' +
            '<svg viewBox="0 0 24 24" aria-hidden="true">' + item.icon + '</svg><span>' + item.label + '</span></button>'
        ).join("") +
        '</nav>';
}

async function clubCommunicationCall(action, extra = {}) {
    const role = clubCommunicationRole();
    clubCommunicationDiagnostic("section", "Backend action: " + action);
    clubCommunicationDiagnostic("info", "Request started", { action, role, hasSession: !!currentAuthSessionToken });
    if (!role || !currentAuthSessionToken) {
        clubCommunicationDiagnostic("error", "Request blocked before network call", { action, role, hasSession: !!currentAuthSessionToken });
        throw new Error("Please sign in again to access club communications.");
    }
    const { data, error } = await supabaseClient.functions.invoke("manage_club_communications", {
        body: { action, role, session_token: currentAuthSessionToken, installation_id: getInstallationID(), ...extra }
    });
    if (error) {
        let responseDetails = null;
        const response = error.context;
        if (response && typeof response.clone === "function") {
            try {
                responseDetails = { status: response.status, statusText: response.statusText, body: await response.clone().text() };
            } catch (readError) {
                responseDetails = { status: response.status, bodyReadError: readError?.message || String(readError) };
            }
        }
        clubCommunicationDiagnostic("error", "Backend request failed", { action, errorName: error.name || null, message: error.message || String(error), response: responseDetails, returnedData: data?.error || null });
        console.error("Club communications request failed:", error);
        throw new Error(data?.error || responseDetails?.body || error.message || "Unable to connect to Club Communications.");
    }
    if (!data?.success) {
        clubCommunicationDiagnostic("error", "Backend returned an unsuccessful response", { action, response: data?.error || data || null });
        throw new Error(data?.error || "The request could not be completed.");
    }
    clubCommunicationDiagnostic("info", "Request completed", { action, success: true });
    return data;
}

function clubCommunicationEscape(value) {
    return escapeHTML(String(value ?? ""));
}

function clubCommunicationDate(value) {
    if (!value) return "Not set";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "Not set" : date.toLocaleString("en-GB", {
        day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit"
    });
}

function clubCommunicationLocalDate(value) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 16);
}

function clubCommunicationShareUrl(id) {
    return "https://rhrufc-mini.pages.dev/?communication=" + encodeURIComponent(id);
}

async function shareClubCommunication(id, title = "Club update") {
    clubCommunicationDiagnostic("info", "Button/action: Share Club Portal link", { communicationId: id });
    const url = clubCommunicationShareUrl(id);
    try {
        if (navigator.share) {
            await navigator.share({ title, text: "Club communication from Rushden & Higham RUFC", url });
            return;
        }
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(url);
            await appAlert("The Club Portal link has been copied. You can now share it with families.", "Link copied", "success");
            return;
        }
        window.prompt("Copy this Club Portal link:", url);
    } catch (error) {
        if (error?.name !== "AbortError") {
            console.warn("Communication link could not be shared:", error);
            window.prompt("Copy this Club Portal link:", url);
        }
    }
}

async function showClubCommunications() {
    clubCommunicationDiagnostic("info", "Button/action: Open Club Communications");
    const role = clubCommunicationRole();
    if (!role) {
        await appAlert("You do not have access to Club Communications.", "Access denied", "warning");
        return;
    }
    clubCommunicationReadOnly = role !== "admin";
    if (role === "coach" && typeof setCoachNavTab === "function") setCoachNavTab("communications");
    renderShell(`
        <div class="card club-communications-page">
            <header class="club-communications-hero">
                <span class="club-communications-kicker">RUSHDEN &amp; HIGHAM RUFC · CLUB UPDATES</span>
                <h2>Club Communications</h2>
                <p>${role === "admin" ? "Create and manage announcements for the whole club." : "Read club announcements and share the Club Portal link with families."}</p>
            </header>
            <div id="clubCommunicationsContent" class="club-communications-content">
                <div class="empty-state">Loading club communications…</div>
            </div>
        </div>
        ${role === "admin" ? clubCommunicationsAdminNavigationMarkup() : ""}
    `);
    await loadClubCommunications();
}

async function loadClubCommunications() {
    clubCommunicationDiagnostic("info", "Button/action: Load communications list");
    const host = document.getElementById("clubCommunicationsContent");
    if (!host) return;
    host.innerHTML = '<div class="empty-state">Loading club communications…</div>';
    try {
        const result = await clubCommunicationCall("list");
        clubCommunications = Array.isArray(result.announcements) ? result.announcements : [];
        renderClubCommunications();
    } catch (error) {
        clubCommunicationDiagnostic("error", "Communications list failed", { message: error?.message || String(error) });
        host.innerHTML = '<div class="info-box warning-box">' + clubCommunicationEscape(error.message) + '</div>';
    }
}

function clubCommunicationBuckets(items) {
    const now = Date.now();
    const published = items.filter(item => item.status === "published" &&
        (!item.published_at || new Date(item.published_at).getTime() <= now));
    const current = published
        .filter(item => !item.expires_at || new Date(item.expires_at).getTime() > now)
        .sort((a, b) => new Date(b.published_at || b.created_at || 0) - new Date(a.published_at || a.created_at || 0))
        .slice(0, 2);
    const currentIds = new Set(current.map(item => String(item.id)));
    const previous = published.filter(item => !currentIds.has(String(item.id)));
    const archived = items.filter(item => item.status === "archived");
    const drafts = items.filter(item => item.status === "draft");
    const scheduled = items.filter(item => item.status === "published" && item.published_at &&
        new Date(item.published_at).getTime() > now);
    return { current, previous, archived, drafts, scheduled };
}

function renderClubCommunications() {
    const host = document.getElementById("clubCommunicationsContent");
    if (!host) return;
    const admin = !clubCommunicationReadOnly;
    const items = clubCommunications;
    const buckets = clubCommunicationBuckets(items);
    const sorted = list => [...list].sort((a, b) =>
        new Date(b.published_at || b.created_at || 0) - new Date(a.published_at || a.created_at || 0));
    const card = item => {
        const scheduled = item.published_at && new Date(item.published_at).getTime() > Date.now();
        const expired = item.status === "published" && item.expires_at && new Date(item.expires_at).getTime() <= Date.now();
        const statusLabel = item.status === "draft" ? "Draft" : item.status === "archived" ? "Archived" : scheduled ? "Scheduled" : expired ? "Expired" : "Published";
        return `
            <article id="club-communication-${clubCommunicationEscape(item.id)}" class="club-communication-card ${item.priority === "important" ? "is-important" : ""} ${item.pinned ? "is-pinned" : ""}">
                <div class="club-communication-card-top">
                    <span class="club-communication-status">${statusLabel}</span>
                    <span class="club-communication-date">${clubCommunicationEscape(clubCommunicationDate(item.published_at || item.created_at))}</span>
                </div>
                <div class="club-communication-title-row">
                    <h3>${clubCommunicationEscape(item.title)}</h3>
                    <div class="club-communication-flags">${item.priority === "important" ? '<span>IMPORTANT</span>' : ""}${item.pinned ? '<span>PINNED</span>' : ""}</div>
                </div>
                ${item.attachments?.length ? `
                    <div class="club-communication-attachments">
                        ${item.attachments.map(file => file.content_type?.startsWith("image/")
                            ? `<a href="${clubCommunicationEscape(file.url)}" target="_blank" rel="noopener noreferrer" aria-label="Open announcement image"><img src="${clubCommunicationEscape(file.url)}" alt="Announcement attachment"></a>`
                            : `<a class="club-communication-file" href="${clubCommunicationEscape(file.url)}" target="_blank" rel="noopener noreferrer"><span aria-hidden="true">PDF</span><strong>Open PDF attachment</strong></a>`
                        ).join("")}
                    </div>
                ` : ""}
                ${item.body?.trim() ? `<p class="club-communication-preview">${clubCommunicationEscape(item.body)}</p>` : ""}
                <div class="club-communication-card-actions">
                    ${item.status !== "draft" && item.status !== "archived" ? `<button type="button" class="secondary-button" onclick='shareClubCommunication(${JSON.stringify(item.id)}, ${JSON.stringify(item.title)})'>Share Club Portal link ↗</button>` : ""}
                    ${admin && item.status !== "archived" ? `
                        <button type="button" class="secondary-button" onclick='showClubCommunicationEditor(${JSON.stringify(item.id)})'>Edit</button>
                        ${item.status !== "published" ? `<button type="button" class="primary-button" onclick='publishClubCommunication(${JSON.stringify(item.id)})'>Publish</button>` : ""}
                        <button type="button" class="secondary-button" onclick='archiveClubCommunication(${JSON.stringify(item.id)})'>Archive</button>
                    ` : ""}
                    ${admin ? `<button type="button" class="secondary-button" onclick='showClubCommunicationHistory(${JSON.stringify(item.id)})'>History</button>` : ""}
                </div>
            </article>
        `;
    };
    const section = (name, list, open = false, extraClass = "") => {
        const rows = sorted(list);
        return `
            <details class="club-communication-section ${extraClass}" ${open ? "open" : ""}>
                <summary><strong>${name}</strong><span>${rows.length}</span></summary>
                <div class="club-communication-section-list">
                    ${rows.length ? rows.map(card).join("") : '<div class="empty-state">Nothing in this section.</div>'}
                </div>
            </details>
        `;
    };

    host.innerHTML = `
        ${admin ? `
            <div class="club-communications-toolbar">
                <div><strong>${buckets.drafts.length}</strong><span>Drafts</span><strong>${buckets.current.length}</strong><span>Current</span><strong>${buckets.archived.length}</strong><span>Archived</span></div>
                <button class="primary-button" type="button" onclick="showClubCommunicationEditor()">＋ New announcement</button>
            </div>
            <div class="club-communications-filters">
                <input id="clubCommsSearch" type="search" placeholder="Search title or message" aria-label="Search communications">
                <select id="clubCommsImportance" aria-label="Filter by importance"><option value="all">All importance</option><option value="important">Important</option><option value="normal">Normal</option></select>
                <select id="clubCommsStatus" aria-label="Filter by status"><option value="all">All statuses</option><option value="draft">Draft</option><option value="scheduled">Scheduled</option><option value="published">Published</option><option value="expired">Expired</option><option value="archived">Archived</option></select>
                <label>From <input id="clubCommsFrom" type="date" aria-label="Publication date from"></label>
                <label>To <input id="clubCommsTo" type="date" aria-label="Publication date to"></label>
                <button type="button" class="secondary-button" onclick="clearClubCommunicationFilters()">Clear filters</button>
            </div>
        ` : `
            <div class="club-communications-share-note">Need to bring something to families' attention? Share the Club Portal link for the relevant announcement.</div>
        `}
        <div id="clubCommunicationsSections">
            ${section("Current announcements", buckets.current, true, "is-current")}
            ${section("Previous announcements", buckets.previous, false, "is-previous")}
            ${admin ? section("Archive", buckets.archived, false, "is-archive") : ""}
            ${admin ? section("Drafts and scheduled", [...buckets.drafts, ...buckets.scheduled], false, "is-pending") : ""}
        </div>
    `;

    if (admin) {
        const applyFilters = () => {
            const search = document.getElementById("clubCommsSearch")?.value.trim().toLowerCase() || "";
            const importance = document.getElementById("clubCommsImportance")?.value || "all";
            const status = document.getElementById("clubCommsStatus")?.value || "all";
            const from = document.getElementById("clubCommsFrom")?.value || "";
            const to = document.getElementById("clubCommsTo")?.value || "";
            const now = Date.now();
            const filtered = items.filter(item => {
                const scheduled = item.status === "published" && item.published_at && new Date(item.published_at).getTime() > now;
                const expired = item.status === "published" && item.expires_at && new Date(item.expires_at).getTime() <= now;
                const actualStatus = item.status === "archived" ? "archived" : item.status === "draft" ? "draft" : scheduled ? "scheduled" : expired ? "expired" : "published";
                const dateValue = String(item.published_at || item.created_at || "").slice(0, 10);
                return (!search || (String(item.title || "") + " " + String(item.body || "")).toLowerCase().includes(search)) &&
                    (importance === "all" || item.priority === importance) &&
                    (status === "all" || actualStatus === status) &&
                    (!from || dateValue >= from) && (!to || dateValue <= to);
            });
            const filteredBuckets = clubCommunicationBuckets(filtered);
            const sectionHost = document.getElementById("clubCommunicationsSections");
            if (!sectionHost) return;
            const wasOpen = Array.from(sectionHost.querySelectorAll("details")).map(node => node.open);
            const replacementSections = [
                section("Current announcements", filteredBuckets.current, wasOpen[0] ?? true, "is-current"),
                section("Previous announcements", filteredBuckets.previous, wasOpen[1] ?? false, "is-previous"),
                section("Archive", filteredBuckets.archived, wasOpen[2] ?? false, "is-archive"),
                section("Drafts and scheduled", [...filteredBuckets.drafts, ...filteredBuckets.scheduled], wasOpen[3] ?? false, "is-pending")
            ].join("");
            sectionHost.innerHTML = replacementSections;
        };
        ["clubCommsSearch", "clubCommsImportance", "clubCommsStatus", "clubCommsFrom", "clubCommsTo"].forEach(id => {
            const control = document.getElementById(id);
            control?.addEventListener(control.tagName === "INPUT" && control.type === "search" ? "input" : "change", applyFilters);
        });
    }
}

function clearClubCommunicationFilters() {
    ["clubCommsSearch", "clubCommsImportance", "clubCommsStatus", "clubCommsFrom", "clubCommsTo"].forEach(id => {
        const control = document.getElementById(id);
        if (control) control.value = id === "clubCommsImportance" || id === "clubCommsStatus" ? "all" : "";
    });
    renderClubCommunications();
}

function showClubCommunicationEditor(id = null) {
    clubCommunicationDiagnostic("info", id ? "Button/action: Edit announcement" : "Button/action: New announcement", { communicationId: id });
    if (clubCommunicationRole() !== "admin") return;
    const item = id ? clubCommunications.find(x => String(x.id) === String(id)) : null;
    if (id && !item) return;
    editingClubCommunicationId = item?.id || null;
    const canSendParentUpdate = item?.status === "published" && item?.published_at &&
        new Date(item.published_at).getTime() <= Date.now() &&
        (!item.expires_at || new Date(item.expires_at).getTime() > Date.now());
    const host = document.getElementById("clubCommunicationsContent");
    if (!host) return;
    host.innerHTML = `
        <div class="club-communication-editor">
            <div class="club-communication-editor-head">
                <button class="back-button" type="button" onclick="renderClubCommunications()">← Back to communications</button>
                <h3>${item ? "Edit announcement" : "New announcement"}</h3>
                <p>Published communications are visible to families through the Club Portal.</p>
            </div>
            <label for="clubCommunicationTitle">Title</label>
            <input id="clubCommunicationTitle" maxlength="180" value="${clubCommunicationEscape(item?.title || "")}" placeholder="Announcement title">
            <label for="clubCommunicationBody">Message</label>
            <textarea id="clubCommunicationBody" rows="7" maxlength="12000" placeholder="Write your club announcement…">${clubCommunicationEscape(item?.body || "")}</textarea>
            <div class="club-communication-form-grid">
                <div><label for="clubCommunicationPriority">Priority</label><select id="clubCommunicationPriority"><option value="normal" ${item?.priority !== "important" ? "selected" : ""}>Normal</option><option value="important" ${item?.priority === "important" ? "selected" : ""}>Important</option></select></div>
                <div><label for="clubCommunicationPublishedAt">Publication date</label><input id="clubCommunicationPublishedAt" type="datetime-local" value="${clubCommunicationLocalDate(item?.published_at)}"></div>
                <div><label for="clubCommunicationExpiresAt">Display until</label><input id="clubCommunicationExpiresAt" type="datetime-local" value="${clubCommunicationLocalDate(item?.expires_at)}"><small>Choose when this announcement should stop appearing in Current announcements. Once this date and time passes, it moves to Previous announcements. Only the two most recent published announcements remain current; older ones move to Previous automatically. Required before publishing.</small></div>
            </div>
            <label class="club-communication-pin-option"><input id="clubCommunicationPinned" type="checkbox" ${item?.pinned ? "checked" : ""}> Pin this announcement at the top</label>
            ${canSendParentUpdate ? '<label class="club-communication-pin-option"><input id="clubCommunicationSendParentUpdate" type="checkbox"> Send notification update to parents</label>' : ""}
            <div class="club-communication-upload">
                <label for="clubCommunicationFiles">Photos or posters (JPG, PNG, WebP or PDF · up to 15 MB each)</label>
                <input id="clubCommunicationFiles" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple>
                <div id="clubCommunicationExistingFiles" class="club-communication-existing-files">
                    ${(item?.attachments || []).map(file => `<div><span>${clubCommunicationEscape(file.file_name)}</span><button type="button" class="secondary-button" onclick='removeClubCommunicationAttachment(${JSON.stringify(file.id)})'>Remove</button></div>`).join("")}
                </div>
            </div>
            <div class="club-communication-editor-actions">
                <button type="button" class="secondary-button" onclick="saveClubCommunication('draft')">Save draft</button>
                <button type="button" class="primary-button" onclick="saveClubCommunication('published')">${item?.status === "published" ? "Save changes" : "Publish announcement"}</button>
            </div>
            <p id="clubCommunicationFeedback" class="club-communication-feedback" role="status" aria-live="polite"></p>
        </div>
    `;
}

async function saveClubCommunication(status) {
    clubCommunicationDiagnostic("info", "Button/action: Save announcement", { status, editing: !!editingClubCommunicationId });
    const feedback = document.getElementById("clubCommunicationFeedback");
    const title = document.getElementById("clubCommunicationTitle")?.value.trim() || "";
    const message = document.getElementById("clubCommunicationBody")?.value.trim() || "";
    const publishedValue = document.getElementById("clubCommunicationPublishedAt")?.value || "";
    const expiresValue = document.getElementById("clubCommunicationExpiresAt")?.value || "";
    if (status === "published" && !expiresValue) {
        if (feedback) feedback.textContent = "Choose a Display until date before publishing.";
        document.getElementById("clubCommunicationExpiresAt")?.focus();
        return;
    }
    const files = Array.from(document.getElementById("clubCommunicationFiles")?.files || []);
    const existingItem = clubCommunications.find(x => String(x.id) === String(editingClubCommunicationId));
    const hasExistingAttachments = Array.isArray(existingItem?.attachments) && existingItem.attachments.length > 0;
    if (!title || (!message && files.length === 0 && !hasExistingAttachments)) {
        if (feedback) feedback.textContent = "Enter a title and either a message or an attachment before saving.";
        return;
    }
    if (feedback) feedback.textContent = "Saving announcement…";
    try {
        const stagingStatus = status === "published" && existingItem?.status !== "published" ? "draft" : status;
        const priority = document.getElementById("clubCommunicationPriority")?.value || "normal";
        const pinned = document.getElementById("clubCommunicationPinned")?.checked === true;
        const sendParentNotification = status === "published" && existingItem?.status === "published" &&
            document.getElementById("clubCommunicationSendParentUpdate")?.checked === true;
        const publishedAt = publishedValue ? new Date(publishedValue).toISOString() : new Date().toISOString();
        const expiresAt = expiresValue ? new Date(expiresValue).toISOString() : null;
        if (status === "published" && (!Number.isFinite(new Date(expiresAt).getTime()) || new Date(expiresAt).getTime() <= Date.now() || new Date(expiresAt).getTime() <= new Date(publishedAt).getTime())) {
            if (feedback) feedback.textContent = "Display until must be a future date after the publication date.";
            return;
        }
        const result = await clubCommunicationCall("save", {
            announcement_id: editingClubCommunicationId,
            title, body: message, status: stagingStatus,
            priority, pinned,
            send_parent_notification: sendParentNotification,
            published_at: stagingStatus === "published" ? publishedAt : null,
            expires_at: expiresAt
        });
        editingClubCommunicationId = result.announcement_id;
        for (const file of files) {
            if (!["image/jpeg","image/png","image/webp","application/pdf"].includes(file.type) || file.size > 15 * 1024 * 1024 || file.size < 1) {
                throw new Error(file.name + " is not a supported file or exceeds 15 MB.");
            }
            const upload = await clubCommunicationCall("create_upload", {
                announcement_id: editingClubCommunicationId,
                file_name: file.name, content_type: file.type, file_size: file.size
            });
            const { error: uploadError } = await supabaseClient.storage.from("club-announcements")
                .uploadToSignedUrl(upload.path, upload.token, file, { contentType: file.type, upsert: false });
            if (uploadError) throw new Error("Unable to upload " + file.name + ". " + uploadError.message);
            await clubCommunicationCall("add_attachment", {
                announcement_id: editingClubCommunicationId,
                path: upload.path, file_name: file.name, content_type: file.type, file_size: file.size
            });
        }
        if (status === "published" && stagingStatus !== "published") {
            await clubCommunicationCall("save", {
                announcement_id: editingClubCommunicationId, title, body: message, status: "published",
                priority, pinned, published_at: publishedAt, expires_at: expiresAt
            });
        }
        const queuedParentCount = Number(result.parent_notification_queued_count || 0);
        const successMessage = sendParentNotification
            ? (queuedParentCount > 0
                ? "The communication was saved and a parent notification update was queued for " + queuedParentCount + " opted-in parent account(s)."
                : "The communication was saved. No opted-in parent devices were available to notify.")
            : (status === "published" ? "The club communication has been saved." : "The draft has been saved.");
        await appAlert(successMessage, "Communication saved", "success");
        await loadClubCommunications();
    } catch (error) {
        clubCommunicationDiagnostic("error", "Save/publish flow failed", { message: error?.message || String(error) });
        console.error("Club communication save failed:", error);
        if (feedback) feedback.textContent = error.message || "Unable to save the communication.";
        else await appAlert(error.message || "Unable to save the communication.", "Save failed", "danger");
    }
}


async function showClubCommunicationHistory(id) {
    clubCommunicationDiagnostic("info", "Button/action: View announcement history", { communicationId: id });
    const item = clubCommunications.find(x => String(x.id) === String(id));
    const host = document.getElementById("clubCommunicationsContent");
    if (!item || !host || clubCommunicationRole() !== "admin") return;
    host.innerHTML = '<div class="empty-state">Loading communication history…</div>';
    try {
        const result = await clubCommunicationCall("history", { announcement_id: id });
        const labels = {
            created: "Draft created",
            edited: "Communication edited",
            published: "Published",
            archived: "Archived",
            attachment_added: "Attachment added",
            attachment_removed: "Attachment removed"
        };
        const history = Array.isArray(result.history) ? result.history : [];
        host.innerHTML = `
            <div class="club-communication-history">
                <button class="back-button" type="button" onclick="renderClubCommunications()">← Back to communications</button>
                <h3>${clubCommunicationEscape(item.title)} · History</h3>
                <p>Recorded publishing, editing and attachment changes.</p>
                ${history.length ? history.map(entry => `
                    <div class="club-communication-history-row">
                        <strong>${clubCommunicationEscape(labels[entry.action] || entry.action)}</strong>
                        <span>${clubCommunicationEscape(entry.actor_name)} · ${clubCommunicationEscape(clubCommunicationDate(entry.created_at))}</span>
                    </div>
                `).join("") : '<div class="empty-state">No history has been recorded yet.</div>'}
            </div>
        `;
    } catch (error) {
        host.innerHTML = '<div class="info-box warning-box">' + clubCommunicationEscape(error.message) + '</div>';
    }
}

async function publishClubCommunication(id) {
    clubCommunicationDiagnostic("info", "Button/action: Publish announcement", { communicationId: id });
    const item = clubCommunications.find(x => String(x.id) === String(id));
    if (!item) return;
    if (!item.expires_at) {
        showClubCommunicationEditor(id);
        const feedback = document.getElementById("clubCommunicationFeedback");
        if (feedback) feedback.textContent = "Choose a Display until date before publishing.";
        document.getElementById("clubCommunicationExpiresAt")?.focus();
        return;
    }
    try {
        await clubCommunicationCall("save", {
            announcement_id: id, title: item.title, body: item.body, status: "published",
            priority: item.priority, pinned: item.pinned,
            published_at: item.published_at || new Date().toISOString(),
            expires_at: item.expires_at
        });
        await loadClubCommunications();
    } catch (error) {
        clubCommunicationDiagnostic("error", "Publish action failed", { communicationId: id, message: error?.message || String(error) });
        await appAlert(error.message, "Publish failed", "danger");
    }
}

async function archiveClubCommunication(id) {
    clubCommunicationDiagnostic("info", "Button/action: Archive announcement", { communicationId: id });
    const confirmed = await appConfirm("Archive this communication? It will move out of the active announcements but remain available in the Club Portal history.", "Archive communication", "Archive");
    if (!confirmed) return;
    try {
        await clubCommunicationCall("archive", { announcement_id: id });
        await loadClubCommunications();
    } catch (error) {
        clubCommunicationDiagnostic("error", "Archive action failed", { communicationId: id, message: error?.message || String(error) });
        await appAlert(error.message, "Archive failed", "danger");
    }
}

async function removeClubCommunicationAttachment(id) {
    clubCommunicationDiagnostic("info", "Button/action: Remove attachment", { attachmentId: id });
    const confirmed = await appConfirm("Remove this attachment from the communication?", "Remove attachment", "Remove");
    if (!confirmed) return;
    try {
        await clubCommunicationCall("remove_attachment", { attachment_id: id });
        await loadClubCommunications();
        const item = clubCommunications.find(x => String(x.id) === String(editingClubCommunicationId));
        showClubCommunicationEditor(item?.id || null);
    } catch (error) {
        clubCommunicationDiagnostic("error", "Attachment removal failed", { attachmentId: id, message: error?.message || String(error) });
        await appAlert(error.message, "Attachment could not be removed", "danger");
    }
}
