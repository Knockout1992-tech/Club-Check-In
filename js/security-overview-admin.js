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
let systemAdminAssuranceClientCheckedAt = null;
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
 const [assuranceResult, alertResult, notificationResult] = await Promise.all([
  supabaseClient.rpc("get_system_admin_assurance",{p_system_admin_pin:currentSystemAdminPIN}),
  supabaseClient.rpc("list_privacy_security_alerts",{p_system_admin_pin:currentSystemAdminPIN}),
  supabaseClient.rpc("get_system_admin_notification_health",{p_system_admin_pin:currentSystemAdminPIN})
 ]);
 if(assuranceResult.error||!assuranceResult.data){
  if(host)host.textContent="System assurance could not be confirmed. Check your System Admin session and retry.";
  console.error("System assurance check failed",assuranceResult.error);
  return;
 }
 systemAdminAssuranceData=assuranceResult.data;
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
 await loadSystemAdminBackupEvidence(false);
 systemAdminAssuranceClientCheckedAt=new Date().toISOString();
 renderSystemAdminAssurance();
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
  host.innerHTML='<div class="system-admin-recovery-card"><strong>Backup &amp; recovery</strong><span class="system-admin-evidence-status">NOT VERIFIED</span><p>Protected backup evidence is unavailable. Retention alone does not prove recoverability.</p></div>';
  return;
 }
 const e=systemAdminBackupEvidence,b=e.backup||{},r=e.restore||{};
 const status=b.status||"not-verified";
 const label=status==="pass"?"VERIFIED":status==="attention"?"ATTENTION REQUIRED":"NOT VERIFIED";
 const backupLink=b.run_url?'<a href="'+escapeHTML(b.run_url)+'" target="_blank" rel="noopener noreferrer">Backup run #'+escapeHTML(b.run_number)+'</a>':"No backup run link available.";
 const restoreLink=r.run_url?'<a href="'+escapeHTML(r.run_url)+'" target="_blank" rel="noopener noreferrer">Restore run #'+escapeHTML(r.run_number)+'</a>':"No isolated restore run link available.";
 const expiry=b.artifact_expires_at?new Date(b.artifact_expires_at).toLocaleString("en-GB"):"Not reported";
 const retention=Number.isFinite(Number(b.retention_days))?b.retention_days+" days":"Not verified";
 const integrity=b.integrity_verified?"PASS":"NOT VERIFIED";
 const restoreStatus=r.verified?"PASS":r.conclusion==="failure"?"FAILED":"NOT VERIFIED";
 const limitations=Array.isArray(e.limitations)?e.limitations:[];
 host.innerHTML='<div class="system-admin-recovery-card system-admin-recovery-compact"><div class="system-admin-recovery-top"><strong>Backup &amp; recovery</strong><span class="system-admin-evidence-status">'+label+'</span></div><p>'+escapeHTML(b.summary||"Backup status could not be confirmed.")+'</p><div class="system-admin-recovery-snapshot"><span><b>'+escapeHTML(retention)+'</b> retention</span><span><b>'+integrity+'</b> integrity</span><span><b>'+restoreStatus+'</b> isolated restore</span></div><details><summary>View backup evidence</summary><p><b>Latest backup:</b> '+backupLink+'<br><b>Artifact expiry:</b> '+escapeHTML(expiry)+'<br><b>Integrity:</b> '+(b.integrity_verified?"Encryption and decryption verification steps succeeded.":"Archive integrity steps have not been confirmed.")+'<br><b>Isolated restore:</b> '+(r.verified?"Restore rehearsal completed successfully.":r.conclusion==="failure"?"The latest isolated restore rehearsal did not pass.":"A successful isolated restore rehearsal is not available.")+'<br>'+restoreLink+'<br><b>Evidence checked:</b> '+escapeHTML(e.checked_at?new Date(e.checked_at).toLocaleString("en-GB"):"Not recorded")+'</p><p><b>Scope limitation:</b> '+escapeHTML(limitations.join(" "))+'</p></details></div>';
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
 parts.push("Restore scope: disposable PostgreSQL "+(restore.postgres_version||"environment")+"; roles, schema and data restored and reviewed migration checks exercised.");
 parts.push("Full clean-room Supabase rebuild, Auth/Storage recovery, Edge Function deployment/cutover and measured recovery time remain outstanding.");
 return parts.join(" ");
}
function systemAssuranceStatusLabel(status) {
 return status==="pass"?"Pass":status==="attention"?"Attention required":"Not verified";
}
function systemAssuranceCheckCard(key,title,status,summary,detail) {
 return '<article class="sa-check sa-check-'+status+'" data-assurance-key="'+escapeHTML(key)+'">'+
  '<div class="sa-check-top"><strong>'+escapeHTML(title)+'</strong><span class="sa-check-status">'+systemAssuranceStatusLabel(status)+'</span></div>'+
  '<p>'+escapeHTML(summary)+'</p><small>'+escapeHTML(detail)+'</small></article>';
}
function buildSystemAssuranceOverview() {
 const d=systemAdminAssuranceData?.database||{};
 const required=["public_tables","tables_without_rls","anon_table_grants","definer_without_explicit_search_path","anon_executable_definer_functions"];
 const complete=!!systemAdminAssuranceData?.checked_at&&required.every(k=>d[k]!==undefined&&d[k]!==null&&Number.isFinite(Number(d[k])));
 const dbStatus=!complete?"not-verified":([d.tables_without_rls,d.anon_table_grants,d.definer_without_explicit_search_path,d.anon_executable_definer_functions].some(v=>Number(v)>0)?"attention":"pass");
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
 const latest=runs.filter(r=>String(r.run_mode||"").toLowerCase()!=="dry_run").sort((a,b)=>new Date(b.started_at||0)-new Date(a.started_at||0))[0]||null;
 let retentionStatus="not-verified",retentionSummary="No completed retention run is available.",retentionDetail="A configured schedule is not proof that a run completed.";
 if(latest){
  const state=String(latest.status||"").toLowerCase(),completed=latest.completed_at?new Date(latest.completed_at):null;
  const age=completed?(Date.now()-completed.getTime())/3600000:Infinity;
  if(/fail|error|cancel|abort/.test(state)){retentionStatus="attention";retentionSummary="The latest retention run did not complete successfully.";}
  else if(!completed||!Number.isFinite(age)){retentionSummary="The latest run has no verified completion time.";}
  else if(age>30){retentionStatus="attention";retentionSummary="The latest retention run is older than the expected daily window.";}
  else if(/complete|success|succeed/.test(state)){retentionStatus="pass";retentionSummary="The latest recorded retention run completed successfully.";}
  retentionDetail="Last recorded run: "+completed.toLocaleString("en-GB")+". Scheduler-trigger verification is separate.";
 }
 const backupStatus=systemAdminBackupEvidence?.backup?.status||"not-verified";
 const backupSummary=systemAdminBackupEvidence?.backup?.summary||"Live backup evidence is unavailable; recovery cannot be verified.";
 const checks=[
  {key:"database",title:"Database & access",status:dbStatus,summary:complete?(dbStatus==="pass"?"Automated catalogue checks returned no review flags.":"Database catalogue items need review; counts alone do not prove a vulnerability."):"The database report is incomplete or unavailable.",detail:"Public tables: "+(d.public_tables??"unknown")+" · Tables without RLS: "+(d.tables_without_rls??"unknown")+" · Anonymous grants: "+(d.anon_table_grants??"unknown")+" · Definer functions without explicit search_path: "+(d.definer_without_explicit_search_path??"unknown")+" · Anonymous-executable definer functions: "+(d.anon_executable_definer_functions??"unknown")+". Anonymous grants include intended public access and require individual review."},
  {key:"alerts",title:"Security alerts",status:alertsStatus,summary:!alertsKnown?"The security alert feed could not be confirmed.":alertCount?alertCount+" active alert(s) need review.":"No active security alerts were returned.",detail:!alertsKnown?"Refresh the checks; an unavailable feed is not a clear result.":systemAdminSecurityAlerts.filter(a=>["critical","high"].includes(String(a.severity||"").toLowerCase())).length+" high or critical alert(s)."},
  {key:"retention",title:"Data retention",status:retentionStatus,summary:retentionSummary,detail:retentionDetail},
  {key:"notifications",title:"Notifications",status:notificationStatus,summary:notificationSummary,detail:!notificationKnown?"The read-only notification health check is unavailable.":notificationQueued+" queued · "+notificationFailed+" failed · "+notificationOverdue+" overdue deliveries · "+notificationEventOverdue+" overdue events. Last check: "+(notificationHealth.checked_at?new Date(notificationHealth.checked_at).toLocaleString("en-GB"):"not recorded")+". Open Notifications for recipient-level investigation."},
  {key:"backup",title:"Backups & recovery",status:backupStatus,summary:backupSummary,detail:systemAdminBackupEvidence?systemAdminBackupEvidenceDetail(systemAdminBackupEvidence):"The protected backup evidence feed is unavailable. The 30-day retention policy alone does not prove recoverability."},
  {key:"release",title:"Production release",status:"not-verified",summary:"The live release is not checked automatically here.",detail:"Source sync and Cloudflare deployment need a joined, verifiable release signal."},
  {key:"boundaries",title:"Parent, child & role access",status:"not-verified",summary:"Synthetic boundary tests are not connected.",detail:"Existing safeguards remain in place; repeatable isolated end-to-end tests are still needed."}
 ];
 const totals=checks.reduce((o,x)=>(o[x.status]++,o),{pass:0,attention:0,"not-verified":0});
 const overall=totals.attention?"Attention required":totals["not-verified"]?"Partially verified":"Checks passed";
 const copy=totals.attention?"There are items that need an administrator's attention.":totals["not-verified"]?"Some safeguards are checked; other areas still need evidence.":"All checks shown passed within their defined scope.";
 const cardKeys=["database","alerts","notifications"];
 const cards=cardKeys.map(key=>{
  const x=checks.find(item=>item.key===key);
  const action=key==="notifications"?"<button type=\"button\" class=\"secondary-button small-button\" onclick=\"setSystemAdminTab('configuration')\">Open settings →</button>":"<button type=\"button\" class=\"secondary-button small-button\" onclick=\"setSystemAdminTab('security-data')\">Open security →</button>";
  return '<article class="sa-overview-row" data-assurance-key="'+escapeHTML(x.key)+'"><div class="sa-overview-row-head"><strong>'+escapeHTML(x.title)+'</strong><span class="sa-check-status sa-check-status-'+x.status+'">'+systemAssuranceStatusLabel(x.status)+'</span></div><p>'+escapeHTML(x.summary)+'</p>'+action+'</article>';
 }).join("");
 systemAdminAssuranceDetailMarkup=checks.map(x=>'<details class="sa-check-detail" data-assurance-key="'+escapeHTML(x.key)+'"><summary><span>'+escapeHTML(x.title)+'</span><span class="sa-check-status sa-check-status-'+x.status+'">'+systemAssuranceStatusLabel(x.status)+'</span></summary><p>'+escapeHTML(x.summary)+'</p><small>'+escapeHTML(x.detail)+'</small></details>').join("");
 const version=typeof APP_VERSION!=="undefined"?APP_VERSION:"Unavailable";
 return '<section class="sa-overview-clean"><div class="sa-overview-status"><strong>'+escapeHTML(overall)+'</strong><span>'+escapeHTML(copy)+'</span></div><div class="sa-overview-list">'+cards+'</div><p class="sa-overview-foot">App version '+escapeHTML(version)+' · Checked '+escapeHTML(systemAdminAssuranceClientCheckedAt?new Date(systemAdminAssuranceClientCheckedAt).toLocaleString("en-GB"):"not recorded")+'. Technical status only — not a certification.</p></section>';
}
function renderSystemAdminAssurance() {
 const h=document.getElementById("system-admin-assurance-content");
 if(!h||!systemAdminAssuranceData)return;
 h.innerHTML='<style>'+systemAdminAssuranceStyles+'</style>'+
  '<header class="sa-hero"><div class="sa-hero-top"><span class="sa-eyebrow">◈ Cyber assurance · System Admin</span><span class="sa-live-tag">LIVE SYSTEM CHECKS</span></div><h3>System overview</h3><p class="sa-hero-copy">A quick view of the application’s essential safeguards and anything needing attention.</p><div class="sa-hero-bottom"><small>Last checked: '+escapeHTML(new Date(systemAdminAssuranceData.checked_at).toLocaleString("en-GB"))+'</small><button class="secondary-button" onclick="loadSystemAdminAssurance()">↻ Run checks again</button></div></header>'+
  buildSystemAssuranceOverview();
 renderSystemAdminAssuranceDetails();
 renderSystemAdminIdeasPanel();
}
function renderSystemAdminAssuranceDetails() {
 const host=document.getElementById("system-admin-assurance-details-content");
 if(!host)return;
 host.innerHTML='<details class="sa-detail-register"><summary>View all seven technical checks</summary>'+(systemAdminAssuranceDetailMarkup||'<p class="subtitle">Run system checks to load the assurance detail.</p>')+'</details>';
}
function renderSystemAdminIdeasPanel() {
 const host=document.getElementById("system-admin-ideas-content");
 if(!host||!systemAdminAssuranceData)return;
 const ideas=systemAdminAssuranceData.ideas||[];
 const counts={total:ideas.length,parked:ideas.filter(x=>x.status==="parked").length,active:ideas.filter(x=>["ready","in_progress"].includes(x.status)).length,completed:ideas.filter(x=>x.status==="completed").length};
 const rows=ideas.map(i=>'<div class="sa-idea" data-sa-status="'+escapeHTML(i.status)+'" data-sa-search="'+escapeHTML([i.title,i.description,i.category,i.status,i.priority,i.rationale,i.requirements,i.constraints,i.dependencies].join(" ").toLowerCase())+'"><input type="checkbox" class="sa-idea-select" aria-label="Select '+escapeHTML(i.title)+' for feature brief" value="'+i.id+'"><span class="sa-idea-main"><strong>'+escapeHTML(i.title)+'</strong><small>'+escapeHTML(i.category+" · "+i.status.replace(/_/g," ")+" · "+i.priority)+'</small></span><button type="button" onclick="editSystemAdminIdea('+i.id+')">Edit</button></div>').join("");
 host.innerHTML='<div class="sa-ideas-details"><div class="sa-ideas-body"><div class="sa-ideas-counts"><span>'+counts.total+' items</span><span>'+counts.parked+' parked</span><span>'+counts.active+' active</span><span>'+counts.completed+' completed</span></div>'+
 '<div class="sa-form"><label>Search<input id="sa-idea-search" type="search" placeholder="Search improvement items…" oninput="filterSystemAdminIdeas()"></label><label>Status<select id="sa-idea-status-filter" onchange="filterSystemAdminIdeas()"><option value="all">All statuses</option>'+["idea","parked","ready","in_progress","completed","rejected"].map(x=>'<option value="'+x+'">'+x.replace("_"," ")+'</option>').join("")+'</select></label></div>'+
 '<div class="sa-actions"><button class="secondary-button" onclick="selectVisibleSystemAdminIdeas(true)">Select visible</button><button class="secondary-button" onclick="selectVisibleSystemAdminIdeas(false)">Clear selection</button><button class="secondary-button" onclick="showSystemAdminIdeaForm()">Add item</button></div>'+
 '<div id="sa-idea-list" class="sa-list">'+(rows||'<p class="empty">No improvement items recorded.</p>')+'</div>'+
 '<div class="sa-handoff-panel"><div><strong>Move selected items forward</strong><span>Prepare a development brief for the selected items.</span></div><button type="button" class="sa-handoff-button" onclick="generateSystemAdminIdeaBrief()">Prepare brief ↗</button></div></div></div>';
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
 const q=(document.getElementById("sa-idea-search")?.value||"").trim().toLowerCase();
 const status=document.getElementById("sa-idea-status-filter")?.value||"all";
 document.querySelectorAll("#sa-idea-list .sa-idea").forEach(row=>{
  row.hidden=!!((q&&!row.dataset.saSearch.includes(q))||(status!=="all"&&row.dataset.saStatus!==status));
 });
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
