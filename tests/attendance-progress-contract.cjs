const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const styles = fs.readFileSync(path.join(root, "css/styles.css"), "utf8");
const attendance = fs.readFileSync(path.join(root, "js/attendance.js"), "utf8");
const insightsMigration = fs.readFileSync(path.join(root, "supabase/migrations/20261222060000_exclude_unmarked_attendance_from_insights.sql"), "utf8");

assert.match(html, /const isInProgress = !isClosed && hasAttendanceMarks;/,
    "Only open registers with an explicit attendance mark should show as in progress.");
assert.match(html, /class="session-history-session \$\{isClosed \? "is-closed" : "is-open"\}"/,
    "Attendance-history card styling must depend only on whether the register is closed.");
assert.match(html, /const hasAttendanceMarks = sessionRecords\.some\(record =>\s*record\.marked === true\s*\);/,
    "History cards must identify whether a coach actually recorded attendance from the historical register roster.");
assert.match(html, /const totalCount = sessionRecords\.length;/,
    "History cards must use the roster size saved with each historical register.");
assert.match(html, /overallPossible \+= records\.length;/,
    "Overall Coach Attendance must use each marked register's historical roster size.");
assert.doesNotMatch(html, /getActivePlayers\(register\.age_group\)/,
    "Historical Coach Attendance must not filter attendance using today's active roster.");
assert.match(html, /css\/styles\.css\?v=admin-attendance-insights-charcoal-181-cache-1/,
    "The Admin Attendance Insights stylesheet cache key must be refreshed.");
assert.match(html, /if \(!hasAttendanceMarks\) return;/,
    "Empty registers must not contribute to overall attendance percentages.");
assert.match(html, /<strong>\$\{presentCount\}<span> \/ \$\{totalCount\}<\/span><\/strong>[\s\S]*?<b>\$\{percentage\}%<\/b>/,
    "Attendance History must retain its original count and percentage presentation for empty registers.");
assert.match(html, /\$\{isInProgress \? `\s*<span class="session-history-status">/,
    "The In Progress badge must appear for every open register.");
assert.doesNotMatch(html, /is-not-started/,
    "Attendance history must not introduce a separate not-started card appearance.");

assert.match(html, /const attendanceStarted = groups\.some\(ageGroup =>/,
    "Take Attendance must calculate whether attendance has actually started.");
assert.match(html, /player => register\.marked\?\.\[player\.id\] === true/,
    "Take Attendance must start only after a player is explicitly marked present or absent.");
assert.match(html, /Register open — mark a player present or absent to start attendance/,
    "An empty register must explain how to start recording attendance.");

assert.doesNotMatch(styles, /\.session-history-attendance-line > strong \{ color: #171717; \}/,
    "Do not force light-theme attendance-count colours over the existing dark-theme styling.");
assert.doesNotMatch(styles, /\.session-history-session\.is-not-started/,
    "Do not retain the unwanted not-started history-card styling.");
assert.doesNotMatch(styles, /club-communication-section>summary::after/,
    "Club Comms should not render a chevron.");
assert.doesNotMatch(styles, /club-communication-section\[open\]>summary::after/,
    "Club Comms should not rotate a chevron when expanded.");

assert.match(html, /class="card coach-attendance-page"/, "Take Attendance must use the refreshed Coach workspace layout.");
assert.match(html, /coach-attendance-status-card/, "The register status must use the refreshed status treatment.");
assert.match(html, /coach-attendance-group-heading/, "Age groups must use the refreshed attendance group styling.");
assert.match(html, /coach-attendance-player-row/, "Player rows must use the refreshed attendance row styling.");
assert.match(styles, /\.coach-attendance-page\{padding:18px/, "The refreshed Take Attendance styles must be present.");
assert.match(styles, /\.coach-attendance-save\{/, "Save Attendance must use the refreshed Coach styling.");

assert.match(html, /const toCheckCount =\s*attendancePlayerCount - markedCount;/,
    "The Coach dashboard must count only unmarked players as still to check.");
assert.match(html, /const attendanceStarted = hasOpenRegister && markedCount > 0;/,
    "The Coach dashboard must distinguish an empty open register from attendance in progress.");
assert.match(html, /attendanceStarted \? "Register in progress" : hasOpenRegister \? "Register open" : "Ready when you are"/,
    "An empty open register must display Register open.");
assert.match(html, /attendanceStarted \? "LIVE" : hasOpenRegister \? "OPEN" : "TODAY"/,
    "An empty open register must use OPEN rather than LIVE.");
assert.doesNotMatch(styles, /\.session-history-session\.is-open \.session-history-attendance-line > strong\s*\{\s*color:\s*#171717;/,
    "Attendance History must not force the light-theme count colour onto open cards.");

assert.match(attendance, /marked\[record\.player_id\] =\s*record\.marked === true;/,
    "Attendance loading must preserve whether a player was explicitly marked.");
assert.match(attendance, /register\.marked\[playerID\] = true;/,
    "Present and absent changes must both count as explicit attendance marks.");
assert.match(insightsMigration, /rec\.updated_at > rec\.created_at/,
    "Attendance insights must count only records changed after their default row was created.");
assert.match(insightsMigration, /total_players = case when counts\.has_any_mark then counts\.record_count else 0 end/,
    "A started register must retain the full squad as the attendance denominator.");
assert.match(insightsMigration, /create or replace function public\.get_session_history[\s\S]*?'marked', rec\.updated_at > rec\.created_at/,
    "Coach session history must receive explicit mark state from the database.");
assert.match(insightsMigration, /'marked', rec\.updated_at > rec\.created_at/,
    "Attendance RPCs must expose explicit mark state to Coach screens.");

console.log("Attendance register lifecycle and insights checks passed.");

assert.match(insightsMigration, /bool_or\(rec\.updated_at > rec\.created_at\)/,
    "A register with no explicit marks must be excluded, while any mark starts the full-squad session.");


const senior = fs.readFileSync(path.join(root, "js/senior.js"), "utf8");
assert.match(senior, /function filterAttendanceInsights\(period\)[\s\S]*?attendanceInsightsFiltersOpen = true;[\s\S]*?renderAttendanceInsights\(\);/,
    "Selecting a period must keep the filter disclosure open after its content is re-rendered.");
const insightsRender = senior.slice(
    senior.indexOf("function renderAttendanceInsights("),
    senior.indexOf("\n\nasync function loadAdminAttendanceSnapshot")
);
assert.ok(insightsRender.includes("weekTotals[key].potential += row.potential;") &&
    insightsRender.includes("weekTotals[key].present += row.present;"),
    "Weekly club trend must aggregate attendance across all age groups into one weekly percentage.");
assert.match(insightsRender, /Weekly club attendance trend[\s\S]*?One combined club-wide percentage across all age groups · Monday–Sunday/,
    "Weekly trend must be clearly labelled as one combined club-wide figure.");
assert.match(insightsRender, /ALL TEAMS · CLUB PERFORMANCE[\s\S]*?\$\{overallPct\}/,
    "The overall club summary must be labelled as all teams and show the combined percentage.");
const populatedHeroPosition = insightsRender.indexOf('<section class="attendance-overview">');
const populatedFilterPosition = insightsRender.indexOf('<details class="attendance-filter-panel', populatedHeroPosition);
assert.ok(populatedHeroPosition >= 0 && populatedFilterPosition > populatedHeroPosition,
    "The overall attendance hero must appear before the collapsible period filters in the populated state.");
assert.match(insightsRender, /No registers recorded[\s\S]*?Try another period/,
    "An empty period must use a designed empty state with helpful guidance.");
assert.match(insightsRender, /const periodHasHistory = key => \{/);
assert.match(insightsRender, /attendanceInsightsRows\.some\(row =>/ ,
    "Period availability must be based on saved attendance history.");
assert.match(insightsRender, /\.filter\(\(\[key\]\) => periodHasHistory\(key\)\)/,
    "Every standard period must be filtered by its saved-history availability.");
    "Every standard period filter must be hidden when no saved attendance history falls within its date range.");
assert.match(insightsRender, /const filtersOpen = attendanceInsightsFiltersOpen \\|\\| attendanceInsightsPeriod === "custom";[\\s\\S]*?\\$\\{filtersOpen \\? "open" : ""\\}/,
    "The filter disclosure must preserve its open state while rendering custom date selections.");
assert.match(insightsRender, /<strong>\$\{pct\}<small>%<\/small><\/strong>/,
    "Redesigned age-group cards must show attendance percentages.");
assert.doesNotMatch(insightsRender, /item\.present\} \/ \$\{item\.potential|register\$\{|item\.present\}\/\$\{item\.potential|totalAbsent|player places|Not present/,
    "Admin Attendance Insights must not show player-place, register, present or absent totals.");

assert.match(insightsRender, /const weeks = Object\.entries\(weekTotals\)\.sort\(\(a, b\) => b\[0\]\.localeCompare\(a\[0\]\)\)\.slice\(0, 8\)/,
    "Weekly club attendance trend must display the newest week first.");
assert.match(insightsRender, /const previousItem = index < weeks\.length - 1 \? weeks\[index \+ 1\]\[1\] : null;/,
    "Each weekly trend indicator must compare with the next older week when displayed newest first.");
