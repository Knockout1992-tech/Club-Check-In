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
assert.match(planner, /setCoachNavTab\("fixtures"\)/, "Coach calendar should select Fixtures.");
assert.match(communications, /setCoachNavTab\("communications"\)/, "Coach communications should select Club Comms.");
assert.doesNotMatch(html, /aria-label="Coach shortcuts"/, "The old Coach shortcut navigation must be removed.");
assert.match(styles, /\.page > \.coach-bottom-nav\s*\{[^}]*grid-template-columns:repeat\(6,minmax\(0,1fr\)\)/s, "Coach navigation should use six equal mobile destinations.");
assert.match(styles, /\.coach-bottom-nav button\.is-active/, "Coach active state should match the Admin navy/blue navigation.");
console.log("Coach shared navigation contract checks passed.");
