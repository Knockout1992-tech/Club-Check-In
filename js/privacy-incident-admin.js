/* Shared visual system for the Privacy & GDPR workspace. */
function privacySuiteStyles(){return '<style>'+
'.privacy-suite{--ps-line:#e2e8ef;--ps-muted:#687687;color:#172333}.privacy-suite .ps-hero{padding:23px;border-radius:19px;background:radial-gradient(circle at 90% 0,rgba(73,210,220,.2),transparent 36%),linear-gradient(125deg,#101d31,#1b4357);color:#fff;margin:9px 0 15px;border:1px solid #3b7886}.privacy-suite .ps-kicker{font-size:10px;font-weight:850;letter-spacing:1.6px;color:#80e5eb}.privacy-suite .ps-hero h2{font-size:26px;line-height:1.12;margin:8px 0;color:#fff}.privacy-suite .ps-hero p{font-size:12px;color:#c9dce5;line-height:1.55;margin:0;max-width:650px}'+
'.privacy-suite .ps-nav{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px;padding:6px;background:#edf1f5;border:1px solid #e1e6ec;border-radius:14px;margin:0 0 18px}.privacy-suite .ps-nav button{border:1px solid transparent;border-radius:10px;background:transparent;color:#526174;padding:11px 6px;font-size:11px;font-weight:800;min-height:42px}.privacy-suite .ps-nav button.active{background:#172333;color:#fff;box-shadow:0 3px 10px #17233322}'+
'.privacy-suite .ps-stats,.privacy-suite .pgc-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:13px 0 18px}.privacy-suite .ps-stat,.privacy-suite .pgc-stat{padding:12px;border:1px solid var(--ps-line);border-radius:12px;background:#fff}.privacy-suite .ps-stat strong,.privacy-suite .pgc-stat strong{display:block;font-size:22px;font-variant-numeric:tabular-nums}.privacy-suite .ps-stat span,.privacy-suite .pgc-stat span{font-size:10px;color:var(--ps-muted)}'+
'.privacy-suite .ps-section,.privacy-suite .pgc-section-title{display:flex;justify-content:space-between;align-items:end;gap:10px;margin:20px 0 10px}.privacy-suite .ps-section h3,.privacy-suite .pgc-section-title h3{font-size:16px;margin:0}.privacy-suite .ps-section p,.privacy-suite .pgc-section-title p{font-size:11px;color:var(--ps-muted);margin:4px 0 0}'+
'.privacy-suite .pgc-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:11px}.privacy-suite .pgc-card{display:flex;flex-direction:column;gap:9px;padding:16px;border:1px solid var(--ps-line);border-radius:15px;background:linear-gradient(145deg,#fff,#f9fbfd);min-width:0;box-shadow:0 4px 14px #18263808}.privacy-suite .pgc-card-top{display:flex;align-items:center;gap:10px}.privacy-suite .pgc-icon{display:grid;place-items:center;width:39px;height:39px;flex:0 0 39px;border-radius:12px;background:#e8f3f5;color:#176878;font-size:18px}.privacy-suite .pgc-card h4{font-size:13px;margin:0}.privacy-suite .pgc-card p{font-size:11px;line-height:1.55;color:var(--ps-muted);margin:0;flex:1}.privacy-suite .pgc-card button{min-height:38px;align-self:flex-start}.privacy-suite .pgc-note{padding:13px 15px;border:1px solid #e8d9b1;background:#fff9e9;color:#6d531b;border-radius:12px;font-size:11px;line-height:1.55;margin:16px 0}.privacy-suite .pgc-wrap{max-width:100%;margin:0 auto}.privacy-suite .form-group{margin:10px 0}.privacy-suite .form-group label{display:block;font-size:11px;font-weight:750;margin-bottom:5px}.privacy-suite input:not([type=checkbox]),.privacy-suite select,.privacy-suite textarea{width:100%;box-sizing:border-box;border:1px solid #d9e0e8;border-radius:9px;padding:10px;font:inherit;font-size:12px;background:#fff;color:#172333}.privacy-suite .back-button{margin-bottom:8px}'+
'@media(max-width:600px){.privacy-suite .ps-hero{padding:18px}.privacy-suite .ps-hero h2{font-size:23px}.privacy-suite .ps-nav{grid-template-columns:repeat(2,minmax(0,1fr))}.privacy-suite .pgc-grid{grid-template-columns:1fr}.privacy-suite .ps-stats,.privacy-suite .pgc-stats{grid-template-columns:repeat(2,minmax(0,1fr))}.privacy-suite .ps-section,.privacy-suite .pgc-section-title{align-items:flex-start;flex-direction:column}}</style>'}
function privacySuiteNav(active){return '<nav class="ps-nav" aria-label="Privacy and GDPR sections">'+[['monitoring','Monitoring','showPrivacySecurityMonitoring()'],['incidents','Incidents','showPrivacyIncidentManagement()'],['compliance','Compliance','showPrivacyComplianceRegister()'],['governance','Governance','showPrivacyGovernanceRegisters()']].map(([k,l,f])=>'<button type="button" class="'+(active===k?'active':'')+'" '+(active===k?'aria-current="page"':'')+' onclick="'+f+'">'+l+'</button>').join('')+'</nav>'}
function privacySuitePage(title,kicker,desc,active,body){return '<div class="card retention-admin privacy-suite">'+privacySuiteStyles()+'<button class="back-button" onclick="showRetentionAdmin();setSystemAdminTab(\'security\')">← System Admin</button><header class="ps-hero"><span class="ps-kicker">'+kicker+'</span><h2>'+title+'</h2><p>'+desc+'</p></header>'+privacySuiteNav(active)+'<div class="pgc-wrap">'+body+'</div></div>'}
/* Privacy & GDPR operations: incident casework and compliance register.
   All reads/writes use System Admin PIN-verified RPCs. Monitoring signals are not breach findings. */
let privacyIncidentRows = [];
let privacyComplianceRows = [];
let privacyCurrentIncident = null;

async function showPrivacySecurityMonitoring(){
 if(!requireSystemAdminSession())return;
 renderShell(privacySuitePage('Security Alerts &amp; Monitoring','DETECT · REVIEW · ESCALATE','Review configured security signals and high-priority audit activity. Alerts are prompts for investigation, not proof of a personal-data breach.','monitoring','<div id="psm-content">Loading monitoring signals…</div>'));
 const host=document.getElementById("psm-content");if(!host)return;
 const [alerts,dash]=await Promise.all([pgRpc("list_privacy_security_alerts",{p_system_admin_pin:currentSystemAdminPIN}),pgRpc("get_privacy_gdpr_dashboard",{p_system_admin_pin:currentSystemAdminPIN})]);
 if(!requireSystemAdminSession())return;if(alerts.error||!alerts.data||dash.error||!dash.data){host.innerHTML='<p class="pgc-note">Monitoring data could not be loaded. Reopen this section and try again.</p>';return;}
 const rows=alerts.data.alerts||[],d=dash.data;window.privacyCurrentAlertRows=rows;
 host.innerHTML='<div class="ps-stats">'+[[rows.length,'Open alerts'],[(d.recent_security_signals||[]).length,'Recent priority signals'],[Number(d.critical_incidents||0),'Critical incidents'],[Number(d.overdue_reviews||0),'Overdue reviews']].map(([n,l])=>'<div class="ps-stat"><strong>'+n+'</strong><span>'+l+'</span></div>').join('')+'</div>'+
 '<div class="ps-section"><div><h3>Alert queue</h3><p>Review, resolve or escalate configured rule-based alerts.</p></div><button class="secondary-button small-button" onclick="loadSystemAdminAuditLog()">Full audit log →</button></div>'+
 (rows.length?'<div class="pgc-grid">'+rows.map(a=>'<article class="pgc-card"><div class="pgc-card-top"><span class="pgc-icon">'+(a.severity==='critical'?'⚠':'⌁')+'</span><h4>'+pgEscape(a.title)+'</h4></div><p><b>'+pgEscape(String(a.severity||'').toUpperCase())+'</b> · '+pgEscape(a.status)+'<br>'+pgEscape(a.summary)+'<br>Events: '+Number(a.event_count||1)+' · Last seen: '+pgDate(a.last_seen_at)+'</p><div class="pgc-grid"><button class="secondary-button small-button" onclick="reviewPrivacyAlert('+Number(a.id)+',\'acknowledged\')">Acknowledge</button><button class="secondary-button small-button" onclick="reviewPrivacyAlert('+Number(a.id)+',\'resolved\')">Resolve</button><button class="secondary-button small-button" onclick="reviewPrivacyAlert('+Number(a.id)+',\'false_positive\')">False positive</button><button class="primary-button small-button" onclick="createIncidentFromPrivacyAlert('+Number(a.id)+')">Escalate to incident →</button></div></article>').join('')+'</div>':'<p class="pgc-note">No open alerts were returned. This reflects only the rules and event sources currently configured.</p>')+
 '<div class="ps-section"><div><h3>Recent high-priority audit signals</h3><p>High/critical or failed, denied and blocked events returned by the dashboard.</p></div></div><div class="pgc-grid">'+((d.recent_security_signals||[]).slice(0,10).map(x=>'<article class="pgc-card"><div class="pgc-card-top"><span class="pgc-icon">⌁</span><h4>'+pgEscape(x.event_type)+'</h4></div><p>'+pgEscape(x.source_system)+' · '+pgEscape(x.severity)+' · '+pgEscape(x.outcome)+'<br>'+pgDate(x.occurred_at)+'</p></article>').join('')||'<p>No matching priority signals returned.</p>')+'</div>';
}
function pgEscape(v) { return String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c])); }
function pgDate(v) { return v ? new Date(v).toLocaleString("en-GB") : "—"; }
function pgRpc(name,args) { return supabaseClient.rpc(name,args); }

async function showPrivacyIncidentManagement(){
 if(!requireSystemAdminSession())return;
 renderShell(privacySuitePage('Incident &amp; Breach Response','RECORD · ASSESS · CONTAIN · DECIDE','Manage suspected incidents as cases. Record the facts, assess personal-data impact, document decisions and maintain a chronological evidence trail.','incidents','<div id="pim-content">Loading incident register…</div>'));
 await loadPrivacyIncidents();
}async function createIncidentFromPrivacyAlert(id){
 if(!requireSystemAdminSession())return;
 const a=(window.privacyCurrentAlertRows||[]).find(x=>Number(x.id)===Number(id));
 if(!a){alert("Alert details are no longer available. Refresh the incident view.");return;}
 const args={p_system_admin_pin:currentSystemAdminPIN,p_incident_id:null,p_title:a.title,p_description:a.summary,p_status:"investigating",p_severity:a.severity==="critical"?"critical":a.severity==="high"?"high":"medium",p_discovered_at:a.first_seen_at,p_awareness_at:null,p_breach_assessment:"not_assessed",p_affected_people_count:null,p_special_category_data:false,p_children_data:false,p_likely_high_risk:false,p_ico_decision:"pending",p_ico_notified_at:null,p_individuals_decision:"pending",p_individuals_notified_at:null,p_containment_notes:"Incident created from security alert "+id+". Investigate the underlying audit events and determine whether personal data was affected.",p_decision_notes:"Automated alert converted to an investigation case. No breach determination has been made.",p_owner:""};
 const r=await pgRpc("save_privacy_incident",args);
 if(r.error||!r.data){alert(r.error?.message||"Incident case could not be created.");return;}
 await pgRpc("update_privacy_security_alert",{p_system_admin_pin:currentSystemAdminPIN,p_alert_id:id,p_status:"acknowledged",p_reviewed_by:"System Admin",p_review_notes:"Converted to incident "+r.data.incident_ref});
 await showPrivacyIncidentManagement();
}

async function reviewPrivacyAlert(id,status){
 if(!requireSystemAdminSession())return;
 const note=prompt("Add a brief review note. Do not include unnecessary personal or medical details:");
 if(note===null)return;
 const r=await pgRpc("update_privacy_security_alert",{p_system_admin_pin:currentSystemAdminPIN,p_alert_id:id,p_status:status,p_reviewed_by:"System Admin",p_review_notes:note});
 if(r.error||!r.data){alert(r.error?.message||"Alert could not be updated.");return;}
 await loadPrivacyIncidents();
}
async function loadPrivacyIncidents(){
 const host=document.getElementById("pim-content");if(!host)return;
 const [list,dash]=await Promise.all([pgRpc("list_privacy_incidents",{p_system_admin_pin:currentSystemAdminPIN}),pgRpc("get_privacy_gdpr_dashboard",{p_system_admin_pin:currentSystemAdminPIN})]);
 if(!requireSystemAdminSession())return;if(list.error||!list.data||dash.error||!dash.data){host.innerHTML='<p class="pgc-note">Incident records could not be loaded. Reopen this section and try again.</p>';return;}
 privacyIncidentRows=list.data.incidents||[];const d=dash.data;
 host.innerHTML='<div class="ps-stats">'+[[Number(d.open_incidents||0),'Open cases'],[Number(d.critical_incidents||0),'Critical cases'],[Number(d.ico_decisions_overdue||0),'Overdue ICO decisions'],[Number(d.ico_decisions_due_24h||0),'ICO decisions due in 24h']].map(([n,l])=>'<div class="ps-stat"><strong>'+n+'</strong><span>'+l+'</span></div>').join('')+'</div>'+
 '<div class="ps-section"><div><h3>Incident register</h3><p>Record suspected incidents, including those later assessed as not involving a personal-data breach.</p></div><button class="primary-button small-button" onclick="newPrivacyIncident()">＋ Record incident</button></div>'+
 (privacyIncidentRows.length?'<div class="pgc-grid">'+privacyIncidentRows.map(x=>'<article class="pgc-card"><div class="pgc-card-top"><span class="pgc-icon">⚑</span><h4>'+pgEscape(x.incident_ref)+' · '+pgEscape(x.title)+'</h4></div><p><b>'+pgEscape(String(x.severity||'').toUpperCase())+'</b> · '+pgEscape(String(x.status||'').replaceAll("_"," "))+'<br>Discovered: '+pgDate(x.discovered_at)+'<br>Assessment: '+pgEscape(String(x.breach_assessment||'').replaceAll("_"," "))+'</p><button class="secondary-button small-button" onclick="openPrivacyIncident('+Number(x.id)+')">Open case →</button></article>').join('')+'</div>':'<p class="pgc-note">No incidents are currently recorded. Recording a suspected incident does not mean a personal-data breach has been confirmed.</p>')+
 '<div class="pgc-note"><strong>Decision discipline:</strong> record awareness time, facts considered, containment, risk assessment and rationale for notification decisions. The system supports record-keeping; it does not make the legal decision.</div>';
}function newPrivacyIncident(){ privacyCurrentIncident=null; renderPrivacyIncidentForm({}); }
async function openPrivacyIncident(id){
  if(!requireSystemAdminSession()) return;
  const x=privacyIncidentRows.find(r=>Number(r.id)===Number(id)); if(!x)return;
  privacyCurrentIncident=x;
  const [events]=await Promise.all([pgRpc("list_privacy_incident_events",{p_system_admin_pin:currentSystemAdminPIN,p_incident_id:id})]);
  if(events.error||!events.data){alert("Could not load the incident timeline.");return;}
  renderPrivacyIncidentForm(x,events.data.events||[]);
}
function renderPrivacyIncidentForm(x,events=[]) {
  const v=(k,def="")=>pgEscape(x[k]??def);
  const dateLocal=d=>d?new Date(d).toISOString().slice(0,16):"";
  const opts=(items,current)=>items.map(([val,label])=>'<option value="'+val+'" '+(current===val?'selected':'')+'>'+label+'</option>').join("");
  renderShell(privacySuitePage('Incident case','CASE MANAGEMENT · EVIDENCE','Update the incident record and maintain its timeline.','incidents','<button class="back-button" onclick="showPrivacyIncidentManagement()">← Incident register</button><div class="pgc-hero"><span class="pgc-kicker">CASE '+v("incident_ref","NEW")+'</span><h2>'+(x.id?'Incident assessment':'Record suspected incident')+'</h2><p>Capture facts, response actions and the decision trail. Do not enter unnecessary personal or medical details here.</p></div>'+
  '<form id="privacy-incident-form" class="pgc-wrap" onsubmit="savePrivacyIncident(event)">'+
  '<div class="form-group"><label>Incident title</label><input id="pi-title" required minlength="5" maxlength="180" value="'+v("title")+'" placeholder="Brief description of the incident"></div>'+
  '<div class="form-group"><label>What happened? (avoid unnecessary personal data)</label><textarea id="pi-description" rows="3" maxlength="8000">'+v("description")+'</textarea></div>'+
  '<div class="pgc-grid">'+
  '<div class="form-group"><label>Status</label><select id="pi-status">'+opts([["open","Open"],["investigating","Investigating"],["contained","Contained"],["awaiting_decision","Awaiting decision"],["closed","Closed"]],x.status||"open")+'</select></div>'+
  '<div class="form-group"><label>Severity</label><select id="pi-severity">'+opts([["low","Low"],["medium","Medium"],["high","High"],["critical","Critical"]],x.severity||"medium")+'</select></div>'+
  '<div class="form-group"><label>Discovered at</label><input id="pi-discovered" type="datetime-local" value="'+dateLocal(x.discovered_at||new Date())+'"></div>'+
  '<div class="form-group"><label>Club awareness time (starts 72h assessment)</label><input id="pi-awareness" type="datetime-local" value="'+dateLocal(x.awareness_at)+'"></div>'+
  '<div class="form-group"><label>Personal data assessment</label><select id="pi-assessment">'+opts([["not_assessed","Not assessed"],["not_a_breach","Not a personal data breach"],["personal_data_breach","Personal data breach"]],x.breach_assessment||"not_assessed")+'</select></div>'+
  '<div class="form-group"><label>People potentially affected</label><input id="pi-people" type="number" min="0" step="1" value="'+v("affected_people_count")+'" placeholder="Unknown? Leave blank"></div>'+
  '<div class="form-group"><label>ICO decision</label><select id="pi-ico">'+opts([["pending","Pending assessment"],["not_required","Not required — reason recorded"],["required","Required"]],x.ico_decision||"pending")+'</select></div>'+
  '<div class="form-group"><label>ICO notified at (if required)</label><input id="pi-ico-date" type="datetime-local" value="'+dateLocal(x.ico_notified_at)+'"></div>'+
  '<div class="form-group"><label>Individual notification decision</label><select id="pi-individuals">'+opts([["pending","Pending assessment"],["not_required","Not required — reason recorded"],["required","Required"]],x.individuals_decision||"pending")+'</select></div>'+
  '<div class="form-group"><label>Individuals notified at (if required)</label><input id="pi-individuals-date" type="datetime-local" value="'+dateLocal(x.individuals_notified_at)+'"></div>'+
  '<div class="form-group"><label>Case owner</label><input id="pi-owner" maxlength="160" value="'+v("owner")+'" placeholder="Responsible person"></div>'+
  '</div>'+
  '<div class="pgc-grid"><label class="pgc-card"><span><input type="checkbox" id="pi-special" '+(x.special_category_data?'checked':'')+'> Special-category data may be involved</span><small>For example, health information.</small></label><label class="pgc-card"><span><input type="checkbox" id="pi-children" '+(x.children_data?'checked':'')+'> Children’s data may be involved</span><small>Consider the nature and likely impact of the data.</small></label><label class="pgc-card"><span><input type="checkbox" id="pi-risk" '+(x.likely_high_risk?'checked':'')+'> Potential high risk to individuals</span><small>Requires documented assessment.</small></label></div>'+
  '<div class="form-group"><label>Containment actions and current position</label><textarea id="pi-containment" rows="3" maxlength="8000">'+v("containment_notes")+'</textarea></div>'+
  '<div class="form-group"><label>Assessment, rationale and notification decision</label><textarea id="pi-decision" rows="4" maxlength="8000">'+v("decision_notes")+'</textarea></div>'+
  '<button class="primary-button" type="submit">Save incident record</button></form>'+
  (x.id?'<div class="pgc-wrap"><div class="pgc-section-title"><div><h3>Case timeline</h3><p>Chronological record of case actions.</p></div></div><div class="pgc-grid">'+events.map(e=>'<article class="pgc-card"><h4>'+pgEscape(e.event_type.replaceAll("_"," "))+'</h4><p>'+pgEscape(e.event_notes)+'<br>'+pgDate(e.occurred_at)+'</p></article>').join("")+'</div><form class="pgc-card" onsubmit="addPrivacyIncidentEvent(event,'+Number(x.id)+')"><div class="form-group"><label>Record an action / decision</label><input id="pi-event-type" required maxlength="80" placeholder="e.g. access_disabled"></div><div class="form-group"><textarea id="pi-event-notes" required maxlength="8000" rows="2" placeholder="What was done and why?"></textarea></div><button class="secondary-button" type="submit">Add timeline entry</button></form></div>':'')+
  '<div class="pgc-note">This is a case-management record, not an automated legal decision. Notification decisions must be based on the facts and documented rationale.</div></div>'));
}
async function savePrivacyIncident(event){
  event.preventDefault(); if(!requireSystemAdminSession())return;
  const val=id=>document.getElementById(id)?.value||"";
  const dt=id=>val(id)?new Date(val(id)).toISOString():null;
  const count=val("pi-people");
  const args={p_system_admin_pin:currentSystemAdminPIN,p_incident_id:privacyCurrentIncident?.id||null,p_title:val("pi-title"),p_description:val("pi-description"),p_status:val("pi-status"),p_severity:val("pi-severity"),p_discovered_at:dt("pi-discovered"),p_awareness_at:dt("pi-awareness"),p_breach_assessment:val("pi-assessment"),p_affected_people_count:count===""?null:Number(count),p_special_category_data:!!document.getElementById("pi-special")?.checked,p_children_data:!!document.getElementById("pi-children")?.checked,p_likely_high_risk:!!document.getElementById("pi-risk")?.checked,p_ico_decision:val("pi-ico"),p_ico_notified_at:dt("pi-ico-date"),p_individuals_decision:val("pi-individuals"),p_individuals_notified_at:dt("pi-individuals-date"),p_containment_notes:val("pi-containment"),p_decision_notes:val("pi-decision"),p_owner:val("pi-owner")};
  const b=event.submitter;if(b){b.disabled=true;b.textContent="Saving…";}
  const r=await pgRpc("save_privacy_incident",args);
  if(r.error||!r.data){if(b){b.disabled=false;b.textContent="Save incident record";}alert(r.error?.message||"Incident could not be saved.");return;}
  await showPrivacyIncidentManagement();
}
async function addPrivacyIncidentEvent(event,id){
 event.preventDefault();if(!requireSystemAdminSession())return;
 const type=document.getElementById("pi-event-type").value,notes=document.getElementById("pi-event-notes").value;
 const r=await pgRpc("add_privacy_incident_event",{p_system_admin_pin:currentSystemAdminPIN,p_incident_id:id,p_event_type:type,p_event_notes:notes});
 if(r.error||!r.data){alert(r.error?.message||"Timeline entry could not be saved.");return;}
 await openPrivacyIncident(id);
}
async function showPrivacyComplianceRegister(){
 if(!requireSystemAdminSession())return;
 renderShell(privacySuitePage('GDPR Compliance Register','ACCOUNTABILITY · OWNERSHIP · EVIDENCE','Track the club’s privacy controls, accountable owners, review dates, actions and evidence. Statuses are internal self-assessments, not a compliance certification.','compliance','<div id="pcr-content">Loading controls…</div>'));
 const r=await pgRpc("list_privacy_compliance_register",{p_system_admin_pin:currentSystemAdminPIN});
 if(!requireSystemAdminSession())return;const host=document.getElementById("pcr-content");if(!host)return;
 if(r.error||!r.data){host.textContent="Could not load the compliance register.";return;}privacyComplianceRows=r.data.controls||[];
 host.innerHTML='<div class="pgc-stats"><div class="pgc-stat"><strong>'+privacyComplianceRows.length+'</strong><span>Tracked controls</span></div><div class="pgc-stat"><strong>'+privacyComplianceRows.filter(x=>x.status==="evidence_recorded").length+'</strong><span>Evidence recorded</span></div><div class="pgc-stat"><strong>'+privacyComplianceRows.filter(x=>x.status==="action_required"||x.status==="needs_review").length+'</strong><span>Need attention</span></div></div>'+
 privacyComplianceRows.map(x=>'<form class="pgc-card" style="margin-bottom:10px" onsubmit="savePrivacyComplianceControl(event,'+Number(x.id)+')"><div class="pgc-card-top"><span class="pgc-icon">✓</span><h4>'+pgEscape(x.area)+' · '+pgEscape(x.title)+'</h4></div><p>'+pgEscape(x.description)+'</p><div class="pgc-grid"><div class="form-group"><label>Status</label><select name="status">'+[['needs_review','Needs review'],['in_progress','In progress'],['evidence_recorded','Evidence recorded'],['not_applicable','Not applicable'],['action_required','Action required']].map(([v,l])=>'<option value="'+v+'" '+(x.status===v?'selected':'')+'>'+l+'</option>').join("")+'</select></div><div class="form-group"><label>Owner</label><input name="owner" maxlength="160" value="'+pgEscape(x.owner)+'" placeholder="Assign an owner"></div><div class="form-group"><label>Review / action due</label><input name="due" type="date" value="'+(x.due_at?new Date(x.due_at).toISOString().slice(0,10):'')+'"></div></div><div class="form-group"><label>Evidence and review notes</label><textarea name="evidence" rows="2" maxlength="8000">'+pgEscape(x.evidence_notes)+'</textarea></div><small>Last reviewed: '+pgDate(x.last_reviewed_at)+'</small><button class="secondary-button small-button" type="submit">Save control</button></form>').join("");
}async function savePrivacyComplianceControl(event,id){
 event.preventDefault();if(!requireSystemAdminSession())return;
 const f=event.currentTarget,fd=new FormData(f),due=fd.get("due");
 const r=await pgRpc("update_privacy_compliance_control",{p_system_admin_pin:currentSystemAdminPIN,p_control_id:id,p_status:fd.get("status"),p_owner:fd.get("owner"),p_due_at:due?new Date(due+"T23:59:59").toISOString():null,p_evidence_notes:fd.get("evidence")});
 if(r.error||!r.data){alert(r.error?.message||"Control update failed.");return;}
 await showPrivacyComplianceRegister();
}

let privacyGovernanceData={processing:[],processors:[],dpias:[]};
async function showPrivacyGovernanceRegisters(){
 if(!requireSystemAdminSession())return;
 renderShell(privacySuitePage('Privacy Governance','PROCESSING · SUPPLIERS · DPIA','Maintain the record of processing activities, processor assurance, international transfer safeguards and DPIA screening in one governed workspace.','governance','<div class="pgc-grid"><button class="secondary-button" onclick="showPrivacyGovernanceTab(\'processing\')">Processing inventory</button><button class="secondary-button" onclick="showPrivacyGovernanceTab(\'processors\')">Processor register</button><button class="secondary-button" onclick="showPrivacyGovernanceTab(\'dpias\')">DPIA register</button></div><div id="pgv-content" style="margin-top:14px">Loading governance registers…</div>'));
 const r=await pgRpc("list_privacy_governance_registers",{p_system_admin_pin:currentSystemAdminPIN});
 if(!requireSystemAdminSession())return;if(r.error||!r.data){document.getElementById("pgv-content").textContent="Could not load governance registers.";return;}privacyGovernanceData=r.data;showPrivacyGovernanceTab("processing");
}function showPrivacyGovernanceTab(tab){
 const host=document.getElementById("pgv-content");if(!host)return;
 const rows=privacyGovernanceData[tab]||[];
 const title={processing:"Processing inventory",processors:"Processor register",dpias:"DPIA screening and assessments"}[tab];
 const add={processing:"＋ Add processing activity",processors:"＋ Add processor",dpias:"＋ Add DPIA screening"}[tab];
 host.innerHTML='<div class="pgc-section-title"><div><h3>'+title+'</h3><p>Keep entries accurate, owned and supported by evidence.</p></div><button class="primary-button small-button" onclick="newPrivacyGovernanceRecord(\''+tab+'\')">'+add+'</button></div>'+
 (rows.length?'<div class="pgc-grid">'+rows.map(x=>{
  const label=tab==="processing"?x.purpose:tab==="processors"?x.processor_name:x.processing_activity;
  const sub=tab==="processing"?x.status.replaceAll("_"," "):tab==="processors"?x.contract_status.replaceAll("_"," ")+" · "+x.security_review_status.replaceAll("_"," "):x.screening_outcome.replaceAll("_"," ");
  return '<article class="pgc-card"><div class="pgc-card-top"><span class="pgc-icon">'+(tab==="processing"?"▤":tab==="processors"?"⇄":"◈")+'</span><h4>'+pgEscape(label)+'</h4></div><p>'+pgEscape(sub)+'<br>Owner: '+pgEscape(x.owner||"Unassigned")+'<br>Review: '+pgDate(x.review_due_at)+'</p><button class="secondary-button small-button" onclick="editPrivacyGovernanceRecord(\''+tab+'\','+Number(x.id)+')">Review / edit →</button></article>';
 }).join("")+'</div>':'<p class="pgc-note">No records yet. Add entries as the club confirms its actual processing activities, suppliers and DPIA screening decisions.</p>');
}
function newPrivacyGovernanceRecord(tab){editPrivacyGovernanceRecord(tab,null);}
function editPrivacyGovernanceRecord(tab,id){
  const host=document.getElementById("pgv-content");if(!host)return;
  const title={processing:"Processing inventory",processors:"Processor register",dpias:"DPIA screening and assessments"}[tab];if(!title)return;
 const rows=privacyGovernanceData[tab]||[],x=id?rows.find(r=>Number(r.id)===Number(id))||{}:{};
 const field=(label,name,value="",type="text",required=false)=>'<div class="form-group"><label>'+label+'</label><input name="'+name+'" type="'+type+'" value="'+pgEscape(value)+'" '+(required?'required':'')+'></div>';
 const area=(label,name,value="")=>'<div class="form-group"><label>'+label+'</label><textarea name="'+name+'" rows="2">'+pgEscape(value)+'</textarea></div>';
 const sel=(label,name,options,value)=>'<div class="form-group"><label>'+label+'</label><select name="'+name+'">'+options.map(o=>'<option value="'+o[0]+'" '+(value===o[0]?'selected':'')+'>'+o[1]+'</option>').join("")+'</select></div>';
 let body="";
 if(tab==="processing"){
  body=field("Unique activity key","processing_key",x.processing_key||"", "text",true)+field("Processing purpose","purpose",x.purpose||"","text",true)+area("Data subjects","data_subjects",x.data_subjects)+area("Data categories","data_categories",x.data_categories)+
  '<label class="pgc-card"><span><input name="special" type="checkbox" '+(x.special_category_data?'checked':'')+'> Special-category data involved</span></label>'+
  field("Lawful basis","lawful_basis",x.lawful_basis)+field("Article 9 condition (if special category)","article9_condition",x.article9_condition)+area("Recipients / sharing","recipients",x.recipients)+area("Retention rule","retention_rule",x.retention_rule)+area("Systems used","systems",x.systems)+
  field("Owner","owner",x.owner)+field("Review due","due",x.review_due_at?new Date(x.review_due_at).toISOString().slice(0,10):"","date")+
  sel("Status","status",[["needs_review","Needs review"],["in_progress","In progress"],["reviewed","Reviewed"],["action_required","Action required"]],x.status||"needs_review")+area("Evidence / notes","evidence_notes",x.evidence_notes);
 } else if(tab==="processors"){
  body=field("Processor / supplier name","processor_name",x.processor_name||"","text",true)+area("Service provided","service_description",x.service_description)+area("Data categories shared","data_categories",x.data_categories)+field("Data location","data_location",x.data_location)+
  sel("Article 28 / contract status","contract_status",[["needs_review","Needs review"],["in_place","In place"],["not_required","Not required"],["expired","Expired"]],x.contract_status||"needs_review")+
  sel("Security review","security_review_status",[["needs_review","Needs review"],["in_progress","In progress"],["approved","Approved"],["action_required","Action required"]],x.security_review_status||"needs_review")+
  area("Sub-processors","subprocessor_notes",x.subprocessor_notes)+'<label class="pgc-card"><span><input name="international" type="checkbox" '+(x.international_transfer?'checked':'')+'> International transfer involved</span></label>'+area("Transfer mechanism / safeguards","transfer_safeguards",x.transfer_safeguards)+field("Owner","owner",x.owner)+field("Review due","due",x.review_due_at?new Date(x.review_due_at).toISOString().slice(0,10):"","date")+area("Evidence / notes","evidence_notes",x.evidence_notes);
 } else {
  body=field("Assessment reference","assessment_ref",x.assessment_ref||"","text",true)+field("Processing activity","processing_activity",x.processing_activity||"","text",true)+field("Screening date","screening_date",x.screening_date||new Date().toISOString().slice(0,10),"date")+
  sel("Screening outcome","screening_outcome",[["screening_required","Screening required"],["dpia_required","DPIA required"],["dpia_not_required","DPIA not required"],["completed","DPIA completed"]],x.screening_outcome||"screening_required")+
  area("High-risk factors considered","high_risk_factors",x.high_risk_factors)+'<label class="pgc-card"><span><input name="consultation" type="checkbox" '+(x.consultation_required?'checked':'')+'> Prior consultation required / considered</span></label>'+
  area("Consultation notes","consultation_notes",x.consultation_notes)+area("Measures to address risks","measures",x.measures)+area("Residual risk","residual_risk",x.residual_risk)+field("Owner","owner",x.owner)+field("Review due","review_due_at",x.review_due_at||"","date")+area("Evidence / rationale","evidence_notes",x.evidence_notes);
 }
 host.innerHTML='<div class="pgc-card"><button class="back-button" onclick="showPrivacyGovernanceTab(\''+tab+'\')">← Back to '+title+'</button><h3>'+(id?'Review':'Add')+' '+(tab==="processing"?"processing activity":tab==="processors"?"processor":"DPIA screening")+'</h3><form id="pgv-record-form" onsubmit="savePrivacyGovernanceRecord(event,\''+tab+'\','+(id||"null")+')">'+body+'<button class="primary-button" type="submit">Save record</button></form></div>';
}
async function savePrivacyGovernanceRecord(event,tab,id){
 event.preventDefault();if(!requireSystemAdminSession())return;
 const f=event.currentTarget,fd=new FormData(f),v=k=>fd.get(k)||"",due=k=>v(k)?new Date(v(k)+(v(k).length===10?"T23:59:59":"")).toISOString():null;
 let name,args;
 if(tab==="processing"){
  name="save_privacy_processing_activity";args={p_system_admin_pin:currentSystemAdminPIN,p_id:id,p_processing_key:v("processing_key"),p_purpose:v("purpose"),p_data_subjects:v("data_subjects"),p_data_categories:v("data_categories"),p_special_category_data:!!f.querySelector("[name=special]")?.checked,p_lawful_basis:v("lawful_basis"),p_article9_condition:v("article9_condition"),p_recipients:v("recipients"),p_retention_rule:v("retention_rule"),p_systems:v("systems"),p_owner:v("owner"),p_review_due_at:due("due"),p_status:v("status"),p_evidence_notes:v("evidence_notes")};
 }else if(tab==="processors"){
  name="save_privacy_processor";args={p_system_admin_pin:currentSystemAdminPIN,p_id:id,p_processor_name:v("processor_name"),p_service_description:v("service_description"),p_data_categories:v("data_categories"),p_data_location:v("data_location"),p_contract_status:v("contract_status"),p_security_review_status:v("security_review_status"),p_subprocessor_notes:v("subprocessor_notes"),p_international_transfer:!!f.querySelector("[name=international]")?.checked,p_transfer_safeguards:v("transfer_safeguards"),p_owner:v("owner"),p_review_due_at:due("due"),p_evidence_notes:v("evidence_notes")};
 }else{
  name="save_privacy_dpia";args={p_system_admin_pin:currentSystemAdminPIN,p_id:id,p_assessment_ref:v("assessment_ref"),p_processing_activity:v("processing_activity"),p_screening_date:v("screening_date"),p_screening_outcome:v("screening_outcome"),p_high_risk_factors:v("high_risk_factors"),p_consultation_required:!!f.querySelector("[name=consultation]")?.checked,p_consultation_notes:v("consultation_notes"),p_measures:v("measures"),p_residual_risk:v("residual_risk"),p_owner:v("owner"),p_review_due_at:v("review_due_at")||null,p_evidence_notes:v("evidence_notes")};
 }
 const r=await pgRpc(name,args);if(r.error||!r.data){alert(r.error?.message||"Record could not be saved.");return;}
 await showPrivacyGovernanceRegisters();
}
