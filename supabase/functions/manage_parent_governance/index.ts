import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function response(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function normaliseName(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

async function resolveActor(db: any, token: string, installationId: string, role: "coach" | "senior") {
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  const { data, error } = await db.rpc("get_authenticated_person_id", {
    supplied_credential: token,
    required_access_role: role,
    supplied_installation_id: installationId,
  });
  if (error || !data) return null;

  // System Admin accounts can carry technical dual-role assignments in the
  // legacy role model. They must never inherit club parent-governance authority.
  const { data: account, error: accountError } = await db.from("approved_users")
    .select("active,system_admin_authorised")
    .eq("person_id", String(data)).maybeSingle();
  if (accountError || !account?.active || account.system_admin_authorised === true) return null;
  return String(data);
}

async function getCoachScope(db: any, personId: string) {
  const { data, error } = await db.from("user_age_group_assignments")
    .select("age_group_id").eq("person_id", personId);
  if (error) throw new Error("Unable to load Coach age-group permissions");
  const assignments = (data ?? []) as Array<{ age_group_id: number | string | null }>;
  const ageGroupIds: number[] = assignments
    .map((assignment) => Number(assignment.age_group_id))
    .filter((id) => Number.isInteger(id) && id > 0);
  return [...new Set<number>(ageGroupIds)];
}

async function getParentsForCoach(db: any, ageGroupIds: number[]) {
  if (!ageGroupIds.length) return [];

  // Coach scope is based on actual Parent Portal fixture submissions, not
  // saved-child profiles. A parent with a saved child but no submitted
  // availability for this age group is not exposed to the Coach.
  const { data: availability, error: availabilityError } = await db.from("match_availability")
    .select("submission_id").in("age_group_id", ageGroupIds);
  if (availabilityError) throw new Error("Unable to load submitted Parent Portal children");

  const submissionIds = [...new Set((availability ?? [])
    .map((row: any) => Number(row.submission_id))
    .filter((id: number) => Number.isInteger(id) && id > 0))];
  if (!submissionIds.length) return [];

  const { data: submissions, error: submissionsError } = await db.from("match_submissions")
    .select("id,parent_name,family_id,last_updated_by_parent_id")
    .in("id", submissionIds);
  if (submissionsError) throw new Error("Unable to load Parent Portal submissions");

  const parentIds = new Set<number>();
  const familyIds = new Set<number>();
  const submittedNames = new Set<string>();
  for (const submission of submissions ?? []) {
    const parentId = Number(submission.last_updated_by_parent_id);
    const familyId = Number(submission.family_id);
    if (Number.isInteger(parentId) && parentId > 0) parentIds.add(parentId);
    if (Number.isInteger(familyId) && familyId > 0) familyIds.add(familyId);
    if (typeof submission.parent_name === "string" && submission.parent_name.trim()) {
      submittedNames.add(normaliseName(submission.parent_name));
    }
  }

  if (familyIds.size) {
    const { data: members, error: membersError } = await db.from("match_parent_family_members")
      .select("parent_access_id").in("family_id", [...familyIds]);
    if (membersError) throw new Error("Unable to load Parent Portal family members");
    for (const member of members ?? []) {
      const id = Number(member.parent_access_id);
      if (Number.isInteger(id) && id > 0) parentIds.add(id);
    }
  }

  // Older submissions may pre-date the explicit parent/family foreign keys.
  // Resolve those only by the stored parent name; never link to Club Check-In
  // player records.
  let parentsByName: any[] = [];
  if (submittedNames.size) {
    const { data, error } = await db.from("match_parent_access")
      .select("id,parent_name,verification_status,verified_at,verification_note,rejected_at,rejection_reason,review_blocked_at,review_block_reason,created_at,last_activity_at,family_id,disabled_at,is_test_account")
      .is("disabled_at", null).eq("is_test_account", false);
    if (error) throw new Error("Unable to resolve older Parent Portal submissions");
    parentsByName = (data ?? []).filter((parent: any) => submittedNames.has(normaliseName(parent.parent_name)));
    for (const parent of parentsByName) {
      const id = Number(parent.id);
      if (Number.isInteger(id) && id > 0) parentIds.add(id);
    }
  }

  if (!parentIds.size) return [];
  const { data: parents, error } = await db.from("match_parent_access")
    .select("id,parent_name,verification_status,verified_at,verification_note,rejected_at,rejection_reason,review_blocked_at,review_block_reason,created_at,last_activity_at,family_id,disabled_at,is_test_account")
    .in("id", [...parentIds]).is("disabled_at", null).eq("is_test_account", false)
    .order("created_at", { ascending: false });
  if (error) throw new Error("Unable to load parent accounts");
  return parents ?? [];
}

async function audit(db: any, actorId: string, action: string, parentId: number | null, details: Record<string, unknown> = {}) {
  try {
    await db.from("user_access_audit_log").insert({
      actor_person_id: actorId,
      target_person_id: actorId,
      action: "parent_governance_" + action,
      old_values: {},
      new_values: { ...details, parent_access_id: parentId, target_type: parentId === null ? "governance_record" : "parent_account" },
    });
  } catch (error) {
    console.error("Parent governance audit failed", error);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return response({ error: "Method not allowed" }, 405);

  try {
    const body = await req.json();
    const token = body?.session_token;
    const installationId = body?.installation_id;
    const action = body?.action;
    if (typeof token !== "string" || typeof installationId !== "string" ||
        !installationId.trim() || typeof action !== "string") {
      return response({ error: "Invalid request" }, 400);
    }

    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !key) return response({ error: "Service unavailable" }, 500);
    const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });

    // The active dashboard determines the requested governance scope. Never
    // promote a Coach-dashboard session to Admin merely because the account
    // also carries an Admin role.
    const dashboardContext = body?.dashboard_context;
    if (dashboardContext !== "coach" && dashboardContext !== "admin") {
      return response({ error: "A valid dashboard access context is required." }, 400);
    }
    const adminId = dashboardContext === "admin"
      ? await resolveActor(db, token, installationId.trim(), "senior")
      : null;
    const coachId = dashboardContext === "coach"
      ? await resolveActor(db, token, installationId.trim(), "coach")
      : null;
    if (!adminId && !coachId) return response({ error: "Your session does not have access to this dashboard's parent-management scope." }, 403);
    const actorId = adminId || coachId!;
    const actorRole = dashboardContext;
    const coachAgeGroupIds = coachId ? await getCoachScope(db, coachId) : [];

    if (action === "dashboard_counts") {
      if (!adminId) return response({ error: "Only an Admin can view club-wide parent access counts." }, 403);
      const [reviewResult, parentResult] = await Promise.all([
        db.from("match_parent_registration_reviews").select("id", { count: "exact", head: true }).eq("status", "pending"),
        db.from("match_parent_access").select("id,verification_status,review_blocked_at").is("disabled_at", null).eq("is_test_account", false),
      ]);
      if (reviewResult.error || parentResult.error) throw new Error("Unable to load parent access counts");
      const parentIds = (parentResult.data ?? []).map((p: any) => Number(p.id));
      const historyResult = parentIds.length
        ? await db.from("match_parent_verification_history")
            .select("parent_access_id,action,occurred_at")
            .in("parent_access_id", parentIds)
            .order("occurred_at", { ascending: false })
        : { data: [], error: null };
      if (historyResult.error) throw new Error("Unable to load parent decision history");
      const latestAction = new Map<number, string>();
      for (const item of historyResult.data ?? []) {
        const id = Number(item.parent_access_id);
        if (!latestAction.has(id)) latestAction.set(id, item.action);
      }
      const reversalIds = new Set((parentResult.data ?? [])
        .filter((p: any) => latestAction.get(Number(p.id)) === "verification_revoked")
        .map((p: any) => Number(p.id)));
      const registrationReviews = reviewResult.count ?? 0;
      const blockedOrReversed = (parentResult.data ?? []).filter((p: any) =>
        !!p.review_blocked_at || reversalIds.has(Number(p.id))
      ).length;
      const pendingVerification = (parentResult.data ?? []).filter((p: any) =>
        (p.verification_status === null || p.verification_status === "pending") &&
        !p.review_blocked_at && !reversalIds.has(Number(p.id))
      ).length;
      return response({
        success: true,
        pending_review: registrationReviews + blockedOrReversed,
        pending_verification: pendingVerification
      });
    }

    if (action === "list") {
      const parentRows = adminId
        ? (await db.from("match_parent_access")
            .select("id,parent_name,verification_status,verified_at,verification_note,rejected_at,rejection_reason,review_blocked_at,review_block_reason,created_at,last_activity_at,family_id,disabled_at,is_test_account")
            .is("disabled_at", null).eq("is_test_account", false)
            .order("created_at", { ascending: false })).data
        : await getParentsForCoach(db, coachAgeGroupIds);
      if (!parentRows) throw new Error("Unable to load parent accounts");
      const parents = parentRows.filter((p: any) => (p.verification_status || "pending") !== "rejected");
      const rejectedParents = parentRows.filter((p: any) => p.verification_status === "rejected");

      const [reviewsResult, registerResult, historyResult] = adminId ? await Promise.all([
        db.from("match_parent_registration_reviews")
          .select("id,submitted_parent_name,rejected_register_id,status,submitted_at,reviewed_at,review_notes,original_parent_access_id,later_parent_access_id,linked_parent_access_id")
          .eq("status", "pending").order("submitted_at", { ascending: false }),
        db.from("match_parent_rejected_register")
          .select("id,parent_name,reason,active,created_at,closed_at")
          .order("created_at", { ascending: false }),
        db.from("match_parent_verification_history")
          .select("parent_access_id,action,previous_status,new_status,reason,occurred_at")
          .in("parent_access_id", parentRows.map((p: any) => Number(p.id)))
          .order("occurred_at", { ascending: false }),
      ]) : [{ data: [], error: null }, { data: [], error: null }, { data: [], error: null }];
      if (reviewsResult.error || registerResult.error || historyResult.error) throw new Error("Unable to load Admin review records");
      const latestParentHistory = new Map<number, any>();
      for (const item of historyResult.data ?? []) {
        const id = Number(item.parent_access_id);
        if (!latestParentHistory.has(id)) latestParentHistory.set(id, item);
      }
      const reversalReviewById = new Map<number, any>(
        [...latestParentHistory.entries()]
          .filter(([, item]) => item.action === "verification_revoked")
          .map(([id, item]) => [id, item])
      );
      const accountIds = [...new Set((reviewsResult.data ?? []).flatMap((r: any) => [r.original_parent_access_id, r.later_parent_access_id]).filter((id: any) => Number.isInteger(Number(id))).map(Number))];
      const accountResult = accountIds.length
        ? await db.from("match_parent_access").select("id,parent_name,created_at,verification_status").in("id", accountIds).eq("is_test_account", false)
        : { data: [], error: null };
      if (accountResult.error) throw new Error("Unable to load accounts for identity reviews");
      const accountsById = new Map((accountResult.data ?? []).map((p: any) => [Number(p.id), p]));
      const registrationReviews = (reviewsResult.data ?? []).map((r: any) => ({
        ...r,
        original_parent: accountsById.get(Number(r.original_parent_access_id)) ?? null,
        later_parent: accountsById.get(Number(r.later_parent_access_id)) ?? null,
      }));
      const mapParent = (p: any) => ({
        id: p.id, parent_name: p.parent_name, verification_status: p.verification_status || "pending",
        verified_at: p.verified_at, verification_note: p.verification_note,
        rejected_at: p.rejected_at, rejection_reason: p.rejection_reason,
        review_blocked_at: p.review_blocked_at, review_block_reason: p.review_block_reason,
        verification_reversal_review: reversalReviewById.has(Number(p.id)),
        verification_reversal_reason: reversalReviewById.get(Number(p.id))?.reason ||
          "A previous verification decision was reversed. Admin review is required before treating this as an ordinary pending request.",
        created_at: p.created_at, last_activity_at: p.last_activity_at,
      });
      const result = parents.map(mapParent);
      const rejectedResult = rejectedParents.map(mapParent);
      return response({
        success: true, actor_role: actorRole, parents: result, rejected_parents: rejectedResult,
        registration_reviews: registrationReviews,
        rejected_register: registerResult.data ?? [],
        summary: {
          total: result.length + rejectedResult.length,
          pending: result.filter((x: any) => x.verification_status === "pending" && !x.review_blocked_at && !x.verification_reversal_review).length,
          review: result.filter((x: any) => !!x.review_blocked_at || x.verification_reversal_review).length + (reviewsResult.data ?? []).length,
          verified: result.filter((x: any) => x.verification_status === "verified").length,
          rejected: rejectedResult.length,
        },
        coach_age_group_ids: coachAgeGroupIds,
      });
    }

    if (action === "decide_parent") {
      const parentId = Number(body?.parent_id);
      const decision = body?.decision;
      const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
      if (!Number.isInteger(parentId) || parentId <= 0 || !["verified", "rejected", "pending"].includes(decision)) {
        return response({ error: "Invalid parent decision" }, 400);
      }
      if (decision === "rejected" && reason.length < 5) return response({ error: "Enter a reason of at least five characters." }, 400);
      if (reason.length > 2000) return response({ error: "Reason is too long." }, 400);

      const { data: existing, error: existingError } = await db.from("match_parent_access")
        .select("id,parent_name,verification_status,review_blocked_at,family_id").eq("id", parentId).maybeSingle();
      if (existingError || !existing) return response({ error: "Parent account not found." }, 404);
      if (coachId) {
        const scoped = await getParentsForCoach(db, coachAgeGroupIds);
        if (!scoped.some((x: any) => Number(x.id) === parentId)) return response({ error: "This parent is outside your assigned age groups." }, 403);
        if (existing.review_blocked_at) return response({ error: "Only an Admin can clear a rejected-register name-match review." }, 403);
      }

      const { data: decisionResult, error: decisionError } = await db.rpc("record_parent_governance_decision", {
        p_parent_access_id: parentId,
        p_decision: decision,
        p_reason: reason,
        p_actor_person_id: actorId,
        p_actor_role: actorRole,
        p_expected_status: existing.verification_status || "pending",
      });
      if (decisionError || !decisionResult?.ok) {
        const reasonCode = decisionResult?.reason;
        return response({
          error: reasonCode === "state_changed"
            ? "The parent record changed. Refresh and try again."
            : reasonCode === "admin_review_required"
              ? "Only an Admin can resolve this registration review."
              : decisionError?.message || "Unable to save the parent decision."
        }, reasonCode === "state_changed" ? 409 : 400);
      }
      await audit(db, actorId, decision, parentId, { decision, reason });
      return response({ success: true });
    }

    if (action === "review_registration") {
      if (!adminId) return response({ error: "Only an Admin can review possible rejected-parent matches." }, 403);
      const reviewId = Number(body?.review_id);
      const decision = body?.decision;
      const suppliedNotes = typeof body?.notes === "string" ? body.notes.trim() : "";
      if (!Number.isInteger(reviewId) || reviewId <= 0 || !["cleared", "rejected"].includes(decision) || suppliedNotes.length > 2000) {
        return response({ error: "Choose a valid review decision and keep notes under 2,000 characters." }, 400);
      }
      const notes = suppliedNotes || (decision === "cleared"
        ? "Admin decision: Different people — allow the later registration."
        : "Admin decision: Same person — reject the later registration.");
      const { data: reviewResult, error: reviewError } = await db.rpc("record_parent_registration_review_decision", {
        p_review_id: reviewId,
        p_decision: decision,
        p_notes: notes,
        p_actor_person_id: actorId,
      });
      if (reviewError || !reviewResult?.ok) {
        const reasonCode = reviewResult?.reason;
        return response({
          error: reasonCode === "already_decided"
            ? "This registration review has already been decided."
            : reviewError?.message || "Unable to save the registration review."
        }, reasonCode === "already_decided" ? 409 : 400);
      }
      await audit(db, actorId, "registration_" + decision, null, { review_id: reviewId, notes });
      return response({ success: true });
    }

    if (action === "clear_review_block") {
      if (!adminId) return response({ error: "Only an Admin can clear a temporary registration review block." }, 403);
      const parentId = Number(body?.parent_id);
      const notes = typeof body?.notes === "string" ? body.notes.trim() : "";
      if (!Number.isInteger(parentId) || parentId <= 0 || notes.length < 5 || notes.length > 2000) {
        return response({ error: "Enter a reason for clearing the review block." }, 400);
      }
      const { data: parent, error: parentError } = await db.from("match_parent_access")
        .select("id,parent_name,verification_status,review_blocked_at").eq("id", parentId).maybeSingle();
      if (parentError || !parent) return response({ error: "Parent account not found." }, 404);
      if (!parent.review_blocked_at) return response({ error: "This parent is not currently review-blocked." }, 409);
      const { data: updated, error: updateError } = await db.from("match_parent_access").update({
        review_blocked_at: null, review_block_reason: null, review_register_id: null,
        rejected_name_reviewed_at: new Date().toISOString(),
      }).eq("id", parentId).not("review_blocked_at", "is", null).select("id").maybeSingle();
      if (updateError || !updated) return response({ error: "The parent review state changed. Refresh and try again." }, 409);
      const { error: historyError } = await db.from("match_parent_verification_history").insert({
        parent_access_id: parentId, parent_name_snapshot: parent.parent_name,
        action: "review_cleared", previous_status: parent.verification_status || "pending",
        new_status: parent.verification_status || "pending", reason: notes,
        actor_person_id: actorId, actor_role: "admin",
      });
      if (historyError) throw new Error("Temporary block cleared but decision history could not be recorded.");
      await audit(db, actorId, "review_block_cleared", parentId, { notes });
      return response({ success: true });
    }

    if (action === "add_rejected_register") {
      if (!adminId) return response({ error: "Only an Admin can manage the rejected-parent register." }, 403);
      const name = typeof body?.parent_name === "string" ? body.parent_name.trim() : "";
      const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
      if (name.length < 2 || name.length > 100 || reason.length < 5 || reason.length > 2000) return response({ error: "Enter a parent name and a clear reason." }, 400);
      const { data, error } = await db.from("match_parent_rejected_register")
        .insert({ parent_name: name, reason, created_by_person_id: actorId })
        .select("id").single();
      if (error) throw new Error("Unable to add rejected-parent register entry");
      await audit(db, actorId, "register_added", null, { register_id: data.id, parent_name: name });
      return response({ success: true, id: data.id });
    }

    if (action === "close_rejected_register") {
      if (!adminId) return response({ error: "Only an Admin can manage the rejected-parent register." }, 403);
      const registerId = Number(body?.register_id);
      const notes = typeof body?.notes === "string" ? body.notes.trim() : "";
      if (!Number.isInteger(registerId) || registerId <= 0 || notes.length < 5) return response({ error: "Enter a reason for closing this register entry." }, 400);
      const { error } = await db.from("match_parent_rejected_register").update({
        active: false, closed_at: new Date().toISOString(), closed_by_person_id: actorId, closure_note: notes,
      }).eq("id", registerId).eq("active", true);
      if (error) throw new Error("Unable to close rejected-parent register entry");
      await audit(db, actorId, "register_closed", null, { register_id: registerId, notes });
      return response({ success: true });
    }

    return response({ error: "Unknown action" }, 400);
  } catch (error) {
    console.error("Parent governance request failed", error);
    return response({ error: error instanceof Error ? error.message : "Request failed" }, 500);
  }
});
