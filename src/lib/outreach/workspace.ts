import { randomUUID } from "node:crypto";
import { z } from "zod";
import { check, commands, type Command, type Workspace, type CompanyView } from "./contract.ts";
import {
  asJson,
  audit,
  book,
  detail,
  digest,
  fingerprint,
  getSettings,
  job,
  withActor,
  workspace,
  type Context,
  type Book,
  type Identity,
  type Runtime,
} from "./database.ts";
import { admin, approver, leadCommands, revoke } from "./leads.ts";
import { collaborate } from "./collaboration.ts";
import { reviewCommands } from "./approvals.ts";
import { checkDays, recent } from "./policy.ts";
import {
  isBusinessDay,
  isPreChristmasWave,
  isWinterStart,
  restartDay,
  returnDay,
  waveDay,
} from "./schedule.ts";

export async function controls(ctx: Context, b: Book, cmd: Command) {
  const { actor, db } = ctx;
  if (cmd.op === "view") {
    const names = new Set(cmd.views.map((v) => v.name.toLowerCase()));
    check(
      names.size === cmd.views.length &&
        cmd.views.every((v) => new Set(v.columns).size === v.columns.length && v.columns.includes("company")),
      "Give each saved view a different name and keep the company column.",
    );
    await db`update users set views=${asJson(db, cmd.views)},revision=revision+1 where id=${actor.id}`;
    await audit(ctx, null, "Saved views", b.views, cmd.views);
    return;
  }
  admin(ctx);
  const cfg = b.config;
  if ("version" in cmd && cmd.op !== "member")
    check(cmd.version === cfg.version, "Settings changed. Reload before saving.", 409);
  switch (cmd.op) {
    case "confirmRegister": {
      approver(ctx);
      check(
        cfg.frozen &&
          cfg.register &&
          cmd.digest === cfg.register.digest &&
          !cfg.registerConfirmation &&
          recent(cfg.register.date, ctx.today, checkDays),
        "Review the current private register while enrollment is paused.",
        409,
      );
      const confirmation = { by: actor.id, at: ctx.now.toISOString(), digest: cmd.digest };
      await db`update settings set register_confirmation=${asJson(db, confirmation)},revision=revision+1,updated_at=${ctx.now} where id`;
      await audit(ctx, null, "Exclusion checks confirmed", null, { ...confirmation, register: cfg.register });
      return;
    }
    case "configure": {
      const followUpDay = cmd.followUpDay ?? cfg.followUpDay ?? restartDay;
      const returnOffset = cmd.returnOffset ?? cfg.returnOffset ?? "next_business_day";
      check(
        isPreChristmasWave(cmd.wave) || isWinterStart(cmd.wave),
        "Choose a first send date on December 21 to 23, or a weekday from January 4 to 22, 2027, except January 18.",
      );
      // The return date belongs to the pre-Christmas cohort. It may equal or
      // precede a January wave, whose email 2 is five business days after email 1.
      check(
        followUpDay >= returnDay && isBusinessDay(followUpDay),
        "Choose a weekday on or after January 4, other than January 18, for the return-to-work follow-up.",
      );
      // Move only after the current wave's send day, so no accepted first email is
      // left waiting. Approved and sent contacts keep the dates in their snapshots.
      const waveOver = isPreChristmasWave(cfg.wave)
        ? ctx.today > waveDay
        : isWinterStart(cfg.wave) && ctx.today > cfg.wave;
      const nextWave =
        waveOver &&
        isWinterStart(cmd.wave) &&
        cmd.wave > cfg.wave &&
        !cfg.delivery?.exact &&
        digest(cfg.policy) === digest(cmd.policy) &&
        digest(cfg.sender) === digest(cmd.sender) &&
        !b.rows.some((r) => r.enrollment && ["reserved", "uncertain"].includes(r.enrollment.status));
      check(
        nextWave ||
          !b.rows.some(
            (r) =>
              r.enrollment && ["active", "reserved", "uncertain", "paused"].includes(r.enrollment.status),
          ),
        "Finish or stop existing enrollments before changing the sequence policy. Only a date-only move to a later January wave, after the current wave's send day, is compatible with active contacts on a relative schedule.",
      );
      for (const row of b.rows.filter((r) => r.stage === "Approved")) {
        await revoke(ctx, row, "Configuration changed");
        await db`update companies set stage='Review',version=version+1,updated_at=${ctx.now} where mecg_id=${row.id}`;
      }
      await db`update settings set revision=revision+1,policy=${asJson(db, cmd.policy)},sender=${cmd.sender ? asJson(db, cmd.sender) : null},wave=${cmd.wave},follow_up_day=${followUpDay},return_offset=${returnOffset},
        frozen=true,release=null,spot_check=case when ${nextWave} then spot_check else null end,updated_at=${ctx.now} where id`;
      await audit(
        ctx,
        null,
        "Settings",
        {
          policy: cfg.policy,
          sender: cfg.sender,
          wave: cfg.wave,
          followUpDay: cfg.followUpDay,
          returnOffset: cfg.returnOffset,
        },
        {
          policy: cmd.policy,
          sender: cmd.sender,
          wave: cmd.wave,
          followUpDay,
          returnOffset,
        },
      );
      return;
    }
    case "member": {
      const old = b.people.find((u) => u.id === cmd.id);
      check(
        !old?.approver && !old?.principal && actor.id !== cmd.id,
        "Protected account changes need the MECG owner.",
      );
      check(old?.version === cmd.version, "The allowlist changed. Reload first.", 409);
      const hashed = fingerprint(ctx.env.key, "user", cmd.email);
      if (old)
        await db`update users set display_name=${cmd.name},email_digest=${hashed},role=${cmd.role},active=${cmd.active},revision=revision+1 where id=${cmd.id}`;
      else
        await db`insert into users(id,display_name,email_digest,role,active) values(${cmd.id},${cmd.name},${hashed},${cmd.role},${cmd.active})`;
      await audit(ctx, null, "Allowlist", old, {
        id: cmd.id,
        name: cmd.name,
        role: cmd.role,
        active: cmd.active,
      });
      return;
    }
    case "release": {
      approver(ctx);
      check(
        !ctx.env.test &&
          cmd.manifest === b.guard.manifest &&
          b.guard.missing.length === 0 &&
          b.guard.sampleComplete &&
          cfg.sender?.monitored &&
          cfg.providerManifest &&
          cfg.providerManifest === ctx.env.binding &&
          ctx.env.connected,
        "The live setup, signed acceptance evidence and current fit review must all be complete.",
      );
      const release = { by: actor.id, manifest: cmd.manifest, at: ctx.now.toISOString() };
      await db`update settings set revision=revision+1,release=${asJson(db, release)},updated_at=${ctx.now} where id`;
      await audit(ctx, null, "Release signed", null, release);
      return;
    }
    case "freeze": {
      if (cfg.frozen) return;
      await db`update settings set frozen=true,revision=revision+1,updated_at=${ctx.now} where id`;
      await audit(ctx, null, "New enrollment paused", null, { at: ctx.now.toISOString() });
      return;
    }
    case "resume": {
      check(
        cfg.frozen &&
          (!cfg.killRequested || cfg.killConfirmed) &&
          cfg.release?.manifest === b.guard.manifest &&
          b.guard.missing.length === 0 &&
          b.guard.blockers.every((s) => s === "Enrollment is paused."),
        "Resolve every release check and verify the emergency stop first.",
      );
      await db`update settings set frozen=false,revision=revision+1,updated_at=${ctx.now} where id`;
      await audit(ctx, null, "Enrollment unlocked", null, { manifest: b.guard.manifest });
      return;
    }
    default:
      check(false, "Unknown control.");
  }
}
export async function requestControl(ctx: Context, op: "sync" | "kill") {
  admin(ctx);
  const { db, now } = ctx;
  const cfg = await getSettings(db);
  if (op === "kill") {
    if (cfg.killRequested && !cfg.killConfirmed) return { queued: true };
    await db`update settings set frozen=true,kill_requested_at=${now},kill_confirmed_at=null,release=null,revision=revision+1,updated_at=${now} where id`;
  } else {
    if (cfg.syncRequested) return { queued: true };
    await db`update settings set sync_requested_at=${now} where id`;
  }
  await job(db, op, null, op + ":" + randomUUID());
  await db`select pg_notify('mecg_outreach_control',${op})`;
  await audit(ctx, null, op === "kill" ? "Emergency stop requested" : "Manual sync", null, {
    at: now.toISOString(),
  });
  return { queued: true };
}
export async function execute(ctx: Context, cmd: Command) {
  if (cmd.op === "kill" || cmd.op === "sync") return requestControl(ctx, cmd.op);
  const b = await book(ctx);
  switch (cmd.op) {
    case "add":
    case "edit":
    case "clearance":
    case "bulk":
    case "contact":
    case "closeContact":
    case "cut":
    case "suppress":
      return leadCommands(ctx, b, cmd);
    case "note":
    case "project":
    case "stage":
    case "handled":
    case "undo":
      return collaborate(ctx, b, cmd);
    case "review":
    case "approve":
    case "confirm":
    case "send":
    case "unsend":
    case "scheduleFollowUp":
    case "sendFollowUp":
    case "unsendFollowUp":
    case "skipFollowUp":
    case "revoke":
    case "sample":
    case "spot":
    case "enrich":
      return reviewCommands(ctx, b, cmd);
    default:
      return controls(ctx, b, cmd);
  }
}
export const query = z.union([
  z.strictObject({ op: z.literal("workspace") }),
  z.strictObject({ op: z.literal("company"), id: z.string().min(1).max(120) }),
]);
export async function readWorkspace(env: Runtime, user: Identity): Promise<Workspace> {
  return withActor(env, user, false, async (ctx) => workspace(ctx, await book(ctx)));
}
export async function readCompany(env: Runtime, user: Identity, id: string): Promise<CompanyView> {
  return withActor(env, user, false, async (ctx) => detail(ctx, await book(ctx), id));
}
export async function mutate(env: Runtime, user: Identity, data: unknown) {
  const cmd = commands.parse(data);
  const value = await withActor(env, user, true, (ctx) => execute(ctx, cmd));
  return { ok: true, value: value ?? null, revision: digest(cmd.op).slice(0, 8) };
}
