import { createHash } from "node:crypto";
import { readFileSync, realpathSync, lstatSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve, sep } from "node:path";
import { z } from "zod";
import type postgres from "postgres";
import { check } from "../../../src/lib/outreach/contract.ts";
import {
  asJson,
  audit,
  digest,
  fingerprint,
  getSettings,
  initialize,
  manifestHash,
  scoped,
  testIds,
  writer,
  type Context,
  type Runtime,
} from "../../../src/lib/outreach/database.ts";
import { identity, isoDay, roles } from "../../../src/lib/outreach/policy.ts";
import { type ApolloSettings } from "../../../src/lib/outreach/apollo.ts";
import { checkContract } from "../../../src/lib/outreach/sequence.ts";

export function location(file: string) {
  check(isAbsolute(file) && !file.includes("\0"), "Use an absolute path outside the checkout.");
  const dir = realpathSync(dirname(file));
  check(
    !dir.startsWith(realpathSync(process.cwd()) + sep) && dir !== realpathSync(process.cwd()),
    "Use private storage outside the website.",
  );
  const parent = lstatSync(dir);
  check(parent.isDirectory() && (parent.mode & 0o077) === 0, "Use a private input directory with mode 0700.");
  return join(dir, file.slice(file.lastIndexOf(sep) + 1));
}
export function bytes(file: string, limit = 128 * 1024 * 1024) {
  const path = location(file);
  const meta = lstatSync(path);
  check(
    meta.isFile() && !meta.isSymbolicLink() && !(meta.mode & 0o077) && meta.size > 0 && meta.size <= limit,
    "Use a non-empty private file with mode 0600.",
  );
  return readFileSync(path);
}
export const hashFile = (file: string) => createHash("sha256").update(bytes(file)).digest("hex");
export const jsonFile = (file: string): unknown => JSON.parse(bytes(file).toString("utf8"));
export const saveFile = (file: string, input: unknown) =>
  writeFileSync(location(file), JSON.stringify(input, null, 2) + "\n", { flag: "wx", mode: 0o600 });
const human = z.strictObject({
  id: z.uuid(),
  name: identity,
  email: z.email().regex(/^[^@]+@umich\.edu$/i),
  role: z.enum(roles),
  authority: z.enum(["approver", "principal", "member"]),
});
export const members = z
  .array(human)
  .min(2)
  .max(100)
  .superRefine((items, ctx) => {
    const valid = ["approver", "principal"].every((key) => {
      const signers = items.filter((a) => a.authority === key);
      return signers.length === 1 && signers[0].role === "admin";
    });
    if (
      !valid ||
      new Set(items.map((a) => a.id)).size !== items.length ||
      new Set(items.map((a) => a.email.toLowerCase())).size !== items.length
    )
      ctx.addIssue({
        code: "custom",
        message: "Bind distinct protected administrators to known workspace identities.",
      });
  });
type OwnerConfig = Pick<Runtime, "key" | "binding" | "connected" | "test" | "now">;
export async function ownerTransaction<T>(
  owner: postgres.Sql,
  config: OwnerConfig,
  action: (ctx: Context) => Promise<T>,
) {
  const answer = await owner.begin(async (db) => {
    await scoped(db);
    await writer(db);
    const now = config.now();
    return action({
      db,
      actor: { id: "", name: "Private setup", role: "admin", principal: false, approver: false },
      today: isoDay(now),
      now,
      env: { ...config, sql: owner },
    });
  });
  return answer as T;
}
export async function bootstrap(ctx: Context, input: unknown) {
  const team = members.parse(input),
    { db, env } = ctx;
  check(!(await db`select 1 from users limit 1`).length, "This allowlist already exists. Use Settings.");
  await initialize(db);
  for (const p of team) {
    await db`insert into users(id,display_name,email_digest,role,approver,principal)
      values(${p.id},${p.name},${fingerprint(env.key, "user", p.email)},${p.role},${p.authority === "approver"},${p.authority === "principal"})`;
    await audit(ctx, null, "Initial allowlist", null, { id: p.id, role: p.role, authority: p.authority });
  }
  return { created: team.length, paused: true };
}
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const basename = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,150}$/);
export { boundSettings, type Binding } from "../../../src/lib/outreach/worker.ts";
import type { Binding } from "../../../src/lib/outreach/worker.ts";
export function proofDirectory(dir: string, settings: ApolloSettings) {
  check(isAbsolute(dir), "Use a private proof folder.");
  for (const [name, sum] of Object.entries(settings.proof)) {
    check(
      !!sum && hashFile(resolve(dir, name + ".proof")) === sum,
      "The private evidence differs for " + name + ".",
    );
  }
}
export async function bind(ctx: Context, { manifest, contract }: Binding) {
  const { db, env } = ctx;
  const cfg = await getSettings(db);
  const binding = digest(manifest);
  check(
    env.test === manifest.test && binding === env.binding && cfg.frozen && cfg.sender?.monitored,
    "Confirm the binding, environment and mailbox while paused.",
  );
  check(
    !(await db`select 1 from enrollments where status in ('active','paused','reserved','uncertain') limit 1`)
      .length,
    "Reconcile pending Apollo enrollments first.",
  );
  check(
    !!contract.verifiedSequenceUpdatedAt,
    "Pin the sequence revision confirmed during the provider test.",
  );
  for (const zone of contract.zones) checkContract(manifest, contract, cfg.sender, zone);
  if (manifest.senderApproverId) {
    // A shared mailbox also needs explicit evidence that this sequence
    // is sent by the approver personally. It cannot be another user's account.
    const [signer] = await db`select id, display_name from users where id=${manifest.senderApproverId}
      and role='admin' and active and approver and not principal`;
    const [other] = await db`select 1 from users where id<>${manifest.senderApproverId} and
      (email_digest=${fingerprint(env.key, "user", cfg.sender.email)} or (principal and lower(display_name)=lower(${cfg.sender.name}))) limit 1`;
    check(
      signer &&
        signer.display_name === cfg.sender.name &&
        !other &&
        manifest.proof.approverMailbox &&
        cfg.sender.replyTo.toLowerCase() === cfg.sender.email.toLowerCase(),
      "The verified sender must be the designated approver using their own authorized sending and reply mailbox.",
    );
  }
  if (binding !== cfg.providerManifest) {
    await db`update packet_links set revoked_at=${ctx.now} where revoked_at is null and approval_id in
      (select a.id from approvals a join companies c using(mecg_id) where a.revoked_at is null and c.stage='Approved')`;
    await db`update approvals set revoked_at=${ctx.now},revocation_reason='Provider changed' where revoked_at is null and mecg_id in
      (select mecg_id from companies where stage='Approved')`;
    await db`update companies set stage='Review',version=version+1,updated_at=${ctx.now} where stage='Approved'`;
    await db`update settings set provider_manifest=${asJson(db, {
      digest: binding,
      delivery: {
        ...(manifest.senderApproverId
          ? { senderApproverId: manifest.senderApproverId, senderDigest: digest(cfg.sender) }
          : {}),
        slots: manifest.casesPerTemplate,
        limit: manifest.contactLimit,
        other: contract.scheduledTraffic,
        zones: contract.zones,
      },
    })},revision=revision+1,frozen=true,release=null,updated_at=${ctx.now} where id`;
    await audit(ctx, null, "Provider binding", cfg.providerManifest, binding);
  }
  return { manifest: manifestHash(env, await getSettings(db)), paused: true };
}

const result = z.strictObject({
  test: z.enum(testIds as [string, ...string[]]),
  verdict: z.literal("pass"),
  file: basename,
  sha256: hash,
  checkedAt: z.iso.datetime({ offset: true }),
  expiresAt: z.iso.datetime({ offset: true }),
  observed: z.string().trim().min(12).max(900),
  surface: z.enum(["isolated-database", "controlled-apollo", "reviewed-pdf", "controlled-workspace"]),
});
const acceptance = z.strictObject({
  manifest: hash,
  reviewer: z.uuid(),
  testSequence: z.string().min(1),
  controlledInboxes: z.literal(true),
  testOnly: z.literal(true),
  results: z.array(result).length(25),
});
const requireProvider = new Set([
  "T2",
  "T4",
  "T9",
  "T10",
  "T11",
  "T12",
  "T13",
  "T14",
  "T15",
  "T16",
  "T17",
  "T24",
  "T25",
]);
// Only an operator can attach independent evidence. Test runs and UI actions
// cannot create receipts. Hashes bind artifacts, not an assertion of truth.
export async function recordEvidence(
  ctx: Context,
  input: unknown,
  proofFolder: string,
  settings: ApolloSettings,
) {
  const data = acceptance.parse(input),
    { db, env, now } = ctx;
  const cfg = await getSettings(db);
  const manifest = manifestHash(env, cfg);
  check(
    !env.test &&
      !settings.test &&
      data.testSequence !== settings.sequence &&
      digest(settings) === env.binding &&
      cfg.providerManifest === env.binding &&
      cfg.frozen &&
      manifest === data.manifest,
    "The test sequence must be separate and match this paused release.",
  );
  check(
    (await db`select 1 from users where active and approver and id=${data.reviewer}`).length,
    "Use the designated approver’s reviewed results.",
  );
  check(
    new Set(data.results.map((r) => r.test)).size === 25 &&
      new Set(data.results.map((r) => r.sha256)).size === 25,
    "Supply an individual receipt for each test.",
  );
  for (const r of data.results) {
    const expires = new Date(r.expiresAt),
      seen = new Date(r.checkedAt);
    check(seen <= now && now < expires, "Provide current evidence for " + r.test + ".");
    check(
      !requireProvider.has(r.test) || r.surface === "controlled-apollo",
      "A local simulation cannot certify " + r.test + ".",
    );
    if (r.test === "T19") check(r.surface === "reviewed-pdf", "Include the actual export inspection.");
    if (["T22", "T23"].includes(r.test))
      check(r.surface === "controlled-workspace", "Use the restricted workspace roles.");
    check(hashFile(join(proofFolder, r.file)) === r.sha256, "The receipt changed for " + r.test + ".");
    await db`insert into provider_evidence(test,manifest,artifact_digest,checked_at,expires_at) values(${r.test},${manifest},${r.sha256},${seen},${expires})
      on conflict(test) do update set manifest=excluded.manifest,artifact_digest=excluded.artifact_digest,checked_at=excluded.checked_at,expires_at=excluded.expires_at`;
  }
  // Replacing acceptance artifacts always requires a fresh human decision.
  await db`update settings set release=null,revision=revision+1,updated_at=${now} where id`;
  await audit(ctx, null, "Acceptance evidence submitted", null, {
    manifest,
    reviewer: data.reviewer,
    bundle: digest(data),
    tests: 25,
  });
  return { recorded: 25, requiresRelease: true, paused: true };
}
