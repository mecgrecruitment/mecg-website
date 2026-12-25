// Runs one outreach lane as the restricted worker role. Vercel needs these
// environment variables (all secret, none in code):
//   MECG_OUTREACH_WORKER_DATABASE_URL  worker login, transaction pooler is fine
//   MECG_OUTREACH_MODE, MECG_OUTREACH_FINGERPRINT_KEY, MECG_OUTREACH_MANIFEST_DIGEST,
//   MECG_OUTREACH_CONNECTED, MECG_OUTREACH_BINDING, MECG_OUTREACH_APOLLO_KEY,
//   MECG_OUTREACH_ALERT_URL/ORIGIN/TOKEN, MECG_OUTREACH_DISPATCH, MECG_OUTREACH_CRON
import { check } from "./contract.ts";
import { runtimeFor } from "./runtime.ts";
import { bindingFromEnv, runLane, type Lane } from "./worker.ts";

export type CronLane = Exclude<Lane, "once" | "preflight">;
// Carry out queued stops now instead of at the next control cron, which stays
// as the backstop. Call from after() so the person isn't kept waiting.
export async function drainStops(deadline: number) {
  try {
    await cronJob("control", deadline);
  } catch {
    console.error("outreach stop: immediate drain failed, the control cron will retry");
  }
}
export async function cronJob(lane: CronLane, deadline: number) {
  const env = runtimeFor("WORKER");
  try {
    const [role] = await env.sql`select current_user as role`;
    check(role?.role === "mecg_outreach_worker", "Use the restricted worker identity.", 503);
    return await runLane(env, lane === "plan" ? null : bindingFromEnv(), lane, deadline);
  } finally {
    await env.sql.end({ timeout: 5 });
  }
}
