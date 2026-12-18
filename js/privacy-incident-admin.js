/* Privacy & GDPR operations: incident casework and compliance register.
   All reads/writes use System Admin PIN-verified RPCs. Monitoring signals are not breach findings. */
let privacyIncidentRows = [];
let privacyComplianceRows = [];
let privacyCurrentIncident = null;

function pgEscape(v) { return escapeHTML(v == null ? "" : String(v)); }
function pgDate(v) { return v ? new Date(v).toLocaleString("en-GB") : "—"; }
function pgRpc(name,args) { return supabaseClient.rpc(name,args); }

async function showPrivacyIncidentManagement() {
  if (!requireSystemAdminSession()) return;
  renderShell('<div class="card retention-admin"><button class="back-button" onclick="showPrivacyGdprCentre()">← Privacy &amp; GDPR Centre</button><div class="pgc-hero"><span class="pgc-kicker">RESPONSE · INVESTIGATION · EVIDENCE</span><h2>Incident &amp; Breach Management</h2><p>Record suspected incidents, assess potential personal-data impact, track containment and document notification decisions.</p></div><div id="pim-content" class="pgc-wrap">Loading incident register…</div></div>');
  await loadPrivacyIncidents();
}

async function createIncidentFromPrivacyAlert(id){
 if(!requireSystemAdminSession())return;
 const a=(window.privacyCurrentAlertRows||[]).find(x=>Number(x.id)===Number(id));
 if(!a){alert("Alert details are no longer available. Refresh the incident view.");return;}
 const args={p_system_admin_pin:currentSystemAdminPIN,p_incident_id:null,p_title:a.title,p_description:a.summary,p_status:"investigating",p_severity:a.severity==="critical"?"critical":a.severity==="high"?"high":"medium",p_discovered_at:a.first_seen_at,p_awareness_at:a.first_seen_at,p_breach_assessment:"not_assessed",p_affected_people_count:null,p_special_category_data:false,p_children_data:false,p_likely_high_risk:false,p_ico_decision:"pending",p_ico_notified_at:null,p_individuals_decision:"pending",p_individuals_notified_at:null,p_containment_notes:"Incident created from security alert "+id+". Investigate the underlying audit events and determine whether personal data was affected.",p_decision_notes:"Automated alert converted to an investigation case. No breach determination has been made.",p_owner:""};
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
async function loadPrivacyIncidents() {
  const host=document.getElementById("pim-content"); if(!host) return;
  const [list,dash,alerts]=await Promise.all([
    pgRpc("list_privacy_incidents",{p_system_admin_pin:currentSystemAdminPIN}),
    pgRpc("get_privacy_gdpr_dashboard",{p_system_admin_pin:currentSystemAdminPIN}),
    pgRpc("list_privacy_security_alerts",{p_system_admin_pin:currentSystemAdminPIN})
  ]);
  if(!requireSystemAdminSession()) return;
  if(list.error||!list.data||dash.error||!dash.data||alerts.error||!alerts.data){host.innerHTML='<p>Could not load incident register. Reopen the centre and try again.</p>';return;}
  privacyIncidentRows=list.data.incidents||[];
  const d=dash.data;
  const alertRows=alerts.data.alerts||[];
  window.privacyCurrentAlertRows=alertRows;
  const alertHtml='<div class="pgc-section-title"><div><h3>Automated security alerts</h3><p>Rule-based signals from the audit trail. Alerts are not confirmed breaches.</p></div><span class="pgc-muted">'+alertRows.length+' open</span></div>'+
    (alertRows.length?'<div class="pgc-grid">'+alertRows.map(a=>'<article class="pgc-card"><div class="pgc-card-top"><span class="pgc-icon">'+(a.severity==='critical'?'⚠':'⌁')+'</span><h4>'+pgEscape(a.title)+'</h4></div><p><b>'+pgEscape(a.severity.toUpperCase())+'</b> · '+pgEscape(a.status)+'<br>'+pgEscape(a.summary)+'<br>Events: '+Number(a.event_count||1)+' · Last seen: '+pgDate(a.last_seen_at)+'</p><div class="pgc-grid"><button class="secondary-button small-button" onclick="reviewPrivacyAlert('+Number(a.id)+',\'acknowledged\')">Acknowledge</button><button class="secondary-button small-button" onclick="reviewPrivacyAlert('+Number(a.id)+',\'resolved\')">Resolve</button><button class="secondary-button small-button" onclick="reviewPrivacyAlert('+Number(a.id)+',\'false_positive\')">False positive</button><button class="primary-button small-button" onclick="createIncidentFromPrivacyAlert('+Number(a.id)+')">Create incident →</button></div></article>').join('')+'</div>':'<p class="pgc-note">No open rule-based alerts. Monitoring only covers the events and thresholds currently configured.</p>');
  host.innerHTML=alertHtml+'<div class="pgc-stats">'+
    '<div class="pgc-stat"><strong>'+Number(d.open_incidents||0)+'</strong><span>Open incidents</span></div>'+
    '<div class="pgc-stat"><strong>'+Number(d.critical_incidents||0)+'</strong><span>Critical incidents</span></div>'+
    '<div class="pgc-stat"><strong>'+Number(d.ico_deadlines||0)+'</strong><span>ICO decision due within 24h</span></div></div>'+
    '<div class="pgc-section-title"><div><h3>Incident register</h3><p>Cases and their current assessment status.</p></div><button class="primary-button small-button" onclick="newPrivacyIncident()">＋ Record incident</button></div>'+
    '<div class="pgc-grid">'+(privacyIncidentRows.length?privacyIncidentRows.map(x=>'<article class="pgc-card"><div class="pgc-card-top"><span class="pgc-icon">⚑</span><h4>'+pgEscape(x.incident_ref)+' · '+pgEscape(x.title)+'</h4></div><p><b>'+pgEscape(x.severity.toUpperCase())+'</b> · '+pgEscape(x.status.replaceAll("_"," "))+'<br>Discovered: '+pgDate(x.discovered_at)+'<br>Assessment: '+pgEscape(x.breach_assessment.replaceAll("_"," "))+'</p><button class="secondary-button small-button" onclick="openPrivacyIncident('+Number(x.id)+')">Open case →</button></article>').join(""):'<p>No incidents recorded. Record suspected incidents here; recording does not mean a breach has been confirmed.</p>')+'</div>'+
    '<div class="pgc-note"><strong>72-hour clock:</strong> record when the club became aware of a suspected personal data breach. The deadline indicator is a management prompt, not a legal determination. Notification decisions must be assessed and documented by the club.</div>'+
    '<div class="pgc-section-title"><div><h3>Recent security signals</h3><p>High/critical or failed/denied/blocked audit events. Signals require human review.</p></div><button class="secondary-button small-button" onclick="loadSystemAdminAuditLog()">Full security audit log →</button></div>'+
    '<div class="pgc-grid">'+((d.recent_security_signals||[]).slice(0,8).map(s=>'<article class="pgc-card"><div class="pgc-card-top"><span class="pgc-icon">⌁</span><h4>'+pgEscape(s.event_type)+'</h4></div><p>'+pgEscape(s.source_system)+' · '+pgEscape(s.severity)+' · '+pgEscape(s.outcome)+'<br>'+pgDate(s.occurred_at)+'</p></article>').join("")||'<p>No matching high-priority audit signals returned.</p>')+'</div>';
}
function newPrivacyIncident(){ privacyCurrentIncident=null; renderPrivacyIncidentForm({}); }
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
  renderShell('<div class="card retention-admin"><button class="back-button" onclick="showPrivacyIncidentManagement()">← Incident register</button><div class="pgc-hero"><span class="pgc-kicker">CASE '+v("incident_ref","NEW")+'</span><h2>'+(x.id?'Incident assessment':'Record suspected incident')+'</h2><p>Capture facts, response actions and the decision trail. Do not enter unnecessary personal or medical details here.</p></div>'+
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
  '<div class="pgc-note">This is a case-management record, not an automated legal decision. Notification decisions must be based on the facts and documented rationale.</div></div>');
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
 renderShell('<div class="card retention-admin"><button class="back-button" onclick="showPrivacyGdprCentre()">← Privacy &amp; GDPR Centre</button><div class="pgc-hero"><span class="pgc-kicker">ACCOUNTABILITY · EVIDENCE · REVIEW</span><h2>GDPR Compliance Register</h2><p>Track the club’s privacy obligations, ownership, review dates and evidence. Statuses are self-assessments, not a compliance certification.</p></div><div id="pcr-content" class="pgc-wrap">Loading controls…</div></div>');
 const r=await pgRpc("list_privacy_compliance_register",{p_system_admin_pin:currentSystemAdminPIN});
 if(!requireSystemAdminSession())return;
 const host=document.getElementById("pcr-content");if(!host)return;
 if(r.error||!r.data){host.textContent="Could not load the compliance register.";return;}
 privacyComplianceRows=r.data.controls||[];
 host.innerHTML='<div class="pgc-stats"><div class="pgc-stat"><strong>'+privacyComplianceRows.length+'</strong><span>Tracked controls</span></div><div class="pgc-stat"><strong>'+privacyComplianceRows.filter(x=>x.status==="evidence_recorded").length+'</strong><span>Evidence recorded</span></div><div class="pgc-stat"><strong>'+privacyComplianceRows.filter(x=>x.status==="action_required"||x.status==="needs_review").length+'</strong><span>Need attention</span></div></div>'+
 privacyComplianceRows.map(x=>'<form class="pgc-card" style="margin-bottom:10px" onsubmit="savePrivacyComplianceControl(event,'+Number(x.id)+')"><div class="pgc-card-top"><span class="pgc-icon">✓</span><h4>'+pgEscape(x.area)+' · '+pgEscape(x.title)+'</h4></div><p>'+pgEscape(x.description)+'</p><div class="pgc-grid"><div class="form-group"><label>Status</label><select name="status">'+[['needs_review','Needs review'],['in_progress','In progress'],['evidence_recorded','Evidence recorded'],['not_applicable','Not applicable'],['action_required','Action required']].map(([v,l])=>'<option value="'+v+'" '+(x.status===v?'selected':'')+'>'+l+'</option>').join("")+'</select></div><div class="form-group"><label>Owner</label><input name="owner" maxlength="160" value="'+pgEscape(x.owner)+'" placeholder="Assign an owner"></div><div class="form-group"><label>Review / action due</label><input name="due" type="date" value="'+(x.due_at?new Date(x.due_at).toISOString().slice(0,10):'')+'"></div></div><div class="form-group"><label>Evidence and review notes</label><textarea name="evidence" rows="2" maxlength="8000">'+pgEscape(x.evidence_notes)+'</textarea></div><small>Last reviewed: '+pgDate(x.last_reviewed_at)+'</small><button class="secondary-button small-button" type="submit">Save control</button></form>').join("");
}
async function savePrivacyComplianceControl(event,id){
 event.preventDefault();if(!requireSystemAdminSession())return;
 const f=event.currentTarget,fd=new FormData(f),due=fd.get("due");
 const r=await pgRpc("update_privacy_compliance_control",{p_system_admin_pin:currentSystemAdminPIN,p_control_id:id,p_status:fd.get("status"),p_owner:fd.get("owner"),p_due_at:due?new Date(due+"T23:59:59").toISOString():null,p_evidence_notes:fd.get("evidence")});
 if(r.error||!r.data){alert(r.error?.message||"Control update failed.");return;}
 await showPrivacyComplianceRegister();
}
