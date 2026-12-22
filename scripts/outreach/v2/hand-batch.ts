// Load the sender split and the hand-picked first batch into hand_sends.
// Previews by default. Never approves, sends or overwrites an existing row.
// Usage: node scripts/outreach/v2/hand-batch.ts --data /abs/private/data [--apply]
import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { check } from "../../../src/lib/outreach/contract.ts";
import { asJson, audit, suppressionKeys, type Runtime } from "../../../src/lib/outreach/database.ts";
import { choicesSchema, researchSchema } from "../../../src/lib/outreach/policy.ts";
import { agent } from "../../../src/lib/outreach/pull.ts";
import { runtimeFor } from "../../../src/lib/outreach/runtime.ts";

const senderTitle = "VP of Consulting";
export type Entry = {
  id: string;
  company: string;
  sender: string;
  first: boolean;
  hold: boolean;
  person?: { firstName: string; fullName: string; title: string; address: string; note: string };
  lead?: {
    domain: string;
    sector: string;
    service: string;
    line: string;
    url: string;
    quote: string;
    date: string;
  };
};
export function csv(line: string) {
  // The added comma keeps an empty first field, such as a company with no ID yet.
  return [...("," + line).matchAll(/,(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) =>
    (m[1] ?? m[2]).replaceAll('""', '"'),
  );
}
export function readEntries(data: string): Entry[] {
  const read = (f: string) => readFileSync(join(data, f), "utf8");
  const json = (f: string) => JSON.parse(read(f)) as Record<string, string>[];
  const people = new Map(json("w27-first40/people-check.json").map((p) => [p.company, p]));
  const picks = new Map(json("w27-first40/shortlist.json").map((p) => [p.company, p]));
  const greeting = new Map<string, string>();
  for (const part of read("w27-first40/first-40-drafts.md")
    .split(/^(?=## \d+\. )/m)
    .slice(1))
    greeting.set(part.match(/^## \d+\. (.*?): /)![1], part.match(/^Hi (.+),$/m)![1]);
  // {"Company": {"email": "..."}}, written after the contact lookups.
  const lookups = "w27-senders/send-pack/addresses.json";
  const found: Record<string, { email?: string }> = existsSync(join(data, lookups)) ? JSON.parse(read(lookups)) : {};
  const [head, ...lines] = read("w27-senders/sender-split.csv").trim().split(/\r?\n/);
  check(head === "id,company,group,sender,role", "The sender split has an unexpected format.");
  return lines.map((line) => {
    const [id, company, group, sender] = csv(line);
    check(id || group.startsWith("first40"), "The sender split has a company with no ID: " + company);
    const first = group.startsWith("first40");
    const entry: Entry = { id, company, sender, first, hold: group === "first40-hold" };
    if (!first) return entry;
    const pick = picks.get(company),
      person = people.get(company);
    check(pick && person && greeting.has(company), "Missing first-batch details for " + company);
    // An address the research marked stale is worse than none.
    const stale = /STALE/.test(person.note ?? "");
    return {
      ...entry,
      id:
        id ||
        "hand-" +
          company
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, ""),
      person: {
        firstName: greeting.get(company)!,
        fullName: pick.person_name,
        title: person.title_found || pick.person_title,
        address: (found[company]?.email || (stale ? "" : person.email) || "").trim().toLowerCase(),
        note: person.note ?? "",
      },
      lead: {
        domain: pick.domain.toLowerCase(),
        sector: pick.sector,
        service: pick.service,
        line: pick.opening_line,
        url: pick.opening_source_url,
        quote: pick.opening_quote,
        date: pick.opening_date,
      },
    };
  });
}
export async function loadHandBatch(env: Runtime, entries: Entry[], commit = false) {
  return agent(
    env,
    async (ctx) => {
      ctx.actor = { ...ctx.actor, name: "Hand send batch" };
      const { db, now } = ctx;
      const users = new Map(
        (await db`select id,display_name from users where active`).map((u) => [
          String(u.display_name),
          String(u.id),
        ]),
      );
      const companies = await db`select mecg_id,domain,parent_domain,stage,research,locks from companies`;
      const byId = new Map(companies.map((c) => [String(c.mecg_id), c]));
      const byDomain = new Map(
        companies.flatMap((c) => [c.domain, c.parent_domain].map((d) => [String(d), c])),
      );
      const have = new Set((await db`select mecg_id from hand_sends`).map((r) => String(r.mecg_id)));
      const blocks = new Set((await db`select digest from suppression`).map((r) => String(r.digest)));
      const report = {
        assigned: {} as Record<string, number>,
        companiesAdded: [] as string[],
        detailsReplaced: [] as string[],
        alreadyLoaded: 0,
        skipped: [] as string[],
        committed: commit,
      };
      for (const e of entries) {
        const sender = users.get(e.sender);
        check(sender, e.sender + " is not an active outreach user.");
        const found = byId.get(e.id) ?? (e.lead && byDomain.get(e.lead.domain));
        const id = found ? String(found.mecg_id) : e.id;
        if (have.has(id)) {
          report.alreadyLoaded++;
          continue;
        }
        if (found ? found.stage !== "Review" : !e.lead) {
          report.skipped.push(`${e.company}: ${found ? "stage is " + found.stage : "not on the website"}`);
          continue;
        }
        if (!found && e.lead) {
          const { lead } = e;
          const keys = suppressionKeys(env.key, {
            domain: lead.domain,
            parent: lead.domain,
            aliases: [],
            contact: null,
          });
          if (keys.some((k) => blocks.has(k.digest))) {
            report.skipped.push(e.company + ": do not contact");
            continue;
          }
          const evidence = { url: lead.url, quote: lead.quote, date: lead.date };
          const research = researchSchema.parse({
            kind: "company",
            sector: lead.sector,
            service: lead.service,
            website: "https://" + lead.domain,
            evidence,
            judgment: "model",
            reason: "Hand-picked first batch",
          });
          const choices = choicesSchema.parse({ personalLine: lead.line, lineProof: evidence });
          report.companiesAdded.push(e.company);
          byDomain.set(lead.domain, { mecg_id: id, stage: "Review" } as never);
          if (commit)
            await db`insert into companies(mecg_id,name,domain,parent_domain,origin,retain_until,research,choices,created_at,updated_at)
              values(${id},${e.company},${lead.domain},${lead.domain},'import','2027-05-31',${asJson(db, research)},${asJson(db, choices)},${now},${now})`;
        }
        // The hand-picked service decides the email text and packet, so it replaces
        // the bulk one and is locked against later syncs.
        if (found && e.lead) {
          const { service, sector } = e.lead;
          if (found.research.service !== service || found.research.sector !== sector) {
            report.detailsReplaced.push(e.company);
            if (commit)
              await db`update companies set research=${asJson(db, researchSchema.parse({ ...found.research, service, sector }))},
                locks=${[...new Set([...found.locks, "service", "sector"])]},version=version+1,updated_at=${now}
                where mecg_id=${id}`;
          }
        }
        have.add(id);
        report.assigned[e.sender] = (report.assigned[e.sender] ?? 0) + 1;
        const p = e.person ?? { firstName: "", fullName: "", title: "", address: "", note: "" };
        if (commit)
          await db`insert into hand_sends(mecg_id,sender_id,sender_title,first_batch,first_name,full_name,person_title,address,note,hold)
            values(${id},${sender},${senderTitle},${e.first},${p.firstName},${p.fullName},${p.title},${p.address},${p.note},${e.hold})`;
      }
      if (commit) await audit(ctx, null, "Hand send batch loaded", null, report);
      return report;
    },
    commit,
  );
}
if (import.meta.url === "file://" + process.argv[1]) {
  const at = process.argv.indexOf("--data");
  const data = at > 0 ? (process.argv[at + 1] ?? "") : "";
  check(isAbsolute(data), "Pass the private data folder with --data.");
  const env = runtimeFor("WORKER");
  try {
    const report = await loadHandBatch(env, readEntries(data), process.argv.includes("--apply"));
    process.stdout.write(JSON.stringify(report, null, 2) + "\n");
  } finally {
    await env.sql.end();
  }
}
