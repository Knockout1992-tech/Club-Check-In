const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const workflow = fs.readFileSync(path.join(__dirname, "../.github/workflows/verify-production-release.yml"), "utf8");
const verifier = fs.readFileSync(path.join(__dirname, "../scripts/verify-production-release.py"), "utf8");
assert.match(workflow, /python3 canonical\/scripts\/verify-production-release\.py/);
assert.doesNotMatch(workflow, /production-release-verification-contract\.cjs/);
assert.match(verifier, /canonical_to_mirror_manifest/);
assert.match(verifier, /live_pages_manifest/);
assert.match(verifier, /cloudflare_pages_deployment/);
assert.match(verifier, /RELEASE_EVIDENCE_PATH/);
assert.match(verifier, /Production deployment not yet converged/);
assert.match(verifier, /time.sleep\(15\)/);
assert.match(verifier, /evidence\["status"\] = "attention" if failed/);
console.log("Production release verification contract tests passed.");
