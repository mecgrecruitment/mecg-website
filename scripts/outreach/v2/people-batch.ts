// Load several people per company into hand_sends, up to three each.
// Previews by default. Never approves, sends or changes a person already loaded.
// Usage: node scripts/outreach/v2/people-batch.ts --data /abs/private/data --audit /abs/audit.json [--apply]
import { readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { z } from "zod";
import { check } from "../../../src/lib/outreach/contract.ts";
import { asJson, audit, suppressionKeys, type Runtime } from "../../../src/lib/outreach/database.ts";
import { unconfirmedAction } from "../../../src/lib/outreach/hand.ts";
import { packetName } from "../../../src/lib/outreach/mail.ts";
import { choicesSchema, initialPolicy, lines, researchSchema } from "../../../src/lib/outreach/policy.ts";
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
    people: z.array(personSchema).min(1),
  }),
);
export type Large = z.infer<typeof largeSchema>;
const checkRole = "Check this person's role before emailing.";

export async function loadPeople(env: Runtime, input: Large, directory: Audited[] = [], commit = false) {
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
      const byDomain = new Map(
        (await db`select mecg_id,name,domain,parent_domain,aliases,stage,research from companies`).flatMap(
          (c) => [c.parent_domain, c.domain].map((d) => [String(d), c] as const),
        ),
      );
      const marks = new Map(directory.flatMap((r) => [[r.parent, r] as const, [r.domain, r] as const]));
      const blocks = new Set((await db`select digest from suppression`).map((r) => String(r.digest)));
      const rows = await db`select mecg_id,slot,sender_id,address,hold,note,approved_at from hand_sends`;
      const used = new Set(rows.flatMap((r) => (r.address ? [String(r.address)] : [])));
      const report = {
        companiesAdded: [] as string[],
        peopleAdded: {} as Record<string, number>,
        mayBounce: 0,
        // Held until someone checks the person's role.
        held: [] as string[],
        alreadyLoaded: 0,
        skipped: [] as string[],
        committed: commit,
      };
      for (const c of input) {
        const skip = (why: string) => report.skipped.push(`${c.name}: ${why}`);
        const sender = users.get(c.sender);
        check(sender, c.sender + " is not an active outreach user.");
        const found = byDomain.get(c.domain);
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
          holdReason((found?.research ?? {}) as Marks) || holdReason(marks.get(c.domain)?.research ?? {});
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
          if (!found) {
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
          const notes = here.map((r) => String(r.note)).join(" ");
          // A listed first contact who never had an address gives way to someone reachable.
          let open = Boolean(
            first && !first.address && !first.hold && !first.approved_at && !/ bounced on /.test(first.note),
          );
          const taken = new Set(here.map((r) => Number(r.slot)));
          for (const p of c.people) {
            const { packet } = initialPolicy.services[p.service];
            check(
              p.packet === packetName(c.name, packet),
              `The packet and service disagree for ${p.name} at ${c.name}.`,
            );
            if (here.some((r) => r.address === p.address)) {
              report.alreadyLoaded++;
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
            const pitch = { service: p.service, caseIds: p.cases, packet };
            if (commit && open)
              await db`update hand_sends set first_name=${p.first},full_name=${p.name},person_title=${p.title},address=${p.address},
                hold=${p.confirm},pitch=${asJson(db, pitch)},version=version+1,updated_at=${now} where mecg_id=${id} and slot=1`;
            else if (commit)
              await db`insert into hand_sends(mecg_id,slot,sender_id,sender_title,first_batch,first_name,full_name,person_title,address,note,hold,pitch)
                values(${id},${slot},${sender},${senderTitle},false,${p.first},${p.name},${p.title},${p.address},${p.confirm ? checkRole : ""},${p.confirm},${asJson(db, pitch)})`;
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
if (import.meta.url === "file://" + process.argv[1]) {
  const arg = (name: string) => {
    const at = process.argv.indexOf(name);
    const value = at > 0 ? (process.argv[at + 1] ?? "") : "";
    check(isAbsolute(value), "Pass an absolute path with " + name + ".");
    return value;
  };
  const json = (path: string) => JSON.parse(readFileSync(path, "utf8"));
  const input = largeSchema.parse(json(join(arg("--data"), "w27-senders/send-pack/large-companies.json")));
  const directory = (json(arg("--audit")) as { results: Audited[] }).results;
  const env = runtimeFor("WORKER");
  try {
    const report = await loadPeople(env, input, directory, process.argv.includes("--apply"));
    process.stdout.write(JSON.stringify(report, null, 2) + "\n");
  } finally {
    await env.sql.end();
  }
}
