#!/usr/bin/env python3
"""Fail-closed verification of the canonical Club Check-In production release."""
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
EVIDENCE = Path(os.environ.get("RELEASE_EVIDENCE_PATH", "/tmp/production-release.json"))
CHECKS = {}

def request_json(url, headers=None):
    request = urllib.request.Request(url, headers=headers or {"User-Agent": "Club-Check-In-Release-Verifier"})
    with urllib.request.urlopen(request, timeout=30) as response:
        if response.status != 200:
            raise RuntimeError(f"HTTP {response.status}: {url}")
        return json.loads(response.read().decode("utf-8"))

def git_sha(path):
    return subprocess.check_output(["git", "-C", str(path), "rev-parse", "HEAD"], text=True).strip()

def record(name, passed, detail):
    CHECKS[name] = {"passed": bool(passed), "detail": str(detail)}
    print(("PASS" if passed else "FAIL") + f" {name}: {detail}")

def main():
    evidence = {
        "schema_version": 1,
        "verified_at": datetime.now(timezone.utc).isoformat(),
        "project": os.environ.get("CLOUDFLARE_PAGES_PROJECT", "rhrufc-mini"),
        "production_url": os.environ.get("PRODUCTION_URL", ""),
        "checks": CHECKS,
    }
    failed = False
    try:
        canonical_sha = git_sha(ROOT)
        mirror_root = ROOT.parent / "production"
        mirror_sha = git_sha(mirror_root)
        manifest_path = mirror_root / "club-check-in" / "release-manifest.json"
        mirror_manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        mirror_match = mirror_manifest.get("canonical_commit", "").lower() == canonical_sha.lower()
        record("canonical_to_mirror_manifest", mirror_match,
               f"canonical={canonical_sha}; mirror_manifest={mirror_manifest.get('canonical_commit')}; mirror_commit={mirror_sha}")
        failed |= not mirror_match

        live_url = evidence["production_url"].rstrip("/") + "/release-manifest.json?release_check="
        token = os.environ.get("CLOUDFLARE_API_TOKEN", "")
        account = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "")
        project = evidence["project"]
        if not token or not account:
            raise RuntimeError("Cloudflare API token or account ID secret is missing.")
        api_url = f"https://api.cloudflare.com/client/v4/accounts/{account}/pages/projects/{project}/deployments?env=production&page=1&per_page=1"

        # The mirror sync workflow can finish before the Pages build/deploy completes.
        # Poll both independent production signals so this verifier does not report
        # a false failure during that normal deployment window.
        live_manifest = {}
        deployment = {}
        deployment_ok = False
        live_match = False
        deployment_detail = "No production deployment response received."
        for attempt in range(20):
            try:
                live_manifest = request_json(live_url + str(int(datetime.now(timezone.utc).timestamp())))
                live_match = live_manifest.get("canonical_commit", "").lower() == canonical_sha.lower()

                payload = request_json(api_url, {"Authorization": f"Bearer {token}", "Content-Type": "application/json", "User-Agent": "Club-Check-In-Release-Verifier"})
                if payload.get("success") is not True or not payload.get("result"):
                    raise RuntimeError("Cloudflare Pages returned no production deployment record.")
                deployment = payload["result"][0]
                metadata = (deployment.get("deployment_trigger") or {}).get("metadata") or {}
                stage = deployment.get("latest_stage") or {}
                deployed_mirror_sha = str(metadata.get("commit_hash") or "").lower()
                deployment_ok = (deployment.get("environment") == "production"
                                 and stage.get("name") == "deploy" and stage.get("status") == "success"
                                 and metadata.get("branch") == "main"
                                 and deployed_mirror_sha == mirror_sha.lower())
                deployment_detail = (
                    f"deployment={deployment.get('id')}; stage={stage.get('name')}:{stage.get('status')}; "
                    f"deployed_mirror={deployed_mirror_sha}; mirror_main={mirror_sha}"
                )
                if live_match and deployment_ok:
                    break
            except Exception as error:
                deployment_detail = f"{type(error).__name__}: {error}"
            if attempt < 19:
                print(f"Production deployment not yet converged (attempt {attempt + 1}/20); retrying in 15 seconds.")
                time.sleep(15)

        record("live_pages_manifest", live_match,
               f"live={live_manifest.get('canonical_commit')}; canonical={canonical_sha}; app_version={live_manifest.get('app_version')}")
        failed |= not live_match
        evidence["cloudflare_deployment"] = {
            "id": deployment.get("id"),
            "url": deployment.get("url"),
            "created_on": deployment.get("created_on"),
            "mirror_commit": ((deployment.get("deployment_trigger") or {}).get("metadata") or {}).get("commit_hash"),
            "stage": deployment.get("latest_stage") or {},
        }
        record("cloudflare_pages_deployment", deployment_ok, deployment_detail)
        failed |= not deployment_ok
        evidence.update({
            "canonical_commit": canonical_sha,
            "production_mirror_commit": mirror_sha,
            "app_version": live_manifest.get("app_version"),
            "live_manifest": live_manifest,
        })
    except Exception as error:
        record("verification_execution", False, f"{type(error).__name__}: {error}")
        failed = True
    evidence["checks"] = CHECKS
    evidence["status"] = "attention" if failed or any(not item["passed"] for item in CHECKS.values()) else "pass"
    EVIDENCE.parent.mkdir(parents=True, exist_ok=True)
    EVIDENCE.write_text(json.dumps(evidence, indent=2) + "\n", encoding="utf-8")
    print(f"Evidence written to {EVIDENCE}")
    if evidence["status"] != "pass":
        sys.exit(1)

if __name__ == "__main__":
    main()
