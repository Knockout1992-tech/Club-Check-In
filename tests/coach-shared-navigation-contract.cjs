const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

const shell = read("js/shell.js");
const html = read("index.html");
const planner = read("js/season-planner.js");
const pg = read("js/parent-governance.js");
const communications = read("js/club-communications.js");
const styles = read("css/styles.css");

assert.match(shell, /function coachBottomNavMarkup\(\)/, "Coach navigation should be rendered by the shared application shell.");
assert.match(shell, /currentRole === "coach" \? coachBottomNavMarkup\(\)/, "The shared Coach navigation should appear on every Coach page.");
assert.match(shell, /position:sticky|coach-bottom-nav/, "Coach navigation should use the shared app navigation treatment.");
for (const label of ["Home", "Players", "Parents", "Attend", "Fixtures", "Club Comms"]) {
    assert.ok(shell.includes('label: "' + label + '"'), "Missing Coach navigation destination: " + label);
}
assert.match(shell, /function setCoachNavTab\(tab\)/, "Coach navigation should expose a single active-tab setter.");
assert.match(html, /setCoachNavTab\("home"\)/, "Coach dashboard should select Home.\n");
assert.match(html, /setCoachNavTab\("players"\)/, "Coach squad should select Players.");
assert.match(pg, /setCoachNavTab\("parent-verification"\)/, "Coach parent verification should select its destination.");
assert.match(html, /setCoachNavTab\("attendance"\)/, "Coach attendance history should select its destination.");
assert.match(planner, /currentRole === "coach" && !seasonPlannerOpenedFromDashboard\) setCoachNavTab\("fixtures"\)/, "Opening Fixtures from persistent navigation should select Fixtures, while Coming up should retain Home.");
assert.match(communications, /setCoachNavTab\("communications"\)/, "Coach communications should select Club Comms.");
assert.doesNotMatch(html, /aria-label="Coach shortcuts"/, "The old Coach shortcut navigation must be removed.");
assert.match(styles, /\.page > \.coach-bottom-nav\s*\{[^}]*grid-template-columns:repeat\(6,minmax\(0,1fr\)\)/s, "Coach navigation should use six equal mobile destinations.");
assert.match(styles, /\.coach-bottom-nav button\.is-active/, "Coach active state should match the Admin navy/blue navigation.");
assert.doesNotMatch(html, /class="back-button" onclick="showCoachDashboard\(\)"/, "Coach pages should use the persistent navigation instead of dashboard back buttons.");
assert.doesNotMatch(pg, /showCoachDashboard\(\)/, "Parent verification should not contain a Coach dashboard back action.");
assert.doesNotMatch(communications, /showCoachDashboard\(\)/, "Club Comms should not contain a Coach dashboard back action.");
assert.doesNotMatch(communications, /role === "admin" \? '<button class="back-button"/, "Admin Club Comms should use persistent navigation instead of its old dashboard return control.");
assert.doesNotMatch(styles, /club-communication-section>summary::after/, "Club Comms sections should not render a chevron.");
assert.doesNotMatch(styles, /club-communication-section\[open\]>summary::after/, "Club Comms sections should not rotate a chevron when opened.");
assert.match(html, /const isInProgress = !isClosed && hasAttendanceMarks;/, "Only open registers with an explicit present or absent mark should show In Progress.");
assert.match(html, /class="session-history-session \$\{isClosed \? "is-closed" : "is-open"\}"/, "Attendance-history card state must depend only on whether the register is closed.");
assert.match(html, /\$\{isInProgress \? `\s*<span class="session-history-status">/, "Only started open registers should display the In Progress badge.");
assert.match(html, /const attendanceStarted = groups\.some\(ageGroup =>/, "Take Attendance must determine whether attendance has started.");
assert.match(html, /player => register\.marked\?\.\[player\.id\] === true/, "Take Attendance must start after a player is explicitly marked present or absent.");
assert.match(html, /attendanceStarted\s*\? "Register in progress — you can edit it throughout today\."\s*: "Register open — mark a player present or absent to start attendance\."/,
    "Take Attendance must distinguish an untouched register from one with an explicit attendance mark.");
assert.doesNotMatch(styles, /\.session-history-attendance-line > strong \{ color: #171717; \}/, "Attendance history must retain its existing theme-aware count colours.");
assert.doesNotMatch(styles, /\.session-history-session\.is-not-started/, "Attendance history must not use the unwanted not-started card styling.");
assert.match(planner, /inline\|\|currentRole==="coach"\?'':/, "Coach event detail should rely on the Fixtures navigation instead of a back button.");
assert.match(planner, /currentRole\s*===\s*"coach"\s*\?\s*""\s*:\s*'<button class="secondary-button"/, "Coach availability review should rely on the Fixtures navigation.");
assert.match(planner, /if\(back\)/, "Season Planner should bind the contextual back button when it is rendered.");
assert.match(planner, /if \(currentRole === "coach" && !seasonPlannerOpenedFromDashboard\) setCoachNavTab\("fixtures"\)/, "Coach Coming up should retain the Home navigation tab as its direct dashboard return.");
assert.doesNotMatch(planner, /seasonPlannerOpenedFromDashboard\?'<button id="spHeaderBack"/, "Coach Coming up calendar must not add a second back button alongside persistent navigation.");
assert.match(planner, /renderShell\('<div class="card season-planner-shell"><h2 id="spPageTitle">Event details/, "Admin dashboard event details must not render a duplicate shell back button.");
assert.match(planner, /sp-event-detail-toolbar"><button class="secondary-button" onclick="spSetPage\('calendar'\)">← Back to Calendar/, "Admin dashboard event details should have one Back to Calendar control.");
assert.match(html, /Save Attendance/, "The attendance save action should have a clear label rather than a back label.");
console.log("Coach shared navigation contract checks passed.");


assert.match(communications, /function clubCommunicationsAdminNavigationMarkup\(\)/,
    "Admin Club Comms should render persistent Club Management navigation.");
assert.match(communications, /aria-label="Club management sections"/,
    "Admin Club Comms navigation should be accessible and labelled consistently.");
assert.match(communications, /role === "admin" \? clubCommunicationsAdminNavigationMarkup\(\) : ""/,
    "The Admin navigation should appear for Admin only.");
assert.doesNotMatch(communications, /Back to Admin dashboard/,
    "Admin Club Comms should use persistent navigation instead of a back button.");
assert.match(styles, /\.page > \.club-communications-admin-nav/,
    "Admin Club Comms navigation should use the shared persistent bottom navigation layout.");
assert.match(styles, /\.page > \.club-communications-admin-nav button\.is-active[\s\S]*?linear-gradient\(135deg,#143a58,#21658a\)/,
    "Admin Club Comms active navigation should use the Coach navy-blue treatment.");


assert.match(html, /function showPINManagement\(\)/, "Admin PIN management should have a dedicated page.");
assert.match(html, /class="card admin-dashboard fa-admin pin-management-page"/, "PIN management should use the current Club Management dashboard styling.");
assert.match(html, /showSeniorDashboard\(\); showAdminDashboardSection\('people'\)/, "PIN management should return to the People dashboard section.");
assert.match(html, /pin-management-back[\s\S]*?← Back to Dashboard/, "PIN management should use Back to Dashboard wording.");
assert.match(html, /function showChangePIN\(type\)[\s\S]*?openClubFormModal\(\{/, "Changing either PIN should use the shared modular popup form.");
assert.match(html, /id: "changePINModal"/, "The PIN form should use a stable modal identity.");
assert.match(html, /autocomplete="current-password"/, "The current Admin PIN should use password-manager semantics.");
assert.match(html, /autocomplete="new-password"/, "New PIN fields should use password-manager semantics.");
assert.match(html, /newPIN\.length < 4 \|\| newPIN\.length > 8/, "New PINs must remain between 4 and 8 digits.");
assert.match(html, /current_senior_code: currentSeniorPIN,[\s\S]*?code_type: type,[\s\S]*?new_code: newPIN/, "PIN changes must continue through the existing access-code RPC.");
assert.match(html, /if \(type !== "coach" && type !== "senior"\) return;/, "Only Coach and Admin PIN types may be changed.");
console.log("Admin PIN management contract checks passed.");


// Admin Dashboard child pages must return to their owning tab, not default Overview.
const navigation = read("js/navigation.js");
const senior = read("js/senior.js");
const coachInvite = read("js/coach-invite.js");
assert.match(navigation, /function returnToAdminDashboard\(section\)/,
    "Admin child pages should have one explicit parent-tab return helper.");
assert.match(navigation, /adminSection: currentRole === "senior" \? adminDashboardActiveSection : null/,
    "First-Aider Management must retain the Admin tab it was opened from.");
assert.match(navigation, /returnToAdminDashboard\(destination\.adminSection \|\| "overview"\)/,
    "Returning from First-Aider Management must restore the original Admin tab.");
assert.match(html, /adminDashboardActiveSection = selected;/,
    "Admin Dashboard tab changes must be tracked for child-page returns.");
assert.match(html, /returnToAdminDashboard\('players'\)/,
    "Player Management, attendance and player review pages must return to Player Management.");
assert.match(html, /returnToAdminDashboard\('players'\)/,
    "Age Groups must return to Player Management.");
assert.match(html, /returnToAdminDashboard\('planning'\)/,
    "Start New Season must return to Planning.");
assert.match(senior, /returnToAdminDashboard\('players'\)/,
    "Attendance Insights must return to Player Management.");
assert.match(senior, /returnToAdminDashboard\('people'\)/,
    "User Management must return to People.");
assert.ok(pg.includes("returnToAdminDashboard(\\'people\\')"),
    "Parent Verification must return to People.");
assert.match(coachInvite, /returnToAdminDashboard\('people'\)/,
    "Coach Invitation must return to People.");
assert.match(planner, /seasonPlannerReturnSection = \["overview", "players", "people", "planning"\]/,
    "Season Planner must remember the Admin tab from which it was opened.");
assert.match(planner, /seasonPlannerPage==="home"\?\(\)=>returnToAdminDashboard\(seasonPlannerReturnSection\)/,
    "Season Planner home must return to its original Admin tab.");
assert.match(planner, /\["event-detail","availability-review"\]\.includes\(seasonPlannerPage\)\?\(\)=>spSetPage\("calendar"\)/,
    "Event details and availability must return to the Season Calendar.");
assert.match(planner, /seasonPlannerAvailabilityReturnToDashboard\s*\?\s*'<button[^\n]+returnToAdminDashboard\(seasonPlannerReturnSection\)[^\n]+Back to Dashboard/,
    "Admin Coming Up Event Availability must return to the original Admin Dashboard tab.");
assert.match(planner, /:\s*'<button[^\n]+spSetPage\(\\'calendar\\'\)[^\n]+Back to Calendar/,
    "Season Planner Event Availability must retain its Back to Calendar route.");
const availabilityOpen = planner.slice(planner.indexOf('if (fixtureId) {'), planner.indexOf('await spReviewAvailability(fixtureId);'));
assert.doesNotMatch(availabilityOpen, /id="spHeaderBack"/,
    "Admin Event Availability must not inject a shell-level back button alongside its own Back to Calendar control.");

assert.match(senior, /let attendanceInsightsPeriod = "all-time";/, "Attendance Insights should default to All time.");
assert.match(senior, /showAttendanceInsights\(initialPeriod = "all-time"\)/, "Attendance Insights should open on All time by default.");
assert.ok(senior.includes("← Back to Dashboard"), "User Management should use Back to Dashboard wording.");
assert.ok(pg.includes("← Back to Dashboard"), "Parent Verification should use Back to Dashboard wording.");
assert.match(planner, /async function showCoachSeasonPlanner\(fromDashboard = false\)/, "Coach calendar should retain whether it was opened from the dashboard.");
assert.match(planner, /async function showSeasonPlanner\(fromDashboard = false\)/, "Admin Coming up calendar should retain dashboard origin.");
assert.match(planner, /seasonPlannerPage==="calendar" && seasonPlannerOpenedFromDashboard/, "Admin calendar should return directly to its dashboard when opened from Coming up.");
assert.match(html, /showCoachSeasonPlanner\(true\)/, "Coach Coming up calendar should retain dashboard origin.");
assert.match(html, /showSeasonPlanner\(true\)/, "Admin Coming up calendar should retain dashboard origin.");
