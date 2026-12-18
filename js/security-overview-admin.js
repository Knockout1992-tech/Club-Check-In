/* System Admin assurance + idea register */
let systemAdminAssuranceData = null;
let systemAdminIdeaEditingId = null;
const SYSTEM_ADMIN_FEATURE_CONTEXT = "Club Check-In PWA for Rushden & Higham RUFC. Static JavaScript PWA hosted on GitHub/Cloudflare Pages with Supabase project muxxlewtqhpckhoqeinn. Source repository Knockout1992-tech/Club-Check-In; production mirror Club-Match-Availability/club-check-in. Reuse existing System Admin session, currentSystemAdminPIN, requireSystemAdminSession(), supabaseClient, escapeHTML(), appAlert() and appConfirm(). Never invent parallel authentication. Never expose service-role keys, PINs, hashes, tokens or secrets. Use feature branches and PRs, migrations, tests and deployment verification. Preserve working functionality; do not alter auth, RLS, JWT, retention or production data without justified review. Accepted gaps: database backup/restore not proven; club approval pending; 3+ parent family unlink unsupported; club-issued parent invitation and stronger identity verification parked; passkey failed-attempt concurrency improvement. Parent self-registration is intentional.";
function renderSystemAdminAssurancePanel() {
 return '<section data-system-admin-panel="assurance" hidden class="system-admin-section"><div id="system-admin-assurance-content"><p class="subtitle">Open Assurance to run checks.</p></div></section>';
}
async function loadSystemAdminAssurance() {
 if (!requireSystemAdminSession()) return;
 const host=document.getElementById("system-admin-assurance-content");
 if(host) host.textContent="Running database checks…";
 const {data,error}=await supabaseClient.rpc("get_system_admin_assurance",{p_system_admin_pin:currentSystemAdminPIN});
 if(error||!data){if(host)host.textContent="Checks failed. Verify your System Admin session and retry.";console.error(error);return;}
 systemAdminAssuranceData=data; renderSystemAdminAssurance();
}
function renderSystemAdminAssurance() {
 const h=document.getElementById("system-admin-assurance-content"); if(!h||!systemAdminAssuranceData)return;
 const d=systemAdminAssuranceData.database||{};
 const metric=(name,value,ok,detail)=>'<article class="sa-metric"><strong>'+escapeHTML(String(value))+'</strong><b>'+(ok?'PASS':'REVIEW')+'</b><span>'+escapeHTML(name)+'</span><p>'+escapeHTML(detail)+'</p></article>';
 const metrics=[
 metric("Public tables",d.public_tables??"—",true,"Public schema table count."),
 metric("Tables without RLS",d.tables_without_rls??"—",Number(d.tables_without_rls)===0,"Automated database catalogue check."),
 metric("Anon table grants",d.anon_table_grants??"—",false,"Includes intentionally public read-only data; not a vulnerability count."),
 metric("Definer functions without explicit search_path",d.definer_without_explicit_search_path??"—",Number(d.definer_without_explicit_search_path)===0,"Automated catalogue check."),
 metric("Anon-executable definer functions",d.anon_executable_definer_functions??"—",false,"Inventory only; each routine needs individual authorization review.")
 ].join("");
 const knownGaps=[...(systemAdminAssuranceData.known_gaps||[]),{title:"Family unlink with three or more parents",status:"accepted_gap",detail:"Current family unlink behaviour does not fully split or reassign ownership for families with more than two linked parents."},{title:"Passkey failed-attempt concurrency",status:"improvement",detail:"Failed-attempt counting can be made more robust under concurrent requests; this is a reliability improvement, not a confirmed authentication bypass."}];
 const gaps=knownGaps.map(g=>'<article class="sa-gap"><strong>'+escapeHTML(g.title)+'</strong><b>'+escapeHTML(g.status.replace("_"," ").toUpperCase())+'</b><p>'+escapeHTML(g.detail)+'</p></article>').join("");
 const ideas=systemAdminAssuranceData.ideas||[];
 const counts={total:ideas.length,parked:ideas.filter(x=>x.status==="parked").length,active:ideas.filter(x=>["ready","in_progress"].includes(x.status)).length,completed:ideas.filter(x=>x.status==="completed").length};
 const rows=ideas.map(i=>'<div class="sa-idea" data-sa-status="'+escapeHTML(i.status)+'" data-sa-search="'+escapeHTML([i.title,i.description,i.category,i.status,i.priority,i.rationale,i.requirements,i.constraints,i.dependencies].join(" ").toLowerCase())+'"><input type="checkbox" class="sa-idea-select" aria-label="Select '+escapeHTML(i.title)+' for feature brief" value="'+i.id+'"><span><strong>'+escapeHTML(i.title)+'</strong><small>'+escapeHTML(i.category+" · "+i.status+" · "+i.priority)+'</small><span>'+escapeHTML(i.description||"")+'</span></span><button type="button" onclick="editSystemAdminIdea('+i.id+')">Edit</button></div>').join("");
 h.innerHTML='<style>.sa-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:9px}.sa-metric,.sa-gap,.sa-idea{border:1px solid var(--border,#ddd);border-radius:10px;padding:12px;margin:8px 0}.sa-metric{display:grid;gap:5px}.sa-metric strong{font-size:21px}.sa-metric b{font-size:10px}.sa-metric p,.sa-gap p,.sa-idea small{font-size:12px;opacity:.7}.sa-idea{display:flex;gap:10px;align-items:center}.sa-idea>span{flex:1;display:grid;gap:4px}.sa-form{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:9px}.sa-form label{display:grid;gap:5px;font-size:12px}.sa-form input,.sa-form textarea,.sa-form select{width:100%;box-sizing:border-box;padding:9px;border:1px solid var(--border,#ccc);border-radius:8px;background:var(--card,#fff);color:inherit}.sa-wide{grid-column:1/-1}.sa-actions{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}.sa-actions button{flex:1}</style><h3>Security overview</h3><p>Database catalogue checks run when this tab is opened or refreshed. This is not a continuous external infrastructure monitor.</p><p><strong>Last checked:</strong> '+escapeHTML(new Date(systemAdminAssuranceData.checked_at).toLocaleString("en-GB"))+'</p><div class="sa-grid">'+metrics+'</div><h4>Checks outside this page</h4><article class="sa-gap"><strong>Edge Function secrets, gateway configuration and Cloudflare deployment</strong><b>NOT VERIFIED HERE</b><p>These require separate platform-side checks; the browser cannot reliably verify their configuration.</p></article><article class="sa-gap"><strong>Backup and isolated restore</strong><b>ACCEPTED GAP</b><p>GitHub protects source code and migrations, not the live Supabase database. A tested data restore is still outstanding.</p></article><h4>Known gaps and external checks</h4>'+gaps+'<div class="sa-actions"><button class="secondary-button" onclick="loadSystemAdminAssurance()">Refresh checks</button><button class="secondary-button" onclick="showSystemAdminIdeaForm()">Add idea / parked item</button></div><h4>Ideas and parked items</h4><div class="sa-grid"><article class="sa-metric"><strong>'+counts.total+'</strong><span>Total ideas</span></article><article class="sa-metric"><strong>'+counts.parked+'</strong><span>Parked</span></article><article class="sa-metric"><strong>'+counts.active+'</strong><span>Ready / in progress</span></article><article class="sa-metric"><strong>'+counts.completed+'</strong><span>Completed</span></article></div><p class="subtitle">Search and filter your register, then select one or more items to bundle into a development brief.</p><div class="sa-form"><label>Search ideas<input id="sa-idea-search" type="search" placeholder="Search title, requirements, limitations…" oninput="filterSystemAdminIdeas()"></label><label>Show status<select id="sa-idea-status-filter" onchange="filterSystemAdminIdeas()"><option value="all">All statuses</option>'+["idea","parked","ready","in_progress","completed","rejected"].map(x=>'<option value="'+x+'">'+x.replace("_"," ")+'</option>').join("")+'</select></label></div><div class="sa-actions"><button class="secondary-button" onclick="selectVisibleSystemAdminIdeas(true)">Select visible</button><button class="secondary-button" onclick="selectVisibleSystemAdminIdeas(false)">Clear selection</button></div><div id="sa-idea-list">'+(rows||'<p class="empty">No ideas recorded yet.</p>')+'</div>+'<div class="sa-actions"><button class="primary-button" onclick="generateSystemAdminIdeaBrief()">Generate selected feature brief</button></div><div id="sa-idea-editor"></div>';
}
function showSystemAdminIdeaForm(id) {
 if(!requireSystemAdminSession())return;
 const item=(systemAdminAssuranceData?.ideas||[]).find(x=>Number(x.id)===Number(id))||{};
 systemAdminIdeaEditingId=id||null;
 const h=document.getElementById("sa-idea-editor");if(!h)return;
 const field=(key,label,value)=>'<label>'+label+'<textarea id="sa-'+key+'" rows="2">'+escapeHTML(value||"")+'</textarea></label>';
 h.innerHTML='<details open class="admin-collapse"><summary>'+(id?'Edit idea':'New idea / parked item')+'</summary><div class="admin-collapse-body"><div class="sa-form"><label class="sa-wide">Title<input id="sa-title" maxlength="160" value="'+escapeHTML(item.title||"")+'"></label>'+field("description","Description",item.description)+'<label>Category<select id="sa-category">'+["feature","security","usability","maintenance","compliance","other"].map(x=>'<option '+((item.category||"feature")===x?'selected':'')+'>'+x+'</option>').join("")+'</select></label><label>Status<select id="sa-status">'+["idea","parked","ready","in_progress","completed","rejected"].map(x=>'<option value="'+x+'" '+((item.status||"parked")===x?'selected':'')+'>'+x+'</option>').join("")+'</select></label><label>Priority<select id="sa-priority">'+["low","normal","high","critical"].map(x=>'<option '+((item.priority||"normal")===x?'selected':'')+'>'+x+'</option>').join("")+'</select></label>'+field("rationale","Why parked / rationale",item.rationale)+field("requirements","Requirements",item.requirements)+field("constraints","Limitations / constraints",item.constraints)+field("dependencies","Dependencies",item.dependencies)+'</div><div class="sa-actions"><button class="primary-button" onclick="saveSystemAdminIdea()">Save item</button><button class="secondary-button" onclick="document.getElementById(\'sa-idea-editor\').innerHTML=\'\'">Cancel</button>'+(id?'<button class="red-button" onclick="deleteSystemAdminIdea('+id+')">Delete</button>':'')+'</div></div></details>';
}
function editSystemAdminIdea(id){showSystemAdminIdeaForm(id);}
async function saveSystemAdminIdea() {
 if(!requireSystemAdminSession())return;
 const v=id=>document.getElementById("sa-"+id)?.value||"";
 const {data,error}=await supabaseClient.rpc("manage_system_admin_idea",{p_system_admin_pin:currentSystemAdminPIN,p_action:"save",p_id:systemAdminIdeaEditingId,p_title:v("title").trim(),p_description:v("description"),p_category:v("category"),p_status:v("status"),p_priority:v("priority"),p_rationale:v("rationale"),p_requirements:v("requirements"),p_constraints:v("constraints"),p_dependencies:v("dependencies")});
 if(error||!data?.success){await appAlert(error?.message||"Could not save idea.","Save failed","warning");return;}
 await loadSystemAdminAssurance();await appAlert("Idea saved.","System Admin","success");
}
async function deleteSystemAdminIdea(id) {
 if(!await appConfirm("Delete this idea permanently?","Delete idea","Delete"))return;
 const {data,error}=await supabaseClient.rpc("manage_system_admin_idea",{p_system_admin_pin:currentSystemAdminPIN,p_action:"delete",p_id:id});
 if(error||!data?.success){await appAlert(error?.message||"Could not delete idea.","Delete failed","warning");return;}
 await loadSystemAdminAssurance();
}
function generateSystemAdminIdeaBrief() {
 const ids=[...document.querySelectorAll(".sa-idea-select:checked")].map(x=>Number(x.value));
 const selected=(systemAdminAssuranceData?.ideas||[]).filter(x=>ids.includes(Number(x.id)));
 if(!selected.length){appAlert("Select at least one idea first.","Nothing selected","warning");return;}
 const prompt=SYSTEM_ADMIN_FEATURE_CONTEXT+"\n\nSelected items:\n"+selected.map((x,i)=>(i+1)+". "+x.title+"\nDescription: "+x.description+"\nStatus/priority: "+x.status+" / "+x.priority+"\nRationale: "+x.rationale+"\nRequirements: "+x.requirements+"\nLimitations: "+x.constraints+"\nDependencies: "+x.dependencies).join("\n\n")+"\n\nInspect the current repository before coding. Implement the smallest safe integrated change, preserve existing behaviour and include tests.";
 const chatUrl="https://chatgpt.com/?q="+encodeURIComponent(prompt);
 if(chatUrl.length<=7000){
  const chatWindow=window.open(chatUrl,"_blank");
  if(chatWindow)chatWindow.opener=null;
  else if(navigator.clipboard?.writeText)navigator.clipboard.writeText(prompt).then(()=>appAlert("Pop-up blocked. The complete brief was copied; open ChatGPT and paste it.","Brief copied","success"));
 } else {
  const chatWindow=window.open("https://chatgpt.com/","_blank");
  if(chatWindow)chatWindow.opener=null;
  if(navigator.clipboard?.writeText)navigator.clipboard.writeText(prompt).then(()=>appAlert("The brief is too large for a launch link. It has been copied; paste it into the new ChatGPT conversation.","Brief copied","success"));
  else appAlert("The brief is too large for a launch link and clipboard access is unavailable. Select fewer ideas and try again.","Brief too large","warning");
 }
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
