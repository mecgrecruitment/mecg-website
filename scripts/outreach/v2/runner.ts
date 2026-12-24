import { setTimeout as delay } from "node:timers/promises";
import { apollo, transport } from "../../../src/lib/outreach/apollo.ts";
import { relay } from "../../../src/lib/outreach/alerts.ts";
import { check } from "../../../src/lib/outreach/contract.ts";
import { digest, getSettings, type Runtime } from "../../../src/lib/outreach/database.ts";
import { agent } from "../../../src/lib/outreach/pull.ts";
import { demandConnection } from "../../../src/lib/outreach/push.ts";
import { secret } from "../../../src/lib/outreach/runtime.ts";
import { deliver } from "../../../src/lib/outreach/send.ts";
import { synchronize, type RunMode, type SyncOptions } from "../../../src/lib/outreach/sync.ts";
import { checkContract } from "../../../src/lib/outreach/sequence.ts";
import type { Binding } from "./provision.ts";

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
  const client = apollo(m, transport(secret("APOLLO_KEY", 11), m.hourlyRequests));
  demandConnection(env, client);
  function outbound() {
    check(cfg.sender?.monitored, "Finish the mailbox review.");
    check(
      contract.verifiedSequenceUpdatedAt && digest(contract) === m.contractHash,
      "Check the sequence contract.",
    );
    for (const zone of contract.zones) checkContract(m, contract, cfg.sender, zone, cfg.wave, cfg.followUpDay);
    return cfg.sender.email;
  }
  return { client, outbound };
}

export async function runWorker(
  env: Runtime,
  b: Binding,
  command: "watch" | "due" | "once" | "control" | "preflight",
) {
  const { client, outbound } = await connected(env, b, command === "preflight");
  if (command === "preflight") {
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
  const options: SyncOptions = {};
  // Only validate the outbound-only dependencies for outbound work. An
  // invalid relay or a stale sender must not disable the emergency listener.
  if (command !== "control") {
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
  // Emergency controls and inbound updates must keep working even if the
  // dispatch switch is unset. No recipient is accepted on the command line.
  const run = (mode?: RunMode) => synchronize(env, client, { ...options, mode });
  if (command !== "watch")
    return run(command === "control" ? "control" : command === "once" ? "full" : undefined);
  let sending: Promise<void> | null = null;
  // The Send lane needs the same dispatch switch and checks as enrollment.
  function send() {
    if (stopping || sending || !options.contract) return;
    sending = deliver(env, client)
      .then((result) => {
        if (result.status === "ok") console.log(JSON.stringify({ lane: "send", ...result }));
      })
      .catch(() => console.error("The send lane stopped early. Queued emails stay queued."))
      .finally(() => {
        sending = null;
      });
  }
  let normal: Promise<void> | null = null,
    control: Promise<void> | null = null,
    stopping = false;
  const abort = new AbortController();
  const stop = () => {
    stopping = true;
    abort.abort();
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  function fire(mode?: RunMode) {
    if (stopping) return;
    const emergency = mode === "control";
    if (emergency ? control : normal) return;
    const active = run(mode)
      .then((result) => {
        if (result.status !== "idle" && result.status !== "busy") console.log(JSON.stringify(result));
      })
      .catch(() => console.error("The private database or worker is unavailable. Check the service."))
      .finally(() => {
        if (emergency) control = null;
        else normal = null;
      });
    if (emergency) control = active;
    else normal = active;
  }
  const listener = await env.sql.listen("mecg_outreach_control", (value) => {
    if (value === "kill") fire("control");
    if (value === "sync") fire("full");
  });
  try {
    while (!stopping) {
      const [state] = await agent(
        env,
        ({
          db,
        }) => db`select sync_requested_at,kill_requested_at is not null and kill_confirmed_at is null as urgent
        from settings where id`,
      );
      if (state?.urgent) fire("control");
      fire(state?.sync_requested_at ? "full" : undefined);
      send();
      await delay(30000, undefined, { signal: abort.signal }).catch(() => undefined);
    }
  } finally {
    await listener.unlisten();
    await Promise.all([normal, control, sending]);
    process.removeListener("SIGINT", stop);
    process.removeListener("SIGTERM", stop);
  }
  return { stopped: true };
}
