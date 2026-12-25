// Load the sender split and the hand-picked first batch into hand_sends.
// Previews by default. Never approves or sends. Later runs add new companies,
// fill in recipients that are still missing and add holds. They change nothing a person set.
// Usage: node scripts/outreach/v2/hand-batch.ts --data /abs/private/data --audit /abs/audit.json [--apply]
import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { check } from "../../../src/lib/outreach/contract.ts";
import {
  asJson,
  audit,
  fingerprint,
  suppressionKeys,
  type Runtime,
} from "../../../src/lib/outreach/database.ts";
import {
  backupAction,
  bouncedAction,
  keyCheckAddress,
  switchAction,
  unconfirmedAction,
} from "../../../src/lib/outreach/hand.ts";
import { choicesSchema, researchSchema } from "../../../src/lib/outreach/policy.ts";
import { agent } from "../../../src/lib/outreach/pull.ts";
import { runtimeFor } from "../../../src/lib/outreach/runtime.ts";

export const senderTitle = "VP of Consulting";
export type Entry = {
  id: string;
  company: string;
  sender: string;
  first: boolean;
  hold: boolean;
  person?: { firstName: string; fullName: string; title: string; address: string; note: string };
  // Why earlier research said not to email this company, "" when it didn't.
  mark?: string;
  // "auto" companies get one automatic email, so they never become ready here.
  owner?: "hand" | "auto";
  cleared?: boolean;
  // A second person, offered on the page only after the first is done.
  backup?: { firstName: string; fullName: string; title: string; address: string; status: string };
  // Found, but the company's mail server accepts any address. Used last, and labelled.
  unconfirmed?: { firstName: string; fullName: string; title: string; address: string; note: string };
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
// Earlier research marks that stop a company until a person clears them. A "Board
// hold" is left out: it questions evidence for an opening line emails no longer have.
export type Marks = Partial<
  Record<"excluded" | "priorHold" | "conflict", string> &
    Record<"client" | "openConversation" | "otherCampaign", boolean>
>;
export function holdReason(m: Marks) {
  if (m.client) return "Already a client.";
  if (m.openConversation) return "Someone is already talking to this company.";
  if (m.excluded) return m.excluded;
  if (m.conflict) return "Another campaign covers this company: " + m.conflict;
  if (m.otherCampaign) return "Another campaign covers this company.";
  return /^(identity|category|campaign|contact) hold|^excluded/i.test(m.priorHold ?? "") ? m.priorHold! : "";
}
export const holdAction = "Hand send: hold";
export type Audited = { id: string; domain: string; parent: string; research: Marks };

export function readEntries(data: string, audit = ""): Entry[] {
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
  const found: Record<string, { email?: string }> = existsSync(join(data, lookups))
    ? JSON.parse(read(lookups))
    : {};
  const doubtful = "w27-senders/send-pack/unconfirmed.json";
  const unconfirmed = existsSync(join(data, doubtful))
    ? (json(doubtful) as unknown as (NonNullable<Entry["unconfirmed"]> & {
        id: string;
        company: string;
        firstBatch: boolean;
      })[])
    : [];
  const [head, ...lines] = read("w27-senders/sender-split.csv").trim().split(/\r?\n/);
  check(head === "id,company,group,sender,role", "The sender split has an unexpected format.");
  const entries = lines.map((line): Entry => {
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
  for (const u of unconfirmed) {
    // First-batch companies may have no ID in either file, so match those by name.
    const entry = entries.find(
      (e) => (u.id && e.id === u.id) || (u.firstBatch && e.first && e.company === u.company),
    );
    check(entry, "The unconfirmed list has a company with no assigned sender: " + u.company);
    const { firstName, fullName, title, note } = u;
    entry.unconfirmed = { firstName, fullName, title, note, address: u.address.trim().toLowerCase() };
  }
  if (audit) {
    const { results } = JSON.parse(readFileSync(audit, "utf8")) as { results: Audited[] };
    const byId = new Map(results.map((r) => [r.id, r]));
    const byDomain = new Map(results.flatMap((r) => [[r.parent, r] as const, [r.domain, r] as const]));
    for (const e of entries) {
      const found = byId.get(e.id) ?? (e.lead && byDomain.get(e.lead.domain));
      if (found) e.mark = holdReason(found.research);
    }
  }
  // Which list emails each company. Required, so nobody is emailed from both.
  const owners = new Map(json("w27-senders/send-pack/list-owner.json").map((o) => [o.id, o.owner]));
  for (const e of entries) {
    const owner = owners.get(e.id);
    check(owner === "hand" || owner === "auto", "The owner list doesn't say who emails " + e.company);
    e.owner = owner;
  }
  // Marks Rahil or the board has settled: [{"id": "w27-1", "company": "...", "decision": "..."}].
  const settled = "w27-senders/cleared-marks.json";
  const cleared = existsSync(join(data, settled)) ? json(settled) : [];
  for (const c of cleared) {
    const entry = entries.find((e) => (c.id && e.id === c.id) || (!c.id && e.company === c.company));
    check(entry && c.decision, "A cleared mark needs a listed company and a decision: " + c.company);
    entry.cleared = true;
  }
  const spares = "w27-senders/send-pack/backups.json";
  for (const b of existsSync(join(data, spares)) ? json(spares) : []) {
    const entry = entries.find((e) => (b.id && e.id === b.id) || (!b.id && e.company === b.company));
    check(entry, "The backup list has a company with no assigned sender: " + b.company);
    const { firstName, fullName, title, status } = b;
    check(["verified", "may bounce"].includes(status), "A backup has an unknown status: " + b.company);
    if (b.address)
      entry.backup = { firstName, fullName, title, status, address: b.address.trim().toLowerCase() };
  }
  return entries;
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
        // How many new companies come with an address, shown in the preview too.
        newWithAddress: 0,
        recipientsFilled: [] as string[],
        // Of those, the ones labelled "may bounce".
        unconfirmedFilled: [] as string[],
        // Unconfirmed addresses that were blocked, already used or have bounced.
        unconfirmedRefused: [] as string[],
        // Unsent, still on an unconfirmed address, though a verified one now exists.
        verifiedNowAvailable: [] as string[],
        backupsAdded: [] as string[],
        // Blocked, already used here, or the first contact at any company.
        backupsRefused: [] as string[],
        // Companies that never had an address. The person found becomes the first contact.
        firstFromBackups: [] as string[],
        holdsAdded: [] as string[],
        // Held because of an earlier research mark, with the reason.
        marksHeld: [] as string[],
        // Marked, but already approved or sent, so a person must act on the page.
        markedButApproved: [] as string[],
        // The file says hold, but a person has already saved this recipient.
        holdsLeftToPeople: [] as string[],
        // Left for the automatic list, though a contact is known.
        leftToAuto: 0,
        skipped: [] as string[],
        committed: commit,
      };
      const wanted = new Map<string, Entry>();
      for (const e of entries) {
        const sender = users.get(e.sender);
        check(sender, e.sender + " is not an active outreach user.");
        const found = byId.get(e.id) ?? (e.lead && byDomain.get(e.lead.domain));
        const id = found ? String(found.mecg_id) : e.id;
        if (have.has(id)) {
          report.alreadyLoaded++;
          wanted.set(id, e);
          continue;
        }
        if (e.owner === "auto") {
          report.leftToAuto++;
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
        wanted.set(id, e);
        report.assigned[e.sender] = (report.assigned[e.sender] ?? 0) + 1;
        if (e.person?.address) report.newWithAddress++;
        const p = e.person ?? { firstName: "", fullName: "", title: "", address: "", note: "" };
        if (commit)
          await db`insert into hand_sends(mecg_id,sender_id,sender_title,first_batch,first_name,full_name,person_title,address,note,hold)
            values(${id},${sender},${senderTitle},${e.first},${p.firstName},${p.fullName},${p.title},'',${p.note},${e.hold})`;
      }
      // Addresses arrive later, from the lookups file or the verified contacts
      // synced to the site. Skip any that opted out or belong to another company.
      const open = await db`
        select h.mecg_id,h.address,h.hold,h.note,h.first_name,h.full_name,h.person_title,c.name,c.domain,c.parent_domain,c.aliases,
          ct.address contact_address,ct.person
        from hand_sends h join companies c using(mecg_id)
        left join contacts ct on ct.mecg_id=h.mecg_id and ct.closed_at is null and ct.person->>'status'='verified'
        where h.slot=1 and h.approved_at is null and h.moved_at is null and c.stage='Review'`;
      // A company on the automatic list still gets new holds, which block it there.
      const moved = await db`select h.mecg_id,c.name from hand_sends h join companies c using(mecg_id)
        where h.slot=1 and h.moved_at is not null and not h.hold`;
      for (const r of moved) {
        if (!wanted.get(String(r.mecg_id))?.hold) continue;
        report.holdsAdded.push(String(r.name));
        if (commit)
          await db`update hand_sends set hold=true,version=version+1,updated_at=${now} where mecg_id=${r.mecg_id} and slot=1`;
      }
      const used = new Set(
        (await db`select address from hand_sends where address<>''`).map((r) => String(r.address)),
      );
      const reviewed = new Set(
        (
          await db`select distinct mecg_id from audit_log where action='Hand send: recipient'
          and coalesce(before_value->'hand'->>'slot','1')='1'`
        ).map((r) => String(r.mecg_id)),
      );
      // Never put back someone this company was already emailed as.
      const emailed = new Set(
        (
          await db`select mecg_id,before_value->'hand'->>'address' address from audit_log
            where action in (${switchAction},${bouncedAction})
              and coalesce(before_value->'hand'->>'slot','1')='1'`
        ).map((r) => r.mecg_id + " " + r.address),
      );
      const emailedAt = new Set([...emailed].map((k) => k.split(" ")[0]));
      const promoted = new Set<string>();
      // Confirmed addresses go first, so a doubtful one never takes their place.
      const sure = (r: (typeof open)[number]) =>
        Boolean(r.contact_address || wanted.get(String(r.mecg_id))?.person?.address);
      for (const r of [...open].sort((a, b) => Number(sure(b)) - Number(sure(a)))) {
        const e = wanted.get(String(r.mecg_id));
        // A company on neither list has no owner, so leave it alone too.
        const fillable = Boolean(e && e.owner !== "auto");
        const byPerson = reviewed.has(String(r.mecg_id));
        const hold = r.hold || Boolean(e?.hold && !byPerson);
        if (e?.hold && !hold) report.holdsLeftToPeople.push(String(r.name));
        const fromContact = r.contact_address
          ? {
              firstName: String(r.person.first),
              fullName: [r.person.first, r.person.last].join(" "),
              title: String(r.person.title ?? ""),
              address: String(r.contact_address),
            }
          : null;
        // Never put back an address that already bounced.
        const doubt = sure(r) ? undefined : e?.unconfirmed;
        // Once anyone was emailed here, a backup only comes in through the page.
        const untouched = !String(r.note).includes(" bounced on ") && !emailedAt.has(String(r.mecg_id));
        const standIn = untouched ? e?.backup : undefined;
        const usable = [e?.person, fromContact, doubt, standIn].find(
          (x) =>
            x?.address &&
            !String(r.note).includes(x.address + " bounced") &&
            !emailed.has(r.mecg_id + " " + x.address),
        );
        if (usable && !r.address && !fillable) report.leftToAuto++;
        const p = r.address || !fillable ? null : usable;
        const keys = p
          ? suppressionKeys(env.key, {
              domain: r.domain,
              parent: r.parent_domain,
              aliases: r.aliases,
              contact: { address: p.address } as never,
            })
          : [];
        const fill = p && !used.has(p.address) && !keys.some((k) => blocks.has(k.digest)) ? p : null;
        if (fill) {
          used.add(fill.address);
          report.recipientsFilled.push(String(r.name));
          if (fill === doubt) report.unconfirmedFilled.push(String(r.name));
          if (fill === standIn) {
            report.firstFromBackups.push(String(r.name));
            promoted.add(String(r.mecg_id));
          }
        } else if (doubt && !r.address && fillable) report.unconfirmedRefused.push(String(r.name));
        if (hold && !r.hold) report.holdsAdded.push(String(r.name));
        if (commit && (fill || hold !== r.hold))
          await db`update hand_sends set first_name=${fill?.firstName ?? r.first_name},full_name=${fill?.fullName ?? r.full_name},
            person_title=${fill?.title ?? r.person_title},address=${fill?.address ?? r.address},hold=${hold},version=version+1,updated_at=${now}
            where mecg_id=${r.mecg_id} and slot=1`;
        if (commit && fill && (fill === doubt || (fill === standIn && standIn.status === "may bounce")))
          await audit(ctx, String(r.mecg_id), unconfirmedAction, null, { address: fill.address });
      }
      const logged = new Map(
        (
          await db`select distinct on (mecg_id) mecg_id,after_value from audit_log
            where action=${backupAction} and actor_id is null order by mecg_id,id desc`
        ).map((r) => [String(r.mecg_id), r.after_value]),
      );
      const rows =
        await db`select h.mecg_id,h.address,h.note,c.name,c.domain,c.parent_domain,c.aliases,c.stage
        from hand_sends h join companies c using(mecg_id)
        where h.slot=1 and not exists(select 1 from hand_sends o where o.mecg_id=h.mecg_id and o.slot>1)`;
      const spareUsed = new Set<string>();
      for (const r of rows) {
        const b = wanted.get(String(r.mecg_id))?.backup;
        if (!b || r.stage !== "Review" || wanted.get(String(r.mecg_id))?.owner === "auto") continue;
        const keys = suppressionKeys(env.key, {
          domain: r.domain,
          parent: r.parent_domain,
          aliases: r.aliases,
          contact: { address: b.address } as never,
        });
        const past =
          emailed.has(r.mecg_id + " " + b.address) || String(r.note).includes(b.address + " bounced");
        // Already the person being emailed, so not a backup.
        if (promoted.has(String(r.mecg_id)) || r.address === b.address) continue;
        if (
          past ||
          used.has(b.address) ||
          spareUsed.has(b.address) ||
          keys.some((k) => blocks.has(k.digest))
        ) {
          report.backupsRefused.push(String(r.name));
          continue;
        }
        spareUsed.add(b.address);
        const old = logged.get(String(r.mecg_id));
        if (old && (Object.keys(b) as (keyof typeof b)[]).every((k) => old[k] === b[k])) continue;
        report.backupsAdded.push(String(r.name));
        if (commit) await audit(ctx, String(r.mecg_id), backupAction, null, b);
      }
      // Marks come from the site's own research and the directory. Hold once: if
      // it was held before and isn't now, a person has cleared it.
      const heldBefore = new Set(
        (
          await db`select distinct mecg_id from audit_log where (action=${holdAction} and actor_id is null)
              or (action='Hand send: recipient' and before_value->'hand'->>'hold'='true' and after_value->>'hold'='false')`
        ).map((r) => String(r.mecg_id)),
      );
      const marked = await db`select h.mecg_id,h.slot,h.hold,h.approved_at,c.name,c.reason,c.research
        from hand_sends h join companies c using(mecg_id) where c.stage='Review'`;
      for (const r of marked) {
        const id = String(r.mecg_id),
          e = wanted.get(id);
        const why = e?.mark || holdReason(r.research as Marks);
        if (!why || e?.cleared || r.hold || heldBefore.has(id)) continue;
        if (r.approved_at) {
          report.markedButApproved.push(String(r.name));
          continue;
        }
        report.marksHeld.push(r.name + ": " + why);
        if (!commit) continue;
        await db`update hand_sends set hold=true,version=version+1,updated_at=${now} where mecg_id=${id} and slot=${r.slot}`;
        // The page shows this as the company's note. Keep one a person wrote.
        if (!r.reason)
          await db`update companies set reason=${why.slice(0, 500)},version=version+1,updated_at=${now} where mecg_id=${id}`;
        await audit(ctx, id, holdAction, { hold: false }, { hold: true, reason: why });
      }
      const upgrades = await db`
        select c.name from hand_sends h join companies c using(mecg_id)
        join contacts ct on ct.mecg_id=h.mecg_id and ct.closed_at is null and ct.person->>'status'='verified'
        where h.slot=1 and h.sent_1_at is null and h.address<>'' and ct.address<>h.address and c.stage='Review'
          and exists(select 1 from audit_log a where a.mecg_id=h.mecg_id and a.action=${unconfirmedAction}
            and a.after_value->>'address'=h.address) order by 1`;
      report.verifiedNowAvailable = upgrades.map((r) => String(r.name));
      if (commit)
        await db`insert into suppression(digest,kind,reason) values(${fingerprint(env.key, "address", keyCheckAddress)},'address','Key check, not a person')
          on conflict do nothing`;
      if (commit) await audit(ctx, null, "Hand send batch loaded", null, report);
      return report;
    },
    commit,
  );
}
if (import.meta.url === "file://" + process.argv[1]) {
  const at = process.argv.indexOf("--data");
  const data = at > 0 ? (process.argv[at + 1] ?? "") : "";
  const from = process.argv.indexOf("--audit");
  const directory = from > 0 ? (process.argv[from + 1] ?? "") : "";
  check(isAbsolute(data), "Pass the private data folder with --data.");
  check(isAbsolute(directory), "Pass the research directory with --audit, so earlier holds carry over.");
  const env = runtimeFor("WORKER");
  try {
    const report = await loadHandBatch(env, readEntries(data, directory), process.argv.includes("--apply"));
    process.stdout.write(JSON.stringify(report, null, 2) + "\n");
  } finally {
    await env.sql.end();
  }
}
