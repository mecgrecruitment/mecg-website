import { createHash } from "node:crypto";
import { z } from "zod";
import { check } from "../../../src/lib/outreach/contract.ts";
import {
  asJson,
  audit,
  digest,
  getRows,
  getSettings,
  suppressionKeys,
  type Runtime,
} from "../../../src/lib/outreach/database.ts";
import { applyEngine, revoke } from "../../../src/lib/outreach/leads.ts";
import {
  canonical,
  choicesSchema,
  publicLink,
  researchSchema,
  type Lead,
} from "../../../src/lib/outreach/policy.ts";
import { domainsOf, groupIdentities } from "../../../src/lib/outreach/targeting.ts";
import { agent } from "../../../src/lib/outreach/pull.ts";

const id = z.string().regex(/^w27-[0-9]{1,15}$/);
const hex = z.string().regex(/^[0-9a-f]{64}$/);
const name = z
  .string()
  .min(1)
  .max(160)
  .regex(/^[^<>{}@\n\r]+$/);
const domain = z.string().refine((v) => !!v && v === canonical(v));
const notes = [
  "previousTier",
  "previousState",
  "priorCompanyName",
  "companyNameSource",
  "companyNameQuote",
  "companyNameChecked",
  "currentCompanyName",
  "source",
  "queue",
  "next",
  "priorMatch",
  "staffLabel",
  "staffScope",
  "activityBasis",
  "activityStatus",
  "quoteCount",
  "sourcesChecked",
  "sectorHint",
  "sectorTerm",
  "fundingBasis",
  "scopeAssumption",
  "siteChecked",
  "siteSource",
  "siteDigest",
  "titleMatchChecked",
  "passageChecked",
  "passageDigest",
  "sourceKind",
  "otherActivity",
  "otherActivityDate",
  "comparisonVerification",
  "comparisonSource",
  "comparisonResult",
  "comparisonQuote",
  "comparisonChecked",
  "comparisonNote",
  "scopeQuestion",
  "conversationIdea",
  "functionalRole",
  "otherStaffSource",
  "otherStaffLabel",
  "projectReview",
  "acceptanceCheck",
  "decisionOwner",
  "previousIdea",
  "previousMeasure",
  "previousStop",
  "otherStaffLimit",
  "otherStaffChecked",
  "legacySizeHint",
  "question",
  "issues",
  "roleSource",
  "categoryReview",
] as const;
const provenance = z.partialRecord(
  z.enum(notes),
  z.union([z.boolean(), z.number(), z.string().max(1600), z.array(z.string().max(500)).max(8), z.null()]),
);
const sourceRow = z.object({
  id,
  domain,
  parent: domain,
  name,
  origin: z.literal("engine"),
  retainUntil: z.iso.date(),
  aliases: z.array(domain).max(100),
  contact: z.null(),
  research: researchSchema,
  provenance,
  sources: z.array(id).min(1).max(100),
  suppressed: z.boolean(),
});
const summarySchema = z.object({
  inputRows: z.number().int().positive(),
  uniqueParents: z.number().int().positive(),
  absorbed: z.number().int().min(0),
  asOf: z.iso.date(),
  sourceDigest: hex,
  digest: hex,
});
type SourceRow = z.infer<typeof sourceRow>;
export type VerifiedBatch = {
  summary: z.infer<typeof summarySchema>;
  companies: SourceRow[];
  review: string[];
};
export function verifyAudit(input: unknown): VerifiedBatch {
  const { summary, results, review } = z
    .object({
      summary: summarySchema,
      results: z.array(z.unknown()).min(1).max(25000),
      review: z.array(id).max(150),
    })
    .parse(input);
  const json = JSON.stringify(results);
  check(
    !json.includes("@") && !/\b(?:pk|sk|whsec)_(?:live|test)_/i.test(json),
    "Quarantine this input. A company-only projection is required.",
  );
  check(
    createHash("sha256").update(json).digest("hex") === summary.digest,
    "Research checksum mismatch. Rebuild the audit.",
  );
  const companies = results.map((c) => sourceRow.parse(c));
  const all = companies.flatMap((c) => c.sources);
  const ids = new Set(companies.map((c) => c.id));
  check(
    all.length === summary.inputRows &&
      all.length === new Set(all).size &&
      companies.length === summary.uniqueParents &&
      all.length - companies.length === summary.absorbed &&
      ids.size === companies.length &&
      companies.every(
        (c) =>
          c.sources.includes(c.id) &&
          c.parent &&
          c.domain &&
          c.research.judgment === "unreviewed" &&
          !c.research.ledgerCheckedOn,
      ) &&
      review.every((i) => ids.has(i)) &&
      new Set(review).size === review.length &&
      !groupIdentities(companies).log.length,
    "Resolve missing records, approval fields or parent collisions in the audit.",
  );
  for (const c of companies) {
    for (const k of ["siteSource", "otherActivity", "comparisonSource", "otherStaffSource"] as const) {
      const url = c.provenance[k];
      if (url) publicLink.parse(url);
    }
    check(
      !c.research.sizeSignal || c.research.sizeSignal.domain === c.domain,
      "Staff source belongs to a different employer.",
    );
    check(
      !c.research.directoryStaff || c.research.directoryStaff.domain === c.domain,
      "Directory headcount belongs to a different company.",
    );
  }
  return { summary, companies, review };
}

const defaultChoices = choicesSchema.parse({});
export async function applyAudit(env: Runtime, batch: VerifiedBatch, commit = false) {
  return agent(
    env,
    async (ctx) => {
      ctx.actor = { ...ctx.actor, name: "W27 targeting engine" };
      const { summary, companies, review } = batch;
      const { db, now, today } = ctx;
      check(!env.test || !env.connected, "Never load the private directory into a connected test sequence.");
      const cfg = await getSettings(db);
      check(cfg.frozen, "Pause enrollment before a directory refresh.");
      check(
        summary.asOf <= today && companies.every((c) => c.retainUntil > today),
        "Do not import future or expired research.",
      );
      const current = await getRows(ctx);
      const index = new Map(current.map((c) => [c.id, c]));
      const known = new Map(current.flatMap((c) => domainsOf(c).map((domain) => [domain, c.id] as const)));
      const newRows: { company: SourceRow; details: Record<string, unknown> }[] = [];
      let updated = 0,
        unchanged = 0,
        reviewExisting = 0,
        merged = 0,
        blocked = 0;
      const pending: { kind: string; digest: string }[] = [];
      const blocks = new Set((await db`select digest from suppression`).map((x) => x.digest));
      for (const c of companies) {
        const old = index.get(c.id);
        const collision = domainsOf(c).some((v) => known.has(v) && known.get(v) !== c.id);
        const active =
          old?.enrollment && ["active", "paused", "reserved", "uncertain"].includes(old.enrollment.status);
        const entries = suppressionKeys(env.key, c);
        const suppressed = c.suppressed || old?.suppressed || entries.some((e) => blocks.has(e.digest));
        if (suppressed) {
          blocked++;
          for (const entry of entries)
            if (!blocks.has(entry.digest)) {
              pending.push(entry);
              blocks.add(entry.digest);
            }
        }
        // The importer never overwrites a manually added record or silently
        // reconciles a parent change. Resolve ambiguous ownership before commit.
        if (
          collision ||
          (old && (old.origin !== "engine" || old.domain !== c.domain || old.parent !== c.parent || active))
        ) {
          reviewExisting++;
          continue;
        }
        const order = review.indexOf(c.id);
        const details = { ...c.provenance, sourceIds: c.sources, reviewOrder: order < 0 ? null : order + 1 };
        if (!old) {
          newRows.push({ company: c, details });
          merged += c.sources.length - 1;
          continue;
        }
        const aliases = Array.from(new Set([...old.aliases, ...c.aliases]));
        const next = applyEngine(old.research, c.research, old.locks);
        const expiry = old.retainUntil < c.retainUntil ? old.retainUntil : c.retainUntil;
        const before = {
          research: old.research,
          provenance: old.provenance,
          aliases: old.aliases,
          expiry: old.retainUntil,
        };
        const after = { research: next, provenance: details, aliases, expiry };
        if (digest(before) === digest(after) && (!suppressed || old.suppressed)) {
          unchanged++;
          continue;
        }
        updated++;
        if (!commit) continue;
        const stage = suppressed ? "Opted out" : old.stage === "Approved" ? "Review" : old.stage;
        await revoke(ctx, old, "Targeting evidence changed");
        await db`update companies set research=${asJson(db, next)},aliases=${aliases},provenance=${asJson(db, details)},
        retain_until=${expiry},stage=${stage},updated_at=${now},version=version+1 where mecg_id=${old.id}`;
        await audit(ctx, old.id, "Research refreshed", before, after, old.version + 1);
      }
      const report = {
        source: summary.sourceDigest,
        inputs: summary.inputRows,
        parents: companies.length,
        created: newRows.length,
        merged,
        updated,
        unchanged,
        blocked,
        reviewExisting,
        committed: commit,
      };
      if (!commit) return report;
      check(
        !reviewExisting,
        "Resolve existing owners, aliases and active enrollments first. Nothing was imported.",
      );
      for (const b of pending)
        await db`insert into suppression(digest,kind,reason) values(${b.digest},${b.kind},'Legacy suppression') on conflict do nothing`;
      for (let offset = 0; offset < newRows.length; offset += 200) {
        const batch = newRows.slice(offset, offset + 200).map(({ company: c, details }) => {
          const row: Lead = { ...c, choices: defaultChoices };
          return {
            id: c.id,
            name: c.name,
            domain: c.domain,
            parent: c.parent,
            aliases: c.aliases,
            expires: c.retainUntil,
            research: c.research,
            provenance: details,
            suppressed: suppressionKeys(env.key, row).some((key) => blocks.has(key.digest)),
          };
        });
        await db`with add_rows as (insert into companies(mecg_id,name,domain,parent_domain,aliases,origin,retain_until,research,choices,provenance,stage,created_at,updated_at)
        select r.id,r.name,r.domain,r.parent,r.aliases,'engine',r.expires,r.research,${asJson(db, defaultChoices)},r.provenance,
          case when r.suppressed then 'Opted out' else 'Review' end,${now},${now}
        from jsonb_to_recordset(${asJson(db, batch)}::jsonb) as r(id text,name text,domain text,parent text,aliases text[],expires date,research jsonb,provenance jsonb,suppressed boolean)
        returning mecg_id,version,provenance)
        insert into audit_log(mecg_id,actor_name,action,after_value,revision,created_at)
        select mecg_id,${ctx.actor.name},case when jsonb_array_length(provenance->'sourceIds')>1 then 'Parent merge' else 'Research imported' end,
          jsonb_build_object('inputs',provenance->'sourceIds','source',${summary.sourceDigest}::text),version,${now} from add_rows`;
      }
      if (updated || newRows.length || pending.length) await audit(ctx, null, "Research run", null, report);
      return report;
    },
    commit,
  );
}
