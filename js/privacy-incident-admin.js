/* Privacy & GDPR operations: incident casework and compliance register.
   All reads/writes use System Admin PIN-verified RPCs. Monitoring signals are not breach findings. */
let privacyIncidentRows = [];
let privacyComplianceRows = [];
let privacyCurrentIncident = null;

function pgEscape(v) { return String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c])); }
function pgDate(v) { return v ? new Date(v).toLocaleString("en-GB") : "—"; }
function pgRpc(name,args) { return supabaseClient.rpc(name,args); }

async function showPrivacySecurityMonitoring(){
 if(!requireSystemAdminSession())return;
 renderPrivacySuitePage('Security &amp; Privacy Monitoring','DETECT · REVIEW · ESCALATE','Review current alerts, inspect their evidence and retain a searchable outcome history.','monitoring','<div id="psm-content">Loading security signals…</div>');
 const host=document.getElementById("psm-content");if(!host)return;
 const [alerts,dash]=await Promise.all([
  pgRpc("list_privacy_security_alerts",{p_system_admin_pin:currentSystemAdminPIN}),
  pgRpc("get_privacy_gdpr_dashboard",{p_system_admin_pin:currentSystemAdminPIN})
 ]);
 if(!requireSystemAdminSession())return;
 if(alerts.error||!alerts.data||dash.error||!dash.data){host.innerHTML='<p class="pgc-note">Monitoring data could not be loaded. Reopen this area and try again.</p>';return;}
 const rows=alerts.data.alerts||[];window.privacyCurrentAlertRows=rows;
 const d=dash.data,signals=d.recent_security_signals||[];
 const signalFor=x=>signals.filter(s=>s.event_type===x.source_event_type&&s.source_system===x.source_system&&Math.abs(new Date(s.occurred_at).getTime()-new Date(x.first_seen_at).getTime())<120000).slice(0,10);
 const eventMeaning=x=>{const t=String(x.source_event_type||'');if(t==='privacy_monitoring_demo_test')return 'Administrator-requested monitoring demonstration — not evidence of an attack.';if(['pin_verification','parent_pin_verification','personal_pin_login','passkey_login','installation_access_verification'].includes(t))return 'Repeated authentication or access verification failures.';if(t==='personal_data_bundle_accessed')return 'Repeated access to personal-data bundles.';if(t==='user_access_assignments_changed')return 'Multiple user access or role changes.';if(t==='personal_data_erasure_executed')return 'A personal-data erasure action was recorded.';if(t==='system_admin_pin_changed')return 'The System Admin PIN was changed.';if(t==='passkey_registration')return 'A passkey was registered.';return x.summary||'A security event requires review.';};
 const active=rows.filter(x=>['open','acknowledged'].includes(String(x.status||'').toLowerCase()));
 const critical=active.filter(x=>x.severity==='critical').length,high=active.filter(x=>x.severity==='high').length;
 const card=(x,isHistory=false)=>{
  const ev=signalFor(x),status=String(x.status||'open').replaceAll('_',' ');
  const actor=x.actor_reference||ev[0]?.actor_reference||'Not identified';
  const when=pgDate(x.last_seen_at||x.first_seen_at),sev=String(x.severity||'').toUpperCase();
  return '<details class="pgc-card psm-alert-card" style="margin-bottom:10px;padding:0"><summary style="cursor:pointer;list-style:none;padding:15px"><div class="pgc-card-top" style="margin:0"><span class="pgc-icon">'+(x.severity==='critical'?'!':x.severity==='high'?'▲':'•')+'</span><div style="min-width:0;flex:1"><h4>'+pgEscape(x.title)+'</h4><p>'+pgEscape(sev)+' · '+pgEscape(status)+' · Alert #'+Number(x.id)+'</p><p style="margin:5px 0 0">'+pgEscape(eventMeaning(x))+'</p><small style="display:block;margin-top:6px;color:#777">'+pgEscape(actor)+' · '+pgEscape(when)+' · '+Number(x.event_count||0)+' event(s)</small></div><span aria-hidden="true">＋</span></div></summary>'+
  '<div style="padding:0 15px 15px;border-top:1px solid #eee"><p><strong>What triggered it?</strong><br>'+pgEscape(x.source_event_type||'Not recorded')+'</p><p><strong>Source:</strong> '+pgEscape(x.source_system||'Not recorded')+'<br><strong>First seen:</strong> '+pgDate(x.first_seen_at)+'<br><strong>Last seen:</strong> '+pgDate(x.last_seen_at)+'<br><strong>Occurrences:</strong> '+Number(x.event_count||0)+'</p>'+
  (ev.length?'<details class="pgc-note"><summary><strong>View audit evidence ('+ev.length+')</strong></summary>'+ev.map(e=>'<p><strong>Event #'+Number(e.id)+'</strong> · '+pgEscape(e.outcome||'')+' · '+pgDate(e.occurred_at)+'<br>Actor type: '+pgEscape(e.actor_type||'Not recorded')+'<br><pre style="white-space:pre-wrap;overflow-wrap:anywhere;font-size:10px">'+pgEscape(JSON.stringify(e.details??{},null,2))+'</pre></p>').join('')+'</details>':'<p class="pgc-note">Detailed audit evidence is not included in the recent feed. Open the Security Audit Log and search for this alert’s event type and time.</p>')+
  (isHistory?'<p class="pgc-note"><strong>Reviewed by:</strong> '+pgEscape(x.reviewed_by||'Not recorded')+'<br><strong>Outcome recorded:</strong> '+pgDate(x.reviewed_at)+'<br><strong>Reason / review note:</strong> '+pgEscape(x.review_notes||'No reason recorded.')+'</p>':(x.review_notes?'<p class="pgc-note"><strong>Latest review note:</strong> '+pgEscape(x.review_notes)+'</p>':'<p class="pgc-note">No review note recorded.</p>')+
  '<div class="admin-actions"><button class="secondary-button small-button" onclick="event.stopPropagation();reviewPrivacyAlert('+Number(x.id)+',\'acknowledged\')">'+(x.status==='acknowledged'?'Add review note':'Acknowledge')+'</button><button class="primary-button small-button" onclick="event.stopPropagation();createIncidentFromPrivacyAlert('+Number(x.id)+')">Create incident</button><button class="secondary-button small-button" onclick="event.stopPropagation();reviewPrivacyAlert('+Number(x.id)+',\'resolved\')">Close alert</button><button class="secondary-button small-button" onclick="event.stopPropagation();reviewPrivacyAlert('+Number(x.id)+',\'false_positive\')">Mark false positive</button></div>')+'</div></details>';
 };
 host.innerHTML='<div class="ps-stats">'+[[active.length,'Active alerts'],[critical,'Critical'],[high,'High'],[Number(d.open_incidents||0),'Open incidents']].map(([n,l])=>'<div class="ps-stat"><strong>'+n+'</strong><span>'+l+'</span></div>').join('')+'</div>'+
 '<div class="ps-section"><div><h3>Alerts requiring review</h3><p>Open an alert for its evidence and review actions. Closing an alert does not close its linked incident.</p></div><button class="secondary-button small-button" onclick="showPrivacySecurityMonitoring()">↻ Refresh</button></div>'+
 (active.length?'<div class="pgc-list">'+active.map(x=>card(x,false)).join('')+'</div>':'<p class="pgc-note">No active security alerts. Completed alerts remain available in Alert history below.</p>')+
 '<section class="psm-history" style="margin-top:20px"><div class="ps-section"><div><h3>Alert history</h3><p>Resolved and false-positive alerts, with the recorded review decision.</p></div><button class="secondary-button small-button" id="psm-history-toggle" onclick="togglePrivacyAlertHistory()">View history</button></div><div id="psm-history-content" hidden><p class="pgc-note">Loading completed alerts…</p></div></section>'+
 '<div class="pgc-note"><strong>Reminder:</strong> an alert is a prompt to review activity, not proof of an attack or personal-data breach.</div>';
}
async function togglePrivacyAlertHistory(){
 if(!requireSystemAdminSession())return;
 const host=document.getElementById('psm-history-content'),button=document.getElementById('psm-history-toggle');if(!host||!button)return;
 if(!host.hidden){host.hidden=true;button.textContent='View history';return;}
 host.hidden=false;button.textContent='Hide history';host.innerHTML='<p class="pgc-note">Loading completed alerts…</p>';
 const r=await pgRpc('list_privacy_security_alert_history',{p_system_admin_pin:currentSystemAdminPIN});
 if(!requireSystemAdminSession())return;
 if(r.error||!r.data){host.innerHTML='<p class="pgc-note">Alert history could not be loaded. Try again.</p>';return;}
 const rows=r.data.alerts||[];
 host.innerHTML=rows.length?'<div class="pgc-list">'+rows.map(x=>'<details class="pgc-card psm-alert-card" style="margin-bottom:10px;padding:0"><summary style="cursor:pointer;list-style:none;padding:14px"><div class="pgc-card-top" style="margin:0"><span class="pgc-icon">'+(x.status==='false_positive'?'✓':'✓')+'</span><div style="min-width:0;flex:1"><h4>'+pgEscape(x.title)+'</h4><p>'+pgEscape(String(x.severity||'').toUpperCase())+' · '+pgEscape(String(x.status||'').replaceAll('_',' '))+' · Alert #'+Number(x.id)+'</p><small style="color:#777">Reviewed '+pgEscape(pgDate(x.reviewed_at))+' · '+Number(x.event_count||0)+' event(s)</small><small style="display:block;margin-top:5px;color:#626b74;line-height:1.4"><strong>Review:</strong> '+pgEscape(x.review_notes||'No review reason recorded.')+'</small></div><span>＋</span></div></summary><div style="padding:0 14px 14px;border-top:1px solid #eee"><p>'+pgEscape(x.summary||'')+'</p><p><strong>Event:</strong> '+pgEscape(x.source_event_type||'Not recorded')+'<br><strong>Source:</strong> '+pgEscape(x.source_system||'Not recorded')+'<br><strong>First / last seen:</strong> '+pgEscape(pgDate(x.first_seen_at))+' / '+pgEscape(pgDate(x.last_seen_at))+'</p><p class="pgc-note"><strong>Reviewed by:</strong> '+pgEscape(x.reviewed_by||'Not recorded')+'<br><strong>Outcome recorded:</strong> '+pgDate(x.reviewed_at)+'<br><strong>Reason / review note:</strong> '+pgEscape(x.review_notes||'No reason recorded.')+'</p></div></details>').join('')+'</div>':'<p class="pgc-note">No resolved or false-positive alerts have been recorded yet.</p>';
}
async function showPrivacyIncidentManagement(){
 if(!requireSystemAdminSession())return;
 renderPrivacySuitePage('Incident &amp; Breach Response','RECORD · ASSESS · CONTAIN · DECIDE','Manage suspected incidents as cases. Record the facts, assess personal-data impact, document decisions and maintain a chronological evidence trail.','incidents','<div id="pim-content">Loading incident register…</div>');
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
 const prompts={acknowledged:"Add a brief note explaining who is reviewing this alert or what was checked:",resolved:"Record what was checked and why the alert can be closed:",false_positive:"Explain why this alert is considered a false positive:"};
 const note=prompt(prompts[status]||"Add a brief review note:");
 if(note===null)return;
 if(!note.trim()){alert("A review note is required.");return;}
 const r=await pgRpc("update_privacy_security_alert",{p_system_admin_pin:currentSystemAdminPIN,p_alert_id:id,p_status:status,p_reviewed_by:"System Admin",p_review_notes:note.trim()});
 if(r.error||!r.data){alert(r.error?.message||"Alert could not be updated.");return;}
 await showPrivacySecurityMonitoring();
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
  const field=(label,control)=>'<div class="form-group"><label>'+label+'</label>'+control+'</div>';
  const module=(title,description,body,open=false)=>'<details class="pgc-form-module"'+(open?' open':'')+'><summary><span><strong>'+title+'</strong><small>'+description+'</small></span><span aria-hidden="true">⌄</span></summary><div class="pgc-form-module-body">'+body+'</div></details>';
  const incidentBasics =
    field('Incident title','<input id="pi-title" required minlength="5" maxlength="180" value="'+v("title")+'" placeholder="Brief description of the incident">')+
    field('What happened? (avoid unnecessary personal data)','<textarea id="pi-description" rows="3" maxlength="8000">'+v("description")+'</textarea>')+
    '<div class="pgc-grid">'+
    field('Status','<select id="pi-status">'+opts([["open","Open"],["investigating","Investigating"],["contained","Contained"],["awaiting_decision","Awaiting decision"],["closed","Closed"]],x.status||"open")+'</select>')+
    field('Severity','<select id="pi-severity">'+opts([["low","Low"],["medium","Medium"],["high","High"],["critical","Critical"]],x.severity||"medium")+'</select>')+
    field('Discovered at','<input id="pi-discovered" type="datetime-local" value="'+dateLocal(x.discovered_at||new Date())+'">')+
    field('Club awareness time (starts 72h assessment)','<input id="pi-awareness" type="datetime-local" value="'+dateLocal(x.awareness_at)+'">')+'</div>';
  const assessment =
    '<div class="pgc-grid">'+
    field('Personal data assessment','<select id="pi-assessment">'+opts([["not_assessed","Not assessed"],["not_a_breach","Not a personal data breach"],["personal_data_breach","Personal data breach"]],x.breach_assessment||"not_assessed")+'</select>')+
    field('People potentially affected','<input id="pi-people" type="number" min="0" step="1" value="'+v("affected_people_count")+'" placeholder="Unknown? Leave blank">')+
    '</div><div class="pgc-grid"><label class="pgc-card"><span><input type="checkbox" id="pi-special" '+(x.special_category_data?'checked':'')+'> Special-category data may be involved</span><small>For example, health information.</small></label><label class="pgc-card"><span><input type="checkbox" id="pi-children" '+(x.children_data?'checked':'')+'> Children’s data may be involved</span><small>Consider the nature and likely impact of the data.</small></label><label class="pgc-card"><span><input type="checkbox" id="pi-risk" '+(x.likely_high_risk?'checked':'')+'> Potential high risk to individuals</span><small>Requires documented assessment.</small></label></div>';
  const decisions =
    '<div class="pgc-grid">'+
    field('ICO decision','<select id="pi-ico">'+opts([["pending","Pending assessment"],["not_required","Not required — reason recorded"],["required","Required"]],x.ico_decision||"pending")+'</select>')+
    field('ICO notified at (if required)','<input id="pi-ico-date" type="datetime-local" value="'+dateLocal(x.ico_notified_at)+'">')+
    field('Individual notification decision','<select id="pi-individuals">'+opts([["pending","Pending assessment"],["not_required","Not required — reason recorded"],["required","Required"]],x.individuals_decision||"pending")+'</select>')+
    field('Individuals notified at (if required)','<input id="pi-individuals-date" type="datetime-local" value="'+dateLocal(x.individuals_notified_at)+'">')+'</div>'+
    field('Assessment, rationale and notification decision','<textarea id="pi-decision" rows="4" maxlength="8000">'+v("decision_notes")+'</textarea>');
  const response =
    field('Case owner','<input id="pi-owner" maxlength="160" value="'+v("owner")+'" placeholder="Responsible person">')+
    field('Containment actions and current position','<textarea id="pi-containment" rows="3" maxlength="8000">'+v("containment_notes")+'</textarea>');
  renderPrivacySuitePage('Incident case','CASE MANAGEMENT · EVIDENCE','Update the incident record and maintain its timeline.','','<button class="back-button" onclick="showPrivacyIncidentManagement()">← Incident register</button><div class="pgc-hero"><span class="pgc-kicker">CASE '+v("incident_ref","NEW")+'</span><h2>'+(x.id?'Incident assessment':'Record suspected incident')+'</h2><p>Capture facts, response actions and the decision trail. Do not enter unnecessary personal or medical details here.</p></div>'+
  '<style>.pgc-form-modules{display:grid;gap:10px}.pgc-form-module{border:1px solid #e2e2e2;border-radius:11px;background:#fff;overflow:hidden}.pgc-form-module>summary{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:13px 15px;cursor:pointer;list-style:none}.pgc-form-module>summary::-webkit-details-marker{display:none}.pgc-form-module>summary span:first-child{display:grid;gap:4px}.pgc-form-module>summary strong{font-size:13px;color:#222}.pgc-form-module>summary small{font-size:11px;color:#777}.pgc-form-module[open]>summary{border-bottom:1px solid #e8e8e8;background:#fafafa}.pgc-form-module-body{display:grid;gap:11px;padding:14px}.pgc-form-save{position:sticky;bottom:8px;z-index:2;padding:10px;border:1px solid #e5e5e5;border-radius:11px;background:rgba(255,255,255,.97);box-shadow:0 3px 14px rgba(0,0,0,.08)}.pgc-form-save button{width:100%}</style>'+
  '<form id="privacy-incident-form" class="pgc-wrap" onsubmit="savePrivacyIncident(event)"><div class="pgc-form-modules">'+
  module('Incident details','Description, status and key dates',incidentBasics,true)+
  module('Impact assessment','Data types, people affected and potential risk',assessment)+
  module('Decisions & notifications','Document the club’s assessment and notification decisions',decisions)+
  module('Response & ownership','Containment actions and accountable owner',response)+
  '</div><div class="pgc-form-save"><button class="primary-button" type="submit">Save incident record</button></div></form>'+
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
 renderPrivacySuitePage('GDPR Compliance Register','ACCOUNTABILITY · OWNERSHIP · EVIDENCE','Track the club’s privacy controls, accountable owners, review dates, actions and evidence. Statuses are internal self-assessments, not a compliance certification.','compliance','<div id="pcr-content">Loading controls…</div>');
 const r=await pgRpc("list_privacy_compliance_register",{p_system_admin_pin:currentSystemAdminPIN});
 if(!requireSystemAdminSession())return;const host=document.getElementById("pcr-content");if(!host)return;
 if(r.error||!r.data){host.textContent="Could not load the compliance register.";return;}privacyComplianceRows=r.data.controls||[];
 host.innerHTML='<div class="pgc-grid"><article class="pgc-card"><div class="pgc-card-top"><span class="pgc-icon">◎</span><h4>Personal Data Management</h4></div><p>Log and track access, erasure, rectification and other individual rights requests.</p><button class="secondary-button small-button" onclick="showPersonalDataManagement()">Open data requests →</button></article><article class="pgc-card"><div class="pgc-card-top"><span class="pgc-icon">▣</span><h4>Retention Holds</h4></div><p>Protect specific records while safeguarding, legal, insurance or incident needs are reviewed.</p><button class="secondary-button small-button" onclick="showRetentionHolds()">Manage holds →</button></article></div>'+'<div class="pgc-stats"><div class="pgc-stat"><strong>'+privacyComplianceRows.length+'</strong><span>Tracked controls</span></div><div class="pgc-stat"><strong>'+privacyComplianceRows.filter(x=>x.status==="evidence_recorded").length+'</strong><span>Evidence recorded</span></div><div class="pgc-stat"><strong>'+privacyComplianceRows.filter(x=>x.status==="action_required"||x.status==="needs_review").length+'</strong><span>Need attention</span></div></div>'+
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
 renderPrivacySuitePage('Privacy Governance','PROCESSING · SUPPLIERS · DPIA','Maintain the record of processing activities, processor assurance, international transfer safeguards and DPIA screening in one governed workspace.','governance','<div class="pgc-grid"><button class="secondary-button" onclick="showPrivacyGovernanceTab(\'processing\')">Processing inventory</button><button class="secondary-button" onclick="showPrivacyGovernanceTab(\'processors\')">Processor register</button><button class="secondary-button" onclick="showPrivacyGovernanceTab(\'dpias\')">DPIA register</button></div><div id="pgv-content" style="margin-top:14px">Loading governance registers…</div>');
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
  const detail=tab==="processing"
   ? '<br><strong>People:</strong> '+pgEscape(x.data_subjects||"Not recorded")+'<br><strong>Data:</strong> '+pgEscape(x.data_categories||"Not recorded")+'<br><strong>Lawful basis:</strong> '+pgEscape(x.lawful_basis||"Not recorded")+'<br><strong>Systems:</strong> '+pgEscape(x.systems||"Not recorded")+'<br><strong>Retention:</strong> '+pgEscape(x.retention_rule||"Not recorded")
   : tab==="processors"
   ? '<br><strong>Service:</strong> '+pgEscape(x.service_description||"Not recorded")+'<br><strong>Data location:</strong> '+pgEscape(x.data_location||"Not recorded")+'<br><strong>Data shared:</strong> '+pgEscape(x.data_categories||"Not recorded")+'<br><strong>Sub-processors:</strong> '+pgEscape(x.subprocessor_notes||"Not recorded")+'<br><strong>International transfer:</strong> '+(x.international_transfer?"Yes":"No / not recorded")+'<br><strong>Safeguards:</strong> '+pgEscape(x.transfer_safeguards||"Not recorded")
   : '<br><strong>Screened:</strong> '+pgDate(x.screening_date)+'<br><strong>Risk factors:</strong> '+pgEscape(x.high_risk_factors||"Not recorded")+'<br><strong>Risk measures:</strong> '+pgEscape(x.measures||"Not recorded")+'<br><strong>Residual risk:</strong> '+pgEscape(x.residual_risk||"Not recorded");
  return '<article class="pgc-card"><div class="pgc-card-top"><span class="pgc-icon">'+(tab==="processing"?"▤":tab==="processors"?"⇄":"◈")+'</span><h4>'+pgEscape(label)+'</h4></div><p>'+pgEscape(sub)+detail+'<br><strong>Owner:</strong> '+pgEscape(x.owner||"Unassigned")+'<br><strong>Review due:</strong> '+pgDate(x.review_due_at)+'</p><button class="secondary-button small-button" data-register-tab="'+tab+'" data-register-id="'+Number(x.id)+'" onclick="editPrivacyGovernanceRecord(this.dataset.registerTab,Number(this.dataset.registerId))">Review / edit →</button></article>';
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
  const module=(name,description,content,open=false)=>'<details class="pgc-form-module"'+(open?' open':'')+'><summary><span><strong>'+name+'</strong><small>'+description+'</small></span><span aria-hidden="true">⌄</span></summary><div class="pgc-form-module-body">'+content+'</div></details>';
  let modules="";
  if(tab==="processing"){
    modules=module("Activity overview","Purpose, owner and review status",field("Unique activity key","processing_key",x.processing_key||"","text",true)+field("Processing purpose","purpose",x.purpose||"","text",true)+'<div class="pgc-grid">'+field("Owner","owner",x.owner)+field("Review due","due",x.review_due_at?new Date(x.review_due_at).toISOString().slice(0,10):"","date")+sel("Status","status",[["needs_review","Needs review"],["in_progress","In progress"],["reviewed","Reviewed"],["action_required","Action required"]],x.status||"needs_review")+'</div>',true)+
    module("People and data","Data subjects, categories and special-category data",area("Data subjects","data_subjects",x.data_subjects)+area("Data categories","data_categories",x.data_categories)+'<label class="pgc-card"><span><input name="special" type="checkbox" '+(x.special_category_data?'checked':'')+'> Special-category data involved</span></label>')+
    module("Use and sharing","Lawful basis, recipients, retention and systems",field("Lawful basis","lawful_basis",x.lawful_basis)+field("Article 9 condition (if special category)","article9_condition",x.article9_condition)+area("Recipients / sharing","recipients",x.recipients)+area("Retention rule","retention_rule",x.retention_rule)+area("Systems used","systems",x.systems))+
    module("Evidence","Supporting evidence and review notes",area("Evidence / notes","evidence_notes",x.evidence_notes));
  } else if(tab==="processors"){
    modules=module("Supplier and service","Who provides the service and where data is held",field("Processor / supplier name","processor_name",x.processor_name||"","text",true)+area("Service provided","service_description",x.service_description)+field("Data location","data_location",x.data_location)+'<div class="pgc-grid">'+field("Owner","owner",x.owner)+field("Review due","due",x.review_due_at?new Date(x.review_due_at).toISOString().slice(0,10):"","date")+'</div>',true)+
    module("Data sharing and transfers","Data categories, sub-processors and international transfers",area("Data categories shared","data_categories",x.data_categories)+area("Sub-processors","subprocessor_notes",x.subprocessor_notes)+'<label class="pgc-card"><span><input name="international" type="checkbox" '+(x.international_transfer?'checked':'')+'> International transfer involved</span></label>'+area("Transfer mechanism / safeguards","transfer_safeguards",x.transfer_safeguards))+
    module("Contract and security","Review the contract and supplier security position",sel("Article 28 / contract status","contract_status",[["needs_review","Needs review"],["in_place","In place"],["not_required","Not required"],["expired","Expired"]],x.contract_status||"needs_review")+sel("Security review","security_review_status",[["needs_review","Needs review"],["in_progress","In progress"],["approved","Approved"],["action_required","Action required"]],x.security_review_status||"needs_review")+area("Evidence / notes","evidence_notes",x.evidence_notes));
  } else {
    modules=module("Screening details","Identify the activity and screening outcome",field("Assessment reference","assessment_ref",x.assessment_ref||"","text",true)+field("Processing activity","processing_activity",x.processing_activity||"","text",true)+'<div class="pgc-grid">'+field("Screening date","screening_date",x.screening_date||new Date().toISOString().slice(0,10),"date")+sel("Screening outcome","screening_outcome",[["screening_required","Screening required"],["dpia_required","DPIA required"],["dpia_not_required","DPIA not required"],["completed","DPIA completed"]],x.screening_outcome||"screening_required")+'</div>',true)+
    module("Risk and consultation","Factors considered and consultation decisions",area("High-risk factors considered","high_risk_factors",x.high_risk_factors)+'<label class="pgc-card"><span><input name="consultation" type="checkbox" '+(x.consultation_required?'checked':'')+'> Prior consultation required / considered</span></label>'+area("Consultation notes","consultation_notes",x.consultation_notes))+
    module("Measures and evidence","Mitigation, residual risk and accountable review",area("Measures to address risks","measures",x.measures)+area("Residual risk","residual_risk",x.residual_risk)+'<div class="pgc-grid">'+field("Owner","owner",x.owner)+field("Review due","review_due_at",x.review_due_at||"","date")+'</div>'+area("Evidence / rationale","evidence_notes",x.evidence_notes));
  }
  host.innerHTML='<style>.pgv-form-modules{display:grid;gap:10px}.pgv-form-modules .pgc-form-module{border:1px solid #e2e2e2;border-radius:11px;background:#fff;overflow:hidden}.pgv-form-modules .pgc-form-module>summary{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:13px 15px;cursor:pointer;list-style:none}.pgv-form-modules .pgc-form-module>summary::-webkit-details-marker{display:none}.pgv-form-modules .pgc-form-module>summary span:first-child{display:grid;gap:4px}.pgv-form-modules .pgc-form-module>summary strong{font-size:13px;color:#222}.pgv-form-modules .pgc-form-module>summary small{font-size:11px;color:#777}.pgv-form-modules .pgc-form-module[open]>summary{border-bottom:1px solid #e8e8e8;background:#fafafa}.pgv-form-modules .pgc-form-module-body{display:grid;gap:11px;padding:14px}.pgv-form-save{position:sticky;bottom:8px;z-index:2;padding:10px;border:1px solid #e5e5e5;border-radius:11px;background:rgba(255,255,255,.97);box-shadow:0 3px 14px rgba(0,0,0,.08)}.pgv-form-save button{width:100%}</style><div class="pgc-card"><button class="back-button" onclick="showPrivacyGovernanceTab(\''+tab+'\')">← Back to '+title+'</button><h3>'+(id?'Review':'Add')+' '+(tab==="processing"?"processing activity":tab==="processors"?"processor":"DPIA screening")+'</h3><form id="pgv-record-form" onsubmit="savePrivacyGovernanceRecord(event,\''+tab+'\','+(id||"null")+')"><div class="pgv-form-modules">'+modules+'</div><div class="pgv-form-save"><button class="primary-button" type="submit">Save record</button></div></form></div>';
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
