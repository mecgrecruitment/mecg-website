// One entry point for every outreach lane, shared by the Vercel cron routes
// and the operator CLI. Each call is a bounded unit of work: it takes a row
// lease, stops claiming jobs at its deadline and leaves nothing running.
import { z } from "zod";
import { apollo, ApolloFailure, manifestSchema, transport, type ApolloSettings, type Budget } from "./apollo.ts";
import { relay } from "./alerts.ts";
import { check } from "./contract.ts";
import { digest, getSettings, type Runtime } from "./database.ts";
import { agent } from "./pull.ts";
import { demandConnection } from "./push.ts";
import { secret } from "./runtime.ts";
import { checkContract, contractSchema, type SequenceContract } from "./sequence.ts";
import { synchronize, type RunMode, type SyncOptions } from "./sync.ts";
import { plan } from "./plan.ts";

export const boundSettings = z.strictObject({ manifest: manifestSchema, contract: contractSchema });
export type Binding = { manifest: ApolloSettings; contract: SequenceContract };
export type Lane = "control" | "sync" | "plan" | "enroll" | "once" | "preflight";

// Vercel has no private file system, so the reviewed binding file travels as
// one environment variable (JSON, or base64 of the JSON). Its digest must
// equal MECG_OUTREACH_MANIFEST_DIGEST and the one pinned in the database.
export function bindingFromEnv(): Binding {
  const raw = secret("BINDING", 20);
  const text = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    check(false, "The Apollo binding is not valid JSON.", 503);
  }
  return boundSettings.parse(parsed);
}

// The hourly Apollo allowance, counted in the database so every invocation
// shares it. One row per hour; a spent hour refuses before any request.
export function dbBudget(env: Runtime, hourly: number): Budget {
  return async () => {
    const granted = await agent(env, async ({ db, now }) => {
      const hour = new Date(Math.floor(now.getTime() / 3600000) * 3600000);
      return db`insert into apollo_requests(hour,count) values(${hour},1)
        on conflict(hour) do update set count=apollo_requests.count+1
        where apollo_requests.count<${hourly} returning count`;
    });
    if (!granted.length) throw new ApolloFailure(429);
  };
}

export async function connected(env: Runtime, b: Binding, readOnly = false) {
  const { manifest: m, contract } = b;
  const cfg = await agent(env, ({ db }) => getSettings(db));
  check(
    env.binding === digest(m) && env.binding === cfg.providerManifest && env.connected && m.test === env.test,
    "The configured Apollo binding differs.",
  );
  check(
    !env.test || readOnly,
    "The test adapter permits preflight only. Use the isolated simulator for writes.",
  );
  const client = apollo(
    m,
    transport(secret("APOLLO_KEY", 11), m.hourlyRequests, fetch, undefined, dbBudget(env, m.hourlyRequests)),
  );
  demandConnection(env, client);
  function outbound() {
    check(cfg.sender?.monitored, "Finish the mailbox review.");
    check(
      contract.verifiedSequenceUpdatedAt && digest(contract) === m.contractHash,
      "Check the sequence contract.",
    );
    for (const zone of contract.zones) checkContract(m, contract, cfg.sender, zone);
    return cfg.sender.email;
  }
  return { client, outbound };
}

export async function runLane(env: Runtime, b: Binding | null, lane: Lane, deadline?: number) {
  // Planning only reads the database and inserts jobs. It needs no Apollo
  // client; the book's release checks block it when the binding is wrong.
  if (lane === "plan") return plan(env);
  check(b, "Load the Apollo binding.", 503);
  const { client, outbound } = await connected(env, b, lane === "preflight");
  if (lane === "preflight") {
    const campaign = await client.preflight(outbound());
    check(
      typeof campaign.updated_at === "string" &&
        Date.parse(campaign.updated_at) === Date.parse(b.contract.verifiedSequenceUpdatedAt!),
      "Apollo changed since the last preview.",
    );
    const credits = await client.credits();
    check(credits.consumed !== null && credits.remaining !== null, "Verify the selected credit counter.");
    return { readOnly: true, preflight: true, active: campaign.active === true, credits };
  }
  const options: SyncOptions = { deadline };
  // Only validate the outbound-only dependencies for outbound work. An
  // invalid relay or a stale sender must not disable the emergency lane.
  if (lane !== "control") {
    try {
      options.channel = relay(secret("ALERT_URL"), secret("ALERT_ORIGIN"), secret("ALERT_TOKEN", 24));
      outbound();
      options.allowLookup = process.env.MECG_OUTREACH_LOOKUPS === "true";
      if (process.env.MECG_OUTREACH_DISPATCH === "true") options.contract = b.contract;
    } catch {
      options.outboundProblem =
        "Outbound work is blocked. Verify the alert relay, monitored inbox and approved sequence.";
    }
  }
  // Enrollment stays off until the operator sets the dispatch switch.
  if (lane === "enroll" && !options.contract && !options.outboundProblem)
    return { status: "disabled" as const, problem: "Set MECG_OUTREACH_DISPATCH to enroll." };
  const mode: RunMode | undefined =
    lane === "control" ? "control" : lane === "enroll" ? "enroll" : lane === "once" ? "full" : undefined;
  return synchronize(env, client, { ...options, mode });
}
