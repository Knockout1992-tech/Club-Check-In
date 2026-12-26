import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function reply(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const DEFAULT_PREFERENCES = {
  push_enabled: true,
  club_communications_enabled: true,
  fixtures_enabled: true,
  club_events_enabled: true,
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  try {
    const body = await req.json();
    const action = body?.action;
    const credential = body?.coach_code;
    const installationId = body?.installation_id;
    const allowedActions = ["subscribe", "unsubscribe", "list", "update_preferences", "revoke_device"];

    if (!allowedActions.includes(action) ||
        typeof credential !== "string" || !/^[0-9a-f]{64}$/.test(credential) ||
        typeof installationId !== "string" || !installationId.trim()) {
      return reply({ error: "Invalid request" }, 400);
    }

    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !serviceKey) return reply({ error: "Service unavailable" }, 500);

    const db = createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const cleanInstallationId = installationId.trim();
    const { data: personId, error: authError } = await db.rpc("get_authenticated_person_id", {
      supplied_credential: credential,
      required_access_role: "coach",
      supplied_installation_id: cleanInstallationId,
    });
    if (authError || !personId) return reply({ error: "A valid personal Coach session is required" }, 401);

    const [{ data: user }, { data: installation }, { data: access }, { data: role }, { data: assignments }] = await Promise.all([
      db.from("approved_users").select("active").eq("person_id", personId).maybeSingle(),
      db.from("installations").select("active").eq("installation_id", cleanInstallationId).maybeSingle(),
      db.from("installation_user_access").select("active").eq("person_id", personId).eq("installation_id", cleanInstallationId).maybeSingle(),
      db.from("user_role_assignments").select("person_id").eq("person_id", personId).eq("role_key", "coach").maybeSingle(),
      db.from("user_age_group_assignments").select("age_group_id").eq("person_id", personId),
    ]);

    if (user?.active !== true || installation?.active !== true || access?.active !== true ||
        !role || !(assignments ?? []).length) {
      return reply({ error: "Coach access is inactive or has no age-group assignments" }, 403);
    }

    if (action === "list") {
      const [{ data: preferences, error: preferenceError }, { data: devices, error: deviceError }] = await Promise.all([
        db.from("coach_notification_preferences").select("push_enabled,club_communications_enabled,fixtures_enabled,club_events_enabled")
          .eq("person_id", personId).maybeSingle(),
        db.from("coach_push_subscriptions").select("id,endpoint,device_label,created_at,last_seen_at,revoked_at,invalidated_at,invalidation_reason")
          .eq("person_id", personId).order("last_seen_at", { ascending: false }),
      ]);
      if (preferenceError || deviceError) return reply({ error: "Unable to load notification settings" }, 500);

      // Installation IDs identify an app installation, not an individual browser
      // push subscription. Compare the endpoint supplied by this browser instead.
      const currentEndpoint = typeof body?.current_endpoint === "string" &&
        body.current_endpoint.startsWith("https://") ? body.current_endpoint : null;
      const currentEndpointInvalidated = !!currentEndpoint && (devices ?? []).some((device: any) =>
        device.endpoint === currentEndpoint && !device.revoked_at && !!device.invalidated_at);
      const currentDevice = currentEndpoint
        ? (devices ?? []).find((device: any) => device.endpoint === currentEndpoint && !device.revoked_at && !device.invalidated_at)
        : null;
      const currentLabel = typeof body?.current_device_label === "string"
        ? body.current_device_label.replace(/[<>\\u0000-\\u001f]/g, "").trim().slice(0, 80)
        : "";

      // Refresh the label only for the subscription belonging to this browser.
      // Historical subscriptions cannot be reliably labelled from today's user agent.
      if (currentDevice && currentLabel && currentDevice.device_label !== currentLabel) {
        const { error: labelError } = await db.from("coach_push_subscriptions")
          .update({ device_label: currentLabel })
          .eq("id", currentDevice.id).eq("person_id", personId).is("revoked_at", null).is("invalidated_at", null);
        if (labelError) console.warn("Current device label refresh failed:", labelError.message);
      }

      return reply({
        success: true,
        preferences: { ...DEFAULT_PREFERENCES, ...(preferences ?? {}) },
        current_endpoint_invalidated: currentEndpointInvalidated,
        devices: (devices ?? []).map((device: any) => ({
          id: device.id,
          label: device.id === currentDevice?.id && currentLabel
            ? currentLabel
            : device.device_label || "Registered device",
          created_at: device.created_at,
          last_seen_at: device.last_seen_at,
          revoked_at: device.revoked_at,
          invalidated_at: device.invalidated_at,
          status: device.revoked_at ? "removed" : device.invalidated_at ? "endpoint_invalid" : "active",
          active: !device.revoked_at && !device.invalidated_at,
          current: device.id === currentDevice?.id,
        })),
      });
    }

    if (action === "update_preferences") {
      const incoming = body?.preferences;
      if (!incoming || ["push_enabled", "club_communications_enabled", "fixtures_enabled", "club_events_enabled"]
        .some(key => typeof incoming[key] !== "boolean")) {
        return reply({ error: "All notification preferences must be supplied as true or false" }, 400);
      }
      const { data: savedPreferences, error } = await db.from("coach_notification_preferences").upsert({
        person_id: personId,
        push_enabled: incoming.push_enabled,
        club_communications_enabled: incoming.club_communications_enabled,
        fixtures_enabled: incoming.fixtures_enabled,
        club_events_enabled: incoming.club_events_enabled,
        updated_at: new Date().toISOString(),
      }, { onConflict: "person_id" })
        .select("push_enabled,club_communications_enabled,fixtures_enabled,club_events_enabled")
        .single();
      if (error || !savedPreferences) {
        console.error("Preference save/read-back failed:", error?.message || "No row returned");
        return reply({ error: "Unable to save and verify notification preferences" }, 500);
      }
      return reply({ success: true, preferences: savedPreferences });
    }

    if (action === "revoke_device") {
      const deviceId = body?.device_id;
      if (typeof deviceId !== "string" || !/^[0-9a-f-]{36}$/i.test(deviceId)) {
        return reply({ error: "Invalid device selection" }, 400);
      }
      const { data, error } = await db.from("coach_push_subscriptions")
        .update({ revoked_at: new Date().toISOString() })
        .eq("id", deviceId).eq("person_id", personId).is("revoked_at", null)
        .select("id").maybeSingle();
      if (error) return reply({ error: "Unable to remove this device" }, 500);
      if (!data) return reply({ error: "This device is no longer active on your account" }, 404);
      return reply({ success: true, revoked: true });
    }

    if (action === "unsubscribe") {
      const { error } = await db.from("coach_push_subscriptions")
        .update({ revoked_at: new Date().toISOString() })
        .eq("person_id", personId)
        .eq("installation_id", cleanInstallationId)
        .is("revoked_at", null);
      if (error) return reply({ error: "Unable to disable notifications" }, 500);
      return reply({ success: true, subscribed: false });
    }

    const subscription = body?.subscription;
    const endpoint = subscription?.endpoint;
    const p256dh = subscription?.keys?.p256dh;
    const authSecret = subscription?.keys?.auth;
    if (typeof endpoint !== "string" || !endpoint.startsWith("https://") ||
        typeof p256dh !== "string" || typeof authSecret !== "string") {
      return reply({ error: "Invalid push subscription" }, 400);
    }

    const [{ data: existing, error: existingError }, { data: installationRow }] = await Promise.all([
      db.from("coach_push_subscriptions").select("person_id,installation_id")
        .eq("endpoint", endpoint).maybeSingle(),
      db.from("installations").select("installation_id").eq("installation_id", cleanInstallationId).maybeSingle(),
    ]);
    if (existingError) return reply({ error: "Unable to verify existing subscription" }, 500);
    if (!installationRow || (existing && (existing.person_id !== personId || existing.installation_id !== cleanInstallationId))) {
      return reply({ error: "This device subscription is already registered to another account" }, 409);
    }

    const label = typeof body?.device_label === "string"
      ? body.device_label.replace(/[<>\u0000-\u001f]/g, "").trim().slice(0, 80)
      : "This device";
    const { error: saveError } = await db.from("coach_push_subscriptions").upsert({
      person_id: personId,
      installation_id: cleanInstallationId,
      endpoint,
      p256dh,
      auth_secret: authSecret,
      device_label: label || "This device",
      last_seen_at: new Date().toISOString(),
      revoked_at: null,
      invalidated_at: null,
      invalidation_reason: null,
      last_provider_error: null,
    }, { onConflict: "endpoint" });

    if (saveError) {
      console.error("Subscription save failed:", saveError.message);
      return reply({ error: "Unable to save notification settings" }, 500);
    }

    return reply({ success: true, subscribed: true });
  } catch (error) {
    console.error("Coach push subscription error:", error);
    return reply({ error: "Invalid request" }, 400);
  }
});
