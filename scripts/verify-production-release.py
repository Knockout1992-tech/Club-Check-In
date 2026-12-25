#!/usr/bin/env python3
"""Join canonical source, production mirror, Cloudflare Pages and live HTTP evidence."""
import json, os, re, subprocess, sys, urllib.request
from datetime import datetime, timezone
from pathlib import Path
OUTPUT=Path(os.environ.get("RELEASE_EVIDENCE_PATH","production-release.json"))
def git(*args): return subprocess.check_output(["git",*args],text=True).strip()
def write(status, **values):
    payload={"schema_version":1,"status":status,"checked_at":datetime.now(timezone.utc).isoformat(),**values}
    OUTPUT.parent.mkdir(parents=True,exist_ok=True)
    OUTPUT.write_text(json.dumps(payload,indent=2)+"\n",encoding="utf-8")
def api_get(url,token):
    request=urllib.request.Request(url,headers={"Authorization":"Bearer "+token,"Accept":"application/json","User-Agent":"Club-Check-In-release-verifier"})
    with urllib.request.urlopen(request,timeout=20) as response: return json.loads(response.read().decode("utf-8"))
def main():
    details={"canonical_sha":None,"mirror_sha":None,"source_sync_sha":None,"cloudflare_commit_sha":None,
      "app_version":None,"cloudflare_deployment_id":None,"deployment_url":None,
      "production_url":os.environ.get("PRODUCTION_URL","").strip(),"live_http_status":None,"checks":{},
      "message":"Release verification did not complete."}
    try:
        canonical_sha=git("-C","canonical","rev-parse","HEAD")
        details["canonical_sha"]=canonical_sha
        if not re.fullmatch(r"[0-9a-f]{40}",canonical_sha): raise RuntimeError("Canonical main commit is invalid.")
        details["checks"]["canonical_source"]="pass"
        mirror_sha=git("-C","production","rev-parse","HEAD")
        details["mirror_sha"]=mirror_sha
        manifest_path=Path("production/club-check-in/release-manifest.json")
        if not manifest_path.is_file(): raise RuntimeError("The production mirror release manifest is missing.")
        manifest=json.loads(manifest_path.read_text(encoding="utf-8"))
        source_sync_sha=str(manifest.get("canonical_commit") or "").lower()
        details["source_sync_sha"]=source_sync_sha
        if source_sync_sha!=canonical_sha.lower(): raise RuntimeError("The production mirror manifest does not identify the current canonical main commit.")
        config=Path("canonical/js/config.js").read_text(encoding="utf-8")
        match=re.search(r"""const\s+APP_VERSION\s*=\s*['"]([^'"]+)['"]""",config)
        if not match: raise RuntimeError("The canonical application version could not be read.")
        app_version=match.group(1); details["app_version"]=app_version
        if str(manifest.get("app_version") or "")!=app_version: raise RuntimeError("The production mirror app version does not match canonical main.")
        details["checks"]["source_sync"]="pass"
        token=os.environ.get("CLOUDFLARE_API_TOKEN","").strip()
        account=os.environ.get("CLOUDFLARE_ACCOUNT_ID","").strip()
        project=os.environ.get("CLOUDFLARE_PAGES_PROJECT","club-match-availability-legacy").strip()
        if not token or not account: raise RuntimeError("Cloudflare API credentials are not configured.")
        endpoint=f"https://api.cloudflare.com/client/v4/accounts/{account}/pages/projects/{project}/deployments?env=production&page=1&per_page=25"
        response=api_get(endpoint,token)
        if response.get("success") is not True: raise RuntimeError("Cloudflare did not return a successful Pages deployment lookup.")
        deployments=response.get("result") or []
        latest=deployments[0] if deployments else None
        if not latest: raise RuntimeError("Cloudflare returned no production Pages deployments.")
        metadata=((latest.get("deployment_trigger") or {}).get("metadata") or {})
        deployed_sha=str(metadata.get("commit_hash") or "").lower()
        details["cloudflare_commit_sha"]=deployed_sha
        details["cloudflare_deployment_id"]=latest.get("id")
        details["deployment_url"]=latest.get("url")
        if deployed_sha!=mirror_sha.lower(): raise RuntimeError("The latest Cloudflare production deployment does not match the current production mirror commit.")
        stage_status=str((latest.get("latest_stage") or {}).get("status") or "").lower()
        if stage_status!="success": raise RuntimeError("The latest matching Cloudflare production deployment has not completed successfully.")
        details["checks"]["cloudflare_deployment"]="pass"
        live_url=details["production_url"]
        if not live_url.startswith("https://"): raise RuntimeError("The production URL is missing or is not HTTPS.")
        request=urllib.request.Request(live_url,headers={"Cache-Control":"no-cache","User-Agent":"Club-Check-In-release-verifier"})
        with urllib.request.urlopen(request,timeout=25) as live:
            details["live_http_status"]=live.status
            body=live.read(250000).decode("utf-8",errors="replace")
        if not 200<=int(details["live_http_status"])<300: raise RuntimeError("The live production URL did not return a successful HTTP response.")
        if "Club Check-In" not in body: raise RuntimeError("The live production response did not contain the expected Club Check-In application.")
        details["checks"]["live_production"]="pass"
        details["message"]="Canonical source, production mirror, Cloudflare deployment and live production response match."
        write("verified",**details); print(details["message"]); return 0
    except Exception as error:
        details["message"]=str(error); details["checks"]["verification"]="failed"
        write("failed",**details); print("::error::"+str(error)); return 1
if __name__=="__main__": sys.exit(main())
