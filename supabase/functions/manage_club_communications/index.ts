import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const BUCKET = "club-announcements";
const MAX_FILE_SIZE = 15 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

function response(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function cleanText(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function safeFileName(value: string) {
  return value.replaceAll("/", "_").replaceAll("\\", "_").replace(/[^a-zA-Z0-9._() -]/g, "_").slice(0, 180) || "attachment";
}

async function resolveActor(db: any, token: string, installationId: string, role: "admin" | "coach") {
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  const { data: personId, error } = await db.rpc("get_authenticated_person_id", {
    supplied_credential: token,
    required_access_role: role === "admin" ? "senior" : "coach",
    supplied_installation_id: installationId,
  });
  if (error || !personId) return null;

  const { data: account, error: accountError } = await db.from("approved_users")
    .select("active,system_admin_authorised")
    .eq("person_id", String(personId)).maybeSingle();
  if (accountError || !account?.active || account.system_admin_authorised === true) return null;

  const { data: assignments, error: roleError } = await db.from("user_role_assignments")
    .select("role_key").eq("person_id", String(personId));
  if (roleError) return null;
  const roles = new Set((assignments ?? []).map((row: any) => String(row.role_key)));
  if (role === "admin" && !roles.has("admin")) return null;
  if (role === "coach" && !roles.has("coach")) return null;
  return String(personId);
}

async function writeAudit(db: any, announcementId: string, actorId: string, action: string,
  oldValues: Record<string, unknown> = {}, newValues: Record<string, unknown> = {}) {
  const { error } = await db.from("club_announcement_audit").insert({
    announcement_id: announcementId,
    actor_person_id: actorId,
    action,
    old_values: oldValues,
    new_values: newValues,
  });
  if (error) throw new Error("Unable to record the communication history");
}

async function signAttachments(db: any, announcements: any[]) {
  for (const announcement of announcements) {
    const { data: attachments, error } = await db.from("club_announcement_attachments")
      .select("id,file_name,content_type,file_size,storage_path,created_at")
      .eq("announcement_id", announcement.id)
      .order("created_at", { ascending: true });
    if (error) throw new Error("Unable to load communication attachments");
    announcement.attachments = [];
    for (const attachment of attachments ?? []) {
      const { data, error: signedError } = await db.storage.from(BUCKET)
        .createSignedUrl(attachment.storage_path, 60 * 60);
      if (signedError || !data?.signedUrl) continue;
      announcement.attachments.push({
        id: attachment.id,
        file_name: attachment.file_name,
        content_type: attachment.content_type,
        file_size: attachment.file_size,
        url: data.signedUrl,
      });
    }
  }
  return announcements;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return response({ error: "Method not allowed" }, 405);

  try {
    const body = await req.json();
    const token = typeof body?.session_token === "string" ? body.session_token : "";
    const installationId = typeof body?.installation_id === "string" ? body.installation_id.trim() : "";
    const role = body?.role === "admin" ? "admin" : body?.role === "coach" ? "coach" : null;
    const action = typeof body?.action === "string" ? body.action : "";
    if (!token || !installationId || !role || !action) return response({ error: "Invalid request" }, 400);

    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !key) return response({ error: "Service unavailable" }, 500);
    const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
    const actorId = await resolveActor(db, token, installationId, role);
    if (!actorId) return response({ error: "Your session does not have permission to access club communications." }, 403);

    if (action === "list") {
      let query = db.from("club_announcements")
        .select("id,title,body,status,priority,pinned,published_at,expires_at,archived_at,created_by_person_id,updated_by_person_id,created_at,updated_at")
        .order("pinned", { ascending: false })
        .order("published_at", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false });
      if (role === "admin") {
        // Admins can see drafts, scheduled items and archived communications.
      } else {
        query = query.eq("status", "published").lte("published_at", new Date().toISOString());
      }
      const { data, error } = await query;
      if (error) throw new Error("Unable to load club communications");
      return response({ success: true, announcements: await signAttachments(db, data ?? []) });
    }

    if (role !== "admin") return response({ error: "Only an Admin can make changes to club communications." }, 403);


    if (action === "history") {
      const id = cleanText(body?.announcement_id, 80);
      if (!id) return response({ error: "Communication ID is required." }, 400);
      const { data: logs, error: historyError } = await db.from("club_announcement_audit")
        .select("id,action,actor_person_id,created_at")
        .eq("announcement_id", id)
        .order("created_at", { ascending: false })
        .limit(100);
      if (historyError) throw new Error("Unable to load communication history");
      const actorIds = [...new Set((logs ?? []).map((row: any) => String(row.actor_person_id)))];
      let actors: any[] = [];
      if (actorIds.length) {
        const { data, error } = await db.from("approved_users").select("person_id,name").in("person_id", actorIds);
        if (error) throw new Error("Unable to resolve communication history");
        actors = data ?? [];
      }
      const names = new Map(actors.map((row: any) => [String(row.person_id), String(row.name || "Club Admin")]));
      return response({
        success: true,
        history: (logs ?? []).map((row: any) => ({
          id: row.id, action: row.action, created_at: row.created_at,
          actor_name: names.get(String(row.actor_person_id)) || "Club Admin",
        })),
      });
    }

    if (action === "save") {
      const id = cleanText(body?.announcement_id, 80);
      const title = cleanText(body?.title, 180);
      const message = cleanText(body?.body, 12000);
      const status = body?.status === "published" ? "published" : "draft";
      const priority = body?.priority === "important" ? "important" : "normal";
      const pinned = body?.pinned === true;
      const publishedAt = status === "published"
        ? (typeof body?.published_at === "string" && body.published_at ? new Date(body.published_at).toISOString() : null)
        : null;
      const expiresAt = typeof body?.expires_at === "string" && body.expires_at
        ? new Date(body.expires_at).toISOString()
        : null;
      if (title.length < 1) return response({ error: "Enter a title." }, 400);
      if (status === "published" && !message) {
        if (!id) return response({ error: "Add a message or attachment before publishing." }, 400);
        const { count: attachmentCount, error: attachmentCountError } = await db.from("club_announcement_attachments")
          .select("id", { count: "exact", head: true }).eq("announcement_id", id);
        if (attachmentCountError) throw new Error("Unable to check communication attachments");
        if (!attachmentCount) return response({ error: "Add a message or attachment before publishing." }, 400);
      }
      if (status === "published" && !publishedAt) return response({ error: "Choose a valid publication date." }, 400);
      if (status === "published" && !expiresAt) return response({ error: "Choose a Display until date before publishing." }, 400);
      if (status === "published" && expiresAt && new Date(expiresAt).getTime() <= Date.now()) return response({ error: "Display until must be a future date." }, 400);
      if (expiresAt && publishedAt && new Date(expiresAt).getTime() <= new Date(publishedAt).getTime()) {
        return response({ error: "Display until must be after the publication date." }, 400);
      }

      const values = {
        title, body: message, status, priority, pinned,
        published_at: publishedAt, expires_at: expiresAt,
        archived_at: null, updated_by_person_id: actorId, updated_at: new Date().toISOString(),
      };
      if (!id) {
        const { data: created, error } = await db.from("club_announcements")
          .insert({ ...values, created_by_person_id: actorId })
          .select("id").single();
        if (error || !created) throw new Error("Unable to create the communication");
        await writeAudit(db, created.id, actorId, "created", {}, values);
        if (status === "published") await writeAudit(db, created.id, actorId, "published", {}, values);
        return response({ success: true, announcement_id: created.id });
      }

      const { data: existing, error: existingError } = await db.from("club_announcements")
        .select("id,title,body,status,priority,pinned,published_at,expires_at,archived_at")
        .eq("id", id).maybeSingle();
      if (existingError || !existing) return response({ error: "Communication not found." }, 404);
      if (existing.status === "archived") return response({ error: "Archived communications cannot be edited." }, 409);

      const sendParentNotification = body?.send_parent_notification === true;
      if (sendParentNotification && (
        status !== "published" || existing.status !== "published" || !publishedAt ||
        new Date(publishedAt).getTime() > Date.now() || !expiresAt ||
        new Date(expiresAt).getTime() <= Date.now()
      )) {
        return response({ error: "Parent update notifications are only available when editing a currently published communication. Save the change without the notification, or publish it first." }, 409);
      }

      const { error } = await db.from("club_announcements").update(values).eq("id", id);
      if (error) throw new Error("Unable to save the communication");
      await writeAudit(db, id, actorId, "edited", existing, values);
      if (status === "published" && existing.status !== "published") {
        await writeAudit(db, id, actorId, "published", existing, values);
      }

      let queuedParentCount = 0;
      let queuedCoachCount = 0;
      let queuedAdminCount = 0;
      if (sendParentNotification) {
        const { data: preferences, error: preferenceError } = await db.from("parent_push_preferences")
          .select("parent_access_id").eq("enabled", true);
        if (preferenceError) throw new Error("Communication saved, but parent notification preferences could not be loaded.");

        const parentIds = [...new Set((preferences ?? [])
          .map((row: any) => Number(row.parent_access_id)).filter((parentId: number) => Number.isInteger(parentId) && parentId > 0))];
        if (parentIds.length) {
          const { data: subscriptions, error: subscriptionError } = await db.from("parent_push_subscriptions")
            .select("parent_access_id").in("parent_access_id", parentIds).is("revoked_at", null);
          if (subscriptionError) throw new Error("Communication saved, but parent notification devices could not be loaded.");

          const subscribedIds = [...new Set((subscriptions ?? []).map((row: any) => Number(row.parent_access_id)))];
          if (subscribedIds.length) {
            const deliveries = subscribedIds.map((parentId: number) => ({
              event_key: "announcement-update:" + id + ":" + crypto.randomUUID(),
              source_type: "announcement",
              source_id: id,
              recipient_parent_id: parentId,
              available_at: new Date().toISOString(),
            }));
            const { error: deliveryError } = await db.from("parent_push_deliveries").insert(deliveries);
            if (deliveryError) throw new Error("Communication saved, but the parent notification update could not be queued.");
            queuedParentCount = deliveries.length;
          }
        }

        // Staff updates use the independent Club Check-In notification pipelines.
        // This branch is reached only for an explicitly ticked update to an
        // already-published communication; first publication remains trigger-driven.
        const updateKey = crypto.randomUUID();
        const [{ data: coachRule, error: coachRuleError }, { data: adminRule, error: adminRuleError }] = await Promise.all([
          db.from("notification_rules").select("enabled").eq("rule_key", "coach_club_communication_updated").maybeSingle(),
          db.from("notification_rules").select("enabled").eq("rule_key", "admin_club_communication_updated").maybeSingle(),
        ]);
        if (coachRuleError || adminRuleError) throw new Error("Communication saved, but staff notification rules could not be loaded.");

        if (coachRule?.enabled === true) {
          const coachEventKey = "club-communication-updated:" + id + ":" + updateKey;
          const { error: coachOutboxError } = await db.from("coach_notification_outbox").insert({
            event_key: coachEventKey, dedupe_key: coachEventKey, event_kind: "updated",
            source_type: "club_communication", source_id: 0, event_title: title,
            event_date: null, event_type: "communication", age_group_ids: [],
          });
          if (coachOutboxError) throw new Error("Communication saved, but the Coach push update could not be queued.");

          const coachDashboardKey = "coach-club-communication-update-dashboard:" + id + ":" + updateKey;
          const { data: coachEvent, error: coachEventError } = await db.from("notification_events").insert({
            rule_key: "coach_club_communication_updated", source_type: "club_communication",
            source_id: id, event_key: coachDashboardKey, milestone_key: "updated",
            title: "Club communication updated", body: title,
            payload: { communication_id: id, destination: "club-communications" },
            status: "dispatched", scheduled_for: new Date().toISOString(),
            group_key: "club-communication-update:" + id + ":" + updateKey,
          }).select("id").single();
          if (coachEventError || !coachEvent) throw new Error("Communication saved, but the Coach in-app update could not be queued.");
          const { data: coachRecipients, error: coachRecipientsError } = await db.from("user_role_assignments")
            .select("person_id").eq("role_key", "coach");
          if (coachRecipientsError) throw new Error("Communication saved, but Coach recipients could not be loaded.");
          if ((coachRecipients ?? []).length) {
            const { error: coachDeliveryError } = await db.from("notification_deliveries").insert(
              [...new Set(coachRecipients.map((row: any) => String(row.person_id)))].map((personId: string) => ({
                event_id: coachEvent.id, recipient_role: "coach", recipient_id: personId,
                channel: "dashboard", status: "sent", scheduled_for: new Date().toISOString(),
                sent_at: new Date().toISOString(),
                dedupe_key: coachEvent.id + ":coach:" + personId + ":dashboard",
              }))
            );
            if (coachDeliveryError) throw new Error("Communication saved, but Coach in-app deliveries could not be queued.");
            queuedCoachCount = new Set(coachRecipients.map((row: any) => String(row.person_id))).size;
          }
        }

        if (adminRule?.enabled === true) {
          const adminEventKey = "admin-club-communication-update-dashboard:" + id + ":" + updateKey;
          const { data: adminEvent, error: adminEventError } = await db.from("notification_events").insert({
            rule_key: "admin_club_communication_updated", source_type: "club_communication",
            source_id: id, event_key: adminEventKey, milestone_key: "updated",
            title: "Club communication updated", body: title,
            payload: { communication_id: id, destination: "club-communications" },
            status: "dispatched", scheduled_for: new Date().toISOString(),
            group_key: "admin-club-communication-update:" + id + ":" + updateKey,
          }).select("id").single();
          if (adminEventError || !adminEvent) throw new Error("Communication saved, but the Admin update could not be queued.");
          const { data: adminRecipients, error: adminRecipientsError } = await db.from("user_role_assignments")
            .select("person_id").eq("role_key", "admin");
          if (adminRecipientsError) throw new Error("Communication saved, but Admin recipients could not be loaded.");
          if ((adminRecipients ?? []).length) {
            const { error: adminDeliveryError } = await db.from("notification_deliveries").insert(
              [...new Set(adminRecipients.map((row: any) => String(row.person_id)))].map((personId: string) => ({
                event_id: adminEvent.id, recipient_role: "admin", recipient_id: personId,
                channel: "dashboard", status: "sent", scheduled_for: new Date().toISOString(),
                sent_at: new Date().toISOString(),
                dedupe_key: adminEvent.id + ":admin:" + personId + ":dashboard",
              }))
            );
            if (adminDeliveryError) throw new Error("Communication saved, but Admin in-app deliveries could not be queued.");
            queuedAdminCount = new Set(adminRecipients.map((row: any) => String(row.person_id))).size;
          }
        }
      }
      return response({
        success: true, announcement_id: id,
        parent_notification_queued_count: queuedParentCount,
        coach_notification_queued_count: queuedCoachCount,
        admin_notification_queued_count: queuedAdminCount,
      });
    }

    if (action === "archive") {
      const id = cleanText(body?.announcement_id, 80);
      if (!id) return response({ error: "Communication ID is required." }, 400);
      const { data: existing, error: existingError } = await db.from("club_announcements")
        .select("id,status").eq("id", id).maybeSingle();
      if (existingError || !existing) return response({ error: "Communication not found." }, 404);
      if (existing.status === "archived") return response({ success: true });
      const { error } = await db.from("club_announcements").update({
        status: "archived", archived_at: new Date().toISOString(),
        updated_by_person_id: actorId, updated_at: new Date().toISOString(),
      }).eq("id", id);
      if (error) throw new Error("Unable to archive the communication");
      await writeAudit(db, id, actorId, "archived", existing, { status: "archived" });
      return response({ success: true });
    }

    if (action === "create_upload") {
      const announcementId = cleanText(body?.announcement_id, 80);
      const fileName = safeFileName(cleanText(body?.file_name, 255));
      const contentType = cleanText(body?.content_type, 100).toLowerCase();
      const fileSize = Number(body?.file_size);
      if (!announcementId || !fileName || !ALLOWED_TYPES.has(contentType) ||
          !Number.isInteger(fileSize) || fileSize < 1 || fileSize > MAX_FILE_SIZE) {
        return response({ error: "Choose a JPG, PNG, WebP image or PDF up to 15 MB." }, 400);
      }
      const { count: attachmentCount, error: attachmentCountError } = await db.from("club_announcement_attachments")
        .select("id", { count: "exact", head: true }).eq("announcement_id", announcementId);
      if (attachmentCountError) throw new Error("Unable to check existing attachments");
      if ((attachmentCount ?? 0) >= 10) return response({ error: "A communication can have up to 10 attachments." }, 400);
      const { data: announcement, error: announcementError } = await db.from("club_announcements")
        .select("id,status").eq("id", announcementId).maybeSingle();
      if (announcementError || !announcement || announcement.status === "archived") {
        return response({ error: "Save the communication before adding attachments." }, 409);
      }
      const path = announcementId + "/" + crypto.randomUUID() + "-" + fileName;
      const { data, error } = await db.storage.from(BUCKET).createSignedUploadUrl(path);
      if (error || !data?.token) throw new Error("Unable to prepare the attachment upload");
      return response({ success: true, path, token: data.token });
    }

    if (action === "add_attachment") {
      const announcementId = cleanText(body?.announcement_id, 80);
      const path = cleanText(body?.path, 500);
      const fileName = safeFileName(cleanText(body?.file_name, 255));
      const contentType = cleanText(body?.content_type, 100).toLowerCase();
      const fileSize = Number(body?.file_size);
      if (!announcementId || !path.startsWith(announcementId + "/") || !ALLOWED_TYPES.has(contentType) ||
          !Number.isInteger(fileSize) || fileSize < 1 || fileSize > MAX_FILE_SIZE) {
        return response({ error: "Attachment details are invalid." }, 400);
      }
      const { data: existing, error: announcementError } = await db.from("club_announcements")
        .select("id").eq("id", announcementId).maybeSingle();
      if (announcementError || !existing) return response({ error: "Communication not found." }, 404);
      const { data: files, error: storageError } = await db.storage.from(BUCKET).list(announcementId);
      const leaf = path.slice(announcementId.length + 1);
      if (storageError || !(files ?? []).some((file: any) => file.name === leaf)) {
        return response({ error: "The attachment upload could not be verified. Please try again." }, 400);
      }
      const { data, error } = await db.from("club_announcement_attachments").insert({
        announcement_id: announcementId, storage_path: path, file_name: fileName,
        content_type: contentType, file_size: fileSize, uploaded_by_person_id: actorId,
      }).select("id").single();
      if (error || !data) throw new Error("Unable to save the attachment");
      await writeAudit(db, announcementId, actorId, "attachment_added", {}, { file_name: fileName, content_type: contentType, file_size: fileSize });
      return response({ success: true, attachment_id: data.id });
    }

    if (action === "remove_attachment") {
      const attachmentId = cleanText(body?.attachment_id, 80);
      const { data: attachment, error: attachmentError } = await db.from("club_announcement_attachments")
        .select("id,announcement_id,storage_path,file_name").eq("id", attachmentId).maybeSingle();
      if (attachmentError || !attachment) return response({ error: "Attachment not found." }, 404);
      const { error: removeError } = await db.storage.from(BUCKET).remove([attachment.storage_path]);
      if (removeError) throw new Error("Unable to remove the stored attachment");
      const { error } = await db.from("club_announcement_attachments").delete().eq("id", attachmentId);
      if (error) throw new Error("Unable to remove the attachment record");
      await writeAudit(db, attachment.announcement_id, actorId, "attachment_removed", { file_name: attachment.file_name }, {});
      return response({ success: true });
    }

    return response({ error: "Unknown action." }, 400);
  } catch (error) {
    console.error("Club communications request failed:", error);
    return response({ error: error instanceof Error ? error.message : "Unable to complete the request." }, 500);
  }
});
