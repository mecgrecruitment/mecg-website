// Bridge reviewed fits, AI drafts, and verified contacts from the private T3
// SQLite working copy (outreach-link.db) into the website dashboard's Postgres
// database, ready for Ayaan's review, approval, and click-to-send.
import { pathToFileURL } from "node:url";
import { isAbsolute } from "node:path";
import { check } from "../../../../src/lib/outreach/contract.ts";
import {
  asJson,
  audit,
  digest,
  getRows,
  suppressionKeys,
  type Runtime,
} from "../../../../src/lib/outreach/database.ts";
import { hasRetired } from "../../../../src/lib/outreach/cases.ts";
import { applyEngine } from "../../../../src/lib/outreach/leads.ts";
import {
  choicesSchema,
  contactSchema,
  type Choices,
} from "../../../../src/lib/outreach/policy.ts";
import { agent } from "../../../../src/lib/outreach/pull.ts";
import { runtimeFor } from "../../../../src/lib/outreach/runtime.ts";
import { domainsOf } from "../../../../src/lib/outreach/targeting.ts";
import { pickedCases, type SavedDraft } from "./drafts.ts";
import { openStore, type Found, type Store } from "./store.ts";

export type BridgeReport = {
  examined: number;
  created: number;
  updated: number;
  unchanged: number;
  skippedActive: number;
  // New companies whose domain the site already has under another ID.
  skippedDuplicate: number;
  contactsAdded: number;
  committed: boolean;
};

const activeStatuses = new Set(["active", "paused", "reserved", "uncertain"]);
const lockedStages = new Set([
  "Approved",
  "Enrolled",
  "Replied",
  "Call booked",
  "Scoped",
  "Won",
  "Lost",
  "Opted out",
]);

function mergeChoices(existing: Choices, draft: SavedDraft | null): Choices {
  if (!draft) return existing;
  // Never overwrite a personal opening that Ayaan or a VP already authored.
  const keepHumanLine = Boolean(existing.personalAuthor);
  // A default is sent as no pair, so the site matches it to the company.
  const caseIds = pickedCases(draft) ? draft.caseIds : [];
  // Replace examples only while the site still shows a pair an agent put there:
  // one with a retired example or an earlier draft's. Saving the copy on the site records
  // a packet, and writing the opening records an author. Either means a person
  // has seen the pair and it stays.
  const shown = existing.caseIds.join();
  const replaceable =
    !shown ||
    hasRetired(existing.caseIds) ||
    (!existing.packet &&
      !existing.personalAuthor &&
      (draft.earlierCaseIds ?? []).some((ids) => ids.join() === shown));
  return choicesSchema.parse({
    ...existing,
    personalLine: keepHumanLine ? existing.personalLine : draft.personalLine,
    lineProof: keepHumanLine ? existing.lineProof : draft.lineProof,
    ideaProof: draft.ideaProof,
    caseIds: replaceable ? caseIds : existing.caseIds,
  });
}

export async function bridgeLink(env: Runtime, store: Store, commit = false): Promise<BridgeReport> {
  const companyIds = store.db
    .prepare("select distinct company from facts order by company")
    .all()
    .map((r) => String(r.company));

  return agent(
    env,
    async (ctx) => {
      ctx.actor = { ...ctx.actor, name: "T3 outreach link bridge" };
      const { db, now } = ctx;
      const current = await getRows(ctx);
      const index = new Map(current.map((c) => [c.id, c]));
      const known = new Map(current.flatMap((c) => domainsOf(c).map((domain) => [domain, c.id] as const)));
      const blocks = new Set((await db`select digest from suppression`).map((x) => String(x.digest)));
      const existingAddresses = new Set(
        (await db`select lower(address) as addr from contacts`).map((x) => String(x.addr)),
      );
      const openContactCompanies = new Set(
        (await db`select mecg_id from contacts where closed_at is null`).map((x) => String(x.mecg_id)),
      );

      let created = 0,
        updated = 0,
        unchanged = 0,
        skippedActive = 0,
        skippedDuplicate = 0,
        contactsAdded = 0;

      for (const id of companyIds) {
        const lead = store.company(id);
        const draft = store.fact<SavedDraft>(id, "draft");
        const found = store.fact<Found>(id, "contact");
        const old = index.get(id);

        if (
          old &&
          (lockedStages.has(old.stage) || (old.enrollment && activeStatuses.has(old.enrollment.status)))
        ) {
          skippedActive++;
          continue;
        }

        const keys = suppressionKeys(env.key, lead);
        const suppressed = lead.suppressed || old?.suppressed || keys.some((k) => blocks.has(k.digest));

        if (!old) {
          const domains = domainsOf(lead);
          if (domains.some((domain) => known.has(domain))) {
            skippedDuplicate++;
            continue;
          }
          for (const domain of domains) known.set(domain, lead.id);
          const choices = mergeChoices(choicesSchema.parse({}), draft);
          const stage = suppressed ? "Opted out" : lead.result.tier === "X" ? "Cut" : "Review";
          created++;
          if (commit) {
            await db`insert into companies(
              mecg_id,name,domain,parent_domain,aliases,origin,retain_until,
              research,choices,provenance,stage,created_at,updated_at
            ) values(
              ${lead.id},${lead.name},${lead.domain},${lead.parent},${lead.aliases},'engine',${lead.retainUntil},
              ${asJson(db, lead.research)},${asJson(db, choices)},${asJson(db, lead.provenance)},${stage},${now},${now}
            )`;
            await audit(ctx, lead.id, "Link drafts imported", null, {
              stage,
              hasDraft: Boolean(draft),
              caseIds: choices.caseIds,
            });
          }
        } else {
          const nextResearch = applyEngine(old.research, lead.research, old.locks);
          const nextChoices = mergeChoices(old.choices, draft);
          const nextStage = suppressed
            ? "Opted out"
            : lead.result.tier === "X" && old.stage === "Review"
              ? "Cut"
              : old.stage;
          const before = { research: old.research, choices: old.choices, stage: old.stage };
          const after = { research: nextResearch, choices: nextChoices, stage: nextStage };
          if (digest(before) === digest(after)) {
            unchanged++;
          } else {
            updated++;
            if (commit) {
              await db`update companies
                set research=${asJson(db, nextResearch)},choices=${asJson(db, nextChoices)},
                    stage=${nextStage},updated_at=${now},version=version+1
                where mecg_id=${old.id}`;
              await audit(
                ctx,
                old.id,
                "Link drafts imported",
                null,
                {
                  stage: nextStage,
                  hasDraft: Boolean(draft),
                  caseIds: nextChoices.caseIds,
                },
                old.version + 1,
              );
            }
          }
        }

        if (found?.person && !suppressed && !openContactCompanies.has(id)) {
          const person = contactSchema.parse(found.person);
          const addr = person.address.trim().toLowerCase();
          if (!existingAddresses.has(addr)) {
            contactsAdded++;
            existingAddresses.add(addr);
            openContactCompanies.add(id);
            if (commit) {
              await db`insert into contacts(mecg_id,address,person,apollo_contact_id)
                values(${id},${addr},${asJson(db, person)},null)`;
              await audit(ctx, id, "Link contact imported", null, {
                verified: person.status === "verified",
                title: person.title,
              });
            }
          }
        }
      }

      const report: BridgeReport = {
        examined: companyIds.length,
        created,
        updated,
        unchanged,
        skippedActive,
        skippedDuplicate,
        contactsAdded,
        committed: commit,
      };
      if (commit && (created || updated || contactsAdded)) {
        await audit(ctx, null, "Link bridge run", null, report);
      }
      return report;
    },
    commit,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const flag = (name: string) => {
    const idx = args.indexOf(name);
    return idx >= 0 ? (args[idx + 1] ?? "") : "";
  };
  const data = flag("--data") || (process.env.MECG_LINK_DATA ?? "");
  const auditPath = flag("--audit") || (process.env.MECG_LINK_AUDIT ?? "");
  const commit = args.includes("--apply");
  check(
    isAbsolute(data) && isAbsolute(auditPath),
    "Pass absolute paths via --data and --audit (or MECG_LINK_DATA and MECG_LINK_AUDIT).",
  );
  const store = openStore(data, auditPath);
  const env = runtimeFor("WORKER");
  try {
    const report = await bridgeLink(env, store, commit);
    process.stdout.write(JSON.stringify(report, null, 2) + "\n");
  } finally {
    store.db.close();
    await env.sql.end();
  }
}
