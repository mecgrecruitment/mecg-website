import { existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { humanStages } from "../../../src/lib/outreach/vocabulary.ts";
import { variableNames, senderSchema } from "../../../src/lib/outreach/mail.ts";
import { Refused, check } from "../../../src/lib/outreach/contract.ts";
import { digest, book, fingerprint } from "../../../src/lib/outreach/database.ts";
import { agent } from "../../../src/lib/outreach/pull.ts";
import { observationPlan, observe } from "./observe.ts";
import { secret, runtimeFor } from "../../../src/lib/outreach/runtime.ts";
import { manifestSchema, transport } from "../../../src/lib/outreach/apollo.ts";
import { checkContract, contractSchema, sequenceDraft } from "../../../src/lib/outreach/sequence.ts";
import { publicFailure } from "../../../src/lib/outreach/sync.ts";
import { applyAudit, verifyAudit } from "./intake.ts";
import {
  bind,
  bootstrap,
  boundSettings,
  hashFile,
  jsonFile,
  ownerTransaction,
  proofDirectory,
  recordEvidence,
  saveFile,
} from "./provision.ts";
import { applyRegister } from "./register.ts";
import { applyTitleRules } from "./title-rules.ts";
import { loadPackets, readPackets } from "./load-packets.ts";
import { moveToAutomatic } from "./move.ts";
import { runWorker } from "./runner.ts";

const help = `MECG W27 private operations · use Node 24 and absolute paths
  starter PATH                    write an intentionally incomplete setup example
  prepare INPUT PATH              render inactive sequence JSON and fingerprints offline
  pin INPUT PATH                  validate the setup offline and write the restricted binding
  hash PRIVATE_FILE               compute SHA-256 without printing the file
  verify AUDIT                    validate a company-only directory without a database
  bootstrap MEMBERS               first owner setup in a new database
  inspect                         show release blockers and counts
  import AUDIT [--apply]          plan or apply a private research refresh while paused
  register INPUT [--apply]        screen parent domains against private client and campaign lists
  titles [--apply]                preview or apply the current job title rules while paused
  move FOLDER [--apply]           hand "auto" companies from the VP lists to the automatic list
  load-packets FOLDER [--apply]   check and store the PDFs packet.py built
  suppress INPUT [--apply]        import permanent block fingerprints
  bind BINDING PROOF_DIR          pin account, schedule, mailbox and artifacts while paused
  evidence BINDING BUNDLE DIR     attach T1–T25 results and require new sign-off
  observe TEST_PLAN OUTPUT        read controlled Apollo test activity, never certify or enroll
  preflight BINDING               read-only verification of the pinned Apollo setup
  once BINDING                    run one full sync now (the sync cron, by hand)
  control BINDING                 process existing safety requests (the control cron)
  plan BINDING                    plan today's emails (the plan cron)
  enroll BINDING                  enroll today's planned companies in their window
  retention [--apply]             list or remove expired local records without live sequences`;
const blank = (keys: readonly string[]) => Object.fromEntries(keys.map((k) => [k, ""]));
function starter() {
  return {
    manifest: {
      team: "",
      user: "",
      mailbox: "",
      sequence: "",
      sequenceName: "MECG W27 Outreach TEST",
      label: "",
      schedule: "",
      ruleset: "",
      labelNames: ["MECG W27", "Wave 1", "Tier A"],
      fields: blank(variableNames),
      stageIds: blank([...humanStages, "Replied"]),
      accountReplyStopCode: "",
      threadUrl: "",
      test: true,
      firstStep: "auto_email",
      casesPerTemplate: 2,
      templateHash: "",
      contractHash: "",
      contactLimit: 50,
      hourlyRequests: 0,
      maxOrgCredits: 0,
      maxPersonCredits: 0,
      creditType: "",
      proof: blank([
        "apiEntitlement",
        "mailbox",
        "packetLink",
        "holidaySchedule",
        "replyAndStop",
        "noTracking",
        "alerts",
        "clientRegister",
        "packets",
      ]),
    },
    contract: {
      tokens: blank([
        "first_name",
        "prospect_name",
        "personal_line",
        "case_line_1",
        "case_line_2",
        "project_idea",
        "service_line_phrase",
        "packet_link",
      ]),
      zones: [],
      approvalDate: "",
      scheduledTraffic: 0,
      verifiedSequenceUpdatedAt: "",
    },
    sender: { name: "", title: "", email: "", replyTo: "", monitored: false },
  };
}
export async function main(args: string[]) {
  const [op, path, other, dir] = args;
  if (!op || op === "help" || op === "--help") return help;
  if (op === "starter") {
    saveFile(path, starter());
    return { created: true, usable: false };
  }
  if (op === "prepare") {
    const schema = z.strictObject({
      manifest: z.object({
        sequenceName: z.string().min(1),
        schedule: z.string().min(1),
        ruleset: z.string().min(1),
        user: z.string().min(1),
        labelNames: z.array(z.string().min(1)),
        casesPerTemplate: z.union([z.literal(1), z.literal(2)]),
      }),
      contract: contractSchema,
      sender: senderSchema,
    });
    const spec = schema.parse(jsonFile(path));
    check(spec.sender.monitored, "Confirm the monitored mailbox before preparing the sequence.");
    const draft = sequenceDraft(spec.manifest, spec.sender, spec.contract.tokens);
    saveFile(other, draft);
    return { active: false, templateHash: digest(draft), contractHash: digest(spec.contract) };
  }
  if (op === "pin") {
    const data = z
      .strictObject({ manifest: manifestSchema, contract: contractSchema, sender: senderSchema })
      .parse(jsonFile(path));
    const { manifest, contract, sender } = data;
    check(
      sender.monitored && contract.verifiedSequenceUpdatedAt,
      "Confirm the monitored mailbox and check the sequence revision.",
    );
    for (const zone of contract.zones) {
      new Intl.DateTimeFormat("en-US", { timeZone: zone });
      checkContract(manifest, contract, sender, zone);
    }
    saveFile(other, boundSettings.parse({ manifest, contract }));
    return { test: manifest.test, manifestDigest: digest(manifest), externalCalls: 0 };
  }
  if (op === "observe") {
    const plan = observationPlan.parse(jsonFile(path));
    check(
      secret("MODE") === "test" &&
        secret("TEST_PLAN_DIGEST", 64) === hashFile(path) &&
        process.env.MECG_OUTREACH_CONNECTED === "true" &&
        process.env.MECG_OUTREACH_DISPATCH !== "true",
      "Use the pinned test plan and a read-only test account.",
    );
    const report = await observe(plan, transport(secret("APOLLO_KEY", 11), plan.hourlyRequests));
    saveFile(other, report);
    return {
      readOnly: true,
      automaticallyCertified: false,
      observations: report.rows.length,
      conflicts: report.conflicts,
    };
  }
  if (op === "hash") return { sha256: hashFile(path) };
  if (op === "verify") return verifyAudit(jsonFile(path)).summary;
  const owner = ["bootstrap", "bind", "evidence", "register", "titles", "move", "load-packets"].includes(op);
  const run = ["preflight", "once", "control", "plan", "enroll"] as const;
  const worker = run.find((k) => k === op);
  check(
    owner || worker || ["import", "inspect", "suppress", "retention"].includes(op),
    "Unknown command. Use help.",
  );
  const env = runtimeFor(owner ? "OWNER" : "WORKER");
  try {
    if (!owner) {
      const [role] = await env.sql`select current_user as role`;
      check(role.role === "mecg_outreach_worker", "Use the restricted worker identity.");
    }
    if (op === "register")
      return await ownerTransaction(env.sql, env, (ctx) =>
        applyRegister(ctx, jsonFile(path), other === "--apply"),
      );
    if (op === "titles")
      return await ownerTransaction(env.sql, env, (ctx) => applyTitleRules(ctx, path === "--apply"));
    if (op === "load-packets")
      return await loadPackets(env.sql, env, readPackets(path), other === "--apply");
    if (op === "move")
      return await ownerTransaction(env.sql, env, (ctx) =>
        moveToAutomatic(
          ctx,
          {
            owners: jsonFile(join(path, "list-owner.json")),
            contacts: jsonFile(join(path, "auto-contacts.json")),
            renames: existsSync(join(path, "renames.json")) ? jsonFile(join(path, "renames.json")) : [],
          },
          other === "--apply",
        ),
      );
    if (op === "bootstrap")
      return await ownerTransaction(env.sql, env, (ctx) => bootstrap(ctx, jsonFile(path)));
    if (op === "inspect")
      return await agent(env, async (ctx) => {
        const b = await book(ctx);
        const [q] =
          await ctx.db`select count(*)::int as total,count(*) filter(where state='uncertain')::int as uncertain,
        count(*) filter(where state='failed')::int as failed from jobs`;
        const [pending] =
          await ctx.db`select count(*)::int as alerts from alerts where audience in ('approver','signers') and sent_at is null`;
        return {
          mode: env.test ? "test" : "live",
          companies: b.rows.length,
          guard: b.guard,
          requests: q,
          alertsPending: pending.alerts,
        };
      });
    if (op === "import") return await applyAudit(env, verifyAudit(jsonFile(path)), other === "--apply");
    if (op === "suppress") {
      const input = z
        .array(
          z.strictObject({
            kind: z.enum(["domain", "parent", "address"]),
            value: z.string().trim().toLowerCase().min(1).max(254),
          }),
        )
        .max(50000)
        .parse(jsonFile(path));
      return await agent(
        env,
        async (ctx) => {
          const { db } = ctx;
          const [settings] = await db`select frozen from settings where id`;
          check(
            settings?.frozen &&
              !(
                await db`select 1 from enrollments where status in ('active','reserved','paused','uncertain') limit 1`
              ).length,
            "Use individual never-contact for active sequences. Import blocks before launch.",
          );
          const entries = new Map(
            input.map((c) => {
              check(
                (c.kind === "address" ? z.email() : z.hostname()).safeParse(c.value).success,
                "Check suppression format.",
              );
              return [fingerprint(env.key, c.kind, c.value), c.kind];
            }),
          );
          if (other === "--apply")
            for (const [hash, kind] of entries) {
              await db`insert into suppression(digest,kind,reason) values(${hash},${kind},'Prior block') on conflict do nothing`;
            }
          return { blocks: entries.size, committed: other === "--apply" };
        },
        other === "--apply",
      );
    }
    if (op === "retention") {
      return await agent(
        env,
        async ({ db }) => {
          const [counts] =
            await db`select count(*)::int as expired from companies where retain_until<=current_date`;
          const removed = path === "--apply" ? (await db`select erase_expired() as count`)[0].count : 0;
          return { expired: counts.expired, removed: Number(removed) };
        },
        path === "--apply",
      );
    }
    const b = boundSettings.parse(jsonFile(path));
    if (op === "bind") {
      proofDirectory(other, b.manifest);
      return await ownerTransaction(env.sql, env, (ctx) => bind(ctx, b));
    }
    if (op === "evidence")
      return await ownerTransaction(env.sql, env, (ctx) =>
        recordEvidence(ctx, jsonFile(other), dir, b.manifest),
      );
    check(worker, "Unknown command.");
    return await runWorker(env, b, worker);
  } finally {
    await env.sql.end({ timeout: 8 });
  }
}

process.umask(0o077);
main(process.argv.slice(2))
  .then((result) => {
    console.log(typeof result === "string" ? result : JSON.stringify(result, null, 2));
    if (typeof result === "object" && "status" in result && result.status === "failed") process.exitCode = 1;
  })
  .catch((error) => {
    // Untrusted validation values and provider response bodies must stay private.
    if (error instanceof z.ZodError)
      console.error(
        "Check the private input fields",
        error.issues
          .slice(0, 10)
          .map((x) => x.path.join("."))
          .join(", "),
      );
    else if (error instanceof Refused) console.error(error.message);
    else console.error(publicFailure(error));
    process.exitCode = 1;
  });
