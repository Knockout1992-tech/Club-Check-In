/* =========================================================
   SEASON PLANNER — ADMIN
   Protected through Senior-PIN-verified Supabase RPCs.
   ========================================================= */

let seasonPlannerData = null;
let seasonPlannerSeasons = [];
let seasonPlannerAgeFilter = "all";
let seasonPlannerShowPast = false;
let seasonPlannerShowCancelled = false;
let seasonPlannerTypeFilter = "all";
let seasonPlannerCalendarMonth = null;
let seasonPlannerCalendarSelectedDate = null;
let seasonPlannerPage = "home";
let seasonPlannerReturnSection = "overview";
let seasonPlannerOpenedFromDashboard = false;
let seasonPlannerAvailabilityReturnToDashboard = false;
let seasonPlannerEditingEventId = null;
let seasonPlannerSelectedEventId = null;
let seasonPlannerAvailabilityByEvent = new Map();
let seasonPlannerAvailabilityData = null;
let seasonPlannerAvailabilityTimer = null;
let seasonPlannerAvailabilityBusy = false;
let seasonPlannerCoachAvailableByFixture = new Map();
let seasonPlannerCoachCountTimer = null;
let seasonPlannerCoachCountBusy = false;

function spEsc(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({
        "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
    })[c]);
}
function spDate(value) {
    if (!value) return "";
    const p = String(value).slice(0,10).split("-");
    return p.length === 3 ? p[2] + "/" + p[1] + "/" + p[0] : value;
}
function spTime(value) { return value ? String(value).slice(0,5) : ""; }
function spMapsUrl(address) {
    const value=String(address||"").trim();
    if (!value) return "";
    // Venue names are normally entered before the first comma.
    const searchValue=value.split(",")[0].trim() || value;
    return "https://maps.google.com/?q="+encodeURIComponent(searchValue);
}
async function shareSeasonPlannerEventWhatsApp(eventId) {
    const event=(seasonPlannerData?.events||[]).find(x=>Number(x.id)===Number(eventId));
    if(!event) return appAlert("This event could not be found.","Share unavailable","warning");
    const date=new Date(event.event_date+"T12:00:00").toLocaleDateString("en-GB",{
        weekday:"short",day:"numeric",month:"short"
    });
    const venue=String(event.venue||"").trim();
    const notes=String(event.notes||"").trim();
    const fixtureId=Number(seasonPlannerAvailabilityByEvent.get(Number(eventId))||0);
    let availabilityLink=MATCH_AVAILABILITY_URL;
    if(fixtureId) {
        try {
            const result=await matchAdminCall("admin_fixtures",{action:"detail",fixture_id:fixtureId});
            const token=result.fixtures?.[0]?.parent_token;
            if(token) availabilityLink=MATCH_AVAILABILITY_URL+"?fixture="+encodeURIComponent(token);
        } catch(error) {
            console.warn("Unable to retrieve direct parent link for WhatsApp share:",error);
        }
    }
    const lines=[
        "🏉 "+event.title+" – "+date,
        [spTime(event.start_time),spTime(event.end_time)].filter(Boolean).join(" – "),
        venue ? "📍 "+venue : "",
        venue ? "🗺️ "+spMapsUrl(venue) : "",
        notes ? "📝 "+notes : "",
        "Availability: "+availabilityLink
    ].filter(Boolean);
    window.location.href="https://wa.me/?text="+encodeURIComponent(lines.join("\n"));
}
function spToday() { return getTodayKey(); }
function spDay(value) {
    return ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"][Number(value)] || "";
}
function spType(value) {
    return ({training:"Training",match:"Match",holiday:"Holiday",cancelled:"Cancelled",other:"Other event"})[value] || value;
}
function spSenior() {
    if (currentRole === "senior" && currentSeniorPIN) return true;
    appAlert("Only Admin can access the Season Planner.","Access denied","danger");
    return false;
}
async function spRPC(name,args) {
    const {data,error} = await supabaseClient.rpc(name,args);
    if (error) { console.error("Season Planner:",name,error); throw error; }
    return data;
}

function spCoachOrSenior() {
    // Keep the Admin session valid while System Admin temporarily switches
    // into First-Aider Management. The active dashboard role may change,
    // but the verified Admin session remains available.
    if (currentSeniorPIN && Array.isArray(currentUserRoles) && currentUserRoles.includes("admin")) return true;
    if (currentRole === "senior" && currentSeniorPIN) return true;
    if (currentRole === "coach" && currentAccessPIN && Array.isArray(selectedAgeGroups) && selectedAgeGroups.length) return true;
    appAlert("Please log in again and select your age groups.", "Access denied", "danger");
    return false;
}

async function openDashboardEvent(eventId, role) {
    if (!spCoachOrSenior()) return;
    seasonPlannerAvailabilityReturnToDashboard = role === "senior";
    if (role === "senior") {
        seasonPlannerReturnSection = ["overview", "players", "people", "planning"].includes(adminDashboardActiveSection)
            ? adminDashboardActiveSection
            : "overview";
    }
    if ((role === "senior" && currentRole !== "senior") || (role === "coach" && currentRole !== "coach")) return;

    try {
        let data, error;
        if (role === "senior") {
            ({ data, error } = await supabaseClient.rpc("get_season_planner", {
                supplied_code: currentSeniorPIN,
                requested_season_id: null
            }));
        } else {
            ({ data, error } = await supabaseClient.rpc("get_coach_season_planner", {
                supplied_code: currentAccessPIN,
                requested_age_groups: [...(selectedAgeGroups || [])]
            }));
        }
        if (error) throw error;
        seasonPlannerData = data;
        if (!seasonPlannerData?.season) throw new Error("The event could not be loaded.");
        seasonPlannerAvailabilityByEvent = new Map();
        (seasonPlannerData.events || []).forEach(event => {
            if (event.linked_fixture_id) seasonPlannerAvailabilityByEvent.set(Number(event.id), Number(event.linked_fixture_id));
        });

        const event = (seasonPlannerData.events || []).find(item => Number(item.id) === Number(eventId));
        if (!event) throw new Error("This event is no longer available.");

        const requestsAvailability = event.availability_enabled !== false &&
            !["holiday", "cancelled"].includes(String(event.event_type || "").toLowerCase());

        if (requestsAvailability) {
            let fixtureId = Number(event.linked_fixture_id || 0);
            if (!fixtureId && typeof matchAdminCall === "function") {
                const sync = await matchAdminCall("parent_home", { action: "sync_calendar" });
                const link = (sync.calendar_links || []).find(item =>
                    (item.event_ids || []).some(id => Number(id) === Number(event.id))
                );
                fixtureId = Number(link?.fixture_id || 0);
                if (fixtureId) seasonPlannerAvailabilityByEvent.set(Number(event.id), fixtureId);
            }
            if (fixtureId) {
                renderShell('<div class="card season-planner-shell"><h2 id="spPageTitle">Event Availability</h2><div id="spPageDescription" class="subtitle">Loading event responses…</div><div id="seasonPlannerContent">Loading...</div></div>');
                seasonPlannerPage = "availability-review";
                await spReviewAvailability(fixtureId);
                return;
            }
        }

        seasonPlannerSelectedEventId = Number(event.id);
        seasonPlannerPage = "event-detail";
        renderShell('<div class="card season-planner-shell"><h2 id="spPageTitle">Event details</h2><div id="spPageDescription" class="subtitle">Event information</div><div id="seasonPlannerContent"></div></div>');
        renderSeasonPlanner();
    } catch (error) {
        console.error("Dashboard event could not be opened:", error);
        await appAlert(error.message || "Unable to open this event.", "Event unavailable", "danger");
    }
}

function spRenderDashboardEvent(inline=false) {
    const event=(seasonPlannerData?.events||[]).find(item=>Number(item.id)===Number(seasonPlannerSelectedEventId));
    if(!event) return '<div class="sp-empty">This event could not be found.</div>';
    const related=(seasonPlannerData.events||[]).filter(item=>spEventGroupKey(item)===spEventGroupKey(event));
    const groupIds=[...new Set(related.map(item=>String(item.age_group_id)))].sort();
    const allGroupIds=(seasonPlannerData.age_groups||[]).map(g=>String(g.id)).sort();
    const allAgeGroups=allGroupIds.length>0&&groupIds.length===allGroupIds.length&&groupIds.every((id,i)=>id===allGroupIds[i]);
    const groups=allAgeGroups?["All age groups"]:[...new Set(related.map(item=>{const g=(seasonPlannerData.age_groups||[]).find(x=>Number(x.id)===Number(item.age_group_id));return g?(g.display_name||g.age_group):"";}).filter(Boolean))];
    const date=new Date(event.event_date+"T12:00:00").toLocaleDateString("en-GB",{weekday:"long",day:"numeric",month:"long",year:"numeric"});
    const time=[spTime(event.start_time),spTime(event.end_time)].filter(Boolean).join(" – ");
    const venue=String(event.venue||"").trim(),notes=String(event.notes||"").trim(),type=spType(event.event_type);
    const fixtureIds=[...new Set(related.map(item=>seasonPlannerAvailabilityByEvent.get(Number(item.id))).filter(Boolean).map(Number))];
    const future=event.event_date>spToday(),isMatch=event.event_type==="match";
    const location=event.match_location==="away"?"AWAY FIXTURE":"HOME FIXTURE";
    const actions=[];
    if(future) actions.push('<button class="secondary-button" onclick="editSeasonPlannerEvent('+Number(event.id)+')">Change Event</button>');
    if(fixtureIds.length) {
        actions.push('<button class="secondary-button" onclick="spReviewAvailability('+fixtureIds[0]+')">Review Availability</button>');
        actions.push('<button class="secondary-button" onclick="copyMatchFixtureLink('+fixtureIds[0]+')">Copy Fixture Link</button>');
    }
    if(future) actions.push('<button class="secondary-button" onclick="shareSeasonPlannerEventWhatsApp('+Number(event.id)+')">Share via WhatsApp</button>');
    return (inline||currentRole==="coach"?'':'<div class="sp-event-detail-toolbar"><button class="secondary-button" onclick="spSetPage(\'calendar\')">← Back to Calendar</button></div>')+'<section class="sp-form-panel sp-calendar-event-detail"><span class="sp-section-kicker">'+(isMatch?location:spEsc(type).toUpperCase())+'</span><h3>'+spEsc(event.title||type)+'</h3><div class="sp-event-meta">'+spEsc(date)+'</div>'+
        (time?'<p><strong>Time:</strong> '+spEsc(time)+'</p>':'')+
        (groups.length?'<p><strong>Age groups:</strong> '+spEsc(groups.join(" · "))+'</p>':'')+
        (venue?'<p><strong>Venue:</strong> '+spEsc(venue)+' · <a href="'+spEsc(spMapsUrl(venue))+'" target="_blank" rel="noopener">Directions</a></p>':'')+
        (notes?'<p><strong>Notes:</strong><br>'+spEsc(notes)+'</p>':'')+
        (event.event_date<spToday()?'<span class="sp-locked-tag">Past event · locked</span>':'')+
        (actions.length?'<div class="sp-calendar-detail-actions">'+actions.join("")+'</div>':'')+'</section>';
}

window.openDashboardEvent = openDashboardEvent;

async function showCoachSeasonPlanner(fromDashboard = false) {
    if (!spCoachOrSenior()) return;
    seasonPlannerOpenedFromDashboard = fromDashboard === true;
    // Coming Up is opened from the Coach Home tab. Keep Home selected so the
    // persistent navigation itself is the single, direct return to dashboard.
    // Opening Fixtures from the persistent nav continues to select Fixtures.
    if (currentRole === "coach" && !seasonPlannerOpenedFromDashboard) setCoachNavTab("fixtures");
    seasonPlannerPage = "calendar";
    seasonPlannerAgeFilter = "all";
    renderShell('<div class="card season-planner-shell"><div id="seasonPlannerContent">Loading...</div></div>');
    await loadCoachSeasonPlanner();
}

async function loadCoachSeasonPlanner() {
    if (!spCoachOrSenior()) return;
    const root = document.getElementById("seasonPlannerContent");
    if (!root) return;
    root.innerHTML = "Loading...";
    try {
        const { data, error } = await supabaseClient.rpc("get_coach_season_planner", {
            supplied_code: currentAccessPIN,
            requested_age_groups: [...(selectedAgeGroups || [])]
        });
        if (error) throw error;
        seasonPlannerData = data;
        if (!seasonPlannerData?.season) throw new Error("Unable to load the calendar for your selected age groups.");
        seasonPlannerAvailabilityByEvent = new Map();
        (seasonPlannerData.events || []).forEach(event => { if (event.linked_fixture_id) seasonPlannerAvailabilityByEvent.set(Number(event.id), Number(event.linked_fixture_id)); });
        seasonPlannerPage = "calendar";
        renderSeasonPlanner();
        spStartCoachAvailabilityCounts();
    } catch (e) {
        root.innerHTML = '<div class="info-box">Unable to load the Coach Calendar.<br>' + spEsc(e.message || "Please try again.") + '</div><button class="primary-button" onclick="loadCoachSeasonPlanner()">Retry</button>';
    }
}

async function showSeasonPlanner(fromDashboard = false) {
    if (!spSenior()) return;
    seasonPlannerOpenedFromDashboard = fromDashboard === true;
    seasonPlannerAvailabilityReturnToDashboard = false;
    seasonPlannerReturnSection = ["overview", "players", "people", "planning"].includes(adminDashboardActiveSection)
        ? adminDashboardActiveSection
        : "overview";
    seasonPlannerPage = "home";
    renderShell(`
        <div class="card season-planner-shell">
            <button id="spHeaderBack" class="back-button" onclick="returnToAdminDashboard(seasonPlannerReturnSection)">← Back</button>
            <div id="seasonPlannerContent">Loading...</div>
        </div>`);
    await loadSeasonPlanner();
}

// Explicitly expose the entry point used by the Senior Dashboard's inline button.
window.showSeasonPlanner = showSeasonPlanner;

async function spLoadSeasonOptions() {
    try {
        // Season end dates live in season_planner_periods, not public.seasons.
        const [seasonResult, periodResult] = await Promise.all([
            supabaseClient.from("seasons")
                .select("id,season_name,is_current,start_date")
                .order("start_date", { ascending: true }),
            supabaseClient.from("season_planner_periods")
                .select("season_id,start_date,end_date")
        ]);
        if (seasonResult.error) throw seasonResult.error;
        if (periodResult.error) throw periodResult.error;
        const periods = new Map((periodResult.data || []).map(p => [Number(p.season_id), p]));
        seasonPlannerSeasons = (seasonResult.data || []).map(s => {
            const period = periods.get(Number(s.id));
            return {
                ...s,
                is_current: s.is_current === true || s.is_current === "true" || s.is_current === 1,
                start_date: period?.start_date || s.start_date || "",
                end_date: period?.end_date || ""
            };
        });
        const currentSeason = seasonPlannerSeasons.find(x => x.is_current);
        const currentStart = currentSeason?.start_date || new Date().toISOString().slice(0,10);
        seasonPlannerSeasons.sort((a,b) => {
            const rank = x => x.is_current ? 0 : (String(x.start_date || "") > currentStart ? 1 : 2);
            const rankDiff = rank(a) - rank(b);
            if (rankDiff) return rankDiff;
            return rank(a) === 1
                ? String(a.start_date || "").localeCompare(String(b.start_date || ""))
                : String(b.start_date || "").localeCompare(String(a.start_date || ""));
        });
    } catch (error) {
        seasonPlannerSeasons = [];
        console.warn("Unable to load season choices:", error);
        window.clubCheckInDiagnostics?.error("Season options load failed", error);
    }
}
function spToggleSeasonMenu() {
    const menu=document.getElementById("spSeasonMenu");
    const trigger=document.getElementById("spSeasonTrigger");
    if(!menu||!trigger) {
        window.clubCheckInDiagnostics?.error("Season picker","Menu or trigger element missing");
        return;
    }
    const opening=menu.hidden;
    menu.hidden=!opening;
    trigger.setAttribute("aria-expanded",String(opening));
    if(opening) {
        const rect=trigger.getBoundingClientRect();
        const width=Math.min(260,window.innerWidth-24);
        const left=Math.max(12,Math.min(rect.left,window.innerWidth-width-12));
        menu.style.position="fixed";
        menu.style.top=Math.round(rect.bottom+8)+"px";
        menu.style.left=Math.round(left)+"px";
        menu.style.width=width+"px";
        menu.style.zIndex="2147483645";
        window.clubCheckInDiagnostics?.info("Season picker menu positioned",{top:menu.style.top,left:menu.style.left,width:menu.style.width,viewport:{width:window.innerWidth,height:window.innerHeight}});
    }
    window.clubCheckInDiagnostics?.info("Season picker",opening?"Menu opened":"Menu closed");
}
function spCloseSeasonMenu() {
    const menu=document.getElementById("spSeasonMenu");
    const trigger=document.getElementById("spSeasonTrigger");
    if(menu) menu.hidden=true;
    if(trigger) trigger.setAttribute("aria-expanded","false");
}
async function spSwitchSeason(seasonId) {
    const id = Number(seasonId);
    window.clubCheckInDiagnostics?.section("SEASON SWITCH");
    window.clubCheckInDiagnostics?.info("Selected season ID:",seasonId,"parsed:",id);
    if (!Number.isInteger(id) || id <= 0) {
        window.clubCheckInDiagnostics?.error("Season picker","Invalid season ID",seasonId);
        return;
    }
    spCloseSeasonMenu();
    await loadSeasonPlanner(id, true);
}

if (!window.__seasonPickerDelegationInstalled) {
    window.__seasonPickerDelegationInstalled = true;
    document.addEventListener("click", function(event) {
        const option=event.target.closest("[data-season-id]");
        if(option) {
            event.preventDefault(); event.stopPropagation();
            window.clubCheckInDiagnostics?.info("Season option clicked",option.dataset.seasonId,option.textContent.trim());
            spSwitchSeason(option.dataset.seasonId);
            return;
        }
        const trigger=event.target.closest("[data-season-menu-trigger]");
        if(trigger) {
            event.preventDefault(); event.stopPropagation();
            spToggleSeasonMenu();
            return;
        }
        const menu=document.getElementById("spSeasonMenu");
        const picker=document.querySelector(".sp-season-picker");
        if(menu&&!menu.hidden&&picker&&!picker.contains(event.target)) spCloseSeasonMenu();
    });
}

// Explicitly expose inline-handler entry points (also works if script loading changes).
window.spToggleSeasonMenu = spToggleSeasonMenu;
window.spCloseSeasonMenu = spCloseSeasonMenu;
window.spSwitchSeason = spSwitchSeason;

async function loadSeasonPlanner(requestedSeasonId = null, skipBackgroundSync = false) {
    if (!spSenior()) return;
    const root = document.getElementById("seasonPlannerContent");
    if (!root) return;
    root.innerHTML = "Loading...";
    try {
        window.clubCheckInDiagnostics?.info("Season RPC request","get_season_planner",{requested_season_id:requestedSeasonId});
        seasonPlannerData = await spRPC("get_season_planner",{
            supplied_code:currentSeniorPIN, requested_season_id:requestedSeasonId
        });
        window.clubCheckInDiagnostics?.info("Season RPC response",{season:seasonPlannerData?.season,events:seasonPlannerData?.events?.length});
        await spLoadSeasonOptions();
        if (!seasonPlannerData || !seasonPlannerData.season) throw new Error("Unable to load the current season. Check Admin access and the current season setting.");
        seasonPlannerAvailabilityByEvent = new Map();
        (seasonPlannerData.events || []).forEach(event => {
            if (event.linked_fixture_id) {
                seasonPlannerAvailabilityByEvent.set(Number(event.id), Number(event.linked_fixture_id));
            }
        });
        seasonPlannerAgeFilter = "all";
        renderSeasonPlanner();

        // Only synchronise missing links, and never make the initial planner render wait for it.
        const needsSync = (seasonPlannerData.events || []).some(event =>
            event.event_date >= spToday() &&
            event.availability_enabled === true &&
            !["holiday", "cancelled"].includes(event.event_type) &&
            !event.linked_fixture_id
        );
        if (!skipBackgroundSync && needsSync && typeof matchAdminCall === "function") {
            matchAdminCall("parent_home", { action: "sync_calendar" })
                .then(result => {
                    (result.calendar_links || []).forEach(link => {
                        (link.event_ids || []).forEach(id =>
                            seasonPlannerAvailabilityByEvent.set(Number(id), Number(link.fixture_id))
                        );
                    });
                    if (seasonPlannerPage === "calendar") renderSeasonPlanner();
                })
                .catch(error => console.warn("Background calendar availability sync failed:", error));
        }
    } catch(e) {
        window.clubCheckInDiagnostics?.error("Season switch/load failed",e);
        root.innerHTML = `<div class="info-box">Unable to load Season Planner.<br>${spEsc(e.message)}</div><button class="primary-button" onclick="loadSeasonPlanner()">Retry</button>`;
    }
}

function spSetPage(page) {
    if (page !== "availability-review") spStopAvailabilityRefresh();
    if (page !== "calendar") spStopCoachAvailabilityCounts();
    seasonPlannerPage = page;
    renderSeasonPlanner();
    if (page === "calendar" && currentRole === "coach") spStartCoachAvailabilityCounts();
}
function spBackHome() {
    return "";
}
function spAgeNames(x) {
    if (x.applies_to_all) return "All age groups";
    const names=(x.age_group_ids||[]).map(g=>g.display_name||g.age_group).filter(Boolean);
    return names.length ? names.join(", ") : (x.display_name||x.age_group||"Age group");
}
function spEventCategory(value, matchLocation) {
    if (value === "match") return matchLocation === "away" ? "match-away" : "match-home";
    return ({training:"training",holiday:"holiday",other:"event",cancelled:"cancelled"})[value] || "event";
}
function spTypeBadge(value, matchLocation) {
    const category=spEventCategory(value, matchLocation);
    return '<span class="sp-type-badge sp-type-' + category + '">' + spEsc(spType(value)) + '</span>';
}
function spEventGroupKey(event){return [event.event_date,event.title,event.event_type,event.event_type==="match"?(event.match_location||"home"):(event.match_location||""),spTime(event.start_time),spTime(event.end_time),event.venue||"",event.notes||"",event.availability_enabled===false?"off":"on"].join("|");}
function spGroupUpcomingEvents(events){const grouped=new Map();events.forEach(event=>{const k=spEventGroupKey(event);if(!grouped.has(k))grouped.set(k,[]);grouped.get(k).push(event);});const allIds=(seasonPlannerData.age_groups||[]).map(g=>String(g.id)).sort();return [...grouped.values()].map(items=>{const ids=[...new Set(items.map(e=>String(e.age_group_id)))].sort(),names=ids.map(id=>{const g=(seasonPlannerData.age_groups||[]).find(x=>String(x.id)===id);return g?(g.display_name||g.age_group):"";}).filter(Boolean),all=allIds.length>0&&ids.length===allIds.length&&ids.every((id,i)=>id===allIds[i]),notes=[...new Set(items.map(e=>(e.notes||"").trim()).filter(Boolean))];return {items,event:items[0],ageLabel:all?"All age groups":names.join(" · "),notes:notes.length===1?notes[0]:""};}).sort((a,b)=>a.event.event_date.localeCompare(b.event.event_date)||String(a.event.start_time||"").localeCompare(String(b.event.start_time||"")));}
function spGetCalendarGroups(options={}) {
    const upcomingOnly=options.upcomingOnly===true;
    const filtered=seasonPlannerData.events.filter(x=>
        (seasonPlannerAgeFilter==="all"||String(x.age_group_id)===String(seasonPlannerAgeFilter)) &&
        (upcomingOnly ? x.event_date>=spToday() && x.event_type!=="cancelled" :
            (seasonPlannerShowPast||x.event_date>=spToday()) &&
            (seasonPlannerShowCancelled||x.event_type!=="cancelled"))
    );
    return spGroupCalendarEvents(filtered);
}
function spRenderHome() {
    const s=seasonPlannerData.season;
    const upcomingGroups=spGetCalendarGroups({upcomingOnly:true});
    const nextDate=upcomingGroups.length?upcomingGroups[0].event.event_date:null;
    const next=nextDate?upcomingGroups.filter(g=>g.event.event_date===nextDate):[];
    const selectedSeason=seasonPlannerSeasons.find(x=>Number(x.id)===Number(s.id));
    const currentSeason=seasonPlannerSeasons.find(x=>x.is_current===true);
    const currentStart=currentSeason?.start_date || new Date().toISOString().slice(0,10);
    const seasonStatus=selectedSeason?.is_current===true?'CURRENT SEASON':(String(selectedSeason?.start_date || '')>currentStart?'PLANNED SEASON':'PREVIOUS SEASON');
    const seasonStatusClass=selectedSeason?.is_current===true?'is-current':(String(selectedSeason?.start_date || '')>currentStart?'is-planned':'is-previous');
    const seasonOptions=seasonPlannerSeasons.map(x=>{
        const start=String(x.start_date||'');
        const category=x.is_current===true?'Current season':(start>currentStart?'Planned season':'Previous season');
        const selected=Number(x.id)===Number(s.id);
        return '<button type="button" class="sp-season-option'+(selected?' is-selected':'')+'" data-season-id="'+Number(x.id)+'"'+(selected?' aria-current="true"':'')+'>'+
            '<span>'+spEsc(x.season_name)+'</span><small>'+category+(selected?' · Viewing':'')+'</small></button>';
    }).join('');
    let html='<section class="sp-page-hero sp-season-hero">'+
        '<div class="sp-season-hero-heading"><h2 id="spPageTitle">Season Planner</h2>'+
        '<div class="sp-season-status '+seasonStatusClass+'">'+seasonStatus+'</div></div>'+
        '<div id="spPageDescription" class="subtitle">Plan training, matches, holidays and age-group events across the season.</div>'+
        '<div class="sp-season-hero-current"><div class="sp-season-picker">'+
        '<button type="button" id="spSeasonTrigger" class="sp-season-name-trigger" aria-label="Change season, currently '+spEsc(s.season_name)+'" aria-expanded="false" aria-controls="spSeasonMenu" data-season-menu-trigger="true">'+
        '<span class="sp-season-name">'+spEsc(s.season_name)+'</span><span class="sp-season-name-chevron" aria-hidden="true">⌄</span></button>'+
        '<div id="spSeasonMenu" class="sp-season-menu" hidden>'+seasonOptions+'</div></div>'+
        '<div class="sp-season-dates">'+(s.start_date&&s.end_date?spDate(s.start_date)+' – '+spDate(s.end_date):'Season dates not set')+
        '</div></div></section>';
    html+='<section class="sp-section sp-next-section"><div class="sp-section-heading"><h3>Up Next</h3>'+
        (nextDate?'<span class="sp-date-chip">'+spDate(nextDate)+'</span>':'')+'</div>';
    if(next.length) {
        html+='<div class="sp-upcoming-list">'+next.map(g=>{
            const e=g.event;
            return '<div class="sp-upcoming-row sp-upcoming-'+spEventCategory(e.event_type,e.match_location)+'">'+
                '<div class="sp-event-content"><div class="sp-event-title">'+spEsc(e.title)+' '+spTypeBadge(e.event_type,e.match_location)+'</div>'+
                '<div class="sp-event-meta">'+spEsc(g.ageLabel)+(e.start_time?' · '+spTime(e.start_time):'')+
                (e.venue?' · '+spEsc(e.venue):'')+'</div>'+
                (g.notes?'<div class="sp-event-meta">'+spEsc(g.notes)+'</div>':'')+'</div></div>';
        }).join('')+'</div>';
    } else html+='<div class="sp-empty">No upcoming events have been scheduled.</div>';
    html+='</section>'+
        '<button type="button" class="sp-season-calendar-launch" onclick="spSetPage(\'calendar\')">'+
        '<span class="sp-season-calendar-icon"><svg viewBox="0 0 48 48" aria-hidden="true"><rect x="6" y="10" width="36" height="32" rx="5" fill="none" stroke="currentColor" stroke-width="2.5"/><path d="M6 19h36M16 6v9M32 6v9" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/><path d="M15 26h5v5h-5zM24 26h5v5h-5zM33 26h3v5h-3zM15 34h5v4h-5zM24 34h5v4h-5z" fill="currentColor" opacity=".78"/></svg></span><span class="sp-season-calendar-copy"><strong>Season Calendar</strong>'+
        '<small>View and manage the full season schedule</small></span><span class="sp-season-calendar-arrow">›</span></button>'+
        '<section class="sp-section sp-admin-support"><div class="sp-section-heading"><h3>Admin support</h3><span class="sp-field-hint">Planning tools</span></div><div class="sp-menu-list">'+
        '<button class="sp-menu-item" onclick="spSetPage(\'schedules\')"><span><strong>Recurring Schedules</strong><small>Manage regular training and match days</small></span><b>›</b></button>'+
        '<button class="sp-menu-item" onclick="spSetPage(\'holidays\')"><span><strong>Holidays & Breaks</strong><small>Manage club closures and time off</small></span><b>›</b></button>'+
        '<button class="sp-menu-item" onclick="spSetPage(\'setup\')"><span><strong>Season Setup</strong><small>Season dates and next season planning</small></span><b>›</b></button>'+
        '</div></section>';
    return html;
}
function spRenderSchedules() {
    const s=seasonPlannerData.season, groups=seasonPlannerData.age_groups;
    const checks=groups.map(g=>'<label class="sp-group-choice"><input type="checkbox" class="spScheduleGroup" value="'+g.id+'"> '+spEsc(g.display_name||g.age_group)+'</label>').join("");
    const schedules=seasonPlannerData.schedules.map(x=>'<article class="sp-management-row"><div class="sp-management-main"><strong>'+spEsc(x.schedule_name)+'</strong><div class="sp-event-meta">'+spEsc(spAgeNames(x))+'</div><div class="sp-event-meta">'+spDay(x.weekday)+' · '+spTime(x.start_time)+'–'+spTime(x.end_time)+' · Every '+x.recurrence_interval_weeks+' week(s)</div><div class="sp-event-meta">'+spDate(x.schedule_start_date)+' – '+spDate(x.schedule_end_date)+(x.venue?' · '+spEsc(x.venue):'')+'</div></div><div>'+(x.active?'<button class="secondary-button" onclick="endSeasonPlannerSchedule('+x.id+')">End schedule</button>':'<span class="sp-locked-tag">Ended</span>')+'</div></article>').join("")||'<div class="sp-empty">No recurring schedules yet. Create a schedule above to get started.</div>';
    let h='<section class="session-history-hero sp-management-hero"><div class="session-history-hero-top"><div><span class="session-history-kicker">SEASON MANAGEMENT</span><h2>Recurring Schedules</h2><p>Set up regular training or match patterns for all age groups or selected teams, with sessions generated automatically across the season.</p></div><span class="session-history-hero-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.6 9A7 7 0 0 1 17 6.5L20 12M4 12l3 5.5A7 7 0 0 0 18.4 15"/></svg></span></div></section>';
    if(!s.start_date||!s.end_date) h+='<div class="sp-empty">Set the season dates in Season Setup before creating schedules.</div>';
    h+='<section class="sp-management-card sp-management-form-card">';
    h+='<div class="sp-management-form-grid"><div class="form-group"><label for="spScheduleName">Schedule name</label><input id="spScheduleName" maxlength="80" placeholder="e.g. Sunday training"></div><div class="form-group"><label for="spScheduleScope">Applies to</label><select id="spScheduleScope" onchange="document.getElementById(\'spScheduleGroups\').style.display=this.value===\'selected\'?\'block\':\'none\'"><option value="all">All age groups</option><option value="selected">Choose age groups</option></select></div></div>';
    h+='<div id="spScheduleGroups" class="sp-group-picker sp-management-team-picker" style="display:none;"><div class="sp-management-subheading">Select age groups</div><div class="sp-field-hint">Choose one or more age groups for this schedule.</div>'+checks+'</div>';
    h+='<div class="sp-management-subheading">When does it happen?</div><div class="sp-management-form-grid"><div class="form-group"><label for="spWeekday">Day</label><select id="spWeekday"><option value="0">Sunday</option><option value="1">Monday</option><option value="2">Tuesday</option><option value="3">Wednesday</option><option value="4">Thursday</option><option value="5">Friday</option><option value="6">Saturday</option></select></div><div class="form-group"><label for="spFrequency">Frequency</label><select id="spFrequency"><option value="1">Every week</option><option value="2">Every 2 weeks</option><option value="3">Every 3 weeks</option><option value="4">Every 4 weeks</option></select></div><div class="form-group"><label for="spStartTime">Start time</label><input id="spStartTime" type="time" value="10:00"></div><div class="form-group"><label for="spEndTime">End time</label><input id="spEndTime" type="time" value="11:00"></div></div>';
    h+='<div class="sp-management-subheading">Season dates and location</div><div class="sp-management-form-grid"><div class="form-group"><label for="spScheduleStart">Starts</label><input id="spScheduleStart" type="date" min="'+(s.start_date||'')+'" max="'+(s.end_date||'')+'" value="'+(s.start_date||'')+'"></div><div class="form-group"><label for="spScheduleEnd">Ends</label><input id="spScheduleEnd" type="date" min="'+(s.start_date||'')+'" max="'+(s.end_date||'')+'" value="'+(s.end_date||'')+'"></div><div class="form-group sp-management-full-field"><label for="spVenue">Location</label><input id="spVenue" maxlength="160" placeholder="e.g. Club grounds"></div></div>';
    h+='<div class="sp-management-form-actions"><span>Schedules can be ended at any time.</span><button class="primary-button" onclick="createSeasonPlannerSchedule()">Create schedule</button></div></section>';
    h+='<section class="sp-management-card sp-management-list-card"><div class="sp-management-card-heading"><div><span class="sp-management-eyebrow">SEASON PROGRAMME</span><h3>Existing schedules</h3><p>'+seasonPlannerData.schedules.filter(x=>x.active).length+' active of '+seasonPlannerData.schedules.length+' total schedules.</p></div><span class="sp-management-count">'+seasonPlannerData.schedules.filter(x=>x.active).length+'</span></div><div class="sp-management-record-list">'+schedules+'</div></section>';
    return h;
}
function spRenderHolidays() {
    const s=seasonPlannerData.season, groups=seasonPlannerData.age_groups;
    const opts=groups.map(g=>'<option value="'+g.id+'">'+spEsc(g.display_name||g.age_group)+'</option>').join("");
    const breaks=seasonPlannerData.breaks.map(x=>'<article class="sp-management-row sp-calendar-holiday"><div class="sp-management-main"><strong>'+spEsc(x.label)+'</strong> '+spTypeBadge("holiday")+'<div class="sp-event-meta">'+(x.age_group?spEsc(x.display_name||x.age_group):"All age groups")+'</div><div class="sp-event-meta">'+spDate(x.start_date)+' – '+spDate(x.end_date)+'</div></div><button class="secondary-button" onclick="deleteSeasonPlannerBreak('+x.id+')">Remove</button></article>').join("")||'<div class="sp-empty">No holidays or breaks added yet. Use the form above to plan your first closure.</div>';
    let h='<section class="session-history-hero sp-management-hero"><div class="session-history-hero-top"><div><span class="session-history-kicker">SEASON MANAGEMENT</span><h2>Holidays &amp; Breaks</h2><p>Plan club closures and age-group breaks. Matching future training sessions will be marked as holidays, while past sessions remain unchanged.</p></div><span class="session-history-hero-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M7.5 3v4M16.5 3v4M3.5 9h17M8 13h3M8 16h7"/></svg></span></div></section>';
    h+='<section class="sp-management-card sp-management-form-card">';
    h+='<div class="sp-management-form-grid"><div class="form-group"><label for="spBreakName">Holiday or break name</label><input id="spBreakName" maxlength="80" placeholder="e.g. Christmas break"></div><div class="form-group"><label for="spBreakGroup">Applies to</label><select id="spBreakGroup"><option value="">All age groups</option>'+opts+'</select></div>';
    h+='<div class="form-group"><label for="spBreakStart">Starts</label><input id="spBreakStart" type="date" min="'+(s.start_date||'')+'" max="'+(s.end_date||'')+'"></div><div class="form-group"><label for="spBreakEnd">Ends</label><input id="spBreakEnd" type="date" min="'+(s.start_date||'')+'" max="'+(s.end_date||'')+'"></div></div>';
    h+='<div class="sp-management-form-actions"><span>Dates must fall within the selected season.</span><button class="primary-button" onclick="createSeasonPlannerBreak()">Add holiday / break</button></div></section>';
    h+='<section class="sp-management-card sp-management-list-card"><div class="sp-management-card-heading"><div><span class="sp-management-eyebrow">SEASON CALENDAR</span><h3>Planned holidays</h3><p>'+seasonPlannerData.breaks.length+' planned '+(seasonPlannerData.breaks.length===1?'break':'breaks')+' in this season.</p></div><span class="sp-management-count">'+seasonPlannerData.breaks.length+'</span></div><div class="sp-management-record-list">'+breaks+'</div></section>';
    return h;
}
function spCalendarDateRange(startDate,endDate){
    const format=value=>new Date(value+"T12:00:00").toLocaleDateString("en-GB",{day:"numeric",month:"short"});
    const start=format(startDate),end=format(endDate);
    return startDate===endDate?start+" "+String(startDate).slice(0,4):start+" – "+end+" "+String(endDate).slice(0,4);
}
function spGroupCalendarEvents(events){
    const grouped=new Map();
    events.forEach(event=>{const k=spEventGroupKey(event);if(!grouped.has(k))grouped.set(k,[]);grouped.get(k).push(event);});
    const allIds=(seasonPlannerData.age_groups||[]).map(g=>String(g.id)).sort();
    let groups=[...grouped.values()].map(items=>{
        const eventKey=spEventGroupKey(items[0]);
        const fullGroupItems=(seasonPlannerData.events||[]).filter(e=>spEventGroupKey(e)===eventKey);
        const ids=[...new Set(fullGroupItems.map(e=>String(e.age_group_id)))].sort();
        const names=ids.map(id=>{const g=(seasonPlannerData.age_groups||[]).find(x=>String(x.id)===id);return g?(g.display_name||g.age_group):"";}).filter(Boolean);
        const all=allIds.length>0&&ids.length===allIds.length&&ids.every((id,i)=>id===allIds[i]);
        const notes=[...new Set(fullGroupItems.map(e=>(e.notes||"").trim()).filter(Boolean))];
        return {items,event:items[0],ageLabel:all?"All age groups":names.join(" · "),multiple:fullGroupItems.length>1,notes:notes.length===1?notes[0]:""};
    });
    return groups.sort((a,b)=>a.event.event_date.localeCompare(b.event.event_date)||String(a.event.start_time||"").localeCompare(String(b.event.start_time||"")));
}
function spCalendarMoveMonth(offset) {
    const current=seasonPlannerCalendarMonth||new Date().toISOString().slice(0,7);
    const [year,month]=current.split("-").map(Number);
    const next=new Date(year,month-1+Number(offset),1);
    seasonPlannerCalendarMonth=next.getFullYear()+"-"+String(next.getMonth()+1).padStart(2,"0");
    const firstEvent=spGetCalendarGroups().find(g=>String(g.event.event_date).slice(0,7)===seasonPlannerCalendarMonth);
    seasonPlannerCalendarSelectedDate=firstEvent?firstEvent.event.event_date:seasonPlannerCalendarMonth+"-01";
    renderSeasonPlanner();
}
function spCalendarSelectDate(date) {
    seasonPlannerCalendarSelectedDate=String(date||"");
    renderSeasonPlanner();
}
function spCalendarSetMonth(value) {
    if(!/^\d{4}-\d{2}$/.test(String(value||""))) return;
    seasonPlannerCalendarMonth=value;
    const firstEvent=spGetCalendarGroups().find(g=>String(g.event.event_date).slice(0,7)===value);
    seasonPlannerCalendarSelectedDate=firstEvent?firstEvent.event.event_date:value+"-01";
    renderSeasonPlanner();
}
function spRenderCalendar(){
    const groups=seasonPlannerData.age_groups||[];
    const visibleGroups=spGetCalendarGroups();
    const filtered=visibleGroups.filter(g=>
        seasonPlannerTypeFilter==="all" ||
        (seasonPlannerTypeFilter==="fixtures"&&g.event.event_type==="match") ||
        (seasonPlannerTypeFilter==="training"&&g.event.event_type==="training") ||
        (seasonPlannerTypeFilter==="holidays"&&g.event.event_type==="holiday") ||
        (seasonPlannerTypeFilter==="other"&& !["match","training","holiday","cancelled"].includes(g.event.event_type))
    );
    const season=seasonPlannerData.season||{};
    const status=seasonPlannerSeasons.find(x=>Number(x.id)===Number(season.id));
    const statusLabel=status?.is_current===true?"CURRENT SEASON":(status&&String(status.start_date||"")>String(seasonPlannerSeasons.find(x=>x.is_current)?.start_date||"")?"PLANNED SEASON":"SEASON PROGRAMME");
    const dates=season.start_date&&season.end_date?spDate(season.start_date)+" – "+spDate(season.end_date):"Season dates not set";
    const seasonTotals=spGroupCalendarEvents(seasonPlannerData.events||[]);
    const counts={fixtures:seasonTotals.filter(g=>g.event.event_type==="match").length,training:seasonTotals.filter(g=>g.event.event_type==="training").length,holidays:seasonTotals.filter(g=>g.event.event_type==="holiday").length};
    const stats='<div class="sp-calendar-stats" aria-label="Full season totals"><div class="sp-calendar-stat-card sp-stat-fixtures"><strong>'+counts.fixtures+'</strong><span>Fixtures</span></div><div class="sp-calendar-stat-card sp-stat-training"><strong>'+counts.training+'</strong><span>Training</span></div><div class="sp-calendar-stat-card sp-stat-holidays"><strong>'+counts.holidays+'</strong><span>Holidays</span></div></div>';
    const hero='<section class="session-history-hero sp-calendar-hero"><div class="session-history-hero-top"><div><span class="session-history-kicker">'+statusLabel+'</span><h2 id="spPageTitle">'+(currentRole==="coach"?"Fixtures & Events":"Season Calendar")+'</h2><p id="spPageDescription">'+(currentRole==="coach"?"Training, matches and events for your selected age groups.":"The full programme of training, fixtures and club events.")+'</p></div><span class="session-history-hero-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="16" rx="2"/><path d="M7.5 3v4M16.5 3v4M4 9.5h16M8 13h3M8 16.5h3M14 13h2.5"/></svg></span></div><div class="sp-calendar-season-line"><strong>'+spEsc(season.season_name||"Selected season")+'</strong><span>'+spEsc(dates)+'</span></div></section>';
    const ageFilter=currentRole==="coach"?'':'<label class="sp-calendar-age-filter"><span>Age group</span><select id="spFilter" onchange="filterSeasonPlannerCalendar(this.value)"><option value="all">All age groups</option>'+groups.map(g=>'<option value="'+g.id+'" '+(String(seasonPlannerAgeFilter)===String(g.id)?'selected':'')+'>'+spEsc(g.display_name||g.age_group)+'</option>').join("")+'</select></label>';
    const toolbar='<div class="sp-calendar-toolbar">'+ageFilter+'<div class="sp-calendar-primary-actions"><button class="secondary-button" onclick="copyCentralMatchParentLink()">Parent Home Link</button><button class="primary-button" onclick="spSetPage(\'new-event\')">+ Add Event / Fixture</button></div></div>';
    const typeFilters=[["all","All"],["fixtures","Fixtures"],["training","Training"],["holidays","Holidays"],["other","Other"]].map(([v,l])=>'<button type="button" class="sp-calendar-type-filter '+(seasonPlannerTypeFilter===v?'is-active':'')+'" aria-pressed="'+(seasonPlannerTypeFilter===v?'true':'false')+'" onclick="filterSeasonPlannerType(\''+v+'\')">'+l+'</button>').join("");
    const filters='<div class="sp-calendar-filter-row"><div class="sp-calendar-filters">'+typeFilters+'</div><div class="sp-calendar-options"><label><input type="checkbox" '+(seasonPlannerShowPast?'checked':'')+' onchange="toggleSeasonPlannerPast(this.checked)"> Past</label><label><input type="checkbox" '+(seasonPlannerShowCancelled?'checked':'')+' onchange="toggleSeasonPlannerCancelled(this.checked)"> Cancelled</label></div></div>';
    const monthGroups=new Map();
    filtered.forEach(g=>{const key=String(g.event.event_date||"").slice(0,7);if(!monthGroups.has(key))monthGroups.set(key,[]);monthGroups.get(key).push(g);});
    const monthLists=[...monthGroups.entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(([key,items])=>{
        const [year,month]=key.split("-").map(Number);
        const label=new Date(year,month-1,1).toLocaleDateString("en-GB",{month:"long",year:"numeric"});
        const rows=items.map(g=>{
            const x=g.event,past=x.event_date<spToday(),isMatch=x.event_type==="match";
            const time=x.start_time?spTime(x.start_time)+(x.end_time?" – "+spTime(x.end_time):""):"";
            const location=x.match_location==="away"?"away":"home";
            const typeLabel=spType(x.event_type);
            const match=isMatch?'<span class="sp-calendar-match-label sp-match-'+location+'">'+(location==="home"?"⌂ HOME":"↗ AWAY")+'</span>':(String(x.title||"").trim().toLowerCase()===String(typeLabel).trim().toLowerCase()?'':'<span class="sp-calendar-kind">'+spEsc(typeLabel)+'</span>');
            const dateLabel=new Date(x.event_date+"T12:00:00").toLocaleDateString("en-GB",{weekday:"short",day:"numeric",month:"short"});
            const fixtureIds=[...new Set((g.items||[]).map(item=>seasonPlannerAvailabilityByEvent.get(Number(item.id))).filter(Boolean).map(Number))];
            const primaryId=Number((g.items||[])[0]?.id||x.id);
            const expanded=Number(seasonPlannerSelectedEventId)===primaryId; return '<div class="sp-calendar-card-wrap"><button type="button" class="sp-calendar-card sp-calendar-'+spEventCategory(x.event_type,x.match_location)+(past?' sp-calendar-past':'')+(expanded?' is-expanded':'')+'" onclick="spToggleCalendarEvent('+primaryId+')" aria-expanded="'+(expanded?'true':'false')+'" aria-label="'+(expanded?'Collapse ':'Expand ')+spEsc(x.title||spType(x.event_type))+' on '+spEsc(dateLabel)+'"><span class="sp-calendar-card-date">'+spEsc(dateLabel)+(time?'<small>'+spEsc(time)+'</small>':'')+'</span><span class="sp-calendar-card-content"><span class="sp-calendar-card-heading">'+match+'<strong>'+spEsc(x.title||spType(x.event_type))+'</strong></span><span class="sp-calendar-card-meta">'+spEsc(g.ageLabel||"All age groups")+'</span></span><span class="sp-calendar-card-chevron" aria-hidden="true">'+(expanded?'⌃':'›')+'</span></button>'+(expanded?spRenderDashboardEvent(true):'')+'</div>';
        }).join("");
        return '<section class="sp-calendar-month-section"><div class="sp-calendar-month-heading"><span>'+spEsc(label)+'</span><small>'+items.length+' '+(items.length===1?'event':'events')+'</small></div><div class="sp-calendar-month-list">'+rows+'</div></section>';
    }).join("")||'<div class="sp-calendar-no-events">No events match these filters.</div>';
    return hero+stats+toolbar+filters+monthLists;
}
function spToggleCalendarEvent(eventId) {
    const event=(seasonPlannerData?.events||[]).find(item=>Number(item.id)===Number(eventId));
    if(!event) return;
    seasonPlannerSelectedEventId=Number(seasonPlannerSelectedEventId)===Number(eventId)?null:Number(eventId);
    renderSeasonPlanner();
}

function spStopCoachAvailabilityCounts() {
    if (seasonPlannerCoachCountTimer) clearInterval(seasonPlannerCoachCountTimer);
    seasonPlannerCoachCountTimer = null;
}
async function spRefreshCoachAvailabilityCounts() {
    if (currentRole !== "coach" || seasonPlannerPage !== "calendar" || seasonPlannerCoachCountBusy) return;
    const fixtureIds=[...new Set((seasonPlannerData?.events||[])
        .filter(event=>event.event_date>=spToday()&&event.availability_enabled!==false&&!["holiday","cancelled"].includes(event.event_type))
        .map(event=>seasonPlannerAvailabilityByEvent.get(Number(event.id))).filter(Boolean).map(Number))];
    if (!fixtureIds.length) return;
    seasonPlannerCoachCountBusy=true;
    try {
        const results=await Promise.all(fixtureIds.map(async id=>{
            const result=await matchAdminCall("admin_fixtures",{action:"detail",fixture_id:id});
            const fixture=result.fixtures?.[0];
            if(!fixture) throw new Error("Availability details unavailable for fixture "+id);
            const total=(fixture.age_groups||[]).reduce((sum,group)=>sum+Number(group.available||0),0);
            return [id,total];
        }));
        results.forEach(([id,total])=>seasonPlannerCoachAvailableByFixture.set(id,total));
        if(seasonPlannerPage==="calendar") renderSeasonPlanner();
    } catch(error) {
        console.warn("Coach calendar availability counts could not be refreshed:",error);
    } finally {
        seasonPlannerCoachCountBusy=false;
    }
}
function spStartCoachAvailabilityCounts() {
    if(currentRole!=="coach"||seasonPlannerPage!=="calendar") return;
    spStopCoachAvailabilityCounts();
    spRefreshCoachAvailabilityCounts();
    seasonPlannerCoachCountTimer=setInterval(spRefreshCoachAvailabilityCounts,30000);
}

function spStopAvailabilityRefresh() {
    if (seasonPlannerAvailabilityTimer) clearInterval(seasonPlannerAvailabilityTimer);
    seasonPlannerAvailabilityTimer = null;
}
function spStartAvailabilityRefresh(fixtureId) {
    spStopAvailabilityRefresh();
    seasonPlannerAvailabilityTimer = setInterval(() => {
        if (document.visibilityState !== "visible" || seasonPlannerPage !== "availability-review") return;
        if (document.activeElement?.closest?.("#seasonPlannerContent select")) return;
        spReviewAvailability(fixtureId, true);
    }, 15000);
}
async function spReviewAvailability(fixtureId, silentRefresh = false) {
    if (!spCoachOrSenior() || seasonPlannerAvailabilityBusy) return;
    if (silentRefresh && (seasonPlannerPage !== "availability-review" ||
        document.activeElement?.closest?.("#seasonPlannerContent select"))) return;
    seasonPlannerAvailabilityBusy = true;
    try {
        const result = await matchAdminCall("admin_fixtures", { action: "detail", fixture_id: Number(fixtureId) });
        seasonPlannerAvailabilityData = result.fixtures?.[0] || null;
        if (!seasonPlannerAvailabilityData) throw new Error("Availability details could not be found.");
        seasonPlannerPage = "availability-review";
        renderSeasonPlanner();
        spStartAvailabilityRefresh(fixtureId);
    } catch (e) {
        if (!silentRefresh) await appAlert(e.message || "Unable to load event availability.", "Availability unavailable", "danger");
        else console.warn("Availability refresh failed:", e);
    } finally {
        seasonPlannerAvailabilityBusy = false;
    }
}
function spRenderAvailabilityReview() {
    const f = seasonPlannerAvailabilityData;
    if (!f) return '<div class="sp-empty">No availability details loaded.</div>';

    const groups = '<div class="sp-response-summary-head"><span>Age group</span><span>Available</span><span>Unavailable</span><span>Unsure</span></div>' +
        (f.age_groups || []).map(g =>
            '<div class="sp-response-summary"><strong>' + spEsc(g.display_name || g.age_group) +
            '</strong><span class="sp-response-count sp-count-available">' + Number(g.available || 0) +
            '</span><span class="sp-response-count sp-count-unavailable">' + Number(g.unavailable || 0) +
            '</span><span class="sp-response-count sp-count-unsure">' + Number(g.unsure || 0) + '</span></div>'
        ).join("");

    const submissions = (f.submissions || []).map(sub => {
        const children = (sub.children || []).map(ch =>
            '<div class="sp-response-child"><div class="sp-response-child-details"><strong>' + spEsc(ch.child_name) +
            '</strong><small>' + spEsc(ch.age_group || "Age group not set") +
            (ch.school_year ? ' · School Year ' + spEsc(ch.school_year) : "") +
            (ch.duplicate_review_status === "pending" ? ' · Potential duplicate' : "") +
            '</small></div><div class="sp-response-actions"><select aria-label="Availability for ' + spEsc(ch.child_name) +
            '" ' + (sub.edit_locked ? 'disabled title="Parent is editing this response"' : "") +
            ' onchange="spUpdateAvailabilityResponse(' + Number(ch.id) + ',this.value,' + Number(f.id) +
            ')"><option value="available" ' + (ch.availability === "available" ? "selected" : "") +
            '>Available</option><option value="unavailable" ' + (ch.availability === "unavailable" ? "selected" : "") +
            '>Unavailable</option><option value="unsure" ' + (ch.availability === "unsure" ? "selected" : "") +
            '>Unsure</option></select><button type="button" class="secondary-button sp-delete-duplicate" ' +
            (sub.edit_locked ? 'disabled title="Parent is editing this response"' : "") +
            ' onclick="spDeleteDuplicateAvailability(' + Number(ch.id) + ',' + Number(f.id) +
            ')">Delete</button></div></div>'
        ).join("");

        return '<section class="sp-response-parent sp-response-parent-card"><div class="sp-response-parent-head"><strong>' +
            spEsc(sub.parent_name || "Parent") + '</strong><small>Submitted ' +
            spEsc(sub.submitted_at ? new Date(sub.submitted_at).toLocaleString("en-GB") : "") +
            '</small></div>' +
            (sub.edit_locked ? '<div class="sp-field-hint">Parent currently editing this response — changes temporarily disabled</div>' : "") +
            children + '</section>';
    }).join("") || '<div class="sp-empty">No parent responses have been submitted yet.</div>';

    const backButton = currentRole === "coach" ? "" :
        (seasonPlannerAvailabilityReturnToDashboard
            ? '<button type="button" class="admin-page-back" onclick="returnToAdminDashboard(seasonPlannerReturnSection)">← Back to Dashboard</button>'
            : '<button type="button" class="admin-page-back" onclick="spSetPage(\'calendar\')">← Back to Calendar</button>');
    const toolbar = '<div class="sp-review-toolbar">' +
        (currentRole === "coach" ? '<button type="button" class="secondary-button" onclick="spSetPage(\'calendar\')">← Back to calendar</button>' : '') +
        '<button type="button" class="secondary-button" onclick="copyMatchFixtureLink(' + Number(f.id) + ')">Copy Fixture Link</button></div>';

    if (currentRole !== "coach") {
        return backButton +
            '<header class="fa-hero admin-panel-hero sp-admin-availability-hero"><div>' +
            '<span class="fa-hero-kicker">CLUB MANAGEMENT · EVENT AVAILABILITY</span>' +
            '<h2>' + spEsc(f.opposition || "Club event") + '</h2>' +
            '<p>' + spDate(f.fixture_date) + ' · ' + spEsc(matchAdminFixtureType(f.fixture_type, f.status)) +
            ' · ' + Number(f.children_count || 0) + ' player responses from ' + Number(f.response_count || 0) + ' parents</p>' +
            '</div></header>' +
            '<div class="sp-admin-availability-actions"><button type="button" class="admin-dashboard-coach" onclick="copyMatchFixtureLink(' + Number(f.id) + ')">Copy Fixture Link</button></div>' +
            '<section class="admin-panel-section sp-admin-availability-panel"><div class="admin-dashboard-section-topline"><div><h3>Age group availability</h3><p>Response totals for each age group.</p></div></div>' +
            '<div class="sp-availability-summary">' + groups + '</div></section>' +
            '<section class="admin-panel-section sp-admin-availability-panel"><div class="admin-dashboard-section-topline"><div><h3>Parent responses</h3><p>Review and update individual player availability.</p></div></div>' +
            '<div class="sp-response-parent-list">' + submissions + '</div></section>';
    }

    return toolbar +
        '<section class="sp-page-hero sp-availability-hero"><span class="sp-section-kicker">CLUB MANAGEMENT · EVENT AVAILABILITY</span>' +
        '<h2>' + spEsc(f.opposition || "Club event") + '</h2>' +
        '<p>' + spDate(f.fixture_date) + ' · ' + spEsc(matchAdminFixtureType(f.fixture_type, f.status)) +
        ' · ' + Number(f.children_count || 0) + ' player responses from ' + Number(f.response_count || 0) + ' parents</p></section>' +
        '<section class="sp-form-panel sp-availability-panel"><div class="sp-section-heading"><h3>Age group availability</h3></div>' +
        '<div class="sp-availability-summary">' + groups + '</div></section>' +
        '<section class="sp-form-panel sp-availability-panel"><div class="sp-section-heading"><h3>Parent responses</h3></div>' +
        '<div class="sp-response-parent-list">' + submissions + '</div></section>';
}
async function spDeleteDuplicateAvailability(childId,fixtureId) {
    if (!spCoachOrSenior()) return;
    if (!await appConfirm("Delete this potential duplicate child entry? Only this entry will be removed; the rest of the parent's submission will remain.","Delete duplicate")) return;
    try {
        await matchAdminCall("manage_match_child",{action:"delete_duplicate",child_id:Number(childId)});
        await spReviewAvailability(fixtureId);
    } catch(e) {
        const parentEditing = /currently editing this response/i.test(e.message || "");
        const message = parentEditing
            ? "This parent is currently editing their response. The child entry cannot be deleted until they have finished. Please try again later."
            : (e.message || "Unable to delete duplicate entry.");
        await appAlert(message, parentEditing ? "Cannot delete response" : "Delete failed", "danger");
        await spReviewAvailability(fixtureId);
    }
}

async function spUpdateAvailabilityResponse(childId,availability,fixtureId) {
    try {
        await matchAdminCall("manage_match_child",{action:"update_availability",child_id:Number(childId),availability});
        await spReviewAvailability(fixtureId);
    } catch(e) {
        await appAlert(e.message||"Unable to update availability.","Update failed","danger");
        await spReviewAvailability(fixtureId);
    }
}
function spRenderSetup() {
    const current = seasonPlannerSeasons.find(x => x.is_current === true);
    const planned = current
        ? seasonPlannerSeasons.filter(x => !x.is_current && String(x.start_date || "") > String(current.start_date || ""))
        : [];
    const latest = planned.length ? planned[planned.length - 1] : current;
    const nextName = typeof getNextSeason === "function" && latest
        ? getNextSeason(latest.season_name) : "";
    const seasonCards = (current ? [current] : []).concat(planned).map(season => {
        const isCurrent = season.is_current === true;
        const id = Number(season.id);
        const startId = "spSetupStart_" + id;
        const endId = "spSetupEnd_" + id;
        return '<section class="sp-setup-season-card '+(isCurrent?'is-current':'is-planned')+'">'+
            '<div class="sp-setup-season-heading"><div><span class="sp-setup-status">'+(isCurrent?'CURRENT SEASON':'PLANNED SEASON')+'</span><h3>'+spEsc(season.season_name)+'</h3></div>'+
            '<span class="sp-setup-season-dates">'+spDate(season.start_date)+' – '+spDate(season.end_date)+'</span></div>'+
            '<div class="sp-form-grid"><div class="form-group"><label for="'+startId+'">Season starts</label><input id="'+startId+'" type="date" value="'+spEsc(season.start_date||'')+'"></div>'+
            '<div class="form-group"><label for="'+endId+'">Season ends</label><input id="'+endId+'" type="date" value="'+spEsc(season.end_date||'')+'"></div></div>'+
            '<button class="primary-button sp-setup-save-button" onclick="saveSeasonPlannerSetupDates('+id+')">Save dates</button></section>';
    }).join("");
    return '<section class="session-history-hero sp-setup-hero"><div class="session-history-hero-top"><div><span class="session-history-kicker">SEASON MANAGEMENT</span><h2>Season Setup</h2><p>Manage your current season and plan ahead.</p></div><span class="session-history-hero-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/></svg></span></div></section>'+
        '<div class="sp-page-intro sp-setup-intro">Edit the current season and any future seasons already planned. Saving dates never activates a season or moves players between age groups.</div>'+
        '<div class="sp-setup-season-list">'+(seasonCards || '<div class="info-box">Season details could not be loaded. Please refresh and try again.</div>')+'</div>'+
        '<section class="sp-setup-create-card"><div class="sp-setup-create-heading"><div><span class="sp-setup-status">FUTURE PLANNING</span><h3>Plan another season</h3></div></div>'+
        '<div class="sp-form-grid sp-setup-create-grid"><div class="form-group"><label for="spNewSeasonName">Season name</label><input id="spNewSeasonName" maxlength="20" value="'+spEsc(nextName)+'" placeholder="e.g. 2028/29"></div>'+
        '<div class="form-group"><label for="spNewSeasonStart">Starts</label><input id="spNewSeasonStart" type="date"></div><div class="form-group"><label for="spNewSeasonEnd">Ends</label><input id="spNewSeasonEnd" type="date"></div></div>'+
        '<button class="primary-button sp-setup-save-button" onclick="createSeasonPlannerSeason()">Create planned season</button></section>';
}
async function saveSeasonPlannerSetupDates(seasonId) {
    if (!spSenior()) return;
    const id=Number(seasonId);
    const start=document.getElementById("spSetupStart_"+id)?.value;
    const end=document.getElementById("spSetupEnd_"+id)?.value;
    if (!start || !end || end<start) return appAlert("Enter valid season start and end dates.","Check dates","warning");
    try {
        const ok=await spRPC("save_season_planner_period",{
            supplied_code:currentSeniorPIN,requested_season_id:id,
            requested_start_date:start,requested_end_date:end
        });
        if (ok!==true) throw new Error("Dates could not be saved. Check that existing schedules fit inside the new season dates.");
        await spLoadSeasonOptions();
        if (Number(seasonPlannerData?.season?.id)===id) {
            await loadSeasonPlanner(id,true);
        } else {
            renderSeasonPlanner();
        }
        await appAlert("Season dates saved.","Season updated","success");
    } catch(e) { await appAlert(e.message || "Unable to save season dates.","Save failed","danger"); }
}
function renderSeasonPlanner() {
    const root=document.getElementById("seasonPlannerContent");
    if(!root||!seasonPlannerData) return;
    const adminAvailability = seasonPlannerPage === "availability-review" && currentRole !== "coach";
    const availabilityShell = root.closest(".season-planner-shell");
    if (availabilityShell) {
        availabilityShell.classList.toggle("admin-dashboard", adminAvailability);
        availabilityShell.classList.toggle("fa-admin", adminAvailability);
        availabilityShell.classList.toggle("sp-admin-availability-page", adminAvailability);
        const headerTitle = availabilityShell.querySelector("#spPageTitle");
        const headerDescription = availabilityShell.querySelector("#spPageDescription");
        const headerBack = availabilityShell.querySelector("#spHeaderBack");
        if (headerTitle) headerTitle.hidden = adminAvailability;
        if (headerDescription) headerDescription.hidden = adminAvailability;
        if (headerBack) headerBack.hidden = adminAvailability;
    }
    const pages={home:spRenderHome,schedules:spRenderSchedules,holidays:spRenderHolidays,calendar:spRenderCalendar,setup:spRenderSetup,"new-event":spRenderNewEvent,"edit-event":spRenderEventEditor,"availability-review":spRenderAvailabilityReview,"event-detail":spRenderDashboardEvent};
    const headers={
        home:["Season Planner","Plan recurring training, matches, holidays and other age-group events across the full season."],
        schedules:["Recurring Schedules","Create and manage regular training and match schedules across your age groups."],
        holidays:["Holidays & Breaks","Set dates when training and club activities are paused."],
        calendar:["Season Calendar","View the season at a glance and make changes to future events."],
        "new-event":["Add Event / Fixture","Add a one-off event or fixture for your age groups."],
        "edit-event":["Change Event","Update the event details and choose which age groups receive the change."],
        "availability-review":["Event Availability","Review parent responses and update player availability."],
        "event-detail":["Event details","View information for this event."],
        setup:["Season Setup","Set the dates for your club season."]
    };
    const header = seasonPlannerPage === "calendar" && currentRole === "coach"
        ? ["Fixtures & Events","Training, matches and other events for your age groups."]
        : (headers[seasonPlannerPage]||headers.home);
    const title=document.getElementById("spPageTitle");
    const description=document.getElementById("spPageDescription");
    const back=document.getElementById("spHeaderBack");
    if(title) title.textContent=header[0];
    if(description) description.textContent=header[1];
    if(back) {
        if(currentRole==="coach") {
            back.hidden = !seasonPlannerOpenedFromDashboard;
            back.textContent = "← Back to Dashboard";
            back.onclick = showCoachDashboard;
        } else {
            back.hidden = false;
            back.textContent = seasonPlannerPage==="home" || (seasonPlannerPage==="calendar" && seasonPlannerOpenedFromDashboard)
                ? "← Back to Dashboard"
                : (["edit-event","availability-review","new-event"].includes(seasonPlannerPage) ? "← Back to Calendar" : "← Back to Season Planner");
            back.onclick = seasonPlannerPage==="home" || (seasonPlannerPage==="calendar" && seasonPlannerOpenedFromDashboard)
                ? () => returnToAdminDashboard(seasonPlannerReturnSection)
                : (["event-detail","availability-review"].includes(seasonPlannerPage)
                    ? () => spSetPage("calendar")
                    : () => spSetPage(["edit-event","new-event"].includes(seasonPlannerPage) ? "calendar" : "home"));
        }
    }
    root.innerHTML=(pages[seasonPlannerPage]||pages.home)();
    const filter=document.getElementById("spFilter");
    if(filter) filter.value=seasonPlannerAgeFilter;
}
async function createSeasonPlannerSeason() {
    if (!spSenior()) return;
    const name=document.getElementById("spNewSeasonName")?.value?.trim();
    const start=document.getElementById("spNewSeasonStart")?.value;
    const end=document.getElementById("spNewSeasonEnd")?.value;
    if (!name || !start || !end || end<=start) return appAlert("Enter a season name and valid dates.","Check season details","warning");
    try {
        const id=await spRPC("create_season_planner_season",{supplied_code:currentSeniorPIN,requested_season_name:name,requested_start_date:start,requested_end_date:end});
        if (!id) throw new Error("That season could not be created. Check the name and dates.");
        seasonPlannerPage="home";
        await spLoadSeasonOptions();
        await loadSeasonPlanner(id);
        await appAlert("The planned season has been created. Players have not been moved and the current season is unchanged.","Season planned","success");
    } catch(e) { await appAlert(e.message||"Unable to create planned season.","Season creation failed","danger"); }
}
async function saveSeasonPlannerPeriod() {
    if (!spSenior()) return;
    const start=document.getElementById("spSeasonStart")?.value;
    const end=document.getElementById("spSeasonEnd")?.value;
    if (!start || !end || end<start) return appAlert("Enter valid season start and end dates.","Check dates","warning");
    try {
        const ok=await spRPC("save_season_planner_period",{
            supplied_code:currentSeniorPIN,requested_season_id:seasonPlannerData.season.id,
            requested_start_date:start,requested_end_date:end
        });
        if (ok!==true) throw new Error("Dates could not be saved. Check that existing schedules fit inside the new season dates.");
        await loadSeasonPlanner(seasonPlannerData.season.id, true);
        await appAlert("Season dates saved.","Season updated","success");
    } catch(e) { await appAlert(e.message || "Unable to save season dates.","Save failed","danger"); }
}

async function createSeasonPlannerSchedule() {
    if (!spSenior()) return;
    const v=id=>document.getElementById(id)?.value;
    const name=v("spScheduleName"),start=v("spScheduleStart"),end=v("spScheduleEnd"),st=v("spStartTime"),et=v("spEndTime");
    const appliesToAll=v("spScheduleScope")==="all";
    const selected=[...document.querySelectorAll(".spScheduleGroup:checked")].map(x=>Number(x.value));
    if(!name||!start||!end||end<start||!st||!et||et<=st||(!appliesToAll&&!selected.length))
        return appAlert("Complete the schedule details and select at least one age group.","Check schedule","warning");
    try {
        const id=await spRPC("create_season_planner_schedule_v2",{
            supplied_code:currentSeniorPIN,
            requested_season_id:seasonPlannerData.season.id,
            requested_age_group_ids:selected,
            requested_applies_to_all:appliesToAll,
            requested_schedule_name:name,
            requested_start_date:start,
            requested_end_date:end,
            requested_weekday:Number(v("spWeekday")),
            requested_interval_weeks:Number(v("spFrequency")),
            requested_start_time:st,
            requested_end_time:et,
            requested_venue:v("spVenue")||null
        });
        if(!id) throw new Error("Schedule could not be created. Check the dates and selected age groups.");
        await loadSeasonPlanner();
        await appAlert("The recurring schedule has been created for the selected age groups.","Schedule created","success");
    } catch(e) { await appAlert(e.message||"Unable to create schedule.","Schedule failed","danger"); }
}
async function createSeasonPlannerBreak() {
    if (!spSenior()) return;
    const v=id=>document.getElementById(id)?.value;
    const start=v("spBreakStart"),end=v("spBreakEnd"),label=v("spBreakName");
    if (!start || !end || !label || end<start)
        return appAlert("Enter a break name and valid start and end dates.","Check break","warning");
    try {
        const id=await spRPC("create_season_planner_break",{
            supplied_code:currentSeniorPIN,requested_season_id:seasonPlannerData.season.id,
            requested_age_group_id:v("spBreakGroup") ? Number(v("spBreakGroup")) : null,
            requested_start_date:start,requested_end_date:end,requested_label:label
        });
        if (!id) throw new Error("Break could not be added. Check the dates are within the season and do not overlap an existing break.");
        await loadSeasonPlanner();
        await appAlert("The break has been added and matching future training dates marked as holidays.","Break added","success");
    } catch(e) { await appAlert(e.message || "Unable to add break.","Break failed","danger"); }
}

async function deleteSeasonPlannerBreak(id) {
    if (!spSenior()) return;
    if (!await appConfirm("Remove this break? Future sessions linked to it will return to training.","Remove break")) return;
    try {
        const ok=await spRPC("delete_season_planner_break",{supplied_code:currentSeniorPIN,requested_break_id:id});
        if (ok!==true) throw new Error("Break could not be removed.");
        await loadSeasonPlanner();
    } catch(e) { await appAlert(e.message || "Unable to remove break.","Remove failed","danger"); }
}

async function endSeasonPlannerSchedule(id) {
    if (!spSenior()) return;
    if (!await appConfirm("End this recurring schedule? Future sessions will be cancelled. Past sessions will remain unchanged.","End schedule")) return;
    try {
        const ok=await spRPC("end_season_planner_schedule",{supplied_code:currentSeniorPIN,requested_schedule_id:id});
        if (ok!==true) throw new Error("Schedule could not be ended.");
        await loadSeasonPlanner();
    } catch(e) { await appAlert(e.message || "Unable to end schedule.","Update failed","danger"); }
}

function toggleSeasonPlannerPast(value){seasonPlannerShowPast=!!value;renderSeasonPlanner();}
function toggleSeasonPlannerCancelled(value){seasonPlannerShowCancelled=!!value;renderSeasonPlanner();}
function filterSeasonPlannerCalendar(value) {
    seasonPlannerAgeFilter=value;
    renderSeasonPlanner();
}

function filterSeasonPlannerType(value) {
    seasonPlannerTypeFilter = value || "all";
    renderSeasonPlanner();
}

function spMarkMatchTitleManual() {
    const title=document.getElementById("spEditTitle");
    if(title) title.dataset.matchAuto="false";
}
function spUpdateMatchEditorFields() {
    const type=document.getElementById("spEditType");
    const wrap=document.getElementById("spMatchLocationWrap");
    const location=document.getElementById("spEditMatchLocation");
    const venue=document.getElementById("spEditVenue");
    const label=document.getElementById("spEditVenueLabel");
    const hint=document.getElementById("spEditVenueHint");
    const titleLabel=document.getElementById("spEditTitleLabel");
    const isMatch=type && type.value==="match";
    if(wrap) wrap.style.display=isMatch?"block":"none";
    if(titleLabel) titleLabel.textContent=isMatch?"Opposition":"Event title";
    if(!venue) return;
    if(!isMatch) {
        venue.readOnly=false;
        venue.placeholder="Enter location (optional)";
        if(label) label.textContent="Location";
        if(hint) hint.textContent="";
    } else if(location && location.value==="home") {
        venue.value="Rushden & Higham RUFC";
        venue.readOnly=true;
        venue.placeholder="";
        if(label) label.textContent="Home venue";
        if(hint) hint.textContent="The club home venue is set automatically.";
    } else {
        if(venue.value==="Rushden & Higham RUFC") venue.value="";
        venue.readOnly=false;
        venue.placeholder="Enter away ground name and address";
        if(label) label.textContent="Away venue / address";
        if(hint) hint.textContent="Enter the opposition's ground or full address.";
    }
}
function spUpdateMatchTitle() { spUpdateMatchEditorFields(); }

function editSeasonPlannerEvent(id) {
    if(!spCoachOrSenior()) return;
    const event=seasonPlannerData.events.find(x=>Number(x.id)===Number(id));
    if(!event || event.event_date<=spToday())
        return appAlert("Past sessions and today's sessions cannot be changed.","Past session","warning");
    seasonPlannerEditingEventId=Number(id);
    spSetPage("edit-event");
}


function spUpdateNewEventFields() {
    const type=document.getElementById("spNewType")?.value;
    const location=document.getElementById("spNewMatchLocation")?.value;
    const matchWrap=document.getElementById("spNewMatchLocationWrap");
    const venue=document.getElementById("spNewVenue");
    const venueLabel=document.getElementById("spNewVenueLabel");
    const venueHint=document.getElementById("spNewVenueHint");
    if(matchWrap) matchWrap.style.display=type==="match"?"block":"none";
    if(venueLabel) venueLabel.textContent=type==="match"?(location==="home"?"Home venue":"Away venue / address"):"Location";
    if(venue) {
        const home=type==="match"&&location==="home";
        venue.readOnly=home;
        if(home) venue.value="Rushden & Higham RUFC";
        else if(venue.value==="Rushden & Higham RUFC") venue.value="";
        venue.placeholder=type==="match"&&location==="away"?"Enter away ground name and full address":"Enter venue or full address";
    }
    if(venueHint) venueHint.textContent=type==="match"?(location==="home"?"The club home venue is set automatically.":"Enter the opposition's ground or full address."):"Add the event location if needed.";
}
function spRenderNewEvent() {
    const coachMode=currentRole==="coach";
    const groups=(seasonPlannerData.age_groups||[]).filter(g=>{
        if(g.active===false) return false;
        if(!coachMode) return true;
        return (selectedAgeGroups||[]).includes(g.age_group)||(selectedAgeGroups||[]).includes(g.display_name);
    });
    const checks=groups.map(g=>'<label class="sp-group-choice"><input type="checkbox" class="spNewEventGroup" value="'+Number(g.id)+'" checked> '+spEsc(g.display_name||g.age_group)+'</label>').join("");
    const season=seasonPlannerData.season||{};
    return '<section class="sp-event-editor-page"><div class="sp-editor-page-heading"><div><div class="sp-eyebrow">SEASON CALENDAR</div><h2>Add a one-off event</h2><p>Create an event or fixture without changing recurring schedules.</p></div></div>'+
        '<div class="sp-form-panel"><div class="form-group"><label>Age groups</label><div class="sp-group-picker">'+checks+'</div><div class="sp-field-hint">Select the teams this event applies to.</div></div>'+
        '<div class="form-group"><label for="spNewType">Event type</label><select id="spNewType" onchange="spUpdateNewEventFields()"><option value="training">Training</option><option value="match">Fixture</option><option value="other">Other event</option></select></div>'+
        '<div class="form-group"><label for="spNewTitle" id="spNewTitleLabel">Event title</label><input id="spNewTitle" maxlength="120" placeholder="Enter an event title"></div>'+
        '<div class="form-group"><label for="spNewDate">Date</label><input id="spNewDate" type="date" min="'+(season.start_date||"")+'" max="'+(season.end_date||"")+'"></div>'+
        '<div class="sp-form-grid"><div class="form-group"><label for="spNewStart">Start time</label><input id="spNewStart" type="time"></div><div class="form-group"><label for="spNewEnd">End time</label><input id="spNewEnd" type="time"></div></div>'+
        '<div class="form-group" id="spNewMatchLocationWrap" style="display:none"><label for="spNewMatchLocation">Match location</label><select id="spNewMatchLocation" onchange="spUpdateNewEventFields()"><option value="home">Home</option><option value="away">Away</option></select></div>'+
        '<div class="form-group"><label id="spNewVenueLabel" for="spNewVenue">Location</label><textarea id="spNewVenue" maxlength="500" rows="3" placeholder="Enter venue or full address"></textarea><div id="spNewVenueHint" class="sp-field-hint">Add the event location if needed.</div></div>'+
        '<div class="form-group"><label for="spNewNotes">Notes</label><textarea id="spNewNotes" maxlength="1000" rows="3" placeholder="Add useful information for coaches and parents"></textarea></div>'+
        '<div class="form-group"><label class="sp-availability-setting"><span><strong>Request availability</strong><small>Parents will be asked to respond for this event.</small></span><span class="sp-switch"><input type="checkbox" id="spNewAvailability" checked><span class="sp-switch-track"></span></span></label><div class="sp-field-hint">A parent availability link will be created automatically when you save.</div></div>'+
        '<div class="sp-editor-actions"><button class="primary-button" onclick="createSeasonPlannerEvent()">Create event</button> <button class="secondary-button" onclick="spSetPage(\'calendar\')">Cancel</button></div></div></section>';
}
async function createSeasonPlannerEvent() {
    if(!spCoachOrSenior()) return;
    const value=id=>document.getElementById(id)?.value;
    const type=value("spNewType");
    const title=(value("spNewTitle")||"").trim();
    const date=value("spNewDate");
    const start=value("spNewStart")||null;
    const end=value("spNewEnd")||null;
    const groups=[...document.querySelectorAll(".spNewEventGroup:checked")].map(x=>Number(x.value));
    const matchLocation=type==="match"?(value("spNewMatchLocation")||"home"):null;
    let venue=(value("spNewVenue")||"").trim();
    if(type==="match"&&matchLocation==="home") venue="Rushden & Higham RUFC";
    if(!groups.length) return appAlert("Select at least one age group.","No age groups selected","warning");
    if(!title||!date) return appAlert("Enter an event title and date.","Check event details","warning");
    if(date<=spToday()) return appAlert("Choose a future date.","Date must be in the future","warning");
    if(date<(seasonPlannerData.season.start_date||"")||date>(seasonPlannerData.season.end_date||"")) return appAlert("The event date must be within the current season dates.","Date outside season","warning");
    if(start&&end&&end<=start) return appAlert("The end time must be after the start time.","Check event times","warning");
    if(type==="match"&&matchLocation==="away"&&!venue) return appAlert("Enter the away venue or address.","Away venue required","warning");
    const availability=!!document.getElementById("spNewAvailability")?.checked;
    try {
        const result=await spRPC("create_season_planner_one_off_event",{
            supplied_code:currentRole==="coach"?currentAccessPIN:currentSeniorPIN,
            supplied_installation_id:getInstallationID(),
            requested_season_id:Number(seasonPlannerData.season.id),
            requested_age_group_ids:groups,
            requested_event_date:date,
            requested_event_type:type,
            requested_title:title,
            requested_start_time:start,
            requested_end_time:end,
            requested_venue:venue||null,
            requested_opposition:type==="match"?title:null,
            requested_match_location:matchLocation,
            requested_notes:(value("spNewNotes")||"").trim()||null,
            requested_availability_enabled:availability
        });
        if(!result?.success) throw new Error("The event could not be created. Check your access and selected age groups.");
        if(currentRole==="coach") await loadCoachSeasonPlanner(); else await loadSeasonPlanner(null,true);
        let fixtureId=null;
        if(availability) {
            const synced=await matchAdminCall("parent_home",{action:"sync_calendar"});
            (synced.calendar_links||[]).forEach(link=>(link.event_ids||[]).forEach(id=>seasonPlannerAvailabilityByEvent.set(Number(id),Number(link.fixture_id))));
            if(currentRole==="coach") await loadCoachSeasonPlanner(); else await loadSeasonPlanner(null,true);
            fixtureId=(result.event_ids||[]).map(id=>seasonPlannerAvailabilityByEvent.get(Number(id))).find(Boolean)||null;
        }
        seasonPlannerPage="calendar";
        renderSeasonPlanner();
        if(availability&&!fixtureId) {
            await appAlert("The event was saved, but its parent availability link could not be confirmed. Refresh the calendar and try again.","Event saved — link needs checking","warning");
        } else {
            await appAlert("The one-off event has been added to the Season Calendar."+(fixtureId?" Its parent availability link is ready to share.":""),"Event created","success");
        }
    } catch(e) {
        console.error("One-off Season Planner event creation failed:",e);
        await appAlert(e.message||"Unable to create the event.","Event creation failed","danger");
    }
}

function spRenderEventEditor() {
    const id=seasonPlannerEditingEventId;
    const event=seasonPlannerData.events.find(x=>Number(x.id)===Number(id));
    if(!event) return '<div class="sp-empty">This event could not be found. <button class="secondary-button" onclick="spSetPage(\'calendar\')">Back to calendar</button></div>';
    const group=spGroupCalendarEvents(seasonPlannerData.events.filter(x=>
        x.event_date>spToday() && spEventGroupKey(x)===spEventGroupKey(event)
    )).find(g=>g.items.some(x=>Number(x.id)===Number(id)));
    const items=group?group.items:[event];
    const coachMode=currentRole==="coach";
    const allowedNames=new Set(selectedAgeGroups||[]);
    const editableItems=coachMode?items.filter(e=>{
        const ag=seasonPlannerData.age_groups.find(g=>String(g.id)===String(e.age_group_id));
        return ag && (allowedNames.has(ag.age_group) || allowedNames.has(ag.display_name));
    }):items;
    const checks=coachMode
        ? editableItems.map(e=>{
            const ag=seasonPlannerData.age_groups.find(g=>String(g.id)===String(e.age_group_id));
            return '<label class="sp-group-choice"><input type="checkbox" class="spEditGroup" value="'+e.id+'" checked> '+spEsc(ag?(ag.display_name||ag.age_group):e.age_group)+'</label>';
        }).join("")
        : seasonPlannerData.age_groups.filter(g=>g.active!==false).map(g=>{
            const existing=items.find(e=>String(e.age_group_id)===String(g.id));
            return '<label class="sp-group-choice"><input type="checkbox" class="spEditGroup" value="'+g.id+'" data-event-id="'+(existing?existing.id:"")+'" '+(existing?"checked":"")+'> '+spEsc(g.display_name||g.age_group)+'</label>';
        }).join("");
    const isHomeMatch=event.event_type==="match" && (event.match_location||"home")==="home";
    return '<section class="sp-event-editor-page">'+
        '<div class="sp-editor-page-heading"><div><div class="sp-eyebrow">SEASON CALENDAR</div><h2>Change event</h2><p>'+spDate(event.event_date)+' · '+spEsc(group?group.ageLabel:(event.display_name||event.age_group))+'</p></div></div>'+
        '<div class="sp-form-panel">'+
        '<div class="form-group"><label>Apply changes to</label><div class="sp-group-picker">'+checks+'</div><div class="sp-field-hint">Only the age groups shown here will receive this change.</div></div>'+
        '<div class="form-group"><label for="spEditType">Event type</label><select id="spEditType" onchange="spUpdateMatchEditorFields()">'+
        ["training","match","other","holiday","cancelled"].map(t=>'<option value="'+t+'" '+(t===event.event_type?'selected':'')+'>'+spType(t)+'</option>').join("")+
        '</select></div>'+
        '<div class="form-group"><label id="spEditTitleLabel" for="spEditTitle">'+(event.event_type==="match"?"Opposition":"Event title")+'</label><input id="spEditTitle" maxlength="120" value="'+spEsc(event.title)+'" placeholder="'+(event.event_type==="match"?"e.g. Olney":"Enter an event title")+'" oninput="spMarkMatchTitleManual()"></div>'+
        '<div class="form-group"><label for="spEditDate">Date</label><input id="spEditDate" type="date" min="'+(seasonPlannerData.season.start_date||"")+'" max="'+(seasonPlannerData.season.end_date||"")+'" value="'+event.event_date+'"></div>'+
        '<div class="sp-form-grid"><div class="form-group"><label for="spEditStart">Start time</label><input id="spEditStart" type="time" value="'+spTime(event.start_time)+'"></div><div class="form-group"><label for="spEditEnd">End time</label><input id="spEditEnd" type="time" value="'+spTime(event.end_time)+'"></div></div>'+
        '<div class="form-group" id="spMatchLocationWrap" style="display:'+(event.event_type==="match"?"block":"none")+'"><label for="spEditMatchLocation">Match location</label><select id="spEditMatchLocation" onchange="spUpdateMatchEditorFields()"><option value="home" '+((event.match_location||"home")==="home"?"selected":"")+'>Home</option><option value="away" '+(event.match_location==="away"?"selected":"") +'>Away</option></select></div>'+
        '<div class="form-group"><label id="spEditVenueLabel" for="spEditVenue">'+(isHomeMatch?"Home venue":event.event_type==="match"?"Away venue / address":"Location")+'</label><textarea id="spEditVenue" maxlength="500" rows="3" placeholder="'+(event.event_type==="match"&&!isHomeMatch?"Enter away ground name and full address":"Enter venue or full address")+'" '+(isHomeMatch?'readonly':'')+'>'+spEsc(event.venue||(isHomeMatch?"Rushden & Higham RUFC":""))+'</textarea><div id="spEditVenueHint" class="sp-field-hint">'+(isHomeMatch?"The club home venue is set automatically.":event.event_type==="match"?"Enter the opposition's ground or full address.":"")+'</div></div>'+
        '<div class="form-group"><label for="spEditNotes">Notes</label><textarea id="spEditNotes" maxlength="1000" rows="3" placeholder="Add useful information for coaches and parents">'+spEsc(event.notes||"")+'</textarea></div>'+
        '<div class="form-group"><label class="sp-availability-setting"><span><strong>Request availability</strong><small>Parents will be asked to respond for this event.</small></span><span class="sp-switch"><input type="checkbox" id="spEditAvailability" '+(event.availability_enabled!==false && !["holiday","cancelled"].includes(event.event_type)?"checked":"")+' '+(["holiday","cancelled"].includes(event.event_type)?"disabled":"")+'><span class="sp-switch-track"></span></span></label><div class="sp-field-hint">On by default for training, matches and other events. Holidays and cancelled events cannot request availability.</div></div>'+ 
        '<div class="sp-editor-actions"><button class="primary-button" onclick="saveSeasonPlannerEvent('+event.id+')">Save changes</button> <button class="secondary-button" onclick="spSetPage(\'calendar\')">Cancel</button></div>'+
        '</div></section>';
}

async function saveSeasonPlannerEvent(id) {
    if(!spCoachOrSenior()) return;
    const event=seasonPlannerData.events.find(x=>Number(x.id)===Number(id));
    if(!event || event.event_date<=spToday())
        return appAlert("Past sessions cannot be changed.","Past session","warning");
    const v=k=>document.getElementById(k)?.value;
    const selectedGroups=[...document.querySelectorAll(".spEditGroup:checked")];
    const ids=currentRole==="coach"
        ? selectedGroups.map(x=>Number(x.value))
        : selectedGroups.map(x=>Number(x.dataset.eventId)).filter(Boolean);
    const ageGroupIds=currentRole==="coach"?[]:selectedGroups.map(x=>Number(x.value));
    const type=v("spEditType");
    const matchLocation=type==="match"?(v("spEditMatchLocation")||"home"):null;
    let venue=(v("spEditVenue")||"").trim();
    if(type==="match" && matchLocation==="home") venue="Rushden & Higham RUFC";
    const startTime=v("spEditStart")||null, endTime=v("spEditEnd")||null;
    const date=v("spEditDate"), title=(v("spEditTitle")||"").trim();
    if(!ids.length) return appAlert("Select at least one age group.","No age groups selected","warning");
    if(!title || !date || (startTime&&endTime&&endTime<=startTime))
        return appAlert("Enter an opposition/event name, date and valid session times.","Check details","warning");
    if(date<=spToday()) return appAlert("Only future sessions can be changed.","Past session","warning");
    if(type==="match" && matchLocation==="away" && !venue)
        return appAlert("Enter the away venue or address.","Away venue required","warning");
    try {
        const availabilityEnabled=!["holiday","cancelled"].includes(type) && !!document.getElementById("spEditAvailability")?.checked;
        let ok;
        if(currentRole==="coach") {
            const allowedIds=(selectedAgeGroups||[]).map(name=>{
                const group=seasonPlannerData.age_groups.find(g=>g.age_group===name || g.display_name===name);
                return group?Number(group.id):null;
            }).filter(Boolean);
            ok=await spRPC("update_coach_season_planner_event_group",{
                supplied_code:currentAccessPIN, requested_age_group_ids:allowedIds, requested_event_ids:ids,
                requested_event_date:date, requested_event_type:type, requested_title:title,
                requested_start_time:startTime, requested_end_time:endTime, requested_venue:venue||null,
                requested_opposition:type==="match"?title:null, requested_match_location:matchLocation,
                requested_notes:(v("spEditNotes")||"").trim()||null, requested_availability_enabled:availabilityEnabled
            });
        } else {
            ok=await spRPC("update_season_planner_event_group_shared_v3",{
                supplied_code:currentSeniorPIN, requested_source_event_id:Number(event.id),
                requested_event_ids:ids, requested_age_group_ids:ageGroupIds,
                requested_event_date:date, requested_event_type:type, requested_title:title,
                requested_start_time:startTime, requested_end_time:endTime, requested_venue:venue||null,
                requested_opposition:type==="match"?title:null, requested_match_location:matchLocation,
                requested_notes:(v("spEditNotes")||"").trim()||null,
                requested_availability_enabled:availabilityEnabled
            });
        }
        if(ok!==true) throw new Error(currentRole==="coach"?"This event could not be split safely. If parents have already responded to a shared event, ask an Admin to make the change so existing responses are preserved.":"The selected sessions could not be updated. Check the date is within the season and all sessions are still in the future.");
        seasonPlannerEditingEventId=null;
        seasonPlannerPage="calendar";
        if(currentRole==="coach") await loadCoachSeasonPlanner(); else await loadSeasonPlanner(null,true);
        const availabilitySync = matchAdminCall("parent_home",{action:"sync_calendar"});
        await appAlert("Updated "+(currentRole==="coach"?ids.length:ageGroupIds.length)+" age-group session(s). Parent availability is updating in the background.","Events updated","success");
        try {
            await availabilitySync;
        } catch(syncError) {
            console.error("Season Planner availability sync failed:",syncError);
            await appAlert("The event details were saved, but the parent availability link could not be synchronised. Please try refreshing the calendar. "+(syncError.message||""),"Availability sync needed","warning");
        }
    } catch(e) {
        await appAlert(e.message||"Unable to update sessions.","Update failed","danger");
    }
}
