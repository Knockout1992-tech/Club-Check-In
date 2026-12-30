import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const ROLE_KEYS = ["admin", "first_aider"] as const;
type RoleKey = typeof ROLE_KEYS[number];
const DEFAULT_CATEGORIES: Record<RoleKey, Record<string, boolean>> = {
  admin: { parent_verification: true, club_communications: true, fixtures: true },
  first_aider: {
    bag_check_due: true,
    bag_check_overdue: true,
    expiry_approaching: true,
    item_expired: true,
    remains_expired: true,
  },
};

function reply(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

async function authenticate(db: any, token: string, installationId: string, role: RoleKey) {
  if (!/^[0-9a-f]{64}$/.test(token) || !installationId.trim()) return null;
  const tokenHash = await sha256(token);
  const { data: session, error: sessionError } = await db.from("user_auth_sessions")
    .select("person_id")
    .eq("token_hash", tokenHash)
    .eq("installation_id", installationId)
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(1).maybeSingle();
  if (sessionError || !session?.person_id) return null;

  const personId = String(session.person_id);
  const [{ data: user }, { data: installation }, { data: access }, { data: assignment }] = await Promise.all([
    db.from("approved_users").select("active").eq("person_id", personId).maybeSingle(),
    db.from("installations").select("active").eq("installation_id", installationId).maybeSingle(),
    db.from("installation_user_access").select("active").eq("person_id", personId).eq("installation_id", installationId).maybeSingle(),
    db.from("user_role_assignments").select("role_key").eq("person_id", personId).eq("role_key", role).maybeSingle(),
  ]);
  if (user?.active !== true || installation?.active !== true || access?.active !== true || !assignment) return null;
  await db.from("user_auth_sessions").update({ last_seen_at: new Date().toISOString() })
    .eq("token_hash", tokenHash).eq("installation_id", installationId).is("revoked_at", null);
  return personId;
}

function validPreferences(role: RoleKey, incoming: any) {
  if (!incoming || typeof incoming.push_enabled !== "boolean" || !incoming.categories ||
      typeof incoming.categories !== "object" || Array.isArray(incoming.categories)) return false;
  const allowed = Object.keys(DEFAULT_CATEGORIES[role]);
  return Object.keys(incoming.categories).every(key => allowed.includes(key) && typeof incoming.categories[key] === "boolean") &&
    allowed.every(key => typeof incoming.categories[key] === "boolean");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  try {
    const body = await req.json();
    const role = String(body?.role_key || "") as RoleKey;
    const action = String(body?.action || "");
    const token = String(body?.session_token || "");
    const installationId = String(body?.installation_id || "").trim();
    if (!ROLE_KEYS.includes(role) ||
        !["list", "subscribe", "unsubscribe", "update_preferences", "revoke_device"].includes(action) ||
        !installationId || !/^[0-9a-f]{64}$/.test(token)) {
      return reply({ error: "Invalid request" }, 400);
    }

    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !serviceKey) return reply({ error: "Service unavailable" }, 500);
    const db = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const personId = await authenticate(db, token, installationId, role);
    if (!personId) return reply({ error: "A valid personal session for this role is required" }, 401);

    if (action === "list") {
      const [{ data: preferences, error: preferenceError }, { data: devices, error: deviceError }] = await Promise.all([
        db.from("role_push_preferences").select("push_enabled,category_preferences")
          .eq("person_id", personId).eq("role_key", role).maybeSingle(),
        db.from("role_push_subscriptions").select("id,installation_id,endpoint,device_label,created_at,last_seen_at,revoked_at")
          .eq("person_id", personId).eq("role_key", role).order("last_seen_at", { ascending: false }),
      ]);
      if (preferenceError || deviceError) return reply({ error: "Unable to load notification settings" }, 500);
      const currentEndpoint = typeof body?.current_endpoint === "string" &&
        body.current_endpoint.startsWith("https://") ? body.current_endpoint : null;
      const currentDevice = currentEndpoint
        ? (devices || []).find((device: any) => device.endpoint === currentEndpoint && !device.revoked_at)
        : null;
      return reply({
        success: true,
        preferences: {
          // Match Coach defaults: an active subscription represents an opt-in
          // until the user has explicitly saved a role-level preference.
          push_enabled: preferences ? preferences.push_enabled === true : (devices || []).some((device: any) => !device.revoked_at),
          categories: { ...DEFAULT_CATEGORIES[role], ...(preferences?.category_preferences || {}) },
        },
        devices: (devices || []).map((device: any) => ({
          id: device.id,
          label: device.device_label || "Registered device",
          created_at: device.created_at,
          last_seen_at: device.last_seen_at,
          active: !device.revoked_at,
          current: device.id === currentDevice?.id,
        })),
      });
    }

    if (action === "update_preferences") {
      const incoming = body?.preferences;
      if (!validPreferences(role, incoming)) return reply({ error: "Invalid notification preferences" }, 400);
      const { data: savedPreferences, error } = await db.from("role_push_preferences").upsert({
        person_id: personId,
        role_key: role,
        push_enabled: incoming.push_enabled,
        category_preferences: incoming.categories,
        updated_at: new Date().toISOString(),
      }, { onConflict: "person_id,role_key" })
        .select("push_enabled,category_preferences")
        .single();
      if (error || !savedPreferences) {
        console.error("Role push preference save/read-back failed:", error?.message || "No row returned");
        return reply({ error: "Unable to save and verify notification preferences" }, 500);
      }
      return reply({
        success: true,
        preferences: {
          push_enabled: savedPreferences.push_enabled === true,
          categories: { ...DEFAULT_CATEGORIES[role], ...(savedPreferences.category_preferences || {}) },
        },
      });
    }

    if (action === "revoke_device") {
      const deviceId = String(body?.device_id || "");
      if (!/^[0-9a-f-]{36}$/i.test(deviceId)) return reply({ error: "Invalid device selection" }, 400);
      const { data, error } = await db.from("role_push_subscriptions")
        .update({ revoked_at: new Date().toISOString() })
        .eq("id", deviceId).eq("person_id", personId).eq("role_key", role).is("revoked_at", null)
        .select("id").maybeSingle();
      if (error) return reply({ error: "Unable to remove this device" }, 500);
      if (!data) return reply({ error: "This device is no longer active" }, 404);
      return reply({ success: true });
    }

    if (action === "unsubscribe") {
      const { error } = await db.from("role_push_subscriptions")
        .update({ revoked_at: new Date().toISOString() })
        .eq("person_id", personId).eq("role_key", role).eq("installation_id", installationId).is("revoked_at", null);
      if (error) return reply({ error: "Unable to disable notifications on this device" }, 500);
      return reply({ success: true });
    }

    const subscription = body?.subscription;
    const endpoint = subscription?.endpoint;
    const p256dh = subscription?.keys?.p256dh;
    const authSecret = subscription?.keys?.auth;
    if (typeof endpoint !== "string" || !endpoint.startsWith("https://") ||
        typeof p256dh !== "string" || typeof authSecret !== "string") {
      return reply({ error: "Invalid push subscription" }, 400);
    }
    const { data: existing, error: existingError } = await db.from("role_push_subscriptions")
      .select("person_id,role_key,installation_id").eq("endpoint", endpoint).eq("role_key", role).maybeSingle();
    if (existingError) return reply({ error: "Unable to verify this device" }, 500);
    if (existing && (existing.person_id !== personId || existing.installation_id !== installationId)) {
      return reply({ error: "This device subscription is already linked to another account for this role" }, 409);
    }
    const label = typeof body?.device_label === "string"
      ? body.device_label.replace(/[<>\u0000-\u001f]/g, "").trim().slice(0, 80)
      : "This device";
    const { error: saveError } = await db.from("role_push_subscriptions").upsert({
      person_id: personId,
      role_key: role,
      installation_id: installationId,
      endpoint,
      p256dh,
      auth_secret: authSecret,
      device_label: label || "This device",
      last_seen_at: new Date().toISOString(),
      revoked_at: null,
    }, { onConflict: "endpoint,role_key" });
    if (saveError) {
      console.error("Role push subscription save failed:", saveError.message);
      return reply({ error: "Unable to register this device" }, 500);
    }
    return reply({ success: true });
  } catch (error) {
    console.error("Role push subscription error:", error);
    return reply({ error: "Invalid request" }, 400);
  }
});
