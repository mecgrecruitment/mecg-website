// Load several people per company into hand_sends, up to three each.
// Previews by default. Never approves, sends or changes a person already loaded.
// Usage: node scripts/outreach/v2/people-batch.ts --data /abs/private/data --audit /abs/audit.json [--file name.json] [--apply]
import { pathToFileURL } from "node:url";
import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { z } from "zod";
import { check } from "../../../src/lib/outreach/contract.ts";
import { asJson, audit, suppressionKeys, type Runtime } from "../../../src/lib/outreach/database.ts";
import { unconfirmedAction } from "../../../src/lib/outreach/hand.ts";
import { exampleFor } from "../../../src/lib/outreach/cases.ts";
import { packetName } from "../../../src/lib/outreach/mail.ts";
import { choicesSchema, lines, packets, researchSchema } from "../../../src/lib/outreach/policy.ts";
import { agent } from "../../../src/lib/outreach/pull.ts";
import { runtimeFor } from "../../../src/lib/outreach/runtime.ts";
import { holdReason, senderTitle, type Audited, type Marks } from "./hand-batch.ts";

const personSchema = z.object({
  first: z.string().trim().min(1),
  name: z.string().trim().min(1),
  title: z.string().trim(),
  address: z.string().trim().toLowerCase().pipe(z.email()),
  // The mail server accepts anything, so the address may bounce.
  bounce: z.boolean(),
  // Someone should check this person's role first.
  confirm: z.boolean(),
  holdReason: z.string().trim().max(500).nullish(),
  service: z.enum(lines),
  cases: z.array(z.string()).min(1).max(2),
  packet: z.string(),
});
export const largeSchema = z.array(
  z.object({
    name: z.string().trim().min(1),
    domain: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9.-]+\.[a-z]+$/),
    sector: z.string(),
    sender: z.string(),
    // Who must already be first here. Null means the first person listed takes that place.
    keepFirst: z.string().trim().min(1).nullish(),
    people: z.array(personSchema).min(1),
  }),
);
export type Large = z.infer<typeof largeSchema>;
const checkRole = "Check this person's role before emailing.";

export async function loadPeople(
  env: Runtime,
  input: Large,
  directory: Audited[] = [],
  commit = false,
  // Companies whose earlier marks Rahil or the board has settled.
  cleared: ReadonlySet<string> = new Set(),
) {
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
      const companies =
        await db`select mecg_id,name,domain,parent_domain,aliases,stage,research from companies`;
      const byDomain = new Map(
        companies.flatMap((c) => [c.parent_domain, c.domain].map((d) => [String(d), c] as const)),
      );
      const byName = new Map(companies.map((c) => [String(c.name).toLowerCase(), c] as const));
      const marks = new Map(directory.flatMap((r) => [[r.parent, r] as const, [r.domain, r] as const]));
      const blocks = new Set((await db`select digest from suppression`).map((r) => String(r.digest)));
      const rows =
        await db`select mecg_id,slot,sender_id,full_name,address,hold,note,approved_at,pitch from hand_sends`;
      const used = new Set(rows.flatMap((r) => (r.address ? [String(r.address)] : [])));
      const report = {
        companiesAdded: [] as string[],
        peopleAdded: {} as Record<string, number>,
        mayBounce: 0,
        // Held until someone checks the person's role.
        held: [] as string[],
        alreadyLoaded: 0,
        // Saved by a person on the page, then given their own email details here.
        finished: [] as string[],
        // Person 1 is on hold. Someone must replace them on the page, or they keep the place.
        firstOnHold: [] as string[],
        skipped: [] as string[],
        committed: commit,
      };
      for (const c of input) {
        const skip = (why: string) => report.skipped.push(`${c.name}: ${why}`);
        const sender = users.get(c.sender);
        check(sender, c.sender + " is not an active outreach user.");
        const found = byDomain.get(c.domain);
        // The same company under another domain would be added twice.
        const twin = found ? undefined : byName.get(c.name.toLowerCase());
        if (twin) {
          skip(`already on the page with the domain ${twin.domain}`);
          continue;
        }
        const company = found ?? { domain: c.domain, parent_domain: c.domain, aliases: [] };
        const keys = (address: string) =>
          suppressionKeys(env.key, {
            domain: company.domain,
            parent: company.parent_domain,
            aliases: company.aliases,
            contact: (address ? { address } : null) as never,
          });
        const blocked = (address: string) => keys(address).some((k) => blocks.has(k.digest));
        const mark =
          found && cleared.has(String(found.mecg_id))
            ? ""
            : holdReason((found?.research ?? {}) as Marks) || holdReason(marks.get(c.domain)?.research ?? {});
        if (blocked("")) skip("do not contact");
        else if (found && found.stage !== "Review") skip("stage is " + found.stage);
        else if (mark) skip(mark);
        else {
          const id = found
            ? String(found.mecg_id)
            : "large-" +
              c.name
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, "-")
                .replace(/^-|-$/g, "");
          const here = rows.filter((r) => r.mecg_id === id);
          const first = here.find((r) => r.slot === 1);
          if (first && first.sender_id !== sender) {
            skip("already assigned to someone else");
            continue;
          }
          // The page names the PDF after its own company name.
          if (found && found.name !== c.name) {
            skip(`the page calls it ${found.name}, so the PDF names would differ`);
            continue;
          }
          // Stop if the page changed since the list was made.
          const live = first?.address ? String(first.full_name) : null;
          if (c.keepFirst && live !== c.keepFirst) {
            skip(`${c.keepFirst} should be first, but the page has ${live ?? "nobody"}`);
            continue;
          }
          if (c.keepFirst === null && live && live !== c.people[0].name) {
            skip(`${c.people[0].name} should be first, but the page has ${live}`);
            continue;
          }
          if (c.keepFirst === null && first?.hold && !live) {
            skip(`save ${c.people[0].name} over the held first contact on the page first`);
            continue;
          }
          const notes = here.map((r) => String(r.note)).join(" ");
          // A listed first contact who never had an address gives way to someone reachable.
          let open = Boolean(
            first && !first.address && !first.hold && !first.approved_at && !/ bounced on /.test(first.note),
          );
          if (first?.hold && !first.address)
            report.firstOnHold.push(`${first.full_name || "Nobody"}, ${c.name}`);
          const taken = new Set(here.map((r) => Number(r.slot)));
          let added = Boolean(found);
          for (const p of c.people) {
            // The list may reuse the company's PDF for a colleague with another service,
            // as long as the examples in their email are in that PDF.
            const packet = packets.find((x) => p.packet === packetName(c.name, x));
            if (
              !packet ||
              p.cases.some((id) => (exampleFor(id, packet)?.inPacket ?? "neither") === "neither")
            ) {
              skip(`${p.name}'s PDF or client examples don't match`);
              continue;
            }
            const pitch = { service: p.service, caseIds: p.cases, packet };
            const saved = here.find((r) => r.address === p.address);
            if (saved) {
              report.alreadyLoaded++;
              // Someone saved this person on the page, which can't set what their
              // email offers or whether the address may bounce. Finish that here.
              if (!saved.pitch && !saved.approved_at) {
                report.finished.push(`${p.name}, ${c.name}`);
                if (commit) {
                  await db`update hand_sends set pitch=${asJson(db, pitch)},version=version+1,updated_at=${now}
                    where mecg_id=${id} and slot=${saved.slot}`;
                  if (p.bounce) await audit(ctx, id, unconfirmedAction, null, { address: p.address });
                }
              }
              continue;
            }
            if (blocked(p.address) || used.has(p.address) || notes.includes(p.address + " bounced")) {
              skip(`${p.name} is blocked, already used or bounced`);
              continue;
            }
            const slot = open ? 1 : [1, 2, 3].find((n) => !taken.has(n));
            if (!slot) {
              skip(`${p.name} is a fourth person`);
              continue;
            }
            used.add(p.address);
            taken.add(slot);
            report.peopleAdded[c.sender] = (report.peopleAdded[c.sender] ?? 0) + 1;
            if (p.bounce) report.mayBounce++;
            if (p.confirm) report.held.push(`${p.name}, ${c.name}`);
            // Only now, so a company whose people are all refused isn't left empty.
            if (!added) {
              added = true;
              report.companiesAdded.push(c.name);
              const research = researchSchema.parse({
                kind: "company",
                sector: c.sector,
                service: c.people[0].service,
                website: "https://" + c.domain,
                judgment: "model",
                reason: "Large company, several people",
              });
              if (commit)
                await db`insert into companies(mecg_id,name,domain,parent_domain,origin,retain_until,research,choices,created_at,updated_at)
                  values(${id},${c.name},${c.domain},${c.domain},'import','2027-05-31',${asJson(db, research)},${asJson(db, choicesSchema.parse({}))},${now},${now})`;
            }
            if (commit && open)
              await db`update hand_sends set first_name=${p.first},full_name=${p.name},person_title=${p.title},address=${p.address},
                hold=${p.confirm},pitch=${asJson(db, pitch)},version=version+1,updated_at=${now} where mecg_id=${id} and slot=1`;
            else if (commit)
              await db`insert into hand_sends(mecg_id,slot,sender_id,sender_title,first_batch,first_name,full_name,person_title,address,note,hold,pitch)
                values(${id},${slot},${sender},${senderTitle},false,${p.first},${p.name},${p.title},${p.address},${p.confirm ? (p.holdReason ?? checkRole) : ""},${p.confirm},${asJson(db, pitch)})`;
            // The loader can't write a note on an existing row, so use the company's.
            if (commit && open && p.confirm)
              await db`update companies set reason=${p.name + ": " + (p.holdReason ?? checkRole)},version=version+1,updated_at=${now}
                where mecg_id=${id} and reason=''`;
            open = false;
            if (commit && p.bounce) await audit(ctx, id, unconfirmedAction, null, { address: p.address });
          }
        }
      }
      if (commit) await audit(ctx, null, "People batch loaded", null, report);
      return report;
    },
    commit,
  );
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (name: string) => {
    const at = process.argv.indexOf(name);
    const value = at > 0 ? (process.argv[at + 1] ?? "") : "";
    check(isAbsolute(value), "Pass an absolute path with " + name + ".");
    return value;
  };
  const json = (path: string) => JSON.parse(readFileSync(path, "utf8"));
  // --file picks another list in the same folder, such as f500-additions.json.
  const at = process.argv.indexOf("--file");
  const list = at > 0 ? (process.argv[at + 1] ?? "") : "large-companies.json";
  check(/^[a-z0-9-]+\.json$/.test(list), "Pass a file name from the send-pack folder with --file.");
  const input = largeSchema.parse(json(join(arg("--data"), "w27-senders/send-pack", list)));
  const directory = (json(arg("--audit")) as { results: Audited[] }).results;
  const settled = join(arg("--data"), "w27-senders/cleared-marks.json");
  const cleared = new Set<string>(existsSync(settled) ? json(settled).map((x: { id: string }) => x.id) : []);
  const env = runtimeFor("WORKER");
  try {
    const report = await loadPeople(env, input, directory, process.argv.includes("--apply"), cleared);
    process.stdout.write(JSON.stringify(report, null, 2) + "\n");
  } finally {
    await env.sql.end();
  }
}
