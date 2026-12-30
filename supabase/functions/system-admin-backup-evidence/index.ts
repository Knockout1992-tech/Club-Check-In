import { createClient } from "npm:@supabase/supabase-js@2";

const BACKUP_REPOSITORY = "Knockout1992-tech/Club-Check-In-Backups";
const BACKUP_WORKFLOW = ".github/workflows/supabase-backup.yml";
const RESTORE_WORKFLOW = ".github/workflows/restore-to-isolated-recovery.yml";
const GITHUB_API = "https://api.github.com";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function response(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

interface GitHubWorkflowRun {
  id: number;
  path: string;
  event: string;
  created_at: string;
  status: string;
  conclusion: string | null;
  run_number: number;
  html_url: string;
  head_sha: string;
}

async function githubJson(path: string, token: string) {
  const result = await fetch(GITHUB_API + path, {
    headers: {
      Authorization: "Bearer " + token,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });
  if (!result.ok) throw new Error("Backup evidence source returned HTTP " + result.status);
  return await result.json();
}

function latestRun(runs: GitHubWorkflowRun[], workflowPath: string): GitHubWorkflowRun | null {
  return runs.filter((run) => run.path === workflowPath)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0] ?? null;
}

function hasSuccessfulStep(jobs: any[], stepName: string) {
  return jobs.some((job) => job.conclusion === "success" &&
    (job.steps ?? []).some((step: any) => step.name === stepName && step.conclusion === "success"));
}

function ageHours(value: string) {
  return (Date.now() - Date.parse(value)) / 3_600_000;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return response({ error: "Method not allowed" }, 405);

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const githubToken = Deno.env.get("BACKUP_EVIDENCE_GITHUB_TOKEN");
    if (!supabaseUrl || !anonKey) return response({ error: "System Admin verification is unavailable." }, 503);

    const body = await req.json().catch(() => null);
    const pin = typeof body?.system_admin_pin === "string" ? body.system_admin_pin : "";
    if (!pin || pin.length > 128) return response({ error: "System Admin verification required." }, 401);

    // Reuse the existing PIN-gated aggregate health RPC. The underlying credential
    // verifier records PIN verification outcomes in the security audit; this call
    // does not create a separate Recovery-view audit event.
    const verifier = createClient(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: authorised, error: authError } = await verifier.rpc("get_system_admin_notification_health", {
      p_system_admin_pin: pin,
    });
    if (authError || !authorised || typeof authorised.queued_count !== "number") {
      return response({ error: "System Admin verification failed." }, 401);
    }
    if (!githubToken) return response({ error: "The protected backup evidence source is not configured." }, 503);

    const [runsPayload, artifactsPayload, currentWorkflow] = await Promise.all([
      githubJson("/repos/" + BACKUP_REPOSITORY + "/actions/runs?per_page=100", githubToken),
      githubJson("/repos/" + BACKUP_REPOSITORY + "/actions/artifacts?per_page=100", githubToken),
      githubJson("/repos/" + BACKUP_REPOSITORY + "/contents/" + BACKUP_WORKFLOW, githubToken),
    ]);
    const runs: GitHubWorkflowRun[] = Array.isArray(runsPayload.workflow_runs)
      ? runsPayload.workflow_runs as GitHubWorkflowRun[]
      : [];
    const backupRun = latestRun(runs, BACKUP_WORKFLOW);
    const restoreRun = latestRun(runs, RESTORE_WORKFLOW);
    const artifacts = Array.isArray(artifactsPayload.artifacts) ? artifactsPayload.artifacts : [];
    // A scheduled workflow run only counts as a completed backup when its
    // encrypted artifact exists. Guard-only runs with a skipped backup job
    // therefore do not move the next eligible time to tomorrow.
    const scheduledRuns = runs
      .filter((run) => run.path === BACKUP_WORKFLOW && run.event === "schedule")
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    const latestScheduledRun = scheduledRuns[0] ?? null;
    const lastSuccessfulScheduledRun = scheduledRuns.find((run) =>
      run.conclusion === "success" &&
      artifacts.some((item: any) => Number(item.workflow_run?.id) === Number(run.id))) ?? null;
    const latestScheduledArtifact = latestScheduledRun
      ? artifacts.find((item: any) => Number(item.workflow_run?.id) === Number(latestScheduledRun.id)) ?? null
      : null;
    const latestScheduledStatus = !latestScheduledRun ? null
      : latestScheduledRun.status !== "completed" ? "in_progress"
      : latestScheduledRun.conclusion !== "success" ? "failed"
      : latestScheduledArtifact ? "passed" : "skipped";
    const backupArtifact = backupRun
      ? artifacts.find((item: any) => Number(item.workflow_run?.id) === Number(backupRun.id) && !item.expired) ?? null
      : null;

    let backupJobs: any[] = [];
    let restoreJobs: any[] = [];
    let runWorkflow = null;
    if (backupRun) {
      const [jobsPayload, workflowAtRun] = await Promise.all([
        githubJson("/repos/" + BACKUP_REPOSITORY + "/actions/runs/" + backupRun.id + "/jobs?per_page=100", githubToken),
        githubJson("/repos/" + BACKUP_REPOSITORY + "/contents/" + BACKUP_WORKFLOW + "?ref=" + encodeURIComponent(backupRun.head_sha), githubToken),
      ]);
      backupJobs = jobsPayload.jobs ?? [];
      runWorkflow = workflowAtRun;
    }
    if (restoreRun) {
      const jobsPayload = await githubJson("/repos/" + BACKUP_REPOSITORY + "/actions/runs/" + restoreRun.id + "/jobs?per_page=100", githubToken);
      restoreJobs = jobsPayload.jobs ?? [];
    }

    // The backup job runs sequentially with set -e: the encrypted artifact is
    // uploaded only after GPG decryption and tar archive validation succeed.
    // Use the successful backup job plus its matching, unexpired artifact as the
    // authoritative evidence rather than depending on display-name matching for
    // individual Actions steps.
    const backupJobSucceeded = backupJobs.some((job) =>
      job.name === "backup" && job.conclusion === "success");
    const integrityVerified = !!backupRun && backupRun.conclusion === "success" &&
      backupJobSucceeded && !!backupArtifact;
    const workflowCurrent = !!currentWorkflow?.sha && currentWorkflow.sha === runWorkflow?.sha;
    const artifactExpiry = backupArtifact?.expires_at ?? null;
    const measuredRetentionDays = backupArtifact?.created_at && artifactExpiry
      ? Math.round((Date.parse(artifactExpiry) - Date.parse(backupArtifact.created_at)) / 86_400_000)
      : null;
    const retentionDays = measuredRetentionDays ?? (workflowCurrent ? 30 : null);
    const artifactValid = !!backupArtifact && !backupArtifact.expired &&
      (!artifactExpiry || Date.parse(artifactExpiry) > Date.now()) &&
      (retentionDays === 30 || measuredRetentionDays === 30);
    const backupFresh = !!backupRun && Number.isFinite(ageHours(backupRun.created_at)) && ageHours(backupRun.created_at) <= 36;

    const restoreStepsVerified = !!restoreRun && restoreRun.conclusion === "success" &&
      hasSuccessfulStep(restoreJobs, "Decrypt and validate archive") &&
      hasSuccessfulStep(restoreJobs, "Verify restored public schema and RLS") &&
      hasSuccessfulStep(restoreJobs, "Remove decrypted backup material");
    const restoreFresh = !!restoreRun && Number.isFinite(ageHours(restoreRun.created_at)) && ageHours(restoreRun.created_at) <= 8 * 24;
    const restoreVerified = restoreStepsVerified && restoreFresh;

    let status = "not-verified";
    let summary = "Backup and restore evidence is incomplete; recovery is not verified.";
    if (backupRun?.conclusion && ["failure", "cancelled", "timed_out", "action_required"].includes(backupRun.conclusion)) {
      status = "attention";
      summary = "The latest encrypted backup workflow did not complete successfully.";
    } else if (backupRun?.conclusion === "success" && (!backupArtifact || !artifactValid)) {
      status = "attention";
      summary = "The latest successful backup does not have a valid, unexpired 30-day encrypted artifact.";
    } else if (backupRun?.conclusion === "success" && !integrityVerified) {
      status = "attention";
      summary = "The latest backup run did not confirm archive encryption and decryption verification.";
    } else if (restoreRun?.conclusion && ["failure", "cancelled", "timed_out", "action_required"].includes(restoreRun.conclusion)) {
      status = "attention";
      summary = "The latest isolated recovery database verification did not complete successfully.";
    } else if (backupRun?.conclusion === "success" && integrityVerified && artifactValid && backupFresh && workflowCurrent && restoreVerified) {
      status = "pass";
      summary = "The current encrypted backup workflow passed integrity checks and its artifact is retained for 30 days; the latest isolated RHRUFC Recovery database verification also passed.";
    } else if (backupRun?.conclusion === "success" && !workflowCurrent) {
      summary = "The last backup passed, but the latest backup workflow revision has not yet been exercised successfully.";
    } else if (backupRun?.conclusion === "success" && !restoreVerified) {
      summary = "The encrypted backup is recorded, but a recent successful isolated RHRUFC Recovery database verification is not yet confirmed.";
    } else if (backupRun && !backupFresh) {
      status = "attention";
      summary = "The latest successful encrypted backup is older than the 36-hour monitoring window.";
    }

    const limitations = [
      "The latest recovery check verifies the already-restored RHRUFC Recovery PostgreSQL 17 database: all public tables have RLS enabled and its structural fingerprint matches the backup-time fingerprint. It does not repeat the data import.",
      "A complete replacement Supabase project rebuild, Auth and Storage recovery, Edge Function deployment, production cutover and measured recovery time have not been demonstrated.",
    ];

    return response({
      success: true,
      checked_at: new Date().toISOString(),
      backup: {
        status,
        summary,
        run_number: backupRun?.run_number ?? null,
        run_id: backupRun?.id ?? null,
        run_url: backupRun?.html_url ?? null,
        conclusion: backupRun?.conclusion ?? null,
        created_at: backupRun?.created_at ?? null,
        event: backupRun?.event ?? null,
        last_successful_scheduled_at: lastSuccessfulScheduledRun?.created_at ?? null,
        latest_scheduled_status: latestScheduledStatus,
        latest_scheduled_created_at: latestScheduledRun?.created_at ?? null,
        latest_scheduled_run_number: latestScheduledRun?.run_number ?? null,
        latest_scheduled_run_url: latestScheduledRun?.html_url ?? null,
        artifact_name: backupArtifact?.name ?? null,
        artifact_expires_at: artifactExpiry,
        retention_days: retentionDays,
        integrity_verified: integrityVerified,
        workflow_current: workflowCurrent,
      },
      restore: {
        verified: restoreVerified,
        run_number: restoreRun?.run_number ?? null,
        run_id: restoreRun?.id ?? null,
        run_url: restoreRun?.html_url ?? null,
        conclusion: restoreRun?.conclusion ?? null,
        created_at: restoreRun?.created_at ?? null,
        postgres_version: "17",
      },
      limitations,
    });
  } catch (error) {
    console.error("System Admin backup evidence lookup failed:", error instanceof Error ? error.message : "Unknown error");
    return response({ error: "The protected backup evidence source could not be checked." }, 503);
  }
});
