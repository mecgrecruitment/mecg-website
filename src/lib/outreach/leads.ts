import { randomUUID } from "node:crypto";
import { revokeLinks } from "./links.ts";
import { check, canEdit, uniqueRefs, type Command, type Entry, type Row } from "./contract.ts";
import {
  asJson,
  audit,
  digest,
  job,
  rowAt,
  suppressionKeys,
  persistSuppression,
  type Book,
  type Context,
  conflict,
} from "./database.ts";
import { domainsOf, groupIdentities } from "./targeting.ts";
import {
  choicesSchema,
  contactSchema,
  family,
  lockableKeys,
  researchSchema,
  type Contact,
  type Choices,
  type Research,
} from "./policy.ts";

type Edit = Extract<Command, { op: "edit" }>;
export function leadership(ctx: Context) {
  check(ctx.actor.role !== "pm", "A VP or admin must make that change.", 403);
}
export function admin(ctx: Context) {
  check(ctx.actor.role === "admin", "Admin access is required.", 403);
}
// Any board member on the outreach team can approve an automatic email. The
// release and setup sign-offs stay with the designated approver.
export function board(ctx: Context) {
  check(ctx.actor.role !== "pm", "Only a board member can approve emails.", 403);
}
export function approver(ctx: Context) {
  check(ctx.actor.approver, "Only the designated VP can approve sequences.", 403);
}
export function assignable(b: Book, choices: Choices) {
  check(
    !choices.pm || b.people.some((p) => p.active && p.role === "pm" && p.id === choices.pm),
    "Choose an active project manager.",
  );
  check(
    !choices.owner || b.people.some((p) => p.active && p.id === choices.owner),
    "Choose a member of the outreach team.",
  );
  check(!choices.override || choices.overrideReason.trim().length >= 5, "Record why this tier was chosen.");
}
export async function addContact(ctx: Context, id: string, person: Contact) {
  const { db } = ctx;
  const exists =
    await db`select 1 from contacts where address=${person.address} or (mecg_id=${id} and closed_at is null)`;
  check(!exists.length, "That address is already recorded or this company already has an open contact.", 409);
  await db`insert into contacts(mecg_id,address,person) values(${id},${person.address},${asJson(db, person)})`;
}
export async function addLeads(ctx: Context, b: Book, entries: Entry[], csv: boolean) {
  if (csv) leadership(ctx);
  const { db, actor } = ctx;
  const exportIds: string[] = [];
  const incoming = entries.map((e) => ({
    id: randomUUID(),
    domain: e.domain,
    parent: family(e.parent ?? e.domain),
    aliases: [] as string[],
    address: e.contact?.address,
    entry: e,
  }));
  const existing = b.rows.map((c) => ({
    id: c.id,
    domain: c.domain,
    parent: c.parent,
    aliases: c.aliases,
    address: c.contact?.address,
    entry: null as Entry | null,
  }));
  const { groups, log } = groupIdentities([...existing, ...incoming]);
  for (const members of groups) {
    const input = members.filter((c) => c.entry);
    if (!input.length) continue;
    const record = members[0];
    check(
      members.filter((c) => !c.entry).length <= 1,
      "These rows bridge multiple existing companies. Resolve the conflict first.",
      409,
    );
    const e = record.entry;
    if (e) {
      const research = researchSchema.parse(e.research ?? {});
      const choices = choicesSchema.parse({
        pm: actor.role === "pm" ? actor.id : (e.pm ?? ""),
        owner: actor.role === "pm" ? actor.id : (e.owner ?? ""),
      });
      assignable(b, choices);
      // An email collision never authorizes a new domain or subsidiary.
      const aliases = input
        .filter((c) => c.parent === record.parent)
        .map((c) => c.domain)
        .filter((d) => d !== e.domain);
      const contact = e.contact ? contactSchema.parse(e.contact) : null;
      const company = { domain: e.domain, parent: record.parent, aliases: [...new Set(aliases)], contact };
      if (contact)
        check(domainsOf(company).includes(contact.employer), "The contact employer must match the company.");
      const keys = suppressionKeys(ctx.env.key, company).map((k) => k.digest);
      const blocks = await db`select 1 from suppression where digest=any(${keys}::text[])`;
      check(!blocks.length, "This company or contact is permanently suppressed.");
      check(ctx.today < "2027-05-31", "Set next semester’s retention date before importing.");
      await db`insert into companies(mecg_id,name,domain,parent_domain,aliases,origin,retain_until,research,choices,created_by,created_at,updated_at)
        values(${record.id},${e.name},${record.domain},${record.parent},${company.aliases},${csv ? "import" : "manual"},'2027-05-31',
          ${asJson(db, research)},${asJson(db, choices)},${actor.id},${ctx.now},${ctx.now})`;
      if (contact) await addContact(ctx, record.id, contact);
      await audit(
        ctx,
        record.id,
        csv ? "CSV import" : "New lead",
        null,
        { company: e.name, domain: e.domain, contact: !!contact },
        1,
      );
      exportIds.push(record.id);
    }
    if (members.length > 1) {
      const memberIds = new Set(members.map((m) => m.id));
      const merged = log.filter((l) => memberIds.has(l.left) && memberIds.has(l.right));
      for (const match of merged)
        await audit(ctx, record.id, "Merge", null, {
          reason: match.by,
          retained: record.id,
          absorbed: match.right,
        });
    }
  }
  return { added: exportIds.length, merged: entries.length - exportIds.length, ids: exportIds };
}
export function available(row: Row) {
  check(!row.suppressed && row.stage !== "Opted out", "Permanent suppression cannot be overridden.");
  check(
    !row.enrollment || !["active", "paused", "reserved", "uncertain"].includes(row.enrollment.status),
    "Stop and reconcile the active sequence before changing contact or copy.",
  );
}
export async function revoke(ctx: Context, row: Row, reason: string) {
  if (!row.approval) return;
  const { db } = ctx;
  // The packet link dies with the approval. Queued enroll jobs fail their
  // live-approval check and are cancelled.
  await revokeLinks(db, row.id, ctx.now);
  await db`update approvals set revoked_at=${ctx.now},revocation_reason=${reason} where mecg_id=${row.id} and revoked_at is null`;
  await audit(ctx, row.id, "Approval revoked", { approval: row.approval.id }, { reason }, row.version + 1);
}
export async function touch(ctx: Context, row: Row) {
  const out =
    await ctx.db`update companies set version=version+1,updated_at=${ctx.now} where mecg_id=${row.id} and version=${row.version} returning version`;
  if (!out.length) conflict();
}
export function editable(row: Row) {
  return {
    name: row.name,
    choices: row.choices,
    research: row.research,
    locks: row.locks,
    stage: row.stage,
    reason: row.reason,
  };
}
export async function saveEdit(ctx: Context, row: Row, fields: ReturnType<typeof editable>, action = "Edit") {
  const { db } = ctx;
  await revoke(ctx, row, "Company edited");
  const next = { ...fields, stage: fields.stage === "Approved" ? "Review" : fields.stage };
  const changed =
    await db`update companies set name=${next.name},choices=${asJson(db, next.choices)},research=${asJson(db, next.research)},locks=${next.locks},
    stage=${next.stage},reason=${next.reason},version=version+1,updated_at=${ctx.now} where mecg_id=${row.id} and version=${row.version} returning version`;
  if (!changed.length) conflict();
  await audit(ctx, row.id, action, editable(row), next, row.version + 1);
}
export function applyEngine(previous: Research, incoming: Research, locks: string[]): Research {
  const merged = { ...incoming };
  for (const k of lockableKeys) if (locks.includes(k)) Object.assign(merged, { [k]: previous[k] });
  if (locks.includes("staff") || locks.includes("staffSource")) {
    merged.directoryStaff = previous.directoryStaff;
    merged.sizeSignal = previous.sizeSignal;
  }
  return {
    ...merged,
    client: previous.client || incoming.client,
    openConversation: previous.openConversation || incoming.openConversation,
    conflict: incoming.conflict || previous.conflict,
    otherCampaign: previous.otherCampaign || incoming.otherCampaign,
    excluded: previous.excluded || incoming.excluded,
    priorHold: previous.priorHold || incoming.priorHold,
    warmReference: previous.warmReference || incoming.warmReference,
    ledgerCheckedOn: previous.ledgerCheckedOn,
  };
}
export async function edit(ctx: Context, b: Book, cmd: Edit, action = "Edit") {
  leadership(ctx);
  const row = rowAt(b, cmd.id, cmd.version);
  const onlyAssignment =
    !cmd.name &&
    !cmd.research &&
    !cmd.unlock &&
    cmd.choices &&
    Object.keys(cmd.choices).every((k) => ["owner", "pm"].includes(k));
  if (!onlyAssignment) available(row);
  const next = editable(row);
  if (cmd.name) next.name = cmd.name;
  const changes = Object.keys(cmd.research ?? {}).filter(
    (k) =>
      digest(row.research[k as keyof Research]) !==
      digest((cmd.research as Partial<Research>)[k as keyof Research]),
  );
  next.research = researchSchema.parse({ ...row.research, ...cmd.research });
  next.choices = choicesSchema.parse({ ...row.choices, ...cmd.choices });
  if (cmd.choices?.personalLine !== undefined && cmd.choices.personalLine !== row.choices.personalLine)
    next.choices.personalAuthor = ctx.actor.id;
  if (
    cmd.choices?.lineProof &&
    digest(cmd.choices.lineProof) !== digest(row.choices.lineProof) &&
    !ctx.actor.approver
  )
    next.choices.personalAuthor = "";
  assignable(b, next.choices);
  next.locks = [
    ...new Set([...row.locks, ...changes.filter((k) => lockableKeys.some((f) => f === k))]),
  ].filter((k) => !cmd.unlock?.some((f) => f === k));
  if (digest(next) === digest(editable(row))) return;
  if (onlyAssignment && row.enrollment) {
    await ctx.db`update companies set choices=${asJson(ctx.db, next.choices)} where mecg_id=${row.id}`;
    await touch(ctx, row);
    await audit(ctx, row.id, action, editable(row), next, row.version + 1);
    return;
  }
  await saveEdit(ctx, row, next, action);
}
export async function leadCommands(ctx: Context, b: Book, cmd: Command) {
  const { db } = ctx;
  switch (cmd.op) {
    case "add":
      return await addLeads(ctx, b, cmd.entries, cmd.csv);
    case "edit":
      return await edit(ctx, b, cmd);
    case "bulk": {
      leadership(ctx);
      uniqueRefs(cmd.rows);
      for (const ref of cmd.rows) await edit(ctx, b, { op: "edit", ...ref, choices: cmd.patch }, "Bulk edit");
      return;
    }
    case "clearance": {
      leadership(ctx);
      const row = rowAt(b, cmd.id, cmd.version);
      available(row);
      check(
        !row.research.client &&
          !row.research.openConversation &&
          !row.research.excluded &&
          !row.research.pausedPool,
        "Resolve exclusions in the source register before certification.",
      );
      if (cmd.releaseHold) approver(ctx);
      const fields = editable(row);
      fields.research = {
        ...row.research,
        ledgerCheckedOn: ctx.today,
        ...(cmd.releaseHold ? { conflict: "", priorHold: "", otherCampaign: false } : {}),
      };
      await saveEdit(ctx, row, fields, "Clearance");
      await audit(
        ctx,
        row.id,
        "Clearance evidence",
        null,
        { reference: cmd.reason, holdReleased: cmd.releaseHold },
        row.version + 1,
      );
      return;
    }
    case "contact": {
      const row = rowAt(b, cmd.id, cmd.version);
      available(row);
      check(canEdit(ctx.actor, row), "This company belongs to another PM.", 403);
      check(!row.contact && !row.approval, "Resolve the earlier contact or approval first.");
      const person = contactSchema.parse(cmd.contact);
      check(domainsOf(row).includes(person.employer), "Check the employer against the company domains.");
      const keys = suppressionKeys(ctx.env.key, { ...row, contact: person }).map((k) => k.digest);
      check(
        !(await db`select 1 from suppression where digest=any(${keys}::text[])`).length,
        "Permanent suppression cannot be overridden.",
      );
      await addContact(ctx, row.id, person);
      if (row.stage === "Bounced" || row.stage === "Closed") {
        leadership(ctx);
        await db`update companies set stage='Review',reason='' where mecg_id=${row.id}`;
      }
      await touch(ctx, row);
      await audit(ctx, row.id, "New contact", null, { status: "unverified" }, row.version + 1);
      return;
    }
    case "closeContact": {
      leadership(ctx);
      const row = rowAt(b, cmd.id, cmd.version);
      available(row);
      check(row.contactId, "There is no open contact.");
      check(!row.respondedAt, "Close the conversation with the VP before replacing this contact.");
      await revoke(ctx, row, cmd.reason);
      await db`update contacts set closed_at=${ctx.now} where id=${row.contactId} and closed_at is null`;
      await db`update companies set stage='Closed',reason=${cmd.reason} where mecg_id=${row.id}`;
      await touch(ctx, row);
      await audit(
        ctx,
        row.id,
        "Close contact",
        { id: row.contactId },
        { reason: cmd.reason },
        row.version + 1,
      );
      return;
    }
    case "cut": {
      leadership(ctx);
      const row = rowAt(b, cmd.id, cmd.version);
      available(row);
      check(
        ["Review", "Approved", "Closed", "Bounced"].includes(row.stage),
        "Only a review candidate can be cut.",
      );
      await saveEdit(ctx, row, { ...editable(row), reason: cmd.reason, stage: "Cut" }, "Cut");
      return;
    }
    case "suppress": {
      leadership(ctx);
      const row = rowAt(b, cmd.id, cmd.version);
      await revoke(ctx, row, "Permanent suppression");
      await persistSuppression(ctx, row, "Never contact");
      await db`update companies set stage='Opted out',reason='Permanent suppression' where mecg_id=${row.id}`;
      if (row.apolloId) await job(db, "suppress", row.id, "suppress:" + row.id, { contact: row.apolloId });
      await touch(ctx, row);
      await audit(ctx, row.id, "Permanent suppression", null, { reason: cmd.reason }, row.version + 1);
      return;
    }
    default:
      check(false, "Unsupported lead operation.");
  }
}
