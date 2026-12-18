import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { loadBudgetRequestLog } from "@/lib/budget/server";
import { summarizeRequests } from "@/lib/budget/model";
import { boardNeedsItems, roundsReadyToClose, type NeedsItem } from "./admin-needs";

type Client = Awaited<ReturnType<typeof createClient>>;

async function unresolvedIncidents(supabase: Client, cycleId: string) {
  try {
    const { count, error } = await supabase.from("provisioning_incidents").select("id", { count: "exact", head: true }).eq("cycle_id", cycleId).is("resolved_at", null);
    return error ? null : count ?? 0;
  } catch (error) {
    console.error("provisioning incident count unavailable", error);
    return null;
  }
}

// Cheap counts for the Board's Home. Every source degrades to "nothing to show"
// instead of failing the page.
export async function loadBoardNeeds({ supabase, cycleId, isBoard, canOperate, canManageMemberships, rounds }: {
  supabase: Client;
  cycleId: string;
  isBoard: boolean;
  canOperate: boolean;
  canManageMemberships: boolean;
  rounds: Parameters<typeof roundsReadyToClose>[0];
}): Promise<NeedsItem[]> {
  const [budget, incidents] = await Promise.all([
    isBoard ? loadBudgetRequestLog() : null,
    canManageMemberships ? unresolvedIncidents(supabase, cycleId) : null,
  ]);
  const summary = budget ? summarizeRequests(budget.requests) : null;
  return boardNeedsItems({
    cycleId,
    waitingRequests: summary?.waiting.count ?? null,
    unpaidRequests: summary?.approvedUnpaid.count ?? null,
    readyRounds: canOperate ? roundsReadyToClose(rounds) : null,
    incidents,
  });
}
