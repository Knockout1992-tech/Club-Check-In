const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const styles = fs.readFileSync(path.join(root, "css/styles.css"), "utf8");

assert.match(html, /const isInProgress = !isClosed;/,
    "Every open attendance-history register must show as in progress, including 0 present.");
assert.match(html, /class="session-history-session \${isClosed \? "is-closed" : "is-open"}"/,
    "Attendance-history card styling must depend only on whether the register is closed.");
assert.match(html, /\$\{isInProgress \? `\s*<span class="session-history-status">/,
    "The In Progress badge must appear for every open register.");
assert.doesNotMatch(html, /is-not-started/,
    "Attendance history must not introduce a separate not-started card appearance.");

assert.match(html, /const attendanceStarted = groups\.some\(ageGroup =>/,
    "Take Attendance must calculate whether attendance has actually started.");
assert.match(html, /player => register\.attendance\[player\.id\] === true/,
    "Take Attendance must start only after a player is marked present.");
assert.match(html, /attendanceStarted\s*\? "Register in progress — you can edit it throughout today\."\s*: "Register open — mark the first player present to start attendance\."/,
    "The Take Attendance status must distinguish an open empty register from one with attendance recorded.");

assert.doesNotMatch(styles, /\.session-history-attendance-line > strong \{ color: #171717; \}/,
    "Do not force light-theme attendance-count colours over the existing dark-theme styling.");
assert.doesNotMatch(styles, /\.session-history-session\.is-not-started/,
    "Do not retain the unwanted not-started history-card styling.");
assert.doesNotMatch(styles, /club-communication-section>summary::after/,
    "Club Comms should not render a chevron.");
assert.doesNotMatch(styles, /club-communication-section\[open\]>summary::after/,
    "Club Comms should not rotate a chevron when expanded.");
console.log("Attendance status placement and Club Comms presentation checks passed.");

assert.match(html, /class="card coach-attendance-page"/, "Take Attendance must use the refreshed Coach workspace layout.");
assert.match(html, /coach-attendance-status-card/, "The register status must use the refreshed status treatment.");
assert.match(html, /coach-attendance-group-heading/, "Age groups must use the refreshed attendance group styling.");
assert.match(html, /coach-attendance-player-row/, "Player rows must use the refreshed attendance row styling.");
assert.match(styles, /\.coach-attendance-page\{padding:18px/, "The refreshed Take Attendance styles must be present.");
assert.match(styles, /\.coach-attendance-save\{/, "Save Attendance must use the refreshed Coach styling.");


assert.match(html, /const attendanceStarted = hasOpenRegister && presentCount > 0;/,
    "The Coach dashboard must distinguish an empty open register from attendance in progress.");
assert.match(html, /attendanceStarted \? "Register in progress" : hasOpenRegister \? "Register open" : "Ready when you are"/,
    "An open register with nobody marked present must display Register open.");
assert.match(html, /attendanceStarted \? "LIVE" : hasOpenRegister \? "OPEN" : "TODAY"/,
    "An empty open register must use OPEN rather than LIVE.");
assert.match(styles, /\.session-history-session\.is-open \.session-history-attendance-line > strong \{\s*color: #171717;\s*\}/,
    "The attendance count on light open-register history cards must use readable dark text.");
