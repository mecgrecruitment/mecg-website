// The CLI front for the same bounded lanes the Vercel crons run. There is no
// long-running worker any more: each command does one unit of work and exits.
import type { Runtime } from "../../../src/lib/outreach/database.ts";
import { runLane, type Binding, type Lane } from "../../../src/lib/outreach/worker.ts";

export { connected } from "../../../src/lib/outreach/worker.ts";

// Manual runs get the same safety margin as a 5-minute function.
const manualSeconds = 280;
export async function runWorker(env: Runtime, b: Binding, command: Lane) {
  return runLane(env, b, command, command === "preflight" ? undefined : Date.now() + manualSeconds * 1000);
}
