/* System Admin assurance + idea register */
let systemAdminAssuranceData = null;
let systemAdminIdeaEditingId = null;
let systemAdminSecurityAlerts = null;
let systemAdminSecurityAlertsError = null;
let systemAdminAssuranceClientCheckedAt = null;
const SYSTEM_ADMIN_FEATURE_CONTEXT = "Club Check-In PWA for Rushden & Higham RUFC. Static JavaScript PWA hosted on GitHub/Cloudflare Pages with Supabase project muxxlewtqhpckhoqeinn. Source repository Knockout1992-tech/Club-Check-In; production mirror Club-Match-Availability/club-check-in. Reuse existing System Admin session, currentSystemAdminPIN, requireSystemAdminSession(), supabaseClient, escapeHTML(), appAlert() and appConfirm(). Never invent parallel authentication. Never expose service-role keys, PINs, hashes, tokens or secrets. Use feature branches and PRs, migrations, tests and deployment verification. Preserve working functionality; do not alter auth, RLS, JWT, retention or production data without justified review. Parent self-registration is intentional. Record follow-up work and accepted gaps in the central ideas register.";
function renderSystemAdminAssurancePanel() {
 return '<section data-system-admin-panel="assurance" hidden class="system-admin-section"><div id="system-admin-assurance-content"><p class="subtitle">Open Assurance to run checks.</p></div></section>';
}
async function loadSystemAdminAssurance() {
 if (!requireSystemAdminSession()) return;
 const host=document.getElementById("system-admin-assurance-content");
 if(host) host.textContent="Checking database, security alerts and scheduled operations…";
 systemAdminSecurityAlerts = null;
 systemAdminSecurityAlertsError = null;
 const [assuranceResult, alertResult] = await Promise.all([
  supabaseClient.rpc("get_system_admin_assurance",{p_system_admin_pin:currentSystemAdminPIN}),
  supabaseClient.rpc("list_privacy_security_alerts",{p_system_admin_pin:currentSystemAdminPIN})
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
 systemAdminAssuranceClientCheckedAt=new Date().toISOString();
 renderSystemAdminAssurance();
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
 const runs=typeof retentionAdminData!=="undefined"&&Array.isArray(retentionAdminData?.runs)?retentionAdminData.runs:[];
 const latest=runs.filter(r=>String(r.run_mode||"").toLowerCase()!=="dry_run").sort((a,b)=>new Date(b.started_at||0)-new Date(a.started_at||0))[0]||null;
 let retentionStatus="not-verified",retentionSummary="No completed retention run is available.";
 let retentionDetail="A configured schedule is not proof that a run completed.";
 if(latest){
  const state=String(latest.status||"").toLowerCase(), completed=latest.completed_at?new Date(latest.completed_at):null;
  const age=completed?(Date.now()-completed.getTime())/3600000:Infinity;
  if(/fail|error|cancel|abort/.test(state)){retentionStatus="attention";retentionSummary="The latest retention run did not complete successfully.";}
  else if(!completed||!Number.isFinite(age)){retentionSummary="The latest run has no verified completion time.";}
  else if(age>30){retentionStatus="attention";retentionSummary="The latest retention run is older than the expected daily window.";}
  else if(/complete|success|succeed/.test(state)){retentionStatus="pass";retentionSummary="The latest recorded retention run completed successfully.";}
  retentionDetail="Last recorded run: "+completed?.toLocaleString("en-GB")+". Scheduler-trigger verification is separate; the run record does not distinguish scheduled from manual enforcement.";
 }
 const checks=[
  {key:"database",title:"Database & access",status:dbStatus,summary:complete?(dbStatus==="pass"?"Automated catalogue checks returned no review flags.":"Database catalogue items need review; counts alone do not prove a vulnerability."):"The database report is incomplete or unavailable.",detail:"Tables without RLS: "+(d.tables_without_rls??"unknown")+" · Anonymous grants: "+(d.anon_table_grants??"unknown")+" · Definer functions without explicit search_path: "+(d.definer_without_explicit_search_path??"unknown")+" · Anonymous-executable definer functions: "+(d.anon_executable_definer_functions??"unknown")+". Review each intended public endpoint and its guards."},
  {key:"alerts",title:"Security alerts",status:alertsStatus,summary:!alertsKnown?"The security alert feed could not be confirmed.":alertCount?alertCount+" active alert(s) need review.":"No active security alerts were returned.",detail:!alertsKnown?"Refresh the checks; an unavailable feed is not a clear result.":systemAdminSecurityAlerts.filter(a=>["critical","high"].includes(String(a.severity||"").toLowerCase())).length+" high or critical alert(s). Existing alert rules do not cover every possible event."},
  {key:"retention",title:"Data retention",status:retentionStatus,summary:retentionSummary,detail:retentionDetail},
  {key:"notifications",title:"Notifications",status:"not-verified",summary:"Queue health is not yet connected to this overview.",detail:"Pending age, failed deliveries and backlog monitoring are not surfaced here."},
  {key:"backup",title:"Backups & recovery",status:"not-verified",summary:"An isolated restore has not yet been demonstrated.",detail:"Backup retention, integrity and successful restore are separate checks."},
  {key:"release",title:"Production release",status:"not-verified",summary:"The live release is not checked automatically here.",detail:"Source sync and Cloudflare deployment need a joined, verifiable release signal."},
  {key:"boundaries",title:"Parent, child & role access",status:"not-verified",summary:"Synthetic boundary tests are not connected.",detail:"Existing safeguards remain in place; repeatable isolated end-to-end tests are still needed."}
 ];
 const totals=checks.reduce((o,x)=>(o[x.status]++,o),{pass:0,attention:0,"not-verified":0});
 const overall=totals.attention?"Attention required":totals["not-verified"]?"Partially verified":"Checks passed";
 const copy=totals.attention?"One or more checked areas need review.":totals["not-verified"]?"Some areas are checked; others still need monitoring or proof.":"All checks shown passed within their defined scope.";
 const rows=checks.map(x=>'<article class="sa-overview-row" data-assurance-key="'+escapeHTML(x.key)+'"><div class="sa-overview-row-head"><strong>'+escapeHTML(x.title)+'</strong><span class="sa-check-status sa-check-status-'+x.status+'">'+systemAssuranceStatusLabel(x.status)+'</span></div><details><summary>View evidence and limitations</summary><p>'+escapeHTML(x.summary)+'</p><small>'+escapeHTML(x.detail)+'</small></details></article>').join("");
 const version=typeof APP_VERSION!=="undefined"?APP_VERSION:"Unavailable";
 return '<section class="sa-overview-clean"><div class="sa-overview-intro"><div><span class="sa-panel-kicker">SYSTEM OVERVIEW</span><h3>'+escapeHTML(overall)+'</h3><p>'+escapeHTML(copy)+'</p></div><button class="secondary-button" onclick="loadSystemAdminAssurance()">Refresh checks</button></div>'+
  '<div class="sa-overview-counts"><div><strong>'+totals.pass+'</strong><span>Pass</span></div><div><strong>'+totals.attention+'</strong><span>Attention</span></div><div><strong>'+totals["not-verified"]+'</strong><span>Not verified</span></div></div>'+
  '<div class="sa-overview-list">'+rows+'</div><p class="sa-overview-foot">App version '+escapeHTML(version)+' · Last checked '+escapeHTML(systemAdminAssuranceClientCheckedAt?new Date(systemAdminAssuranceClientCheckedAt).toLocaleString("en-GB"):"not recorded")+'. This is a technical status view, not a certification.</p></section>';
}
function renderSystemAdminAssurance() {
 const h=document.getElementById("system-admin-assurance-content");
 if(!h||!systemAdminAssuranceData)return;
 const ideas=systemAdminAssuranceData.ideas||[];
 const counts={total:ideas.length,parked:ideas.filter(x=>x.status==="parked").length,active:ideas.filter(x=>["ready","in_progress"].includes(x.status)).length,completed:ideas.filter(x=>x.status==="completed").length};
 const rows=ideas.map(i=>'<div class="sa-idea" data-sa-status="'+escapeHTML(i.status)+'" data-sa-search="'+escapeHTML([i.title,i.description,i.category,i.status,i.priority,i.rationale,i.requirements,i.constraints,i.dependencies].join(" ").toLowerCase())+'"><input type="checkbox" class="sa-idea-select" aria-label="Select '+escapeHTML(i.title)+' for feature brief" value="'+i.id+'"><span class="sa-idea-main"><strong>'+escapeHTML(i.title)+'</strong><small>'+escapeHTML(i.category+" · "+i.status.replace(/_/g," ")+" · "+i.priority)+'</small></span><button type="button" onclick="editSystemAdminIdea('+i.id+')">Edit</button></div>').join("");
 h.innerHTML='<style>'+ "\\n.sa-hero{position:relative;overflow:hidden;padding:20px;border:1px solid rgba(56,210,235,.38);border-radius:16px;background:radial-gradient(ellipse at 88% 8%,rgba(0,221,255,.18),transparent 42%),linear-gradient(125deg,#101d31 0%,#142c43 58%,#102535 100%);color:#f3fbff;box-shadow:0 12px 28px rgba(0,0,0,.18);margin:4px 0 18px}\\n.sa-hero:after{content:\"\";position:absolute;inset:0;background-image:linear-gradient(rgba(126,220,242,.045) 1px,transparent 1px),linear-gradient(90deg,rgba(126,220,242,.045) 1px,transparent 1px);background-size:24px 24px;mask-image:linear-gradient(90deg,transparent,#000);pointer-events:none}\\n.sa-hero-top{position:relative;z-index:1;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}\\n.sa-eyebrow{font-size:10px;font-weight:800;letter-spacing:2px;color:#65e5f2;text-transform:uppercase}\\n.sa-live-tag{font-size:10px;letter-spacing:.7px;border:1px solid rgba(101,229,242,.4);border-radius:99px;padding:6px 9px;color:#b9f8ff;background:rgba(16,213,235,.09)}\\n.sa-hero h3{font-size:clamp(23px,4vw,32px);letter-spacing:-.7px;margin:12px 0 6px;color:#fff}\\n.sa-hero-copy{max-width:620px;color:#c6d9e7;font-size:13px;line-height:1.55;margin:0}\\n.sa-hero-bottom{position:relative;z-index:1;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:17px;padding-top:13px;border-top:1px solid rgba(175,225,240,.16)}\\n.sa-hero-bottom small{color:#b8cedd;font-size:11px}\\n.sa-hero .secondary-button{border-color:rgba(101,229,242,.45);color:#d9fbff;background:rgba(255,255,255,.06)}\\n.sa-section-heading{display:flex;align-items:center;gap:9px;margin:20px 0 10px;font-weight:800;letter-spacing:.3px}\\n.sa-section-heading:before{content:\"\";width:4px;height:19px;border-radius:4px;background:linear-gradient(#53e5f2,#648dff)}\\n.sa-shell{display:grid;gap:15px}\\n.sa-panel{position:relative;overflow:hidden;border:1px solid rgba(116,157,184,.24);border-radius:15px;background:linear-gradient(145deg,rgba(20,37,54,.96),rgba(13,27,41,.96));box-shadow:0 8px 22px rgba(0,0,0,.12);padding:15px;color:#e8f3fb}\\n.sa-panel:before{content:\"\";position:absolute;left:0;top:0;bottom:0;width:3px;background:linear-gradient(180deg,#52e4ef,#688dff);opacity:.8}\\n.sa-panel-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin:0 0 12px}\\n.sa-panel-head h4{margin:0;color:#f3f9ff;font-size:14px;letter-spacing:.2px}\\n.sa-panel-kicker{font-size:9px;letter-spacing:1.4px;text-transform:uppercase;color:#6edeea;font-weight:800}\\n.sa-panel-note{font-size:11px;color:#9fb6c8;margin:5px 0 0}\\n.sa-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(165px,1fr));gap:9px}\\n.sa-metric{position:relative;min-width:0;border:1px solid rgba(130,173,199,.2);border-radius:11px;padding:12px;background:linear-gradient(145deg,rgba(33,57,77,.76),rgba(20,38,55,.82));display:grid;gap:6px;margin:0}\\n.sa-metric strong{font-size:25px;line-height:1;color:#f5fbff;letter-spacing:-.5px}\\n.sa-metric b{justify-self:start;font-size:9px;letter-spacing:.7px;border-radius:99px;padding:4px 7px;color:#a8f4df;background:rgba(35,190,145,.13);border:1px solid rgba(66,210,169,.24)}\\n.sa-metric b:not(:first-child){color:#ffd48a}\\n.sa-metric span{font-size:11px;font-weight:700;color:#c7d8e5}\\n.sa-metric p{font-size:10px;line-height:1.45;color:#8fa8bb;margin:0;opacity:1}\\n.sa-idea{display:flex;gap:10px;align-items:center;border:1px solid rgba(123,169,197,.17);border-radius:10px;padding:11px 12px;margin:7px 0;background:rgba(31,53,72,.54);color:#e7f2fa}\\n.sa-idea[hidden]{display:none}\\n.sa-idea>span{flex:1;display:grid;gap:5px;min-width:0}\\n.sa-idea strong{font-size:12px;color:#f1f8fd}\\n.sa-idea small{font-size:9px;opacity:1;color:#6fd5e2;text-transform:uppercase;letter-spacing:.65px}\\n.sa-idea>span>span{font-size:11px;color:#a8bdcd;line-height:1.4}\\n.sa-idea button{border:1px solid rgba(103,206,224,.28);border-radius:8px;padding:7px 10px;background:rgba(49,111,133,.16);color:#bdeff5}\\n.sa-idea-select{accent-color:#55d9e8}\\n.sa-panel .sa-form label{color:#a9c0d0}\\n.sa-panel .sa-form input,.sa-panel .sa-form textarea,.sa-panel .sa-form select{background:rgba(7,20,32,.65);border-color:rgba(123,169,197,.25);color:#eaf6fc}\\n.sa-panel .sa-actions{margin:10px 0 0}\\n.sa-panel .sa-actions button{border-radius:9px}\\n.sa-panel .primary-button{background:linear-gradient(100deg,#167e9a,#3269b8);border:1px solid rgba(104,225,240,.35);color:white}\\n.sa-panel .secondary-button{background:rgba(58,105,129,.17);border:1px solid rgba(123,190,209,.27);color:#ccebf2}\\n.sa-register-tools{display:grid;grid-template-columns:minmax(0,1fr) minmax(150px,.45fr);gap:9px;margin:12px 0}\\n.sa-register-tools .sa-form{display:contents}\\n.sa-register-tools label{min-width:0}\\n.sa-register-tools input,.sa-register-tools select{min-width:0}\\n.sa-counts .sa-metric{min-height:64px}\\n.sa-counts .sa-metric strong{font-size:22px}\\n.sa-list{margin-top:10px}\\n.sa-list-empty{padding:18px;text-align:center;color:#8fa8bb;border:1px dashed rgba(123,169,197,.25);border-radius:10px}\\n.sa-tabs{display:flex;gap:8px;padding:5px;margin:0 0 12px;border:1px solid rgba(116,157,184,.2);border-radius:12px;background:rgba(13,27,41,.78)}.sa-tab{flex:1;display:flex;align-items:center;justify-content:center;gap:7px;min-width:0;padding:11px 10px;border:1px solid transparent;border-radius:9px;background:transparent;color:#9fb6c8;font-weight:800;font-size:12px;cursor:pointer}.sa-tab.is-active{color:#eafcff;border-color:rgba(83,220,237,.35);background:linear-gradient(110deg,rgba(25,130,153,.32),rgba(55,93,159,.28));box-shadow:inset 0 0 18px rgba(48,193,218,.08)}.sa-tab span{font-size:10px;border-radius:20px;padding:2px 7px;background:rgba(94,214,230,.14);color:#8ceaf2}.sa-alert-card{border:1px solid rgba(115,157,184,.28);border-radius:15px;padding:15px;margin:0 0 12px;background:linear-gradient(125deg,rgba(18,39,56,.98),rgba(14,29,44,.98));color:#eaf4fb;box-shadow:0 8px 22px rgba(0,0,0,.13)}.sa-alert-head{display:flex;align-items:center;gap:12px}.sa-alert-head>div{flex:1;min-width:0}.sa-alert-head h4{margin:4px 0;color:#f4f9ff;font-size:15px}.sa-alert-head p{margin:3px 0 0;color:#a9bdcd;font-size:11px;line-height:1.45}.sa-alert-icon{width:38px;height:38px;display:grid;place-items:center;flex:0 0 38px;border-radius:12px;font-size:20px;font-weight:900;background:rgba(87,201,220,.13);color:#9cecf4}.sa-alert-count{font-size:22px;color:#f5fbff}.sa-alert-critical{border-color:rgba(255,83,83,.58);background:linear-gradient(125deg,rgba(75,24,31,.96),rgba(37,25,39,.98))}.sa-alert-critical .sa-alert-icon{background:rgba(255,75,75,.16);color:#ff9999}.sa-alert-high{border-color:rgba(255,177,74,.5)}.sa-alert-high .sa-alert-icon{background:rgba(255,177,74,.14);color:#ffd08a}.sa-alert-review{border-color:rgba(91,190,221,.42)}.sa-alert-list{display:grid;gap:7px;margin-top:12px}.sa-alert-row{display:flex;align-items:flex-start;gap:9px;padding:9px 10px;border-radius:9px;background:rgba(3,15,26,.3);border:1px solid rgba(153,190,211,.12)}.sa-alert-row>span:nth-child(2){flex:1;display:grid;gap:3px}.sa-alert-row strong{font-size:11px;color:#f1f7fc}.sa-alert-row small{font-size:10px;line-height:1.45;color:#b5c7d5}.sa-alert-row>b{font-size:9px;letter-spacing:.5px;color:#a8e9f0}.sa-alert-dot{width:7px;height:7px;flex:0 0 7px;margin-top:4px;border-radius:50%;background:#67d9e7}.sa-alert-critical .sa-alert-dot{background:#ff7777}.sa-alert-high .sa-alert-dot{background:#ffc36d}.sa-alert-clear{margin-top:11px;padding:9px 11px;border-radius:9px;background:rgba(35,190,145,.1);color:#a8f4df;font-size:11px;border:1px solid rgba(66,210,169,.2)}.sa-panel[hidden]{display:none!important}.sa-grid{grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:7px}.sa-metric{padding:9px;gap:4px}.sa-metric strong{font-size:22px}.sa-metric p{font-size:9px}.sa-counts{grid-template-columns:repeat(4,minmax(0,1fr))}.sa-counts .sa-metric{min-height:0;padding:9px}.sa-list{max-height:min(46vh,430px);overflow:auto;overscroll-behavior:contain;padding-right:3px}.sa-idea{margin:5px 0;padding:9px}.sa-hero{padding:15px;margin-bottom:11px}.sa-hero h3{margin:8px 0 4px}.sa-hero-bottom{margin-top:11px;padding-top:9px}@media(max-width:560px){.sa-tabs{position:sticky;top:0;z-index:5}.sa-tab{font-size:11px;padding:10px 5px}.sa-counts{grid-template-columns:repeat(2,minmax(0,1fr))}.sa-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.sa-metric strong{font-size:20px}.sa-list{max-height:52vh}}@media(max-width:560px){.sa-panel{padding:12px}.sa-register-tools{grid-template-columns:1fr}.sa-idea{align-items:flex-start}.sa-idea button{font-size:10px;padding:6px 8px}}\\n.sa-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:9px}.sa-metric,.sa-gap,.sa-idea{border:1px solid var(--border,#ddd);border-radius:10px;padding:12px;margin:8px 0}.sa-metric{display:grid;gap:5px}.sa-metric strong{font-size:21px}.sa-metric b{font-size:10px}.sa-metric p,.sa-gap p,.sa-idea small{font-size:12px;opacity:.7}.sa-idea{display:flex;gap:10px;align-items:center}.sa-idea>span{flex:1;display:grid;gap:4px}.sa-form{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:9px}.sa-form label{display:grid;gap:5px;font-size:12px}.sa-form input,.sa-form textarea,.sa-form select{width:100%;box-sizing:border-box;padding:9px;border:1px solid var(--border,#ccc);border-radius:8px;background:var(--card,#fff);color:inherit}.sa-wide{grid-column:1/-1}.sa-actions{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}.sa-actions button{flex:1}.sa-grid{grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:7px}.sa-metric{padding:9px;gap:4px}.sa-metric strong{font-size:22px}.sa-metric p{font-size:9px}.sa-counts{grid-template-columns:repeat(4,minmax(0,1fr))}.sa-counts .sa-metric{min-height:0;padding:9px}.sa-list{max-height:min(46vh,430px);overflow:auto;overscroll-behavior:contain;padding-right:3px}.sa-idea{margin:5px 0;padding:9px}.sa-hero{padding:15px;margin-bottom:11px}.sa-hero h3{margin:8px 0 4px}.sa-hero-bottom{margin-top:11px;padding-top:9px}@media(max-width:560px){.sa-tabs{position:sticky;top:0;z-index:5}.sa-tab{font-size:11px;padding:10px 5px}.sa-counts{grid-template-columns:repeat(2,minmax(0,1fr))}.sa-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.sa-metric strong{font-size:20px}.sa-list{max-height:52vh}}@media(max-width:560px){.sa-panel{padding:12px}.sa-register-tools{grid-template-columns:1fr}.sa-idea{align-items:flex-start}.sa-idea button{font-size:10px;padding:6px 8px}}#sa-idea-list{overflow-x:auto}.sa-idea{display:grid;grid-template-columns:22px minmax(145px,2fr) minmax(88px,1fr) minmax(88px,1fr) minmax(72px,.7fr) auto;align-items:center;gap:9px;min-width:590px}.sa-idea>span{display:block;min-width:0;overflow-wrap:anywhere;font-size:11px;color:#dceaf3}.sa-idea .sa-idea-title{font-weight:800;color:#f4f9fd}.sa-idea .sa-idea-category{text-transform:capitalize;color:#a9c0d0}.sa-idea .sa-idea-status,.sa-idea .sa-idea-priority{text-transform:capitalize;color:#8edce8}.sa-idea button{white-space:nowrap}.sa-idea-header{display:grid;grid-template-columns:22px minmax(145px,2fr) minmax(88px,1fr) minmax(88px,1fr) minmax(72px,.7fr) auto;gap:9px;min-width:590px;padding:0 12px 5px;color:#9fb2c1;font-size:9px;font-weight:800;letter-spacing:.8px;text-transform:uppercase}.sa-idea{min-height:42px;margin:4px 0;padding:7px 12px;gap:9px;border-color:rgba(123,169,197,.14);background:rgba(31,53,72,.38)}.sa-idea>span{font-size:11px;line-height:1.25}.sa-idea .sa-idea-title{font-size:11px}.sa-idea .sa-idea-category{color:#b6c6d2}.sa-idea .sa-idea-status,.sa-idea .sa-idea-priority{color:#a9dce3}.sa-idea-select{width:15px;height:15px;margin:0}.sa-idea button{min-height:29px;padding:5px 10px;font-size:10px}.sa-idea-header,.sa-idea{box-sizing:border-box}@media(max-width:560px){.sa-idea-header{min-width:590px}.sa-idea{align-items:center}}/* Clear, deliberate development hand-off action. */\\n.sa-handoff-panel{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-top:16px;padding:15px 16px;border:1px solid rgba(93,190,215,.28);border-radius:12px;background:linear-gradient(115deg,rgba(19,54,76,.82),rgba(20,39,62,.92))}\\n.sa-handoff-panel>div{display:grid;gap:4px;min-width:0}\\n.sa-handoff-panel strong{color:#eaf7fc;font-size:12px}\\n.sa-handoff-panel span{color:#a9c4d2;font-size:11px;line-height:1.45}\\n.sa-handoff-panel .sa-handoff-button{display:inline-flex;align-items:center;justify-content:center;gap:12px;flex:0 0 auto;min-height:40px;padding:0 15px;border:1px solid rgba(104,225,240,.55);border-radius:8px;background:linear-gradient(100deg,#167e9a,#3269b8);color:#fff;font-size:11px;font-weight:800;box-shadow:0 5px 14px rgba(0,0,0,.2);cursor:pointer}\\n.sa-handoff-panel .sa-handoff-button b{font-size:16px}\\n.sa-handoff-panel .sa-handoff-button:hover{filter:brightness(1.12);transform:translateY(-1px)}\\n@media(max-width:560px){.sa-handoff-panel{align-items:stretch;flex-direction:column}.sa-handoff-panel .sa-handoff-button{width:100%}}\\n/* Compact idea rows: title first, metadata on the next line; no table header or horizontal scroll. */\\n#sa-idea-list{overflow-x:hidden!important}\\n#sa-idea-list .sa-idea{display:grid;grid-template-columns:18px minmax(0,1fr) auto;min-width:0;width:100%;box-sizing:border-box;align-items:center;gap:9px}\\n#sa-idea-list .sa-idea>span{display:grid;grid-template-columns:minmax(0,1fr);gap:4px;min-width:0;overflow-wrap:anywhere}\\n#sa-idea-list .sa-idea strong{display:block;min-width:0;overflow-wrap:anywhere}\\n#sa-idea-list .sa-idea small{display:block;white-space:normal;overflow-wrap:anywhere;line-height:1.35;font-size:10px;letter-spacing:.35px}\\n#sa-idea-list .sa-idea button{justify-self:end;white-space:nowrap}\\n#sa-idea-list .sa-idea-header{display:none!important}\\n@media(max-width:560px){#sa-idea-list .sa-idea{align-items:start;padding:9px 10px}#sa-idea-list .sa-idea-select{margin-top:2px}}\\n\n\n/* Preserve the original navy-blue cyber assurance identity for the newer overview content. */\n.sa-overview-clean{display:grid;gap:14px;padding:16px;border:1px solid rgba(93,190,215,.28);border-radius:14px;background:linear-gradient(145deg,rgba(20,37,54,.98),rgba(13,27,41,.98));color:#e8f3fb;box-shadow:0 8px 22px rgba(0,0,0,.16)}\n.sa-overview-intro{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:4px 0 14px;border-bottom:1px solid rgba(116,190,213,.24)}\n.sa-overview-intro h3{margin:5px 0;font-size:22px;line-height:1.2;color:#f3f9ff}\n.sa-overview-intro p{margin:0;color:#a9c4d2;font-size:13px;line-height:1.45}\n.sa-overview-clean .sa-panel-kicker{color:#6edeea;font-size:10px;letter-spacing:1px}\n.sa-overview-counts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px}\n.sa-overview-counts>div{display:flex;align-items:center;gap:9px;padding:12px;border:1px solid rgba(93,190,215,.24);border-radius:10px;background:linear-gradient(145deg,rgba(31,57,78,.9),rgba(19,39,59,.96))}\n.sa-overview-counts strong{font-size:22px;line-height:1;color:#f4fbff}\n.sa-overview-counts span{font-size:11px;color:#a9dce8}\n.sa-overview-list{display:grid;gap:7px}\n.sa-overview-row{padding:12px 13px;border:1px solid rgba(123,169,197,.2);border-radius:10px;background:rgba(31,53,72,.44);color:#eaf5fb}\n.sa-overview-row-head{display:flex;align-items:center;justify-content:space-between;gap:12px}\n.sa-overview-row-head strong{font-size:13px;color:#f1f7fc}\n.sa-overview-row details{margin-top:7px}\n.sa-overview-row summary{font-size:11px;color:#72d9e8;cursor:pointer}\n.sa-overview-row details p{margin:8px 0 4px;font-size:12px;color:#c7d8e5}\n.sa-overview-row details small{display:block;font-size:11px;line-height:1.5;color:#91a9bb}\n.sa-check-status{flex:0 0 auto;padding:4px 8px;border:1px solid rgba(145,170,190,.25);border-radius:99px;font-size:10px;font-weight:800;color:#c6d4df;background:rgba(125,145,165,.12)}\n.sa-check-status-pass{color:#a8f4df;background:rgba(35,190,145,.12);border-color:rgba(66,210,169,.25)}\n.sa-check-status-attention{color:#ffd08a;background:rgba(255,177,74,.12);border-color:rgba(255,177,74,.35)}\n.sa-check-status-not-verified{color:#b9d7ed;background:rgba(63,127,173,.15);border-color:rgba(100,170,210,.3)}\n.sa-overview-foot{margin:0;font-size:10px;line-height:1.45;color:#91a9bb}\n.sa-ideas-details{margin-top:12px;border:1px solid rgba(93,190,215,.28);border-radius:11px;background:linear-gradient(145deg,rgba(20,37,54,.96),rgba(13,27,41,.96));color:#e8f3fb;overflow:hidden}\n.sa-ideas-details>summary{padding:13px 14px;font-size:13px;font-weight:800;color:#dff8ff;cursor:pointer}\n.sa-ideas-body{padding:0 13px 14px}\n.sa-ideas-counts{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0 12px}\n.sa-ideas-counts span{font-size:11px;color:#9fc8d9}\n.sa-ideas-body .sa-idea{display:flex;gap:9px;align-items:center;padding:10px;border:1px solid rgba(123,169,197,.2);border-radius:9px;margin:6px 0;background:rgba(31,53,72,.55);color:#eaf5fb}\n.sa-ideas-body .sa-idea>span{flex:1;min-width:0;display:grid;gap:4px}\n.sa-ideas-body .sa-idea strong{font-size:12px;color:#f1f7fc}\n.sa-ideas-body .sa-idea small{font-size:10px;color:#9fb6c8}\n.sa-overview-clean .secondary-button{border-color:rgba(104,225,240,.42);background:linear-gradient(100deg,#167e9a,#3269b8);color:#fff}\n@media(max-width:560px){.sa-overview-intro{align-items:flex-start;flex-direction:column}.sa-overview-intro button{width:100%}.sa-overview-counts>div{align-items:flex-start;flex-direction:column;gap:4px;padding:10px}.sa-overview-row{padding:11px}}\n" + '</style>'+buildSystemAssuranceOverview()+
 '<details class="sa-ideas-details"><summary>Improvement register · '+counts.total+' items</summary><div class="sa-ideas-body"><div class="sa-ideas-counts"><span>'+counts.parked+' parked</span><span>'+counts.active+' active</span><span>'+counts.completed+' completed</span></div>'+
 '<div class="sa-form"><label>Search<input id="sa-idea-search" type="search" placeholder="Search improvement items…" oninput="filterSystemAdminIdeas()"></label><label>Status<select id="sa-idea-status-filter" onchange="filterSystemAdminIdeas()"><option value="all">All statuses</option>'+["idea","parked","ready","in_progress","completed","rejected"].map(x=>'<option value="'+x+'">'+x.replace("_"," ")+'</option>').join("")+'</select></label></div>'+
 '<div class="sa-actions"><button class="secondary-button" onclick="selectVisibleSystemAdminIdeas(true)">Select visible</button><button class="secondary-button" onclick="selectVisibleSystemAdminIdeas(false)">Clear selection</button><button class="secondary-button" onclick="showSystemAdminIdeaForm()">Add item</button></div>'+
 '<div id="sa-idea-list" class="sa-list">'+(rows||'<p class="empty">No improvement items recorded.</p>')+'</div>'+
 '<div class="sa-handoff-panel"><div><strong>Move selected items forward</strong><span>Prepare a development brief for the selected items.</span></div><button type="button" class="sa-handoff-button" onclick="generateSystemAdminIdeaBrief()">Prepare brief ↗</button></div></div></details>';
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
