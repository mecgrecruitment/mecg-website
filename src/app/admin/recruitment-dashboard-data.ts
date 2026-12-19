import "server-only";
import type { createClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";
import { isMissingSchemaObject } from "@/lib/schema-availability";
import { isPipelineStatus } from "@/lib/workflow";
import { tallyEvaluations, type EvaluationCounts } from "./roster-facts";
import { blindRoster } from "./blind-roster";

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

const ROSTER_PAGE_SIZE = 1000;

export async function loadRecruitmentRoster(supabase: Client, cycleId: string, includeHeadshots: boolean, blind = false) {
  const applications = [];
  let afterId: string | undefined;

  for (;;) {
    const table = supabase.from("applications");
    const query = (blind
      ? table.select("id,status,submitted_at")
      : includeHeadshots
      ? table.select("id,status,submitted_at,resume_storage_path,headshot_storage_path,pnms!inner(name,contact,major,accessibility_notes)")
      : table.select("id,status,submitted_at,resume_storage_path,pnms!inner(name,contact,major)"))
      .eq("cycle_id", cycleId)
      .not("submitted_at", "is", null)
      .neq("status", "DRAFT")
      .order("id")
      .limit(ROSTER_PAGE_SIZE);
    if (afterId) query.gt("id", afterId);

    const { data, error } = await query;
    if (includeHeadshots && isMissingSchemaObject(error)) {
      // Keep earlier deploys usable while the optional photo column is absent.
      includeHeadshots = false;
      continue;
    }
    if (error) throw error;

    for (const application of data) {
      if (application.submitted_at && isPipelineStatus(application.status)) {
        if (!("pnms" in application)) {
          applications.push({ id: application.id, status: application.status, submittedAt: application.submitted_at, name: "", contact: "", major: "", hasResume: true, hasHeadshot: false, hasAccessibilityRequest: false });
          continue;
        }
        applications.push({
          id: application.id,
          status: application.status,
          name: application.pnms.name,
          contact: application.pnms.contact,
          major: application.pnms.major ?? "",
          submittedAt: application.submitted_at,
          hasResume: Boolean(application.resume_storage_path),
          hasHeadshot: includeHeadshots && "headshot_storage_path" in application && Boolean(application.headshot_storage_path),
          // Only the fact that a request exists. The text stays in the dossier.
          hasAccessibilityRequest: "accessibility_notes" in application.pnms && Boolean(application.pnms.accessibility_notes),
        });
      }
    }
    if (data.length < ROSTER_PAGE_SIZE) break;
    afterId = data[data.length - 1].id;
  }

  return blind ? blindRoster(applications) : applications.sort((a, b) => a.name.localeCompare(b.name));
}

type AssignmentRow = { id: string; application_id: string; evaluations: { status: string; voided_at: string | null }[] | null };

/**
 * Submitted/total evaluations per application for the roster. Callers must only
 * use this for viewers who may read scores (Hash panel). Never fatal: the roster
 * is usable without counts, so a failed read returns null and logs.
 */
export async function loadEvaluationCounts(supabase: Client, cycleId: string): Promise<Map<string, EvaluationCounts> | null> {
  const rows: AssignmentRow[] = [];
  let afterId: string | undefined;
  const select: string = "id,application_id,evaluations(status,voided_at),rounds!inner(cycle_id)";
  for (;;) {
    const query = supabase.from("evaluation_assignments").select(select).eq("rounds.cycle_id", cycleId).order("id").limit(ROSTER_PAGE_SIZE);
    if (afterId) query.gt("id", afterId);
    const { data, error } = await query;
    if (error) {
      console.error("roster evaluation counts failed", error);
      return null;
    }
    const page = data as unknown as AssignmentRow[];
    rows.push(...page);
    if (page.length < ROSTER_PAGE_SIZE) break;
    afterId = page[page.length - 1].id;
  }
  return tallyEvaluations(rows);
}

function isRoundProgress(row: Json): row is RoundProgress {
  return Boolean(row && typeof row === "object" && !Array.isArray(row)
    && typeof row.id === "string" && typeof row.name === "string"
    && typeof row.kind === "string" && typeof row.status === "string"
    && typeof row.total === "number" && typeof row.submitted === "number" && typeof row.open === "number");
}

async function loadLegacyRecruitmentSummary(supabase: Client, cycleId: string, nextEventId: string | null): Promise<RecruitmentSummary> {
  const [rounds, slots, referrals] = await Promise.all([
    supabase.from("rounds")
      .select("id,name,kind,status,total:evaluation_assignments(count),submitted:evaluation_assignments(count),open:evaluation_assignments(count)")
      .eq("cycle_id", cycleId)
      .in("submitted.status", ["SUBMITTED", "LOCKED"])
      .in("open.status", ["ASSIGNED", "IN_PROGRESS"])
      .order("name").order("id"),
    nextEventId ? supabase.from("event_slots")
      .select("capacity,slot_rsvps(count)").eq("event_id", nextEventId) : null,
    supabase.from("referrals").select("id", { count: "exact", head: true }).eq("cycle_id", cycleId),
  ]);
  if (rounds.error) throw rounds.error;
  if (slots?.error) throw slots.error;
  if (referrals.error) throw referrals.error;
  return {
    roundProgress: rounds.data.map(({ total, submitted, open, ...round }) => ({
      ...round,
      total: total[0]?.count ?? 0,
      submitted: submitted[0]?.count ?? 0,
      open: open[0]?.count ?? 0,
    })),
    nextEventId,
    nextEventCapacity: slots?.data.reduce((sum, slot) => sum + slot.capacity, 0) ?? 0,
    nextEventRsvps: slots?.data.reduce((sum, slot) => sum + (slot.slot_rsvps[0]?.count ?? 0), 0) ?? 0,
    referralCount: referrals.count ?? 0,
  };
}

export async function loadRecruitmentSummary(
  supabase: Client,
  cycleId: string,
  now: Date,
  getLegacyNextEventId: () => Promise<string | null>,
): Promise<RecruitmentSummary> {
  const { data, error } = await supabase.rpc("recruitment_dashboard_summary", {
    target_cycle_id: cycleId,
    upcoming_at: now.toISOString(),
  }).single();
  if (isMissingSchemaObject(error)) {
    return loadLegacyRecruitmentSummary(supabase, cycleId, await getLegacyNextEventId());
  }
  if (error) throw error;
  if (!Array.isArray(data.rounds) || !data.rounds.every(isRoundProgress)) {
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
