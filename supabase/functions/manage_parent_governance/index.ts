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
  return value.trim().toLowerCase().replace(/\\s+/g, " ");
}

async function resolveActor(db: any, token: string, installationId: string, role: "coach" | "senior") {
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  const { data, error } = await db.rpc("get_authenticated_person_id", {
    supplied_credential: token,
    required_access_role: role,
    supplied_installation_id: installationId,
  });
  return error || !data ? null : String(data);
}

async function getCoachScope(db: any, personId: string) {
  const { data, error } = await db.from("user_age_group_assignments")
    .select("age_group_id").eq("person_id", personId);
  if (error) throw new Error("Unable to load Coach age-group permissions");
  return [...new Set((data ?? []).map((x: any) => Number(x.age_group_id)).filter((x: number) => Number.isInteger(x) && x > 0))];
}

async function getParentsForCoach(db: any, ageGroupIds: number[]) {
  if (!ageGroupIds.length) return [];
  const { data: availability, error: availabilityError } = await db.from("match_availability")
    .select("submission_id").in("age_group_id", ageGroupIds);
  if (availabilityError) throw new Error("Unable to identify parents in your age groups");
  const submissionIds = [...new Set((availability ?? []).map((x: any) => Number(x.submission_id)).filter((x: number) => x > 0))];
  const submissionsResult = submissionIds.length
    ? await db.from("match_submissions").select("id,family_id,last_updated_by_parent_id").in("id", submissionIds)
    : { data: [], error: null };
  if (submissionsResult.error) throw new Error("Unable to load parent submissions");

  const parentIds = new Set<number>();
  const familyIds = new Set<number>();
  for (const row of submissionsResult.data ?? []) {
    if (row.last_updated_by_parent_id) parentIds.add(Number(row.last_updated_by_parent_id));
    if (row.family_id) familyIds.add(Number(row.family_id));
  }

  // Include parents who have saved a child for one of the Coach's teams,
  // even if they have not submitted availability for a fixture yet.
  const { data: savedChildren, error: childrenError } = await db.from("match_parent_saved_children")
    .select("owner_parent_id,family_id").in("age_group_id", ageGroupIds).eq("active", true);
  if (childrenError) throw new Error("Unable to load saved-child parent links");
  for (const child of savedChildren ?? []) {
    if (child.owner_parent_id) parentIds.add(Number(child.owner_parent_id));
    if (child.family_id) familyIds.add(Number(child.family_id));
  }
  if (familyIds.size) {
    const { data: members, error } = await db.from("match_parent_family_members")
      .select("parent_access_id").in("family_id", [...familyIds]);
    if (error) throw new Error("Unable to load family parent access");
    for (const row of members ?? []) parentIds.add(Number(row.parent_access_id));
    const { data: familyParents, error: familyError } = await db.from("match_parent_access")
      .select("id").in("family_id", [...familyIds]);
    if (familyError) throw new Error("Unable to load family parent accounts");
    for (const row of familyParents ?? []) parentIds.add(Number(row.id));
  }
  const { data: byIds, error: idError } = parentIds.size
    ? await db.from("match_parent_access").select("id").in("id", [...parentIds])
    : { data: [], error: null };
  if (idError) throw new Error("Unable to load parent accounts");
  const { data: allParents, error: parentError } = await db.from("match_parent_access")
    .select("id,parent_name,verification_status,verified_at,verification_note,rejected_at,rejection_reason,review_blocked_at,review_block_reason,created_at,last_activity_at,family_id,disabled_at")
    .is("disabled_at", null);
  if (parentError) throw new Error("Unable to load parent accounts");
  const scopedIds = new Set<number>((byIds ?? []).map((x: any) => Number(x.id)));
  // Only explicit parent/family links establish team scope. Name-only matches
  // are deliberately excluded to prevent same-name parents in other teams
  // becoming visible to a Coach.
  return (allParents ?? []).filter((x: any) => scopedIds.has(Number(x.id)));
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

    // Role is verified against the live personal session, not a client-supplied role.
    const adminId = await resolveActor(db, token, installationId.trim(), "senior");
    const coachId = adminId ? null : await resolveActor(db, token, installationId.trim(), "coach");
    if (!adminId && !coachId) return response({ error: "Your session does not have parent-management access." }, 403);
    const actorId = adminId || coachId!;
    const actorRole = adminId ? "admin" : "coach";
    const coachAgeGroupIds = coachId ? await getCoachScope(db, coachId) : [];

    if (action === "list") {
      const parents = adminId
        ? (await db.from("match_parent_access")
            .select("id,parent_name,verification_status,verified_at,verification_note,rejected_at,rejection_reason,review_blocked_at,review_block_reason,created_at,last_activity_at,family_id,disabled_at")
            .is("disabled_at", null)
            .order("created_at", { ascending: false })).data
        : await getParentsForCoach(db, coachAgeGroupIds);
      if (!parents) throw new Error("Unable to load parent accounts");

      const [reviewsResult, registerResult] = adminId ? await Promise.all([
        db.from("match_parent_registration_reviews")
          .select("id,submitted_parent_name,rejected_register_id,status,submitted_at,reviewed_at,review_notes")
          .eq("status", "pending").order("submitted_at", { ascending: false }),
        db.from("match_parent_rejected_register")
          .select("id,parent_name,reason,active,created_at,closed_at")
          .order("created_at", { ascending: false }),
      ]) : [{ data: [], error: null }, { data: [], error: null }];
      if (reviewsResult.error || registerResult.error) throw new Error("Unable to load Admin review records");
      const result = parents.map((p: any) => ({
        id: p.id, parent_name: p.parent_name, verification_status: p.verification_status || "pending",
        verified_at: p.verified_at, verification_note: p.verification_note,
        rejected_at: p.rejected_at, rejection_reason: p.rejection_reason,
        review_blocked_at: p.review_blocked_at, review_block_reason: p.review_block_reason,
        created_at: p.created_at, last_activity_at: p.last_activity_at,
      }));
      return response({
        success: true, actor_role: actorRole, parents: result,
        registration_reviews: reviewsResult.data ?? [],
        rejected_register: registerResult.data ?? [],
        summary: {
          total: result.length,
          pending: result.filter((x: any) => x.verification_status === "pending" && !x.review_blocked_at).length,
          review: result.filter((x: any) => !!x.review_blocked_at).length + (reviewsResult.data ?? []).length,
          verified: result.filter((x: any) => x.verification_status === "verified").length,
          rejected: result.filter((x: any) => x.verification_status === "rejected").length,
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

      const now = new Date().toISOString();
      const update = decision === "verified"
        ? { verification_status: "verified", verified_at: now, verified_by_person_id: actorId, verification_note: reason || null, rejected_at: null, rejected_by_person_id: null, rejection_reason: null, review_blocked_at: null, review_block_reason: null, review_register_id: null, rejected_name_reviewed_at: now }
        : decision === "rejected"
          ? { verification_status: "rejected", verified_at: null, verified_by_person_id: null, rejected_at: now, rejected_by_person_id: actorId, rejection_reason: reason, review_blocked_at: null, review_block_reason: null, review_register_id: null }
          : { verification_status: "pending", verified_at: null, verified_by_person_id: null, verification_note: reason || null };
      const { data: updatedParent, error: updateError } = await db.from("match_parent_access").update(update)
        .eq("id", parentId).eq("verification_status", existing.verification_status || "pending")
        .select("id").maybeSingle();
      if (updateError || !updatedParent) return response({ error: "The parent record changed. Refresh and try again." }, 409);
      const { error: historyError } = await db.from("match_parent_verification_history").insert({
        parent_access_id: parentId, parent_name_snapshot: existing.parent_name,
        action: decision === "verified" ? "verified" : decision === "rejected" ? "rejected" : "verification_revoked",
        previous_status: existing.verification_status || "pending", new_status: decision,
        reason: reason || null, actor_person_id: actorId, actor_role: actorRole,
      });
      if (historyError) throw new Error("Decision saved but history could not be recorded. Contact technical support.");
      await audit(db, actorId, decision, parentId, { decision, reason });
      return response({ success: true });
    }

    if (action === "review_registration") {
      if (!adminId) return response({ error: "Only an Admin can review possible rejected-parent matches." }, 403);
      const reviewId = Number(body?.review_id);
      const decision = body?.decision;
      const notes = typeof body?.notes === "string" ? body.notes.trim() : "";
      if (!Number.isInteger(reviewId) || reviewId <= 0 || !["cleared", "rejected"].includes(decision) || notes.length < 5 || notes.length > 2000) {
        return response({ error: "Choose a decision and provide review notes." }, 400);
      }
      const { data: review, error } = await db.from("match_parent_registration_reviews")
        .select("id,submitted_parent_name,rejected_register_id,linked_parent_access_id,status")
        .eq("id", reviewId).maybeSingle();
      if (error || !review) return response({ error: "Registration review not found." }, 404);
      if (review.status !== "pending") return response({ error: "This registration review has already been decided." }, 409);
      const { data: savedReview, error: updateError } = await db.from("match_parent_registration_reviews").update({
        status: decision, reviewed_at: new Date().toISOString(), reviewed_by_person_id: actorId, review_notes: notes,
      }).eq("id", reviewId).eq("status", "pending").select("id").maybeSingle();
      if (updateError || !savedReview) return response({ error: "This registration review has already been decided or could not be saved." }, 409);
      if (decision === "cleared" && !review.linked_parent_access_id) {
        const { error: clearanceError } = await db.from("match_parent_registration_name_clearances").upsert({
          normalised_name: normaliseName(review.submitted_parent_name),
          cleared_by_person_id: actorId,
          clearance_reason: notes,
          created_at: new Date().toISOString(),
          expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
          consumed_at: null,
        }, { onConflict: "normalised_name" });
        if (clearanceError) throw new Error("Unable to record the registration clearance");
      }
      if (review.linked_parent_access_id) {
        if (decision === "cleared") {
          const { error: parentClearError } = await db.from("match_parent_access").update({
            review_blocked_at: null, review_block_reason: null, review_register_id: null,
            rejected_name_reviewed_at: new Date().toISOString(),
          }).eq("id", review.linked_parent_access_id);
          if (parentClearError) throw new Error("Unable to clear the parent review block");
        } else {
          const { error: parentRejectError } = await db.from("match_parent_access").update({
            verification_status: "rejected", rejected_at: new Date().toISOString(),
            rejected_by_person_id: actorId, rejection_reason: notes,
            review_blocked_at: null, review_block_reason: null, review_register_id: null,
          }).eq("id", review.linked_parent_access_id);
          if (parentRejectError) throw new Error("Unable to reject the parent account");
        }
        await db.from("match_parent_verification_history").insert({
          parent_access_id: review.linked_parent_access_id, parent_name_snapshot: review.submitted_parent_name,
          action: decision === "cleared" ? "review_cleared" : "rejected",
          previous_status: "pending", new_status: decision === "cleared" ? "pending" : "rejected",
          reason: notes, actor_person_id: actorId, actor_role: "admin",
          rejected_register_id: review.rejected_register_id,
        });
      }
      await audit(db, actorId, "registration_" + decision, review.linked_parent_access_id ?? null, { review_id: reviewId, notes });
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
