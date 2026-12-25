/* System Admin assurance + idea register */
let systemAdminAssuranceData = null;
let systemAdminAssuranceDetailMarkup = "";
let systemAdminIdeaEditingId = null;
let systemAdminSecurityAlerts = null;
let systemAdminSecurityAlertsError = null;
let systemAdminNotificationHealth = null;
let systemAdminNotificationHealthError = null;
let systemAdminBackupEvidence = null;
let systemAdminBackupEvidenceError = null;
let systemAdminReleaseEvidence = null;
let systemAdminReleaseEvidenceError = null;
let systemAdminBoundaryEvidence = null;
let systemAdminLiveParentEvidence = null;
let systemAdminLiveParentEvidenceError = null;
let systemAdminBoundaryEvidenceError = null;
let systemAdminBoundaryEvidenceTimer = null;
let systemAdminAssuranceClientCheckedAt = null;
let systemAdminTechnicalChecksStatus = "Not fully verified";
const SYSTEM_ADMIN_FEATURE_CONTEXT = "Club Check-In PWA for Rushden & Higham RUFC. Static JavaScript PWA hosted on GitHub/Cloudflare Pages with Supabase project muxxlewtqhpckhoqeinn. Source repository Knockout1992-tech/Club-Check-In; production mirror Club-Match-Availability/club-check-in. Reuse existing System Admin session, currentSystemAdminPIN, requireSystemAdminSession(), supabaseClient, escapeHTML(), appAlert() and appConfirm(). Never invent parallel authentication. Never expose service-role keys, PINs, hashes, tokens or secrets. Use feature branches and PRs, migrations, tests and deployment verification. Preserve working functionality; do not alter auth, RLS, JWT, retention or production data without justified review. Parent self-registration is intentional. Record follow-up work and accepted gaps in the central ideas register.";
function renderSystemAdminAssurancePanel() {
 return '<section data-system-admin-panel="assurance" class="system-admin-section"><div id="system-admin-assurance-content"><p class="subtitle">Checking system assurance…</p></div></section>';
}
async function loadSystemAdminAssurance() {
 if (!requireSystemAdminSession()) return;
 const host=document.getElementById("system-admin-assurance-content");
 if(host) host.textContent="Checking database, security alerts and scheduled operations…";
 systemAdminSecurityAlerts = null;
 systemAdminSecurityAlertsError = null;
 const [assuranceResult, alertResult, notificationResult, retentionResult] = await Promise.all([
  supabaseClient.rpc("get_system_admin_assurance",{p_system_admin_pin:currentSystemAdminPIN}),
  supabaseClient.rpc("list_privacy_security_alerts",{p_system_admin_pin:currentSystemAdminPIN}),
  supabaseClient.rpc("get_system_admin_notification_health",{p_system_admin_pin:currentSystemAdminPIN}),
  supabaseClient.rpc("get_retention_admin_data",{system_admin_pin:currentSystemAdminPIN})
 ]);
 if(assuranceResult.error||!assuranceResult.data){
  if(host)host.textContent="System assurance could not be confirmed. Check your System Admin session and retry.";
  console.error("System assurance check failed",assuranceResult.error);
  return;
 }
 systemAdminAssuranceData=assuranceResult.data;
 retentionAdminData=retentionResult.error||!retentionResult.data?null:retentionResult.data;
 if(alertResult.error||!alertResult.data||!Array.isArray(alertResult.data.alerts)){
  systemAdminSecurityAlertsError=alertResult.error||new Error("Security alert data was incomplete.");
 } else systemAdminSecurityAlerts=alertResult.data.alerts;
 if(notificationResult.error||!notificationResult.data||!Number.isFinite(Number(notificationResult.data.queued_count))||
    !Number.isFinite(Number(notificationResult.data.failed_count))||!Number.isFinite(Number(notificationResult.data.overdue_count))){
  systemAdminNotificationHealthError=notificationResult.error||new Error("Notification health data was incomplete.");
  systemAdminNotificationHealth=null;
 } else {
  systemAdminNotificationHealth=notificationResult.data;
  systemAdminNotificationHealthError=null;
 }
 await Promise.all([loadSystemAdminBoundaryEvidence(),loadSystemAdminLiveParentEvidence(),loadSystemAdminReleaseEvidence()]);
 await loadSystemAdminBackupEvidence(false);
 systemAdminAssuranceClientCheckedAt=new Date().toISOString();
 renderSystemAdminAssurance();
 if(systemAdminBoundaryEvidenceTimer===null && typeof document!=="undefined"){
  systemAdminBoundaryEvidenceTimer=setInterval(async()=>{
   if(document.visibilityState!=="visible"||!requireSystemAdminSession())return;
   await loadSystemAdminAssurance();
  },600000);
 }
}
async function loadSystemAdminBackupEvidence(refreshOverview = true) {
 if (!requireSystemAdminSession()) return;
 const host=document.getElementById("system-admin-recovery-evidence");
 if(host) host.textContent="Checking encrypted backup, artifact retention and isolated restore evidence…";
 try {
  const result=await supabaseClient.functions.invoke("system-admin-backup-evidence",{body:{system_admin_pin:currentSystemAdminPIN}});
  if(result.error||result.data?.success!==true) throw result.error||new Error("Backup evidence was incomplete.");
  systemAdminBackupEvidence=result.data;
  systemAdminBackupEvidenceError=null;
 } catch(error) {
  systemAdminBackupEvidence=null;
  systemAdminBackupEvidenceError=error||new Error("Backup evidence feed unavailable.");
 }
 renderSystemAdminBackupEvidence();
 if(refreshOverview && systemAdminAssuranceData) renderSystemAdminAssurance();
}
function renderSystemAdminBackupEvidence() {
 const host=document.getElementById("system-admin-recovery-evidence");
 if(!host)return;
 if(!systemAdminBackupEvidence){
  host.innerHTML='<div class="system-admin-recovery-card system-admin-recovery-compact"><div class="system-admin-recovery-top"><strong>Backup &amp; recovery</strong><span class="system-admin-evidence-status">NOT VERIFIED</span></div><div class="system-admin-recovery-snapshot"><span><b>30 days</b> configured backup retention</span><span><b>NOT VERIFIED</b> integrity</span><span><b>NOT VERIFIED</b> isolated restore</span></div><p>Protected backup evidence is unavailable. The selected backup retention policy is 30 days. Backup integrity and an isolated restore have not yet been verified.</p><div class="system-admin-backup-manual-action" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin:12px 0;padding:11px 12px;border:1px solid rgba(83,190,213,.28);border-radius:10px;background:rgba(35,91,119,.12)"><div style="display:grid;gap:3px"><strong style="font-size:12px">Manual backup</strong><span style="font-size:11px;opacity:.8">Select Run workflow to start a backup now.</span></div><a href="https://github.com/Knockout1992-tech/Club-Check-In-Backups/actions/workflows/supabase-backup.yml" target="_blank" rel="noopener noreferrer" class="primary-button" style="display:inline-flex;align-items:center;justify-content:center;min-height:38px;padding:8px 12px;border-radius:8px;text-decoration:none;white-space:nowrap">Run backup manually ↗</a></div></div>';
  return;
 }
 const e=systemAdminBackupEvidence,b=e.backup||{},r=e.restore||{};
 const status=b.status||"not-verified";
 const label=status==="pass"?"VERIFIED":status==="attention"?"ATTENTION REQUIRED":"NOT VERIFIED";
 const backupLink=b.run_url?'<a href="'+escapeHTML(b.run_url)+'" target="_blank" rel="noopener noreferrer">Backup run #'+escapeHTML(b.run_number)+'</a>':"No backup run link available.";
 const restoreLink=r.run_url?'<a href="'+escapeHTML(r.run_url)+'" target="_blank" rel="noopener noreferrer">Restore run #'+escapeHTML(r.run_number)+'</a>':"No isolated restore run link available.";
 const formatGMT=value=>value?new Date(value).toLocaleString("en-GB",{timeZone:"UTC",day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"})+" GMT":"Not recorded";
 const expiry=formatGMT(b.artifact_expires_at)||"Not reported";
 const lastRun=formatGMT(b.created_at);
 const scheduleMinutes=[195,555,915,1275];
 const now=new Date();
 const todayStart=Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate());
 const lastScheduledSuccess=b.last_successful_scheduled_at?new Date(b.last_successful_scheduled_at):null;
 const scheduledBackupToday=lastScheduledSuccess&&Number.isFinite(lastScheduledSuccess.getTime())&&
  Date.UTC(lastScheduledSuccess.getUTCFullYear(),lastScheduledSuccess.getUTCMonth(),lastScheduledSuccess.getUTCDate())===todayStart;
 const eligibleStart=scheduledBackupToday?todayStart+86400000:todayStart;
 let nextBackupDue=null;
 for(const minute of scheduleMinutes){
  const candidate=new Date(eligibleStart+minute*60000);
  if(candidate>now){nextBackupDue=candidate;break;}
 }
 if(!nextBackupDue)nextBackupDue=new Date(eligibleStart+86400000+scheduleMinutes[0]*60000);
 const nextRun=formatGMT(nextBackupDue.toISOString());
 const scheduledStatus=b.latest_scheduled_status;
 const scheduledLabel=scheduledStatus==="failed"?"FAILED":scheduledStatus==="in_progress"?"IN PROGRESS":scheduledStatus==="passed"?"PASSED":scheduledStatus==="skipped"?"SKIPPED":"NOT RUN";
 const scheduledTime=formatGMT(b.latest_scheduled_created_at);
 const scheduledRunLink=b.latest_scheduled_run_url?'<a href="'+escapeHTML(b.latest_scheduled_run_url)+'" target="_blank" rel="noopener noreferrer">Run #'+escapeHTML(b.latest_scheduled_run_number)+'</a>':"";
 const scheduledAttemptLine=scheduledStatus?'<br><b>Latest scheduled attempt:</b> '+scheduledLabel+' · '+escapeHTML(scheduledTime)+(scheduledRunLink?' · '+scheduledRunLink:''):"";
 const retention=b.retention_days!==null&&b.retention_days!==undefined&&Number.isFinite(Number(b.retention_days))?Number(b.retention_days)+" days":"30 days";
 const integrity=b.integrity_verified?"PASS":"NOT VERIFIED";
 const restoreStatus=r.verified?"PASS":r.conclusion==="failure"?"FAILED":"NOT VERIFIED";
 const limitations=Array.isArray(e.limitations)?e.limitations:[];
 host.innerHTML='<div class="system-admin-recovery-card system-admin-recovery-compact"><div class="system-admin-recovery-top"><strong>Backup &amp; recovery</strong><span class="system-admin-evidence-status">'+label+'</span></div><p>'+escapeHTML(b.summary||"Backup status could not be confirmed.")+'</p><div class="system-admin-recovery-snapshot"><span><b>'+escapeHTML(retention)+'</b> configured retention</span><span><b>'+integrity+'</b> integrity</span><span><b>'+restoreStatus+'</b> isolated restore</span></div><p class="system-admin-recovery-schedule"><b>Last successful run:</b> '+escapeHTML(lastRun)+scheduledAttemptLine+'<br><b>Next eligible time:</b> '+escapeHTML(nextRun)+'</p><div class="system-admin-backup-manual-action" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin:12px 0;padding:11px 12px;border:1px solid rgba(83,190,213,.28);border-radius:10px;background:rgba(35,91,119,.12)"><div style="display:grid;gap:3px"><strong style="font-size:12px">Manual backup</strong><span style="font-size:11px;opacity:.8">Select Run workflow to start a backup now.</span></div><a href="https://github.com/Knockout1992-tech/Club-Check-In-Backups/actions/workflows/supabase-backup.yml" target="_blank" rel="noopener noreferrer" class="primary-button" style="display:inline-flex;align-items:center;justify-content:center;min-height:38px;padding:8px 12px;border-radius:8px;text-decoration:none;white-space:nowrap">Run backup manually ↗</a></div><details><summary>View backup evidence</summary><p><b>Latest backup:</b> '+backupLink+'<br><b>Last successful run:</b> '+escapeHTML(lastRun)+scheduledAttemptLine+'<br><b>Next eligible time:</b> '+escapeHTML(nextRun)+'<br><b>Artifact expiry:</b> '+escapeHTML(expiry)+'<br><b>Integrity:</b> '+(b.integrity_verified?"Encryption and decryption verification steps succeeded.":"Archive integrity steps have not been confirmed.")+'<br><b>Isolated restore:</b> '+(r.verified?"Isolated RHRUFC Recovery database verification completed successfully.":r.conclusion==="failure"?"The latest isolated RHRUFC Recovery database verification did not pass.":"A successful isolated RHRUFC Recovery database verification is not available.")+'<br>'+restoreLink+'<br><b>Evidence checked:</b> '+escapeHTML(formatGMT(e.checked_at))+'</p><p><b>Scope limitation:</b> '+escapeHTML(limitations.join(" "))+'</p></details></div>';
}
function systemAdminBackupEvidenceDetail(evidence) {
 const backup=evidence.backup||{}, restore=evidence.restore||{};
 const parts=[];
 if(backup.run_url) parts.push("Latest encrypted backup: run #"+backup.run_number+" ("+backup.conclusion+") — "+backup.run_url+".");
 if(backup.artifact_expires_at) parts.push("Encrypted artifact expires: "+new Date(backup.artifact_expires_at).toLocaleString("en-GB")+".");
 if(Number.isFinite(Number(backup.retention_days))) parts.push("Artifact retention: "+backup.retention_days+" days.");
 parts.push("Archive encryption/decryption verification: "+(backup.integrity_verified?"passed":"not verified")+".");
 parts.push("Current backup workflow version: "+(backup.workflow_current?"confirmed":"not yet exercised by a successful run")+".");
 if(restore.run_url) parts.push("Latest isolated restore: run #"+restore.run_number+" ("+restore.conclusion+") — "+restore.run_url+".");
 parts.push("Restore scope: isolated RHRUFC Recovery PostgreSQL "+(restore.postgres_version||"environment")+"; existing database verified for RLS coverage and matching backup-time structural fingerprint. This check did not re-import data.");
 parts.push("Full clean-room Supabase rebuild, Auth/Storage recovery, Edge Function deployment/cutover and measured recovery time remain outstanding.");
 return parts.join(" ");
}

async function loadSystemAdminLiveParentEvidence() {
 systemAdminLiveParentEvidence=null; systemAdminLiveParentEvidenceError=null;
 try {
  const url="https://raw.githubusercontent.com/Knockout1992-tech/Club-Match-Availability/system-admin-evidence/live-parent-api-isolation.json?check="+Date.now();
  const response=await fetch(url,{cache:"no-store"});
  if(!response.ok)throw new Error("Live API isolation evidence unavailable ("+response.status+").");
  const evidence=await response.json();
  const completedAt=evidence.updated_at||null;
  const ageHours=completedAt?(Date.now()-new Date(completedAt).getTime())/3600000:Infinity;
  const fresh=Number.isFinite(ageHours)&&ageHours<=36;
  const passed=evidence.conclusion==="success"&&evidence.step_conclusion==="success"&&fresh;
  const failed=evidence.conclusion==="failure"||evidence.step_conclusion==="failure";
  systemAdminLiveParentEvidence={state:passed?"success":failed?"failure":!fresh?"stale":"unknown",run_number:evidence.run_number,run_url:evidence.run_url,completed_at:completedAt,summary:passed?"Live Parent Home API isolation passed for both test accounts. Each parent received its own child and neither received the other parent's child.":failed?"The latest live Parent Home API isolation check failed; investigation is required.":!fresh?"The last live API isolation result is older than 36 hours; a fresh scheduled check is required.":"The live Parent Home API isolation result is not conclusive."};
 } catch(error) { systemAdminLiveParentEvidenceError=error||new Error("Live API isolation evidence unavailable."); console.error("Live Parent Home API isolation evidence check failed",error); }
}
async function loadSystemAdminBoundaryEvidence() {
 systemAdminBoundaryEvidence=null; systemAdminBoundaryEvidenceError=null;
 try {
  const url="https://raw.githubusercontent.com/Knockout1992-tech/Club-Check-In/system-admin-evidence/parent-access-boundary.json?check="+Date.now();
  const response=await fetch(url,{cache:"no-store"});
  if(!response.ok)throw new Error("Synthetic boundary evidence unavailable ("+response.status+").");
  const evidence=await response.json();
  const completedAt=evidence.updated_at||null;
  const ageHours=completedAt?(Date.now()-new Date(completedAt).getTime())/3600000:Infinity;
  const fresh=Number.isFinite(ageHours)&&ageHours<=36;
  const stepConclusion=evidence.step_conclusion||"unknown";
  const failed=evidence.conclusion==="failure"||stepConclusion==="failure";
  systemAdminBoundaryEvidence={state:evidence.conclusion||"unknown",workflow_attention:failed,fresh,run_number:evidence.run_number,run_url:evidence.run_url,branch:evidence.branch,updated_at:completedAt,step_conclusion:stepConclusion,step_status:stepConclusion,step_found:true,summary:failed?"Synthetic parent, child and role database checks failed.":stepConclusion==="success"&&fresh?"Synthetic parent, child and role database checks passed.":!fresh?"The latest synthetic parent, child and role database check is older than 36 hours; a fresh scheduled check is required.":"Synthetic parent, child and role database checks are not conclusive."};
 } catch(error) { systemAdminBoundaryEvidence=null; systemAdminBoundaryEvidenceError=error||new Error("Boundary test evidence unavailable."); console.error("Parent access test evidence check failed",error); }
}
function systemAssuranceStatusLabel(status) {
 return status==="pass"?"Pass":status==="attention"?"Attention required":"Not verified";
}
function systemAssuranceCheckCard(key,title,status,summary,detail) {
 return '<article class="sa-check sa-check-'+status+'" data-assurance-key="'+escapeHTML(key)+'">'+
  '<div class="sa-check-top"><strong>'+escapeHTML(title)+'</strong><span class="sa-check-status">'+systemAssuranceStatusLabel(status)+'</span></div>'+
  '<p>'+escapeHTML(summary)+'</p><small>'+escapeHTML(detail)+'</small></article>';
}

async function loadSystemAdminReleaseEvidence() {
 systemAdminReleaseEvidence=null; systemAdminReleaseEvidenceError=null;
 try {
  const cacheBuster=Date.now(), repo="Knockout1992-tech/Club-Check-In";
  const [manifestResponse,sourceResponse,joinedResponse]=await Promise.all([
   fetch("https://rhrufc-mini.pages.dev/club-check-in/release-manifest.json?check="+cacheBuster,{cache:"no-store"}),
   fetch("https://raw.githubusercontent.com/"+repo+"/system-admin-evidence/main-source.json?check="+cacheBuster,{cache:"no-store"}),
   fetch("https://raw.githubusercontent.com/"+repo+"/release-evidence/production-release.json?check="+cacheBuster,{cache:"no-store"})
  ]);
  if(!manifestResponse.ok)throw new Error("The live production release manifest is unavailable ("+manifestResponse.status+").");
  if(!sourceResponse.ok)throw new Error("The canonical main revision evidence is unavailable ("+sourceResponse.status+").");
  if(!joinedResponse.ok)throw new Error("Joined Cloudflare production deployment evidence is unavailable ("+joinedResponse.status+").");
  const [manifest,source,joined]=await Promise.all([manifestResponse.json(),sourceResponse.json(),joinedResponse.json()]);
  const deployedSha=String(manifest.canonical_commit||"").toLowerCase();
  const currentSha=String(source.head_sha||"").toLowerCase();
  const mirrorSha=String(joined.mirror_sha||"").toLowerCase();
  const sourceSyncSha=String(joined.source_sync_sha||"").toLowerCase();
  const cloudflareSha=String(joined.cloudflare_commit_sha||"").toLowerCase();
  const sourceAgeHours=source.updated_at?(Date.now()-new Date(source.updated_at).getTime())/3600000:Infinity;
  const validSha=value=>/^[0-9a-f]{40}$/.test(String(value||""));
  if(source.branch!=="main"||!Number.isFinite(sourceAgeHours)||sourceAgeHours>36)throw new Error("The canonical main revision evidence is older than 36 hours or is not from main.");
  if(!validSha(deployedSha)||!validSha(currentSha)||!validSha(mirrorSha)||!validSha(sourceSyncSha)||!validSha(cloudflareSha)||!manifest.app_version)throw new Error("The production release evidence is incomplete or malformed.");
  const checks=joined.checks||{};
  const joinedMatches=joined.status==="verified"&&String(joined.canonical_sha||"").toLowerCase()===currentSha&&
   sourceSyncSha===deployedSha&&sourceSyncSha===currentSha&&cloudflareSha===mirrorSha&&
   String(joined.app_version||"")===String(manifest.app_version)&&
   ["canonical_source","source_sync","cloudflare_deployment","live_production"].every(key=>checks[key]==="pass")&&
   Number(joined.live_http_status)>=200&&Number(joined.live_http_status)<300;
  const freshEvidence=!!joined.checked_at&&Number.isFinite(Date.parse(joined.checked_at))&&(Date.now()-Date.parse(joined.checked_at))<=36*3600000;
  const matches=deployedSha===currentSha&&joinedMatches&&freshEvidence;
  systemAdminReleaseEvidence={state:matches?"match":"mismatch",deployed_sha:deployedSha,current_sha:currentSha,
   app_version:String(manifest.app_version),generated_at:manifest.generated_at||null,mirror_sha:mirrorSha,
   cloudflare_deployment_id:joined.cloudflare_deployment_id||null,checked_at:joined.checked_at||null,
   source_url:"https://github.com/"+repo+"/commit/"+currentSha,
   summary:matches?"Canonical source, production mirror and Cloudflare Pages live deployment are verified for "+manifest.app_version+".":"The joined production release evidence does not match the current canonical source, production mirror and Cloudflare deployment."};
  if(!matches)systemAdminReleaseEvidenceError=new Error(joined.message||"The Cloudflare deployment evidence is stale, failed or does not match the current production release.");
 } catch(error) { systemAdminReleaseEvidence=null; systemAdminReleaseEvidenceError=error||new Error("Production release evidence unavailable."); console.error("Production release evidence check failed",error); }
}
function buildSystemAssuranceOverview() {
 const d=systemAdminAssuranceData?.database||{};
 const required=["public_tables","tables_without_rls","anon_table_grants","definer_without_explicit_search_path","anon_executable_definer_functions"];
 const complete=!!systemAdminAssuranceData?.checked_at&&required.every(k=>d[k]!==undefined&&d[k]!==null&&Number.isFinite(Number(d[k])));
 const reviewedBaseline=complete&&Number(d.public_tables)===77&&Number(d.tables_without_rls)===0&&Number(d.anon_table_grants)===3&&Number(d.definer_without_explicit_search_path)===0&&Number(d.anon_executable_definer_functions)===114;
 const dbStatus=!complete?"not-verified":reviewedBaseline?"pass":"attention";
 const dbSummary=!complete?"The database report is incomplete or unavailable.":reviewedBaseline?"The live catalogue matches the reviewed baseline: RLS is enabled throughout, the three public-read grants are intentional, and the callable function set has reviewed access gates.":"The live catalogue differs from the reviewed baseline; changed or new items need review.";
 const dbDetail="Public tables: "+(d.public_tables??"unknown")+" · Tables without RLS: "+(d.tables_without_rls??"unknown")+" · Anonymous grants: "+(d.anon_table_grants??"unknown")+" · Definer functions without explicit search_path: "+(d.definer_without_explicit_search_path??"unknown")+" · Anonymous-executable definer functions: "+(d.anon_executable_definer_functions??"unknown")+". Reviewed baseline: 77 tables, 0 without RLS, 3 SELECT-only public grants (age_groups, season_planner_periods, seasons), 114 callable SECURITY DEFINER functions with explicit empty search_path, and no dynamic SQL execution statements. The function review covers the documented credential/session gate families and targeted entry-point checks; it is not a full adversarial penetration test or line-by-line proof of every business rule. This dashboard compares the live catalogue counts with the dated baseline; it does not fingerprint function bodies, so any function or migration change must receive a fresh code review. Any catalogue count change requires review before this status can pass.";
 const alertsKnown=Array.isArray(systemAdminSecurityAlerts)&&!systemAdminSecurityAlertsError;
 const alertCount=alertsKnown?systemAdminSecurityAlerts.length:null;
 const alertsStatus=!alertsKnown?"not-verified":alertCount?"attention":"pass";
 const notificationKnown=!!systemAdminNotificationHealth&&!systemAdminNotificationHealthError;
 const notificationHealth=systemAdminNotificationHealth||{};
 const notificationQueued=Number(notificationHealth.queued_count||0);
 const notificationFailed=Number(notificationHealth.failed_count||0);
 const notificationOverdue=Number(notificationHealth.overdue_count||0);
 const notificationEventOverdue=Number(notificationHealth.overdue_event_count||0);
 const notificationStatus=!notificationKnown?"not-verified":(notificationFailed>0||notificationOverdue>0||notificationEventOverdue>0)?"attention":"pass";
 const notificationSummary=!notificationKnown?"Notification queue health could not be verified.":notificationFailed||notificationOverdue||notificationEventOverdue?
  (notificationFailed+" failed · "+notificationOverdue+" overdue deliveries · "+notificationEventOverdue+" overdue events"):
  notificationQueued+" queued · no failed or overdue work reported.";
 const runs=typeof retentionAdminData!=="undefined"&&Array.isArray(retentionAdminData?.runs)?retentionAdminData.runs:[];
 const latest=runs.filter(r=>{
  const mode=String(r.run_mode||"").toLowerCase();
  if(mode==="scheduled")return true;
  // The current database function records scheduled cron executions as
  // "enforcement". Accept that legacy label only at the configured 03:15 UTC
  // daily schedule, with a successful completion.
  if(mode!=="enforcement"||!/success|succeed|complete/i.test(String(r.status||""))||!r.completed_at)return false;
  const started=new Date(r.started_at||r.completed_at);
  return started.getUTCHours()===3&&started.getUTCMinutes()===15&&Math.abs(started.getTime()-new Date(r.completed_at).getTime())<5*60*1000;
 }).sort((a,b)=>new Date(b.started_at||0)-new Date(a.started_at||0))[0]||null;
 let retentionStatus="not-verified",retentionSummary="No completed retention run is available.",retentionDetail="A configured schedule is not proof that a run completed.";
 if(latest){
  const state=String(latest.status||"").toLowerCase(),completed=latest.completed_at?new Date(latest.completed_at):null;
  const age=completed?(Date.now()-completed.getTime())/3600000:Infinity;
  if(/fail|error|cancel|abort/.test(state)){retentionStatus="attention";retentionSummary="The latest retention run did not complete successfully.";}
  else if(!completed||!Number.isFinite(age)){retentionSummary="The latest run has no verified completion time.";}
  else if(age>30){retentionStatus="attention";retentionSummary="The latest retention run is older than the expected daily window.";}
  else if(/complete|success|succeed/.test(state)){retentionStatus="pass";retentionSummary="The latest recorded retention run completed successfully.";}
  retentionDetail="Latest scheduled retention run: "+completed.toLocaleString("en-GB")+". The dashboard verifies scheduled execution freshness; it does not directly inspect the cron job active flag."
 }
 const backupStatus=systemAdminBackupEvidence?.backup?.status||"not-verified";
 const backupSummary=systemAdminBackupEvidence?.backup?.summary||"Live backup evidence is unavailable; recovery cannot be verified.";
 const checks=[
  {key:"database",title:"Database & access",status:dbStatus,summary:dbSummary,detail:dbDetail},
  {key:"alerts",title:"Security alerts",status:alertsStatus,summary:!alertsKnown?"The security alert feed could not be confirmed.":alertCount?alertCount+" active alert(s) need review.":"No active security alerts were returned.",detail:!alertsKnown?"Refresh the checks; an unavailable feed is not a clear result.":systemAdminSecurityAlerts.filter(a=>["critical","high"].includes(String(a.severity||"").toLowerCase())).length+" high or critical alert(s)."},
  {key:"retention",title:"Data retention",status:retentionStatus,summary:retentionSummary,detail:retentionDetail},
  {key:"notifications",title:"Notifications",status:notificationStatus,summary:notificationSummary,detail:!notificationKnown?"The read-only notification health check is unavailable.":notificationQueued+" queued · "+notificationFailed+" failed · "+notificationOverdue+" overdue deliveries · "+notificationEventOverdue+" overdue events. Last check: "+(notificationHealth.checked_at?new Date(notificationHealth.checked_at).toLocaleString("en-GB"):"not recorded")+". Open Notifications for recipient-level investigation."},
  {key:"backup",title:"Backups & recovery",status:backupStatus,summary:backupSummary,detail:systemAdminBackupEvidence?systemAdminBackupEvidenceDetail(systemAdminBackupEvidence):"The protected backup evidence feed is unavailable. The 30-day retention policy alone does not prove recoverability."},
  {key:"release",title:"Production release",status:!systemAdminReleaseEvidence?"not-verified":systemAdminReleaseEvidence.state==="match"?"pass":"attention",summary:systemAdminReleaseEvidence?.summary||"The live production release could not be verified.",detail:systemAdminReleaseEvidence?"Deployed app version: "+systemAdminReleaseEvidence.app_version+". Deployed canonical commit: "+systemAdminReleaseEvidence.deployed_sha+". Current canonical main commit: "+systemAdminReleaseEvidence.current_sha+". Production mirror commit: "+(systemAdminReleaseEvidence.mirror_sha||"not recorded")+". Cloudflare deployment: "+(systemAdminReleaseEvidence.cloudflare_deployment_id||"not recorded")+". Release manifest generated: "+(systemAdminReleaseEvidence.generated_at||"not recorded")+". Joined evidence checked: "+(systemAdminReleaseEvidence.checked_at||"not recorded")+". "+systemAdminReleaseEvidence.source_url:"The dashboard reads the release manifest from the live Cloudflare Pages site and compares its canonical source commit with GitHub main. "+(systemAdminReleaseEvidenceError?.message||"Refresh to retry.")},
  {key:"boundaries",title:"Parent, child & role access",status:(systemAdminBoundaryEvidence?.workflow_attention||systemAdminBoundaryEvidence?.step_conclusion==="failure"||systemAdminLiveParentEvidence?.state==="failure")?"attention":(systemAdminBoundaryEvidence?.state==="success"&&systemAdminBoundaryEvidence?.step_conclusion==="success"&&systemAdminBoundaryEvidence?.fresh===true&&systemAdminLiveParentEvidence?.state==="success")?"pass":"not-verified",summary:systemAdminLiveParentEvidence?.summary||systemAdminBoundaryEvidence?.summary||"Parent access evidence is not available.",detail:"Synthetic database checks and live Parent Home API isolation are reported separately. The live check authenticates two verified test accounts and confirms each receives its own saved child while the other parent's child is absent. This does not prove every other endpoint or production RLS. "+(systemAdminLiveParentEvidence?.run_url?"Latest live API check #"+systemAdminLiveParentEvidence.run_number+" ("+systemAdminLiveParentEvidence.state+"): "+systemAdminLiveParentEvidence.summary+" "+systemAdminLiveParentEvidence.run_url+". ":"")+(systemAdminBoundaryEvidence?.run_url?"Latest synthetic database run #"+systemAdminBoundaryEvidence.run_number+": "+systemAdminBoundaryEvidence.summary+" "+systemAdminBoundaryEvidence.run_url+". ":"")+(systemAdminBoundaryEvidenceError||systemAdminLiveParentEvidenceError?"One or more GitHub Actions evidence feeds could not be read. ":"")+"The completed evidence covers the synthetic database boundary suite and live Parent Home API isolation for the two test accounts. It does not prove every other endpoint or production RLS. A Pass requires both the synthetic boundary suite and a fresh live API isolation run to pass."}
 ];
 const totals=checks.reduce((o,x)=>(o[x.status]++,o),{pass:0,attention:0,"not-verified":0});
 const overall=totals.attention?"Attention required":totals["not-verified"]?"Partially verified":"Checks passed";
  systemAdminTechnicalChecksStatus=totals.attention?"Attention required":totals["not-verified"]?"Not fully verified":"All OK";
 const copy=totals.attention?"There are items that need an administrator's attention.":totals["not-verified"]?"Some safeguards are checked; other areas still need evidence.":"All checks shown passed within their defined scope.";
 const cardKeys=["database","alerts","notifications"];
 const cards=cardKeys.map(key=>{
  const x=checks.find(item=>item.key===key);
  const destination=key==="notifications"?"configuration":"security-data";
  return '<button type="button" class="sa-overview-row sa-overview-row-action" data-assurance-key="'+escapeHTML(x.key)+'" onclick="setSystemAdminTab(\''+destination+'\')" aria-label="Open '+escapeHTML(x.title)+' details"><span class="sa-overview-row-head"><strong>'+escapeHTML(x.title)+'</strong><span class="sa-check-status sa-check-status-'+x.status+'">'+systemAssuranceStatusLabel(x.status)+'</span></span><span class="sa-overview-row-summary">'+escapeHTML(x.summary)+'</span></button>';
 }).join("");
 systemAdminAssuranceDetailMarkup=checks.map(x=>'<details open class="sa-check-detail" data-assurance-key="'+escapeHTML(x.key)+'"><summary><span>'+escapeHTML(x.title)+'</span><span class="sa-check-status sa-check-status-'+x.status+'">'+systemAssuranceStatusLabel(x.status)+'</span></summary><p>'+escapeHTML(x.summary)+'</p><small>'+escapeHTML(x.detail)+'</small></details>').join("");
 const version=typeof APP_VERSION!=="undefined"?APP_VERSION:"Unavailable";
 return '<section class="sa-overview-clean"><div class="sa-overview-status '+(totals.attention?"is-attention":totals["not-verified"]?"is-unverified":"is-clear")+'"><strong>'+escapeHTML(overall)+'</strong><span>'+escapeHTML(copy)+'</span><button type="button" onclick="loadSystemAdminAssurance()">Refresh checks</button></div><div class="sa-overview-quick-heading"><strong>Quick checks</strong><button type="button" onclick="setSystemAdminTab(\'security-data\')">View all technical checks ↗</button></div><div class="sa-overview-list">'+cards+'</div><p class="sa-overview-foot">App version '+escapeHTML(version)+' · Checked '+escapeHTML(systemAdminAssuranceClientCheckedAt?new Date(systemAdminAssuranceClientCheckedAt).toLocaleString("en-GB"):"not recorded")+'. Technical status only — not a certification.</p></section>';
}
const systemAdminAssuranceStyles = ".sa-hero{position:relative;overflow:hidden;padding:20px;border:1px solid rgba(56,210,235,.38);border-radius:16px;background:radial-gradient(ellipse at 88% 8%,rgba(0,221,255,.18),transparent 42%),linear-gradient(125deg,#101d31 0%,#142c43 58%,#102535 100%);color:#f3fbff;box-shadow:0 12px 28px rgba(0,0,0,.18);margin:4px 0 18px}\n.sa-hero:after{content:\"\";position:absolute;inset:0;background-image:linear-gradient(rgba(126,220,242,.045) 1px,transparent 1px),linear-gradient(90deg,rgba(126,220,242,.045) 1px,transparent 1px);background-size:24px 24px;mask-image:linear-gradient(90deg,transparent,#000);pointer-events:none}\n.sa-hero-top{position:relative;z-index:1;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}\n.sa-eyebrow{font-size:10px;font-weight:800;letter-spacing:2px;color:#65e5f2;text-transform:uppercase}\n.sa-live-tag{font-size:10px;letter-spacing:.7px;border:1px solid rgba(101,229,242,.4);border-radius:99px;padding:6px 9px;color:#b9f8ff;background:rgba(16,213,235,.09)}\n.sa-hero h3{font-size:clamp(23px,4vw,32px);letter-spacing:-.7px;margin:12px 0 6px;color:#fff}\n.sa-hero-copy{max-width:620px;color:#c6d9e7;font-size:13px;line-height:1.55;margin:0}\n.sa-hero-bottom{position:relative;z-index:1;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:17px;padding-top:13px;border-top:1px solid rgba(175,225,240,.16)}\n.sa-hero-bottom small{color:#b8cedd;font-size:11px}\n.sa-hero .secondary-button{border-color:rgba(101,229,242,.45);color:#d9fbff;background:rgba(255,255,255,.06)}\n.sa-section-heading{display:flex;align-items:center;gap:9px;margin:20px 0 10px;font-weight:800;letter-spacing:.3px}\n.sa-section-heading:before{content:\"\";width:4px;height:19px;border-radius:4px;background:linear-gradient(#53e5f2,#648dff)}\n.sa-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:9px}.sa-metric,.sa-gap,.sa-idea{border:1px solid var(--border,#ddd);border-radius:10px;padding:12px;margin:8px 0}.sa-metric{display:grid;gap:5px}.sa-metric strong{font-size:21px}.sa-metric b{font-size:10px}.sa-metric p,.sa-gap p,.sa-idea small{font-size:12px;opacity:.7}.sa-idea{display:flex;gap:10px;align-items:center}.sa-idea>span{flex:1;display:grid;gap:4px}.sa-form{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:9px}.sa-form label{display:grid;gap:5px;font-size:12px}.sa-form input,.sa-form textarea,.sa-form select{width:100%;box-sizing:border-box;padding:9px;border:1px solid var(--border,#ccc);border-radius:8px;background:var(--card,#fff);color:inherit}.sa-wide{grid-column:1/-1}.sa-actions{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}.sa-actions button{flex:1}\n\n/* Whole-system assurance cards extend the reference branch design. */\n.sa-metric{min-width:0;min-height:112px;box-sizing:border-box;display:grid;align-content:start;gap:7px;padding:13px;margin:0;border:1px solid rgba(130,173,199,.23);border-radius:11px;background:linear-gradient(145deg,rgba(33,57,77,.82),rgba(20,38,55,.92));color:#eaf5fb}\n.sa-metric strong{font-size:25px;line-height:1;color:#f5fbff;letter-spacing:-.5px}\n.sa-metric b{justify-self:start;font-size:9px;letter-spacing:.7px;border-radius:99px;padding:4px 7px;color:#a8f4df;background:rgba(35,190,145,.13);border:1px solid rgba(66,210,169,.24)}\n.sa-metric span{font-size:11px;font-weight:700;color:#c7d8e5;line-height:1.35}.sa-metric p{font-size:10px;line-height:1.45;color:#9fb6c8;margin:0}\n.system-admin-recovery-top{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}.system-admin-recovery-snapshot{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:10px 0}.system-admin-recovery-snapshot span{padding:9px;border:1px solid rgba(130,173,199,.22);border-radius:9px;background:rgba(20,38,55,.45);font-size:10px;color:#c7d8e5}.system-admin-recovery-snapshot b{display:block;font-size:12px;color:#f5fbff}.system-admin-recovery-compact details{margin-top:8px}.system-admin-recovery-compact summary{font-size:11px;color:#72d9e8;cursor:pointer}.system-admin-recovery-compact details p{font-size:11px;line-height:1.5}\n.sa-overview-clean{display:grid;gap:12px;min-width:0;margin-top:18px;color:#e8f3fb}.sa-overview-quick-heading{display:flex;align-items:center;justify-content:space-between;gap:10px}.sa-overview-quick-heading strong{font-size:12px;letter-spacing:.3px;color:#eaf5fb}.sa-overview-quick-heading button{border:0;background:transparent;color:#72d9e8;font-size:10px;font-weight:800;cursor:pointer;padding:5px 0}.sa-overview-quick-heading button:hover{text-decoration:underline}\n.sa-overview-intro{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:15px 16px;border:1px solid rgba(93,190,215,.28);border-radius:13px;background:linear-gradient(145deg,rgba(20,37,54,.98),rgba(13,27,41,.98))}\n.sa-overview-intro h3{margin:5px 0;font-size:20px;line-height:1.2;color:#f3f9ff}.sa-overview-intro p{margin:0;color:#a9c4d2;font-size:12px;line-height:1.45}\n.sa-overview-counts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px}.sa-overview-counts>div{display:flex;align-items:center;gap:9px;min-width:0;padding:12px;border:1px solid rgba(93,190,215,.24);border-radius:10px;background:linear-gradient(145deg,rgba(31,57,78,.9),rgba(19,39,59,.96))}\n.sa-overview-counts strong{font-size:22px;line-height:1;color:#f4fbff}.sa-overview-counts span{font-size:11px;color:#a9dce8}\n.sa-overview-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.sa-overview-row{min-width:0;padding:13px;border:1px solid rgba(123,169,197,.22);border-radius:11px;background:linear-gradient(145deg,rgba(25,48,68,.92),rgba(15,32,49,.98));color:#eaf5fb;box-shadow:0 5px 14px rgba(0,0,0,.1)}\n.sa-overview-row-head{display:flex;align-items:flex-start;justify-content:space-between;gap:9px}.sa-overview-row-head strong{font-size:12px;line-height:1.35;color:#f1f7fc}\n.sa-overview-row details{margin-top:9px;padding-top:8px;border-top:1px solid rgba(116,190,213,.15)}.sa-overview-row summary{font-size:10px;color:#72d9e8;cursor:pointer}\n.sa-overview-row details p{margin:8px 0 4px;font-size:11px;line-height:1.45;color:#c7d8e5}.sa-overview-row details small{display:block;font-size:10px;line-height:1.5;color:#91a9bb}\n.sa-check-status{flex:0 0 auto;padding:4px 7px;border:1px solid rgba(145,170,190,.25);border-radius:99px;font-size:9px;font-weight:800;color:#c6d4df;background:rgba(125,145,165,.12);white-space:nowrap}\n.sa-check-status-pass{color:#a8f4df;background:rgba(35,190,145,.12);border-color:rgba(66,210,169,.25)}.sa-check-status-attention{color:#ffd08a;background:rgba(255,177,74,.12);border-color:rgba(255,177,74,.35)}.sa-check-status-not-verified{color:#b9d7ed;background:rgba(63,127,173,.15);border-color:rgba(100,170,210,.3)}\n.sa-overview-foot{margin:0;font-size:10px;line-height:1.45;color:#91a9bb}\n.sa-ideas-details{margin-top:16px;border:1px solid rgba(93,190,215,.28);border-radius:13px;background:linear-gradient(145deg,rgba(20,37,54,.96),rgba(13,27,41,.96));color:#e8f3fb;overflow:hidden}\n.sa-ideas-details>summary{padding:14px 15px;font-size:13px;font-weight:800;color:#dff8ff;cursor:pointer}.sa-ideas-body{padding:0 14px 14px}\n.sa-ideas-counts{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0 12px}.sa-ideas-counts span{font-size:11px;color:#9fc8d9}\n.sa-ideas-body .sa-idea{display:grid;grid-template-columns:18px minmax(0,1fr) auto;align-items:center;gap:9px;min-width:0;margin:6px 0;padding:10px;border:1px solid rgba(123,169,197,.2);border-radius:9px;background:rgba(31,53,72,.55);color:#eaf5fb}\n.sa-ideas-body .sa-idea>span{flex:1;min-width:0;display:grid;gap:4px}.sa-ideas-body .sa-idea strong{font-size:12px;color:#f1f7fc}.sa-ideas-body .sa-idea small{font-size:10px;color:#9fb6c8}\n.sa-idea button{border:1px solid rgba(103,206,224,.32);border-radius:8px;padding:7px 10px;background:rgba(49,111,133,.2);color:#bdeff5}\n.sa-handoff-panel{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-top:14px;padding:14px 15px;border:1px solid rgba(93,190,215,.28);border-radius:11px;background:linear-gradient(115deg,rgba(19,54,76,.82),rgba(20,39,62,.92))}\n.sa-handoff-panel>div{display:grid;gap:4px;min-width:0}.sa-handoff-panel strong{color:#eaf7fc;font-size:12px}.sa-handoff-panel span{color:#a9c4d2;font-size:11px;line-height:1.45}\n.sa-handoff-panel .sa-handoff-button{display:inline-flex;align-items:center;justify-content:center;gap:12px;flex:0 0 auto;min-height:40px;padding:0 15px;border:1px solid rgba(104,225,240,.55);border-radius:8px;background:linear-gradient(100deg,#167e9a,#3269b8);color:#fff;font-size:11px;font-weight:800;box-shadow:0 5px 14px rgba(0,0,0,.2);cursor:pointer}\n.sa-overview-row>p{margin:9px 0 0;color:#b8cedd;font-size:11px;line-height:1.45}.sa-detail-register{margin-top:12px;border:1px solid rgba(93,190,215,.28);border-radius:12px;background:linear-gradient(145deg,rgba(20,37,54,.96),rgba(13,27,41,.96));color:#e8f3fb;overflow:hidden}.sa-detail-register>summary{display:flex;justify-content:space-between;gap:10px;padding:13px 15px;font-size:12px;font-weight:800;color:#dff8ff;cursor:pointer}.sa-detail-register>summary span{font-size:10px;font-weight:600;color:#9fc8d9}.sa-detail-register-body{display:grid;gap:6px;padding:0 12px 12px}.sa-check-detail{padding:9px 10px;border:1px solid rgba(123,169,197,.2);border-radius:9px;background:rgba(31,53,72,.48)}.sa-check-detail>summary{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px;font-weight:700;color:#f1f7fc;cursor:pointer}.sa-check-detail p{margin:8px 0 4px;font-size:11px;color:#c7d8e5}.sa-check-detail small{font-size:10px;line-height:1.45;color:#91a9bb}.sa-overview-row .secondary-button{margin-top:9px;width:100%}\n@media(max-width:560px){.sa-overview-intro{align-items:flex-start;flex-direction:column}.sa-overview-counts>div{align-items:flex-start;flex-direction:column;gap:5px;padding:9px}.sa-overview-list{grid-template-columns:1fr}.sa-handoff-panel{align-items:stretch;flex-direction:column}.sa-handoff-panel .sa-handoff-button{width:100%}.sa-metric{min-height:104px;padding:10px}.sa-metric strong{font-size:21px}}\n";
function renderSystemAdminAssurance() {
 const h=document.getElementById("system-admin-assurance-content");
 if(!h||!systemAdminAssuranceData)return;
 h.innerHTML='<style>'+systemAdminAssuranceStyles+
 '.sa-overview-status{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:4px 12px;padding:14px 15px;margin:0 0 12px;border:1px solid rgba(93,190,215,.28);border-left:4px solid #42c9dc;border-radius:12px;background:linear-gradient(145deg,#142536,#0d1b29);color:#e8f3fb}.sa-overview-status strong{font-size:14px;color:#f4fbff}.sa-overview-status span{grid-column:1;grid-row:2;font-size:11px;line-height:1.4;color:#a9c4d2}.sa-overview-status button{grid-column:2;grid-row:1/3;min-height:34px;padding:7px 9px;border:1px solid rgba(139,194,220,.35);border-radius:8px;background:rgba(255,255,255,.08);color:#e8f3fb;font-size:9px;font-weight:800}.sa-overview-status.is-attention{border-left-color:#f0b24e}.sa-overview-status.is-clear{border-left-color:#35c99a}.sa-overview-row-action{display:flex;width:100%;flex-direction:column;align-items:stretch;gap:8px;text-align:left;cursor:pointer;appearance:none;-webkit-appearance:none}.sa-overview-row-action:focus-visible{outline:3px solid #56b8e4;outline-offset:2px}.sa-overview-row-action:hover{border-color:#8eb4d0;background:linear-gradient(145deg,#264f6d,#183c57)}.sa-overview-row-summary{display:block;font-size:11px;line-height:1.45;color:#c2d4e0}'+
 '</style>'+
 buildSystemAssuranceOverview();
 renderSystemAdminAssuranceDetails();
 renderSystemAdminIdeasPanel();
}

function renderSystemAdminAssuranceDetails() {
 const host=document.getElementById("system-admin-assurance-details-content");
 if(!host)return;
 const wasOpen=host.querySelector(".sa-detail-register")?.open===true;
 const state=systemAdminTechnicalChecksStatus||"Not fully verified";
 const stateClass=state==="All OK"?"sa-check-status-pass":state==="Attention required"?"sa-check-status-attention":"sa-check-status-not-verified";
 host.innerHTML='<details class="sa-detail-register"><summary class="sa-detail-register-heading"><strong>Technical checks</strong><span class="sa-check-status '+stateClass+'">'+escapeHTML(state)+'</span></summary><div class="sa-detail-register-body">'+(systemAdminAssuranceDetailMarkup||'<p class="subtitle">Run system checks to load the assurance detail.</p>')+'</div></details>';
 const register=host.querySelector(".sa-detail-register");
 if(register)register.open=wasOpen;
}
function renderSystemAdminIdeasPanel() {
 const host=document.getElementById("system-admin-ideas-content");
 if(!host||!systemAdminAssuranceData)return;
 const ideas=Array.isArray(systemAdminAssuranceData.ideas)?systemAdminAssuranceData.ideas:[];
 const counts={total:ideas.length,parked:ideas.filter(x=>x.status==="parked").length,active:ideas.filter(x=>["ready","in_progress"].includes(x.status)).length,completed:ideas.filter(x=>x.status==="completed").length};
 const priorities={critical:ideas.filter(x=>String(x.priority||"normal")==="critical").length,high:ideas.filter(x=>String(x.priority||"normal")==="high").length,normal:ideas.filter(x=>String(x.priority||"normal")==="normal").length,low:ideas.filter(x=>String(x.priority||"normal")==="low").length};
 const rows=ideas.map(i=>{
  const status=String(i.status||"idea"),priority=String(i.priority||"normal");
  return '<article class="sa-idea sa-idea-card" data-sa-status="'+escapeHTML(status)+'" data-sa-priority="'+escapeHTML(priority)+'" data-sa-search="'+escapeHTML([i.title,i.description,i.category,status,priority,i.rationale,i.requirements,i.constraints,i.dependencies].join(" ").toLowerCase())+'"><input type="checkbox" class="sa-idea-select" aria-label="Select '+escapeHTML(i.title)+' for development brief" value="'+Number(i.id)+'"><span class="sa-idea-main"><strong>'+escapeHTML(i.title)+'</strong><small>'+escapeHTML(String(i.category||"other").replace(/_/g," "))+'</small><span class="sa-idea-priority sa-priority-'+escapeHTML(priority)+'">'+escapeHTML(priority)+' priority</span><span class="sa-idea-status sa-idea-status-'+escapeHTML(status)+'">'+escapeHTML(status.replace(/_/g," "))+'</span></span><button type="button" class="sa-idea-edit" onclick="editSystemAdminIdea('+Number(i.id)+')">Edit</button></article>';
 }).join("");
 host.innerHTML='<style>.sa-improvements-wrap{display:grid;gap:13px}.sa-ideas-counts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px}.sa-ideas-counts span{display:grid;gap:3px;padding:10px 8px;border:1px solid #d7e4ed;border-radius:11px;background:linear-gradient(145deg,#fff,#edf4f9);color:#6d8293;font-size:9px;font-weight:700;text-align:center}.sa-ideas-counts strong{font-size:19px;color:#183d59;font-variant-numeric:tabular-nums}.sa-priority-snapshot{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px}.sa-priority-snapshot>span{display:flex;align-items:center;justify-content:center;gap:6px;min-width:0;padding:8px 5px;border:1px solid #dbe3ea;border-radius:9px;background:#f6f8fa;color:#536678;font-size:9px;font-weight:850;text-transform:uppercase;letter-spacing:.25px}.sa-priority-snapshot>span strong{font-size:16px;line-height:1}.sa-priority-snapshot .sa-priority-critical{background:#fff0f0;border-color:#e7b8b8;color:#a32626}.sa-priority-snapshot .sa-priority-high{background:#fff5e8;border-color:#edcfaa;color:#9b5a13}.sa-priority-snapshot .sa-priority-normal{background:#edf4fa;border-color:#d7e2ec;color:#42627d}.sa-priority-snapshot .sa-priority-low{background:#f0f7f1;border-color:#d9e7dc;color:#47734f}.sa-improvements-wrap .sa-form{grid-template-columns:1fr 1fr}.sa-improvements-wrap .sa-form label{font-size:10px;font-weight:800;color:#526c80}.sa-improvements-wrap .sa-form input,.sa-improvements-wrap .sa-form select{min-height:40px;border-color:#cbdbe7;background:#fff;color:#203447}.sa-improvements-wrap .sa-actions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:0}.sa-improvements-wrap .sa-actions button{box-sizing:border-box;display:flex;align-items:center;justify-content:center;width:100%;min-width:0;min-height:42px;padding:8px 9px;font-size:11px;line-height:1.25;white-space:normal;overflow-wrap:anywhere}.sa-improvements-wrap .sa-list{display:grid;gap:8px}.sa-improvements-wrap .sa-idea-card[hidden]{display:none!important}.sa-improvements-wrap .sa-idea-card{display:grid;grid-template-columns:20px minmax(0,1fr) auto;align-items:center;gap:10px;padding:12px;border:1px solid #d8e4ed;border-radius:12px;background:linear-gradient(145deg,#fff,#f5f8fb);box-shadow:0 3px 10px rgba(20,48,72,.04)}.sa-improvements-wrap .sa-idea-select{width:17px;height:17px;accent-color:#17618b}.sa-improvements-wrap .sa-idea-main{display:grid;gap:4px;min-width:0}.sa-improvements-wrap .sa-idea-main strong{font-size:12px;line-height:1.35;color:#203b52}.sa-improvements-wrap .sa-idea-main small{font-size:9px;color:#788c9c;text-transform:capitalize}.sa-idea-priority{justify-self:start;display:inline-flex;align-items:center;width:max-content;padding:3px 7px;border:1px solid #dbe3ea;border-radius:6px;background:#f1f4f7;color:#536678;font-size:9px;font-weight:850;text-transform:uppercase;letter-spacing:.35px}.sa-priority-critical{border-color:#e7b8b8;background:#fff0f0;color:#a32626}.sa-priority-high{border-color:#edcfaa;background:#fff5e8;color:#9b5a13}.sa-priority-normal{border-color:#d7e2ec;background:#edf4fa;color:#42627d}.sa-priority-low{border-color:#d9e7dc;background:#f0f7f1;color:#47734f}.sa-idea-status{justify-self:start;padding:3px 7px;border-radius:20px;background:#eaf1f6;color:#45647c;font-size:9px;font-weight:800;text-transform:capitalize}.sa-idea-status-in_progress{background:#e1f0fb;color:#17618b}.sa-idea-status-completed{background:#e0f4ea;color:#18744f}.sa-idea-status-rejected{background:#f8e8e8;color:#9b4242}.sa-idea-status-ready{background:#e9edff;color:#475da2}.sa-improvements-wrap .sa-idea-edit{min-width:55px;min-height:34px;border:1px solid #c9dbe8;border-radius:8px;background:#eaf2f8;color:#1c5b83;font-size:10px;font-weight:800}.sa-improvements-wrap .sa-empty{padding:22px 14px;border:1px dashed #c5d8e5;border-radius:12px;background:#fff;color:#6d8293;text-align:center;font-size:12px}.sa-improvements-wrap .sa-handoff-panel{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:13px;border:1px solid #c9dce9;border-radius:12px;background:linear-gradient(120deg,#eaf3f9,#f8fbfd)}.sa-improvements-wrap .sa-handoff-panel>div{display:grid;gap:4px}.sa-improvements-wrap .sa-handoff-panel strong{font-size:11px;color:#23445d}.sa-improvements-wrap .sa-handoff-panel span{font-size:10px;line-height:1.4;color:#6a8294}.sa-improvements-wrap .sa-handoff-button{flex:0 0 auto;min-height:38px;padding:8px 10px;border:1px solid #24688f;border-radius:9px;background:linear-gradient(100deg,#176c91,#3269b8);color:#fff;font-size:10px;font-weight:800}@media(max-width:480px){.sa-priority-snapshot{grid-template-columns:repeat(2,minmax(0,1fr))}.sa-improvements-wrap .sa-form{grid-template-columns:1fr}.sa-ideas-counts span{padding:9px 4px}.sa-ideas-counts strong{font-size:17px}.sa-improvements-wrap .sa-actions{grid-template-columns:repeat(2,minmax(0,1fr))}.sa-improvements-wrap .sa-actions button:last-child{grid-column:1/-1}.sa-improvements-wrap .sa-handoff-panel{align-items:stretch;flex-direction:column}.sa-improvements-wrap .sa-handoff-button{width:100%}}</style>'+
 '<div class="sa-improvements-wrap"><div class="sa-ideas-counts">'+
 '<span><strong>'+counts.total+'</strong>Total</span><span><strong>'+counts.parked+'</strong>Parked</span><span><strong>'+counts.active+'</strong>Active</span><span><strong>'+counts.completed+'</strong>Completed</span></div><div class="sa-priority-snapshot" aria-label="Improvement priorities"><span class="sa-priority-critical"><strong>'+priorities.critical+'</strong>Critical</span><span class="sa-priority-high"><strong>'+priorities.high+'</strong>High</span><span class="sa-priority-normal"><strong>'+priorities.normal+'</strong>Normal</span><span class="sa-priority-low"><strong>'+priorities.low+'</strong>Low</span></div>'+
 '<div class="sa-form"><label>Search<input id="sa-idea-search" type="search" placeholder="Search improvements…" oninput="filterSystemAdminIdeas()"></label><label>Status<select id="sa-idea-status-filter" onchange="filterSystemAdminIdeas()"><option value="all">All statuses</option>'+["idea","parked","ready","in_progress","completed","rejected"].map(x=>'<option value="'+x+'">'+x.replace("_"," ")+'</option>').join("")+'</select></label><label>Priority<select id="sa-idea-priority-filter" onchange="filterSystemAdminIdeas()"><option value="all">All priorities</option>'+["critical","high","normal","low"].map(x=>'<option value="'+x+'">'+x.charAt(0).toUpperCase()+x.slice(1)+'</option>').join("")+'</select></label></div>'+
 '<div class="sa-actions"><button type="button" class="secondary-button" onclick="selectVisibleSystemAdminIdeas(true)">Select visible</button><button type="button" class="secondary-button" onclick="selectVisibleSystemAdminIdeas(false)">Clear selection</button><button type="button" class="primary-button" onclick="showSystemAdminIdeaForm()">Add item +</button></div>'+
 '<div id="sa-idea-list" class="sa-list">'+(rows.length?rows:'<p class="sa-empty">No improvements recorded yet. Add an item to start the register.</p>')+'</div>'+
 '<div class="sa-handoff-panel"><div><strong>Development hand-off</strong><span>Select one or more items to prepare a brief. Selected items are moved to In Progress after hand-off.</span></div><button type="button" class="sa-handoff-button" onclick="generateSystemAdminIdeaBrief()">Prepare brief ↗</button></div></div>';
}
function showSystemAdminIdeaForm(id) {
 if(!requireSystemAdminSession())return;
 const item=(systemAdminAssuranceData?.ideas||[]).find(x=>Number(x.id)===Number(id))||{};
 systemAdminIdeaEditingId=id||null;
 const options=(values,selected,labels={})=>values.map(value=>'<option value="'+value+'" '+((selected||"")===value?'selected':'')+'>'+escapeHTML(labels[value]||value.replace(/_/g," "))+'</option>').join("");
 const textField=(key,label,value,rows=3)=>'<div class="um-create-field"><label class="um-create-field-label" for="sa-'+key+'">'+label+'</label><textarea class="um-create-input" style="height:auto;min-height:'+Math.max(66,rows*24)+'px;padding:11px 13px;resize:vertical" id="sa-'+key+'" rows="'+rows+'" maxlength="6000">'+escapeHTML(value||"")+'</textarea></div>';
 const body=
  '<div class="um-create-field"><label class="um-create-field-label" for="sa-title">Title</label><input class="um-create-input" id="sa-title" maxlength="160" autocomplete="off" placeholder="Give the idea a clear title" value="'+escapeHTML(item.title||"")+'"></div>'+
  textField("description","Description",item.description,3)+
  '<div class="um-create-field"><label class="um-create-field-label" for="sa-category">Category</label><select class="um-create-select" id="sa-category">'+options(["feature","security","usability","maintenance","compliance","other"],item.category||"feature",{feature:"Feature",security:"Security",usability:"Usability",maintenance:"Maintenance",compliance:"Compliance",other:"Other"})+'</select></div>'+
  '<div class="um-create-field"><label class="um-create-field-label" for="sa-status">Status</label><select class="um-create-select" id="sa-status">'+options(["idea","parked","ready","in_progress","completed","rejected"],item.status||"parked",{idea:"Idea",parked:"Parked",ready:"Ready",in_progress:"In progress",completed:"Completed",rejected:"Rejected"})+'</select></div>'+
  '<div class="um-create-field"><label class="um-create-field-label" for="sa-priority">Priority</label><select class="um-create-select" id="sa-priority">'+options(["low","normal","high","critical"],item.priority||"normal",{low:"Low",normal:"Normal",high:"High",critical:"Critical"})+'</select></div>'+
  textField("rationale","Rationale / reason for parking",item.rationale,3)+
  textField("requirements","Requirements",item.requirements,3)+
  textField("constraints","Limitations / constraints",item.constraints,3)+
  textField("dependencies","Dependencies",item.dependencies,2)+
  (id?'<div class="um-create-field"><button type="button" class="red-button small-button" onclick="deleteSystemAdminIdea('+Number(id)+')">Delete idea</button></div>':"");
 const modal=openClubFormModal({
  id:"systemAdminIdeaModal",
  kicker:"SYSTEM ADMIN · IDEAS & PARKED WORK",
  title:id?"Edit idea":"Add idea",
  description:"Capture the idea and its category, status, priority and supporting detail.",
  body:body,
  submitLabel:id?"Save changes":"Add idea",
  focusId:"sa-title",
  onSubmit:saveSystemAdminIdea,
  onClose:()=>{systemAdminIdeaEditingId=null;}
 });
 modal.classList.add("sa-idea-modal");
 const theme=document.createElement("style");
 theme.textContent=`
  #systemAdminIdeaModal{background:rgba(4,12,21,.82);backdrop-filter:blur(5px);-webkit-backdrop-filter:blur(5px)}
  #systemAdminIdeaModal .um-create-dialog{max-width:560px;border:1px solid rgba(105,205,224,.34);border-radius:18px;background:linear-gradient(145deg,#1c3044 0%,#142638 100%);color:#eaf5fb;box-shadow:0 24px 70px rgba(0,0,0,.48)}
  #systemAdminIdeaModal .um-create-head{padding:22px 22px 18px;border-left:4px solid #55d3e3;background:linear-gradient(125deg,#1b2e42 0%,#172a3d 100%);color:#f4fbff}
  #systemAdminIdeaModal .um-create-head:after{border-color:rgba(93,218,232,.12);box-shadow:0 0 0 14px rgba(93,218,232,.045)}
  #systemAdminIdeaModal .um-create-kicker{color:#6edeea}
  #systemAdminIdeaModal .um-create-title{color:#f4fbff}
  #systemAdminIdeaModal .um-create-description{color:#a9bdcd}
  #systemAdminIdeaModal .um-create-close{border-color:rgba(126,190,210,.3);background:rgba(65,119,145,.18);color:#eafaff}
  #systemAdminIdeaModal .um-create-body{display:grid;gap:13px;padding:20px 22px;background:transparent}
  #systemAdminIdeaModal .um-create-field{display:grid;gap:7px;margin:0}
  #systemAdminIdeaModal .um-create-field-label{margin:0;color:#b9cedb;font-size:11px;font-weight:800}
  #systemAdminIdeaModal .um-create-input,#systemAdminIdeaModal .um-create-select{height:46px;padding:10px 12px;border:1px solid rgba(123,169,197,.34);border-radius:9px;background:rgba(7,20,32,.72);color:#eaf6fc;font:600 14px Arial,Helvetica,sans-serif;box-shadow:none}
  #systemAdminIdeaModal textarea.um-create-input{height:auto;min-height:66px;line-height:1.45}
  #systemAdminIdeaModal .um-create-input::placeholder{color:#829aaa}
  #systemAdminIdeaModal .um-create-input:focus,#systemAdminIdeaModal .um-create-select:focus{border-color:#58d5e4;box-shadow:0 0 0 3px rgba(76,205,224,.15);background:rgba(7,20,32,.9);outline:none}
  #systemAdminIdeaModal .um-create-select option{background:#172b3e;color:#eaf6fc}
  #systemAdminIdeaModal .um-create-footer{gap:9px;padding:0 22px 22px}
  #systemAdminIdeaModal .um-create-cancel{border:1px solid rgba(123,190,209,.28);background:rgba(58,105,129,.17);color:#ccebf2}
  #systemAdminIdeaModal .um-create-submit{border:1px solid rgba(104,225,240,.42);background:linear-gradient(100deg,#167e9a,#3269b8);color:#fff;box-shadow:0 4px 12px rgba(0,0,0,.2)}
  #systemAdminIdeaModal .um-create-submit:disabled{opacity:.55}
  #systemAdminIdeaModal .red-button{border:1px solid rgba(255,112,112,.4);border-radius:8px;background:rgba(139,42,51,.25);color:#ffb7b7}
  @media(max-width:560px){#systemAdminIdeaModal .um-create-dialog{max-width:none;border-radius:17px}#systemAdminIdeaModal .um-create-head{padding:20px 18px 17px}#systemAdminIdeaModal .um-create-body{padding:18px}#systemAdminIdeaModal .um-create-footer{padding:0 18px 18px}}
 `;
 modal.appendChild(theme);
}
function editSystemAdminIdea(id){showSystemAdminIdeaForm(id);}
async function saveSystemAdminIdea() {
 if(!requireSystemAdminSession())return;
 const v=id=>document.getElementById("sa-"+id)?.value||"";
 const title=v("title").trim();
 if(!title){await appAlert("Enter a title for this idea.","Title required","warning");document.getElementById("sa-title")?.focus();return;}
 const {data,error}=await supabaseClient.rpc("manage_system_admin_idea",{p_system_admin_pin:currentSystemAdminPIN,p_action:"save",p_id:systemAdminIdeaEditingId,p_title:title,p_description:v("description"),p_category:v("category"),p_status:v("status"),p_priority:v("priority"),p_rationale:v("rationale"),p_requirements:v("requirements"),p_constraints:v("constraints"),p_dependencies:v("dependencies")});
 if(error||!data?.success){await appAlert(error?.message||"Could not save idea.","Save failed","warning");return;}
 closeClubFormModal("systemAdminIdeaModal");
 systemAdminIdeaEditingId=null;
 await loadSystemAdminAssurance();
 await appAlert("Idea saved.","System Admin","success");
}
async function deleteSystemAdminIdea(id) {
 if(!requireSystemAdminSession())return;
 if(!await appConfirm("Delete this idea permanently?","Delete idea","Delete"))return;
 const {data,error}=await supabaseClient.rpc("manage_system_admin_idea",{p_system_admin_pin:currentSystemAdminPIN,p_action:"delete",p_id:id});
 if(error||!data?.success){await appAlert(error?.message||"Could not delete idea.","Delete failed","warning");return;}
 closeClubFormModal("systemAdminIdeaModal");
 systemAdminIdeaEditingId=null;
 await loadSystemAdminAssurance();
}
async function generateSystemAdminIdeaBrief() {
 if(!requireSystemAdminSession())return;
 const ids=[...document.querySelectorAll(".sa-idea-select:checked")].map(x=>Number(x.value));
 const selected=(systemAdminAssuranceData?.ideas||[]).filter(x=>ids.includes(Number(x.id)));
 if(!selected.length){await appAlert("Select at least one idea first.","Nothing selected","warning");return;}
 const prompt=SYSTEM_ADMIN_FEATURE_CONTEXT+"\n\nSelected items:\n"+selected.map((x,i)=>(i+1)+". "+x.title+"\nDescription: "+(x.description||"")+
  "\nStatus/priority: "+x.status+" / "+x.priority+"\nRationale: "+(x.rationale||"")+"\nRequirements: "+(x.requirements||"")+
  "\nLimitations: "+(x.constraints||"")+"\nDependencies: "+(x.dependencies||"")).join("\n\n")+
  "\n\nReview the selected ideas, inspect the current repository and existing functionality, identify dependencies and risks, and produce a practical implementation plan with acceptance criteria. Do not create issues or change code until the user explicitly asks. The user will manually create and track the GitHub work.";
 const chatUrl="https://chatgpt.com/?q="+encodeURIComponent(prompt);
 let handedOff=false;
 if(chatUrl.length<=7000){
  const chatWindow=window.open(chatUrl,"_blank");
  if(chatWindow){chatWindow.opener=null;handedOff=true;}
 } else {
  const chatWindow=window.open("https://chatgpt.com/","_blank");
  if(chatWindow)chatWindow.opener=null;
 }
 if(!handedOff){
  if(!navigator.clipboard?.writeText){await appAlert("The hand-off could not be opened and clipboard access is unavailable. No idea statuses were changed.","Hand-off not completed","warning");return;}
  try{await navigator.clipboard.writeText(prompt);handedOff=true;}
  catch(e){await appAlert("The brief could not be copied. No idea statuses were changed.","Hand-off not completed","warning");return;}
 }
 const failed=[];
 for(const item of selected){
  if(item.status==="in_progress")continue;
  const {data,error}=await supabaseClient.rpc("manage_system_admin_idea",{
   p_system_admin_pin:currentSystemAdminPIN,p_action:"save",p_id:item.id,p_title:item.title,
   p_description:item.description||"",p_category:item.category,p_status:"in_progress",p_priority:item.priority,
   p_rationale:item.rationale||"",p_requirements:item.requirements||"",p_constraints:item.constraints||"",
   p_dependencies:item.dependencies||""
  });
  if(error||!data?.success)failed.push(item.title);
 }
 await loadSystemAdminAssurance();
 if(failed.length)await appAlert("The brief was handed off, but these ideas could not be moved to In Progress: "+failed.join(", ")+". Please update them manually.","Some statuses were not updated","warning");
 else await appAlert(selected.length+" idea(s) handed off and marked In Progress. The development work can be created and tracked separately when ready.","Hand-off complete","success");
}

function filterSystemAdminIdeas(){
 const host=document.getElementById("sa-idea-list");
 if(!host)return;
 const q=(document.getElementById("sa-idea-search")?.value||"").trim().toLowerCase();
 const status=String(document.getElementById("sa-idea-status-filter")?.value||"all").trim().toLowerCase();
 const priority=String(document.getElementById("sa-idea-priority-filter")?.value||"all").trim().toLowerCase();
 const rows=[...host.querySelectorAll(".sa-idea-card")];
 let visible=0;
 rows.forEach(row=>{
  const rowStatus=String(row.dataset.saStatus||"").trim().toLowerCase();
  const searchable=String(row.dataset.saSearch||"").toLowerCase();
  const rowPriority=String(row.dataset.saPriority||"normal").trim().toLowerCase();
  const matches=(!q||searchable.includes(q))&&(status==="all"||rowStatus===status)&&(priority==="all"||rowPriority===priority);
  row.hidden=!matches;
  if(matches)visible++;
 });
 let empty=host.querySelector(".sa-filter-empty");
 if(!visible&&rows.length){
  if(!empty){empty=document.createElement("p");empty.className="sa-empty sa-filter-empty";host.appendChild(empty);}
  empty.textContent="No improvements match these filters.";
  empty.hidden=false;
 }else if(empty){empty.hidden=true;}
}
function selectVisibleSystemAdminIdeas(checked){
 document.querySelectorAll("#sa-idea-list .sa-idea").forEach(row=>{
  if(!row.hidden){const box=row.querySelector(".sa-idea-select");if(box)box.checked=checked;}
 });
}

function setSystemAdminAssuranceTab(tab){
 const posture=document.getElementById("sa-posture-panel");
 const ideas=document.getElementById("sa-ideas-panel");
 if(!posture||!ideas)return;
 posture.hidden=tab!=="posture";ideas.hidden=tab!=="ideas";
 document.querySelectorAll(".sa-tab").forEach(button=>{const active=button.dataset.tab===tab;button.classList.toggle("is-active",active);button.setAttribute("aria-pressed",String(active));});
}
