import { randomUUID } from "node:crypto";
import { ApolloFailure, str, type Apollo, type Credits } from "./apollo.ts";
import { agent, pull } from "./pull.ts";
import { creditDiff, demandConnection, enrich, enroll, NotStarted, type Job } from "./push.ts";
import { campaignStatus, statusCode } from "./events.ts";
import { asJson, audit, getRows, getSettings, requestEmergency, type Runtime } from "./database.ts";
import { check, Refused } from "./contract.ts";
import { humanStages } from "./policy.ts";
import { dailyLimit, enrollWindow, due } from "./schedule.ts";
import type { SequenceContract } from "./sequence.ts";

export type AlertNotice = {
  id: string;
  audience: "approver" | "signers";
  kind: "Reply" | "Sync failure" | "Emergency";
  company: string | null;
  created: string;
};
export type AlertChannel = (notice: AlertNotice) => Promise<void>;
export type RunMode = "full" | "events" | "control" | "enroll";
// A leased job or run older than this is treated as interrupted. It is longer
// than any function's maxDuration and well under the 30-minute reconcile SLA.
export const leaseMinutes = 10;

// Row leases replace session advisory locks, which need one long-lived
// connection and do not survive a transaction pooler. A lease is a single
// conditional upsert: it wins only if the name is free or expired.
export async function takeLease(env: Runtime, name: string, seconds = leaseMinutes * 60) {
  const holder = randomUUID();
  const won = await agent(env, async ({ db, now }) => {
    const until = new Date(now.getTime() + seconds * 1000);
    return db`insert into cron_leases(name,holder,until) values(${name},${holder},${until})
      on conflict(name) do update set holder=excluded.holder,until=excluded.until
      where cron_leases.until<=${now} returning holder`;
  });
  return won.length ? holder : null;
}
export async function releaseLease(env: Runtime, name: string, holder: string) {
  await agent(env, async ({ db, now }) => {
    await db`update cron_leases set until=${now} where name=${name} and holder=${holder}`;
  });
}
export async function withLease<T>(env: Runtime, name: string, run: () => Promise<T>) {
  const holder = await takeLease(env, name);
  if (!holder) return { status: "busy" as const };
  try {
    return await run();
  } finally {
    await releaseLease(env, name, holder);
  }
}
// The pure loop behind drain, so the deadline can be tested without a database.
export async function pump<T>(
  claimNext: () => Promise<T | null>,
  handle: (item: T) => Promise<boolean>,
  limit: number,
  now: () => number,
  deadline?: number,
) {
  let handled = 0;
  for (let i = 0; i < limit; i++) {
    // Stop claiming before the platform can kill the function mid-write.
    if (deadline !== undefined && now() >= deadline) break;
    const item = await claimNext();
    if (item === null) break;
    if (await handle(item)) handled++;
  }
  return handled;
}
export function publicFailure(e: unknown) {
  if (e instanceof ApolloFailure || e instanceof Refused) return e.message.slice(0, 230);
  return "The private sync could not complete. Check the integration and reconcile pending writes.";
}
export async function sendAlerts(env: Runtime, channel?: AlertChannel) {
  const entries = await agent(
    env,
    ({ db }) =>
      db`select * from alerts a where audience in ('approver','signers') and sent_at is null
          and (a.kind <> 'Reply' or exists(select 1 from companies c where c.mecg_id=a.mecg_id and c.stage<>'Opted out' and c.handled_at is null))
          order by created_at limit 50`,
  );
  if (!channel) return entries.length;
  for (const a of entries) {
    await channel({
      id: a.id,
      audience: a.audience,
      kind: a.kind,
      company: a.mecg_id,
      created: a.created_at.toISOString(),
    });
    await agent(
      env,
      async ({ db, now }) => {
        await db`update alerts set sent_at=${now} where id=${a.id}`;
      },
      true,
    );
  }
  return 0;
}
async function claim(env: Runtime, kinds: string[]) {
  return agent(
    env,
    async ({ db, now }): Promise<Job | null> => {
      const [c] = await db`update jobs set state='leased',attempts=attempts+1,leased_at=${now}
      where id=(select id from jobs where kind=any(${kinds}::text[]) and state in ('pending','failed') and available_at<=${now}
        order by case kind when 'kill' then 0 when 'suppress' then 1 when 'stop' then 2 when 'holiday' then 3 else 4 end,created_at
        for update skip locked limit 1) returning *`;
      return c
        ? { id: c.id, kind: c.kind, company: c.mecg_id, payload: c.payload, attempts: c.attempts }
        : null;
    },
    true,
  );
}
async function finish(
  env: Runtime,
  task: Job,
  status: "done" | "failed" | "uncertain" | "cancelled" | "pending",
  problem?: string,
) {
  return agent(
    env,
    async (ctx) => {
      const { db, now } = ctx;
      const delay = Math.min(3600, status === "pending" ? 240 : 30 * 2 ** Math.min(task.attempts, 6));
      await db`update jobs set state=${status},problem=${problem ?? null},available_at=${new Date(now.getTime() + delay * 1000)} where id=${task.id}`;
      if (status === "uncertain" && task.kind === "enroll") {
        await db`update enrollments set status='uncertain' where mecg_id=${task.company} and status='reserved'`;
        await requestEmergency(ctx, task.id);
      }
      if (problem && status !== "pending")
        await audit(ctx, task.company, "Sync · " + status, null, { kind: task.kind, problem });
    },
    true,
  );
}
export async function emergency(env: Runtime, api: Apollo) {
  demandConnection(env, api);
  await api.identity();
  const campaign = await api.sequence();
  if (campaign.active !== false) await api.deactivate();
  const confirm = await api.sequence();
  check(confirm.active === false, "Apollo has not confirmed the emergency pause.");
  const listed = await api.contacts();
  const active = listed
    .filter((remote) => statusCode(campaignStatus(remote, api.settings)?.status) === "active")
    .map((r) => str(r.id));
  for (let i = 0; i < active.length; i += 100) await api.stop(active.slice(i, i + 100));
  const states = active.length ? await api.contacts() : listed;
  const byId = new Map(states.map((c) => [c.id, campaignStatus(c, api.settings)]));
  check(
    active.every((id) =>
      ["paused", "finished", "stopped", "failed"].includes(statusCode(byId.get(id)?.status)),
    ),
    "Sequence is inactive. Waiting for individual stops.",
  );
  await agent(
    env,
    async (ctx) => {
      const { db, now } = ctx;
      const current = await getRows(ctx);
      const pending = current.filter(
        (r) => r.enrollment && ["active", "paused", "reserved", "uncertain"].includes(r.enrollment.status),
      );
      for (const row of pending) {
        const remote = byId.get(row.apolloId);
        const status = statusCode(remote?.status);
        check(
          ["paused", "finished", "stopped", "failed"].includes(status),
          "Sequence is inactive. Reconcile missing contacts before confirming the stop.",
        );
        await db`update enrollments set next_at=null,status=${status} where id=${row.enrollment!.id}`;
        await db`update companies set stage='Paused',reason='Emergency stop',version=version+1,updated_at=${now} where mecg_id=${row.id} and stage in ('Enrolled','Approved')`;
        await audit(ctx, row.id, "Apollo stop verified", null, { status });
      }
      await db`update settings set frozen=true,kill_confirmed_at=${now},updated_at=${now} where id`;
      await db`update jobs set state='cancelled',problem='Emergency stop' where kind in ('enroll','enrich') and state in ('pending','failed')`;
      await db`update jobs set state='done',problem=null where kind='kill' and state in ('pending','failed')`;
      await audit(ctx, null, "Apollo sequence deactivated", null, {
        confirmed: pending.length,
        providerActive: false,
      });
    },
    true,
  );
}
async function runJob(env: Runtime, api: Apollo, task: Job, contract?: SequenceContract) {
  const s = api.settings,
    id = str(task.payload.contact);
  switch (task.kind) {
    case "kill":
      await emergency(env, api);
      return "done";
    case "sync":
      return "done";
    case "suppress":
    case "stop":
    case "holiday": {
      const remote = await api.contact(id);
      const state = campaignStatus(remote, s);
      const finishReply = task.payload.finish === true;
      const bounced = task.payload.reason === "bounce";
      const adequate = (value: typeof state) => {
        if (!value) return false;
        const status = statusCode(value.status);
        if (finishReply) return status === "finished";
        if (bounced) return ["failed", "finished", "stopped"].includes(status);
        if (status === "paused" && !value.auto_unpause_at) return true;
        return ["finished", "failed", "stopped"].includes(status);
      };
      if (!adequate(state)) await api.stop([id], finishReply || bounced);
      const confirmation = adequate(state) ? state : campaignStatus(await api.contact(id), s);
      check(adequate(confirmation), "Apollo has not confirmed the contact stop yet.");
      await agent(
        env,
        async (ctx) => {
          const { db } = ctx;
          await db`update enrollments set status=${bounced ? "failed" : statusCode(confirmation?.status)},next_at=null where contact_id in
          (select id from contacts where apollo_contact_id=${id}) and sequence_id=${s.sequence}`;
          await audit(ctx, task.company, "Apollo contact stop confirmed", null, {
            reason: task.payload.reason ?? "suppression",
            status: confirmation?.status,
          });
        },
        true,
      );
      return "done";
    }
    case "stage": {
      const stage = str(task.payload.stage);
      check(["Replied", ...humanStages].includes(stage), "Unknown Apollo stage.");
      const [current] = await agent(
        env,
        ({ db }) =>
          db`select c.stage,t.apollo_contact_id from companies c join contacts t on t.mecg_id=c.mecg_id and t.closed_at is null where c.mecg_id=${task.company}`,
      );
      if (!current || current.stage !== stage || current.apollo_contact_id !== id) return "cancelled";
      const target = stage as keyof typeof s.stageIds;
      if ((await api.contact(id)).contact_stage_id !== s.stageIds[target]) await api.stage(id, target);
      return "done";
    }
    case "enrich":
      await enrich(env, api, task);
      return "done";
    case "enroll": {
      const cfg = await agent(env, ({ db }) => getSettings(db));
      if (cfg.frozen || env.test) return "pending";
      const [candidate] = await agent(
        env,
        ({
          db,
        }) => db`select t.person,c.stage,a.digest from companies c left join contacts t on t.mecg_id=c.mecg_id and t.closed_at is null
        left join approvals a on a.mecg_id=c.mecg_id and a.revoked_at is null where c.mecg_id=${task.company}`,
      );
      if (!candidate?.person || candidate.stage !== "Approved" || candidate.digest !== task.payload.digest)
        return "cancelled";
      // Wait for this contact's morning; a passed window goes back to the plan.
      const window = enrollWindow(env.now(), candidate.person.zone, str(task.payload.day), cfg.holidays);
      if (window === "wait") return "pending";
      if (window === "closed") return "cancelled";
      check(contract, "Load the verified sequence contract.");
      const result = await enroll(env, api, task, contract);
      if (result === "stopping") await drain(env, api, ["suppress", "stop"], 10);
      return result === "withdrawn" ? "cancelled" : "done";
    }
    default:
      throw new Refused("Unrecognized outbox request.");
  }
}
async function drain(
  env: Runtime,
  api: Apollo,
  kinds: string[],
  limit: number,
  contract?: SequenceContract,
  deadline?: number,
) {
  return pump(
    () => claim(env, kinds),
    async (task) => {
      try {
        const state = await runJob(env, api, task, contract);
        await finish(env, task, state);
        return state === "done" && task.kind !== "sync";
      } catch (error) {
        if (error instanceof NotStarted) {
          // Nothing reached Apollo. Retry later; a spent request budget ends the lane.
          await finish(env, task, "failed", publicFailure(error));
          if (error.message === new ApolloFailure(429).message) throw error;
          return false;
        }
        const uncertain = ["enroll", "enrich"].includes(task.kind);
        await finish(env, task, uncertain ? "uncertain" : "failed", publicFailure(error));
        if (["stop", "suppress", "holiday"].includes(task.kind) || task.kind === "enroll") {
          if (task.kind !== "enroll") await agent(env, (ctx) => requestEmergency(ctx, task.id), true);
          await emergency(env, api);
        }
        throw error;
      }
    },
    limit,
    () => env.now().getTime(),
    deadline,
  );
}
export type SyncOptions = {
  outboundProblem?: string;
  mode?: RunMode;
  channel?: AlertChannel;
  contract?: SequenceContract;
  allowLookup?: boolean;
  // Epoch milliseconds. No job is claimed at or after it.
  deadline?: number;
};
export async function synchronize(env: Runtime, api: Apollo, opts: SyncOptions = {}) {
  const lane = opts.mode === "control" ? "control" : opts.mode === "enroll" ? "enroll" : "sync";
  return withLease(env, lane, () => run(env, api, opts));
}
async function run(env: Runtime, api: Apollo, opts: SyncOptions) {
  const deadline = opts.deadline;
  const late = () => deadline !== undefined && env.now().getTime() >= deadline;
  {
    const now = env.now();
    const config = await agent(env, ({ db }) => getSettings(db));
    const [last] = await agent(
      env,
      ({ db }) =>
        db`select max(started_at) filter(where mode='full') as full_at,max(started_at) as event_at from sync_runs where mode in ('full','events')`,
    );
    const mode: RunMode | "idle" =
      opts.mode ??
      (config.syncRequested
        ? "full"
        : due(now, last.full_at?.toISOString() ?? null, last.event_at?.toISOString() ?? null));
    if (mode === "idle") return { status: "idle" as const };
    const run = randomUUID();
    await agent(
      env,
      async ({ db }) => {
        await db`insert into sync_runs(id,started_at,mode) values(${run},${now},${mode})`;
        if (mode === "full")
          await db`update settings set sync_requested_at=null where id and sync_requested_at<=${now}`;
        await db`update jobs set state=case when kind in ('enroll','enrich') then 'uncertain' else 'pending' end,
        problem='Lease expired. Reconcile before retry.' where state='leased' and leased_at<${new Date(now.getTime() - leaseMinutes * 60000)}`;
        await db`update sync_runs set status='failed',failed=1,finished_at=${now},problem='Interrupted run' where finished_at is null and started_at<${new Date(now.getTime() - leaseMinutes * 60000)}`;
      },
      true,
    );
    let pulled = 0,
      pushed = 0,
      failure: string | null = null;
    let before: Credits | undefined, after: Credits | undefined;
    try {
      demandConnection(env, api);
      await api.identity();
      const safety = ["kill", "suppress", "stop", "holiday"];
      pushed += await drain(env, api, safety, 110, undefined, deadline);
      if (mode === "enroll") {
        check(!opts.outboundProblem, opts.outboundProblem ?? "Check the outbound configuration.");
        check(!env.test && opts.contract, "Load the verified sequence contract.");
        // Jobs still waiting for their local morning use up claims too, so allow
        // more claims than the daily cap. The plan and deadline are the real limits.
        pushed += await drain(env, api, ["enroll"], dailyLimit * 2, opts.contract, deadline);
      } else if (mode !== "control" && !late()) {
        const result = await pull(env, api);
        pulled = result.pulled;
        // Relay latency and failures cannot block safety actions. Use the
        // durable queue and retry after stops have been confirmed.
        const notified = sendAlerts(env, opts.channel).catch(() => -1);
        pushed += await drain(env, api, safety, 110, undefined, deadline);
        await notified;
        check(!result.unexpected, "Delivery is paused. Resolve Apollo schedule or contact mismatches.");
        if (!late()) pulled += await result.details(mode === "full");
        pushed += await drain(env, api, safety, 110, undefined, deadline);
        await sendAlerts(env, opts.channel);
        check(!opts.outboundProblem, opts.outboundProblem ?? "Check the outbound configuration.");
        if (mode === "full" && !late()) {
          before = await api.credits();
          await drain(env, api, ["sync"], 30, undefined, deadline);
          pushed += await drain(env, api, ["stage"], 20, undefined, deadline);
          if (opts.allowLookup) pushed += await drain(env, api, ["enrich"], 3, undefined, deadline);
          if (!env.test && opts.contract)
            pushed += await drain(env, api, ["enroll"], 5, opts.contract, deadline);
          after = await api.credits();
        }
      }
    } catch (error) {
      failure = publicFailure(error);
      if (before && !after) {
        try {
          after = await api.credits();
        } catch {
          /* Preserve the original provider error. */
        }
      }
    }
    const credits = after
      ? { used: before ? creditDiff(before, after) : null, remaining: after.remaining, cycle: after.cycle }
      : null;
    await agent(
      env,
      async ({ db, now }) => {
        await db`update sync_runs set status=${failure ? "failed" : "ok"},pulled=${pulled},pushed=${pushed},failed=${failure ? 1 : 0},credits=${credits ? asJson(db, credits) : null},
        finished_at=${now},problem=${failure} where id=${run}`;
        if (failure) {
          const recent =
            await db`select id,status from sync_runs where finished_at is not null and mode<>'control' order by started_at desc,finished_at desc limit 3`;
          if (
            recent.length >= 2 &&
            recent.slice(0, 2).every((r) => r.status === "failed") &&
            recent[2]?.status !== "failed"
          ) {
            await db`insert into alerts(audience,event_key,kind,created_at) values('signers',${"failure:" + recent[1].id},'Sync failure',${now}) on conflict do nothing`;
          }
          if (mode === "control")
            await db`insert into alerts(audience,event_key,kind,created_at) values('signers',${"control:" + run},'Emergency',${now}) on conflict do nothing`;
        }
      },
      true,
    );
    try {
      await sendAlerts(env, opts.channel);
    } catch {
      /* Durable alerts remain unsent for the next run. */
    }
    return {
      status: failure ? ("failed" as const) : ("ok" as const),
      run,
      pulled,
      pushed,
      credits,
      problem: failure,
    };
  }
}
