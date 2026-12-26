import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const corsHeaders = { "Content-Type": "application/json" };

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const publicKey = Deno.env.get("COACH_PUSH_VAPID_PUBLIC_KEY");
    const privateKey = Deno.env.get("COACH_PUSH_VAPID_PRIVATE_KEY");
    const subject = Deno.env.get("COACH_PUSH_VAPID_SUBJECT") || "https://rhrufc-mini.pages.dev";
    if (!url || !serviceKey || !publicKey || !privateKey) {
      console.error("Push dispatch is missing Supabase or VAPID secrets");
      return new Response(JSON.stringify({ error: "Push service is not configured" }), { status: 503, headers: corsHeaders });
    }

    const webhookSecret = Deno.env.get("COACH_PUSH_WEBHOOK_SECRET");
    if (!webhookSecret || req.headers.get("x-coach-push-secret") !== webhookSecret) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: corsHeaders });
    }

    const payload = await req.json();
    const outboxId = Number(payload?.record?.id ?? payload?.id);
    if (!Number.isInteger(outboxId) || outboxId <= 0) {
      return new Response(JSON.stringify({ error: "Invalid outbox event" }), { status: 400, headers: corsHeaders });
    }

    const db = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: event, error: eventError } = await db.from("coach_notification_outbox")
      .select("*").eq("id", outboxId).maybeSingle();
    if (eventError || !event) return new Response(JSON.stringify({ error: "Notification event not found" }), { status: 404, headers: corsHeaders });
    if (event.processed_at) return new Response(JSON.stringify({ success: true, duplicate: true }), { headers: corsHeaders });

    // Re-check the live rule at dispatch time as well as at outbox insertion.
    // This suppresses events already queued or waiting for retry when an Admin
    // switches a Coach notification rule off.
    const coachRuleKey = event.source_type === "club_communication"
      ? ({ published: "coach_club_communication_published", updated: "coach_club_communication_updated" } as Record<string, string>)[event.event_kind]
      : event.source_type === "match_fixture"
        ? ({ published: "coach_fixture_published", updated: "coach_fixture_updated", cancelled: "coach_fixture_cancelled" } as Record<string, string>)[event.event_kind]
        : event.source_type === "season_planner"
          ? ({ published: "coach_club_event_published", updated: "coach_club_event_updated", cancelled: "coach_club_event_cancelled" } as Record<string, string>)[event.event_kind]
          : null;

    if (coachRuleKey) {
      const { data: rule, error: ruleError } = await db.from("notification_rules")
        .select("enabled").eq("rule_key", coachRuleKey).maybeSingle();
      if (ruleError) throw ruleError;
      if (rule?.enabled !== true) {
        const { error: suppressError } = await db.from("coach_notification_outbox").update({
          processed_at: new Date().toISOString(),
          last_error: "Suppressed because the matching notification rule is disabled.",
        }).eq("id", outboxId);
        if (suppressError) throw suppressError;
        return new Response(JSON.stringify({
          success: true, suppressed: true, reason: "notification_rule_disabled",
        }), { headers: corsHeaders });
      }
    }

    const isClubCommunication = event.source_type === "club_communication";
    const groupIds = event.age_group_ids?.length ? event.age_group_ids :
      (event.age_group_id ? [event.age_group_id] : []);
    let people: string[] = [];
    if (isClubCommunication) {
      // Club-wide communications are not age-group scoped: target every active Coach role.
      const { data: coachRoles, error: coachRoleError } = await db.from("user_role_assignments")
        .select("person_id").eq("role_key", "coach");
      if (coachRoleError) throw coachRoleError;
      people = [...new Set((coachRoles ?? []).map((row: any) => String(row.person_id)))];
    } else {
      if (!groupIds.length) {
        await db.from("coach_notification_outbox").update({ processed_at: new Date().toISOString(), attempts: event.attempts + 1 })
          .eq("id", outboxId);
        return new Response(JSON.stringify({ success: true, recipients: 0 }), { headers: corsHeaders });
      }
      const { data: assignments, error: assignmentError } = await db.from("user_age_group_assignments")
        .select("person_id,age_group_id").in("age_group_id", groupIds);
      if (assignmentError) throw assignmentError;
      people = [...new Set((assignments ?? []).map((row: any) => String(row.person_id)))];
    }
    if (!people.length) {
      await db.from("coach_notification_outbox").update({ processed_at: new Date().toISOString(), attempts: event.attempts + 1 })
        .eq("id", outboxId);
      return new Response(JSON.stringify({ success: true, recipients: 0 }), { headers: corsHeaders });
    }

    const { data: subscriptions, error: subscriptionError } = await db.from("coach_push_subscriptions")
      .select("id,person_id,installation_id,endpoint,p256dh,auth_secret")
      .in("person_id", people).is("revoked_at", null).is("invalidated_at", null);
    if (subscriptionError) throw subscriptionError;

    // Recipient preferences apply to Web Push only. The in-app Notification
    // Centre remains available regardless of these channel choices.
    const { data: preferenceRows, error: preferenceError } = await db.from("coach_notification_preferences")
      .select("person_id,push_enabled,club_communications_enabled,fixtures_enabled,club_events_enabled")
      .in("person_id", people);
    if (preferenceError) throw preferenceError;
    const preferencesByPerson = new Map((preferenceRows ?? []).map((row: any) => [String(row.person_id), row]));
    const preferenceKey = event.source_type === "club_communication"
      ? "club_communications_enabled"
      : event.source_type === "match_fixture"
        ? "fixtures_enabled"
        : event.source_type === "season_planner"
          ? "club_events_enabled"
          : null;

    webpush.setVapidDetails(subject, publicKey, privateKey);
    const kindText = event.event_kind === "published" ? "New event" :
      event.event_kind === "cancelled" ? "Event cancelled" : "Event updated";
    const isFixture = event.source_type === "match_fixture" || (event.source_type === "season_planner" && event.event_type === "match");
    const title = isFixture
      ? (event.event_kind === "published" ? "New fixture" : event.event_kind === "cancelled" ? "Fixture cancelled" : "Fixture updated") :
      isClubCommunication
      ? (event.event_kind === "updated" ? "Club communication updated" : "New club communication") :
      event.event_kind === "published" ? "New club event" :
      event.event_kind === "cancelled" ? "Club event cancelled" : "Club event updated";
    const dateText = event.event_date ? new Date(event.event_date + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "";
    const bodyText = [event.event_title, dateText].filter(Boolean).join(" · ");
    const communicationId = isClubCommunication
      ? String(event.event_key || "").replace(/^club-communication-(published|updated):/, "").split(":")[0]
      : String(event.source_id || "");
    const notification = JSON.stringify({
      title,
      body: bodyText || kindText,
      url: "./?notification=1&source=" + encodeURIComponent(String(event.source_type || "")) +
        "&id=" + encodeURIComponent(communicationId),
      tag: (isClubCommunication ? "club-communication-" : isFixture ? "fixture-" : "club-event-") + event.event_key,
    });

    let sent = 0;
    let failed = 0;
    for (const sub of subscriptions ?? []) {
      const recipientPreferences = preferencesByPerson.get(String(sub.person_id));
      if (recipientPreferences?.push_enabled === false) continue;
      if (preferenceKey && recipientPreferences?.[preferenceKey] === false) continue;

      const [
        { data: users, error: userError },
        { data: installations, error: installationError },
        { data: accesses, error: accessError },
        { data: roles, error: roleError },
        { data: personGroups, error: groupsError },
      ] = await Promise.all([
        db.from("approved_users").select("active").eq("person_id", sub.person_id).limit(1),
        db.from("installations").select("active").eq("installation_id", sub.installation_id).limit(1),
        db.from("installation_user_access").select("active").eq("person_id", sub.person_id).eq("installation_id", sub.installation_id).limit(1),
        db.from("user_role_assignments").select("person_id").eq("person_id", sub.person_id).eq("role_key", "coach").limit(1),
        db.from("user_age_group_assignments").select("age_group_id").eq("person_id", sub.person_id),
      ]);
      if (userError || installationError || accessError || roleError || groupsError) {
        console.error("Push eligibility lookup failed; subscription retained", sub.id,
          userError?.message || installationError?.message || accessError?.message || roleError?.message || groupsError?.message);
        failed++;
        continue;
      }
      const user = users?.[0];
      const installation = installations?.[0];
      const access = accesses?.[0];
      const role = roles?.[0];
      const assigned = isClubCommunication || (personGroups ?? []).some((row: any) => groupIds.includes(Number(row.age_group_id)));
      if (user?.active !== true || installation?.active !== true || access?.active !== true || !role || !assigned) {
        // Eligibility can change temporarily or lookup results can be incomplete.
        // Do not revoke a device subscription here; only a Web Push 404/410 proves
        // that the browser endpoint is gone.
        console.warn("Skipping push for currently ineligible subscription; retaining it", sub.id);
        continue;
      }
      try {
        await webpush.sendNotification({
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth_secret },
        }, notification, { TTL: 3600 });
        sent++;
      } catch (error: any) {
        if (error?.statusCode === 404 || error?.statusCode === 410) {
          const providerStatus = Number(error.statusCode);
          const providerMessage = String(error?.body || error?.message || "Push endpoint is no longer valid").slice(0, 300);
          const { error: invalidationError } = await db.from("coach_push_subscriptions").update({
            invalidated_at: new Date().toISOString(),
            invalidation_reason: "provider_" + providerStatus,
            last_provider_error: providerMessage,
          }).eq("id", sub.id).is("revoked_at", null);
          if (invalidationError) {
            console.error("Could not mark invalid push endpoint; retaining subscription record", sub.id, invalidationError.message);
            failed++;
          } else {
            console.warn("Push endpoint invalidated by provider; user subscription preference unchanged", {
              subscription_id: sub.id, provider_status: providerStatus, provider_message: providerMessage,
            });
          }
        } else {
          console.error("Push delivery failed for subscription", sub.id, error?.statusCode || error?.message);
          failed++;
        }
      }
    }

    await db.from("coach_notification_outbox").update({
      // Keep partially failed events open so the scheduled retry worker can
      // retry them. The stable Web Push tag collapses repeat notifications.
      processed_at: failed ? null : new Date().toISOString(),
      attempts: Number(event.attempts || 0) + 1,
      last_attempt_at: new Date().toISOString(),
      last_error: failed ? failed + " delivery attempt(s) failed" : null,
    }).eq("id", outboxId);

    return new Response(JSON.stringify({ success: true, sent, failed, retry_pending: failed > 0 }), { headers: corsHeaders });
  } catch (error) {
    console.error("Coach push dispatch failed:", error);
    return new Response(JSON.stringify({ error: "Push dispatch failed" }), { status: 500, headers: corsHeaders });
  }
});
