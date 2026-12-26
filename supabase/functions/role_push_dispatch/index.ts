import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const corsHeaders = { "Content-Type": "application/json" };
const CATEGORY_BY_RULE: Record<string, string> = {
  admin_parent_verification: "parent_verification",
  admin_club_communication_published: "club_communications",
  admin_club_communication_updated: "club_communications",
  admin_fixture_published: "fixtures",
  admin_fixture_updated: "fixtures",
  admin_fixture_cancelled: "fixtures",
  admin_club_event_published: "fixtures",
  admin_club_event_updated: "fixtures",
  admin_club_event_cancelled: "fixtures",
  first_aid_check_due_soon: "bag_check_due",
  first_aid_check_overdue: "bag_check_overdue",
  first_aid_expiry_approaching: "expiry_approaching",
  first_aid_item_expired: "item_expired",
  first_aid_remains_expired: "remains_expired",
};

function response(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: corsHeaders });
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return response({ error: "Method not allowed" }, 405);
  try {
    const webhookSecret = Deno.env.get("COACH_PUSH_WEBHOOK_SECRET");
    if (!webhookSecret || req.headers.get("x-role-push-secret") !== webhookSecret) {
      return response({ error: "Unauthorized" }, 401);
    }
    const payload = await req.json();
    const deliveryId = String(payload?.record?.id || payload?.id || "");
    if (!/^[0-9a-f-]{36}$/i.test(deliveryId)) return response({ error: "Invalid delivery" }, 400);

    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const publicKey = Deno.env.get("COACH_PUSH_VAPID_PUBLIC_KEY");
    const privateKey = Deno.env.get("COACH_PUSH_VAPID_PRIVATE_KEY");
    const subject = Deno.env.get("COACH_PUSH_VAPID_SUBJECT") || "https://rhrufc-mini.pages.dev";
    if (!url || !serviceKey || !publicKey || !privateKey) {
      return response({ error: "Push service is not configured" }, 503);
    }

    const db = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: delivery, error: deliveryError } = await db.from("notification_deliveries")
      .select("id,event_id,recipient_role,recipient_id,status,channel")
      .eq("id", deliveryId).maybeSingle();
    if (deliveryError || !delivery) return response({ error: "Delivery not found" }, 404);
    if (delivery.channel !== "push" || !["admin", "first_aider"].includes(delivery.recipient_role)) {
      return response({ error: "Unsupported delivery" }, 400);
    }
    if (["sent", "skipped", "cancelled"].includes(delivery.status)) {
      return response({ success: true, duplicate: true });
    }

    const [{ data: event, error: eventError }, { data: preference, error: preferenceError }] = await Promise.all([
      db.from("notification_events").select("rule_key,title,body,status,payload")
        .eq("id", delivery.event_id).maybeSingle(),
      db.from("role_push_preferences").select("push_enabled,category_preferences")
        .eq("person_id", delivery.recipient_id).eq("role_key", delivery.recipient_role).maybeSingle(),
    ]);
    if (eventError || preferenceError) throw eventError || preferenceError;
    const category = CATEGORY_BY_RULE[String(event?.rule_key || "")];
    const categoryPreferences = preference?.category_preferences || {};
    if (!event || ["resolved", "cancelled"].includes(event.status) ||
        preference?.push_enabled !== true || !category ||
        categoryPreferences[category] === false) {
      await db.from("notification_deliveries").update({
        status: "skipped", last_error: !event ? "Notification event unavailable" : "Push disabled by recipient settings",
        updated_at: new Date().toISOString(),
      }).eq("id", deliveryId);
      return response({ success: true, skipped: true });
    }

    const { data: subscriptions, error: subscriptionError } = await db.from("role_push_subscriptions")
      .select("id,person_id,role_key,installation_id,endpoint,p256dh,auth_secret")
      .eq("person_id", delivery.recipient_id).eq("role_key", delivery.recipient_role).is("revoked_at", null);
    if (subscriptionError) throw subscriptionError;
    if (!subscriptions?.length) {
      await db.from("notification_deliveries").update({
        status: "skipped", last_error: "No active push devices",
        updated_at: new Date().toISOString(),
      }).eq("id", deliveryId);
      return response({ success: true, skipped: true, reason: "no_active_devices" });
    }

    webpush.setVapidDetails(subject, publicKey, privateKey);
    const notification = JSON.stringify({
      title: String(event.title || "Club Check-In notification").slice(0, 120),
      body: String(event.body || "").slice(0, 240),
      url: ["admin_club_communication_published", "admin_club_communication_updated"].includes(String(event.rule_key))
        ? "./?notification=1&source=club_communication&id=" +
          encodeURIComponent(String(event.payload?.communication_id || ""))
        : ["admin_fixture_published", "admin_fixture_updated", "admin_fixture_cancelled"].includes(String(event.rule_key))
          ? "./?notification=1&source=match_fixture&id=" + encodeURIComponent(String(event.payload?.fixture_id || ""))
          : ["admin_club_event_published", "admin_club_event_updated", "admin_club_event_cancelled"].includes(String(event.rule_key))
            ? "./?notification=1&source=season_planner&id=" + encodeURIComponent(String(event.payload?.planner_event_id || ""))
            : "./",
      tag: "club-check-in-" + String(delivery.event_id),
    });
    let sent = 0;
    let failed = 0;
    for (const subscription of subscriptions) {
      const [{ data: user }, { data: installation }, { data: access }, { data: role }] = await Promise.all([
        db.from("approved_users").select("active").eq("person_id", subscription.person_id).maybeSingle(),
        db.from("installations").select("active").eq("installation_id", subscription.installation_id).maybeSingle(),
        db.from("installation_user_access").select("active").eq("person_id", subscription.person_id).eq("installation_id", subscription.installation_id).maybeSingle(),
        db.from("user_role_assignments").select("role_key").eq("person_id", subscription.person_id).eq("role_key", subscription.role_key).maybeSingle(),
      ]);
      if (user?.active !== true || installation?.active !== true || access?.active !== true || !role) continue;
      try {
        await webpush.sendNotification({
          endpoint: subscription.endpoint,
          keys: { p256dh: subscription.p256dh, auth: subscription.auth_secret },
        }, notification, { TTL: 3600 });
        sent++;
      } catch (error: any) {
        failed++;
        if (error?.statusCode === 404 || error?.statusCode === 410) {
          await db.from("role_push_subscriptions").update({ revoked_at: new Date().toISOString() })
            .eq("id", subscription.id);
        } else {
          console.error("Role push delivery failed", subscription.id, error?.statusCode || error?.message);
        }
      }
    }

    const status = sent > 0 ? "sent" : failed > 0 ? "failed" : "skipped";
    await db.from("notification_deliveries").update({
      status,
      sent_at: sent > 0 ? new Date().toISOString() : null,
      attempt_count: Number(delivery.attempt_count || 0) + 1,
      last_error: failed ? failed + " device delivery attempt(s) failed" : null,
      updated_at: new Date().toISOString(),
    }).eq("id", deliveryId);
    return response({ success: true, sent, failed, status });
  } catch (error) {
    console.error("Role push dispatch failed:", error);
    return response({ error: "Role push dispatch failed" }, 500);
  }
});
