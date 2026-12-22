const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const styles = fs.readFileSync(path.join(root, "css/styles.css"), "utf8");

assert.match(html, /const isInProgress = !isClosed && presentCount > 0;/,
    "An attendance session must have at least one present player before it is in progress.");
assert.match(html, /isInProgress \? "is-open" : "is-not-started"/,
    "An opened register with zero present players must use the not-started state.");
assert.match(html, /\$\{isInProgress \? `\s*<span class="session-history-status">/,
    "The In Progress badge must only appear after attendance starts.");
assert.match(styles, /\.session-history-attendance-line > strong \{ color: #171717; \}/,
    "Attendance counts must remain visible on light cards.");
assert.match(styles, /\.session-history-attendance-line > strong span \{ color: #777; \}/,
    "The total-player part of the attendance count must remain readable.");
assert.doesNotMatch(styles, /club-communication-section>summary::after/,
    "Club Comms should not render a chevron.");
assert.doesNotMatch(styles, /club-communication-section\[open\]>summary::after/,
    "Club Comms should not rotate a chevron when expanded.");
console.log("Attendance progress and Club Comms presentation checks passed.");
