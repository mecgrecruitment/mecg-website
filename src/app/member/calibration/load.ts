import { screeningRpc } from "@/lib/screening-rpc";
import type { CalibrationState } from "./types";

export async function loadCalibrationStates(client: unknown, cycleId: string) {
  const result = await screeningRpc<CalibrationState[]>(client, "my_round_calibrations", {
    target_cycle_id: cycleId,
  });
  if (result.error) throw new Error(result.error.message);
  return result.data ?? [];
}
