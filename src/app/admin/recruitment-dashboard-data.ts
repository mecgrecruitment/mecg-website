import "server-only";
import type { createClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";
import { applicantCode } from "@/lib/applicant-code";
import { optionalWorkspaceRead, readWorkspaceRows } from "@/lib/workspace-read";
import { recruitmentAgenda } from "./recruitment-agenda";
import { isPipelineStatus } from "@/lib/workflow";

type Client = Awaited<ReturnType<typeof createClient>>;

export type RoundProgress = {
  id: string;
  name: string;
  kind: string;
  status: string;
  total: number;
  submitted: number;
  open: number;
};

type RecruitmentSummary = {
  roundProgress: RoundProgress[];
  nextEventId: string | null;
  nextEventCapacity: number;
  nextEventRsvps: number;
  referralCount: number;
};

export async function loadRecruitmentRoster(supabase: Client, cycleId: string, view: "operator" | "navigation" | "panel") {
  const includeHeadshots = view === "operator";
  const applications = [];
  const page = async (after: string | null, size: number) => {
    const table = supabase.from("applications");
    const query = (view === "panel"
      ? table.select("id,status,submitted_at")
      : includeHeadshots
      ? table.select("id,status,submitted_at,resume_storage_path,headshot_storage_path,pnms!inner(name,contact,major)")
      : table.select("id,status,submitted_at,resume_storage_path,pnms!inner(name,contact,major)"))
      .eq("cycle_id", cycleId)
      .not("submitted_at", "is", null)
      .neq("status", "DRAFT")
      .order("id")
      .limit(size);
    if (after) query.gt("id", after);

    return await query;
  };
  type RosterRow = NonNullable<Awaited<ReturnType<typeof page>>["data"]>[number];
  const data = await readWorkspaceRows<RosterRow>(page);

  for (const application of data) {
    if (application.submitted_at && isPipelineStatus(application.status)) {
      // Keep the projection explicit even if a fixture or server returns
      // extra columns. A panel search must only match the pseudonym.
      const person = view !== "panel" && "pnms" in application ? application.pnms : null;
      applications.push({
        id: application.id,
        status: application.status,
        name: person?.name ?? applicantCode(application.id),
        contact: person?.contact ?? "",
        major: person?.major ?? "",
        submittedAt: application.submitted_at,
        hasResume: view !== "panel" && "resume_storage_path" in application && Boolean(application.resume_storage_path),
        hasHeadshot: includeHeadshots && "headshot_storage_path" in application && Boolean(application.headshot_storage_path),
      });
    }
  }

  return applications.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isRoundProgress(row: Json): row is RoundProgress {
  return Boolean(row && typeof row === "object" && !Array.isArray(row)
    && typeof row.id === "string" && typeof row.name === "string"
    && typeof row.kind === "string" && typeof row.status === "string"
    && isCount(row.total) && isCount(row.submitted) && isCount(row.open) && row.submitted + row.open <= row.total);
}

export async function loadRecruitmentSummary(
  supabase: Client,
  cycleId: string,
  now: Date,
  // Unused; goes once settings/page.tsx stops passing it.
  _unused?: () => Promise<string | null>,
): Promise<RecruitmentSummary> {
  const { data, error } = await supabase.rpc("recruitment_dashboard_summary", {
    target_cycle_id: cycleId,
    upcoming_at: now.toISOString(),
  }).single();
  if (error) throw error;
  if (!data || !Array.isArray(data.rounds) || !data.rounds.every(isRoundProgress)
    || !isCount(data.next_event_capacity) || !isCount(data.next_event_rsvps) || !isCount(data.referral_count)
    || (data.next_event_id !== null && typeof data.next_event_id !== "string")) {
    throw new Error("Invalid recruitment progress summary");
  }
  return {
    roundProgress: data.rounds,
    nextEventId: data.next_event_id,
    nextEventCapacity: data.next_event_capacity,
    nextEventRsvps: data.next_event_rsvps,
    referralCount: data.referral_count,
  };
}

async function loadAgenda(supabase: Client, cycleId: string, now: Date) {
  const { data, error } = await supabase.from("events")
    .select("id,name,status,starts_at,ends_at,location,checkins(count)")
    .eq("cycle_id", cycleId).order("starts_at").order("id");
  if (error) throw error;
  return recruitmentAgenda(data, now);
}

export async function loadRecruitmentDashboard(supabase: Client, cycleId: string, canOperate: boolean, now: Date) {
  const [cycle, applications, agenda, summary] = await Promise.all([
    supabase.from("rush_cycles").select("id,name,status,hash_stage").eq("id", cycleId).single(),
    loadRecruitmentRoster(supabase, cycleId, canOperate ? "operator" : "panel"),
    optionalWorkspaceRead(cycleId, "events", loadAgenda(supabase, cycleId, now)),
    optionalWorkspaceRead(cycleId, "progress", loadRecruitmentSummary(supabase, cycleId, now)),
  ]);
  if (cycle.error) throw cycle.error;
  return { cycle: cycle.data, applications, agenda, summary };
}

export type DashboardData = Awaited<ReturnType<typeof loadRecruitmentDashboard>>;
