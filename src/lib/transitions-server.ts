import "server-only";
import { createClient } from "@/lib/supabase/server";
import { parseReadiness, parseTransitionRows, type Machine, type Readiness, type TransitionRow } from "@/lib/transitions";

export async function loadTransitionHints(...machines: Machine[]): Promise<TransitionRow[] | null> {
  try {
    const client = await createClient();
    const { data, error } = await client.from("state_transitions").select("machine,from_state,to_state,capability,readiness_check")
      .in("machine", machines.length ? machines : ["cycle", "round"]);
    if (error) throw error;
    return parseTransitionRows(data);
  } catch (error) {
    console.error("state_transitions unavailable", error);
    return null;
  }
}

export async function loadCycleReadiness(cycleId: string): Promise<Readiness | null> {
  try {
    const client = await createClient();
    const { data, error } = await client.rpc("cycle_readiness", { p_cycle_id: cycleId });
    if (error) throw error;
    return parseReadiness(data);
  } catch (error) {
    console.error("cycle_readiness unavailable", error);
    return null;
  }
}
