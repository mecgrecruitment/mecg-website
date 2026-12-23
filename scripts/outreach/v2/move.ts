import { z } from "zod";
import { audit, type Context } from "../../../src/lib/outreach/database.ts";
import { check } from "../../../src/lib/outreach/contract.ts";
import { identity } from "../../../src/lib/outreach/policy.ts";
import { bouncedAction } from "../../../src/lib/outreach/hand.ts";

// The private list-owner file: "hand" companies stay with Ayaan and Giada.
const ownerFile = z
  .array(z.object({ id: z.string().min(1).max(120), company: z.string(), owner: z.enum(["hand", "auto"]) }))
  .min(1)
  .max(5000);

// The contacts file: the only person each company may be emailed at.
const contactFile = z
  .array(
    z.object({
      id: z.string().min(1).max(120),
      address: z.string().trim().toLowerCase().pipe(z.email()),
      status: z.string().min(1).max(40),
      signer: identity,
    }),
  )
  .max(5000);
// Corrections to a company's name on the site. Applied only while it still has
// the old name.
const renameFile = z.array(z.strictObject({ id: z.string().min(1).max(120), from: z.string().min(1), to: identity }));
export type MoveFiles = { owners: unknown; contacts: unknown; renames?: unknown };

// Hand the "auto" companies to the automatic list, each with the one address it
// may be emailed at. A company stays where it is, and the report says why, when
// anyone there is approved, sent, held or bounced, or when the contact on the
// site isn't the verified one in the file.
export async function moveToAutomatic(ctx: Context, files: MoveFiles, apply: boolean) {
  const entries = ownerFile.parse(files.owners);
  const listed = contactFile.parse(files.contacts);
  const renames = renameFile.parse(files.renames ?? []);
  const allowed = new Map(listed.map((c) => [c.id, c]));
  const { db, now } = ctx;
  const people = await db`select id,display_name from users where active and role in ('admin','vp')`;
  const signers = new Map<string, string>();
  for (const name of new Set(listed.map((c) => c.signer))) {
    const match = people.filter((u) => u.display_name === name);
    check(match.length === 1, name + " is not exactly one active admin or VP.");
    signers.set(name, String(match[0].id));
  }
  check(allowed.size === listed.length, "The contacts file lists a company twice.");
  const byHand = new Set(entries.filter((e) => e.owner === "hand").map((e) => e.id));
  const ids = [...new Set(entries.filter((e) => e.owner === "auto").map((e) => e.id))].filter((id) => !byHand.has(id));
  const companies = await db`select c.mecg_id,c.name,c.stage,c.automatic_at,
      (select lower(t.address) from contacts t where t.mecg_id=c.mecg_id and t.closed_at is null) as address
    from companies c where c.mecg_id=any(${ids}) for update`;
  const hands = await db`select h.*,h.note like '% bounced on %' or exists(
      select 1 from audit_log a where a.mecg_id=h.mecg_id and a.action=${bouncedAction}) as bounced
    from hand_sends h where h.mecg_id=any(${ids}) for update of h`;
  const kept = {
    approvedOrSent: 0,
    onHold: 0,
    bounced: 0,
    pastReview: 0,
    notInContactsFile: 0,
    notVerified: 0,
    noContactOnSite: 0,
  };
  // Company IDs only. These need a person to look at them.
  const differentContact: string[] = [];
  const move: { id: string; address: string; signer: string }[] = [];
  let already = 0;
  for (const c of companies) {
    const id = String(c.mecg_id);
    const rows = hands.filter((h) => h.mecg_id === c.mecg_id);
    const person = allowed.get(id);
    if (c.automatic_at) already++;
    else if (rows.some((h) => h.approved_at || h.sent_1_at || h.outcome)) kept.approvedOrSent++;
    else if (rows.some((h) => h.hold)) kept.onHold++;
    else if (rows.some((h) => h.bounced)) kept.bounced++;
    else if (c.stage !== "Review") kept.pastReview++;
    else if (c.address && c.address !== person?.address) differentContact.push(id);
    else if (!person) kept.notInContactsFile++;
    else if (person.status !== "verified") kept.notVerified++;
    else if (!c.address) kept.noContactOnSite++;
    else move.push({ id, address: person.address, signer: signers.get(person.signer)! });
  }
  const renamed: string[] = [];
  for (const r of renames) {
    const c = companies.find((x) => x.mecg_id === r.id && x.name === r.from && x.stage === "Review");
    if (!c) continue;
    renamed.push(r.id);
    if (!apply) continue;
    await db`update companies set name=${r.to},version=version+1,updated_at=${now} where mecg_id=${r.id}`;
    await audit(ctx, r.id, "Company name corrected", { name: r.from }, { name: r.to });
  }
  if (apply && move.length) {
    for (const m of move) {
      await db`update companies set automatic_at=${now},automatic_address=${m.address},automatic_signer=${m.signer},version=version+1,updated_at=${now} where mecg_id=${m.id}`;
      await db`update hand_sends set moved_at=${now},version=version+1,updated_at=${now} where mecg_id=${m.id}`;
    }
    await audit(ctx, null, "Moved to the automatic list", null, { companies: move.map((m) => m.id) });
  }
  return {
    committed: apply,
    moved: move.length,
    bySigner: Object.fromEntries([...signers].map(([name, id]) => [name, move.filter((m) => m.signer === id).length])),
    already,
    kept,
    differentContact,
    renamed,
    notOnTheSite: ids.length - companies.length,
  };
}
