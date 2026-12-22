import { check, preparationConfirmed, type Row } from "./contract.ts";
import { object, str, num, type ApiObject, type Apollo, type Credits } from "./apollo.ts";
import {
  asJson,
  audit,
  book,
  digest,
  getPreview,
  getSettings,
  rowAt,
  suppressionKeys,
  persistSuppression,
  type Context,
} from "./database.ts";
import { agent, trustedRecipient } from "./pull.ts";
import { applyEvent, eventFor, campaignStatus, risk, statusCode } from "./events.ts";
import { lookupStage } from "./vocabulary.ts";
import {
  titleRule,
  titleMatch,
  isExecutive,
  domainsOf,
  lookupReady,
  verified,
  sponsorOrder,
} from "./targeting.ts";
import { canonical, contactSchema, type Contact, type Policy } from "./policy.ts";
import { localClock, sendWindow } from "./schedule.ts";
import { checkContract, type SequenceContract } from "./sequence.ts";
import type { Runtime } from "./database.ts";

export type Job = { id: string; kind: string; company: string | null; payload: ApiObject; attempts: number };
export function demandConnection(env: Runtime, api: Apollo) {
  check(
    env.connected && env.binding && env.binding === digest(api.settings) && env.test === api.settings.test,
    "The worker and approved Apollo bindings differ.",
  );
}
const holdReason = "Return to the review queue to resolve missing evidence.";
// The search terms travel in the request URL, so send a targeted list instead
// of every phrasing. titleMatch decides which results count.
export function lookupTitles(staff: number, p: Policy) {
  const rule = titleRule(staff, p);
  if (!rule.functions.length) return rule.roles;
  const has = (role: string) => rule.roles.includes(role);
  const levels = rule.roles.filter(
    (r) =>
      !isExecutive(r) &&
      !(r === "vice president" && has("VP")) &&
      !(r === "senior manager" && has("manager")),
  );
  const phrases = (role: string, f: string) => {
    if (role.endsWith("manager")) return [role.replace(/manager$/, f + " manager")];
    return role === "director" ? [role + " of " + f, f + " " + role] : [role + " of " + f];
  };
  return [
    ...rule.roles.filter(isExecutive),
    ...levels.flatMap((role) => rule.functions.flatMap((f) => phrases(role, f))),
  ];
}
export function verifiedPerson(result: ApiObject, row: Row, staff: number, asOf: string, p: Policy): Contact {
  const org = object(result.organization);
  const address = str(result.email).trim().toLowerCase();
  const same = row.contact?.address === address;
  const person = contactSchema.parse({
    first: str(result.first_name),
    last: str(result.last_name),
    title: str(result.title),
    address,
    employer: str(org.primary_domain),
    zone: same ? row.contact?.zone : row.choices.timeZone || row.contact?.zone,
    alumReference: same ? row.contact?.alumReference : "",
    apolloPersonId: str(result.id),
    status: "verified",
    apolloStaff: staff,
    verifiedOn: asOf,
  });
  check(
    !risk(result) &&
      verified(person, domainsOf(row), asOf, p) &&
      (!num(org.estimated_num_employees) || num(org.estimated_num_employees) === staff),
    "The match is not a verified decision-maker at this employer.",
  );
  return person;
}
async function lookupAllowed(ctx: Context, job: Job) {
  const b = await book(ctx);
  const row = rowAt(b, job.company!, Number(job.payload.version));
  const result = b.results.get(row.id);
  check(
    b.approverIds.includes(String(job.payload.by)) &&
      b.guard.sampleComplete &&
      lookupReady(result?.gate) &&
      !result?.verified &&
      (row.screen?.digest ?? null) === (job.payload.register ?? null) &&
      lookupStage(row) &&
      !row.approval &&
      !row.apolloId &&
      !row.suppressed,
    holdReason,
  );
  check(
    !b.config.killRequested || (b.config.killConfirmed && b.config.release),
    "Resolve the emergency stop before new lookups.",
  );
  check(!!row.contact?.zone || !!row.choices.timeZone, "Choose the office time zone.");
  return { row, policy: b.config.policy };
}
export function creditDiff(before: Credits, after: Credits) {
  if (
    before.cycle !== after.cycle ||
    before.consumed === null ||
    after.consumed === null ||
    after.consumed < before.consumed
  )
    return null;
  return after.consumed - before.consumed;
}
export async function enrich(env: Runtime, api: Apollo, task: Job) {
  const { row, policy } = await agent(env, (ctx) => lookupAllowed(ctx, task));
  const ceiling = api.settings.maxOrgCredits + api.settings.maxPersonCredits;
  const before = await api.credits();
  check(
    before.remaining !== null && before.consumed !== null && before.remaining >= ceiling,
    "Confirm credits before looking up a company.",
  );
  // Reserve worst-case credits for every attempt. Uncertain writes consume
  // their reservation until the board reconciles them against the vendor log.
  await agent(
    env,
    async (ctx) => {
      await lookupAllowed(ctx, task);
      const [sum] =
        await ctx.db`select coalesce(sum((payload->>'reserved')::int),0)::int as reserved from jobs
      where kind='enrich' and payload->>'group'=${str(task.payload.group)}`;
      check(
        Number(sum.reserved) + ceiling <= Number(task.payload.limit),
        "The lookup batch reached its authorized credit ceiling.",
      );
      await ctx.db`update jobs set payload=payload||${asJson(ctx.db, { reserved: ceiling })} where id=${task.id}`;
    },
    true,
  );
  const org = await api.organization(row.domain);
  const staff = num(org.estimated_num_employees);
  const domain = canonical(str(org.primary_domain)),
    parent = canonical(
      str(object(org.ultimate_parent_organization).primary_domain) ||
        str(object(org.owned_by_organization).primary_domain),
    );
  check(
    str(org.id) &&
      domain &&
      domainsOf(row).includes(domain) &&
      (!parent || domainsOf(row).includes(parent)) &&
      staff !== null &&
      staff >= 0 &&
      Number.isInteger(staff),
    "Resolve the Apollo parent and headcount before any person lookup.",
  );
  const company = { id: str(org.id), domain, staff };
  async function finishLookup(outcome: string, person?: Contact) {
    const after = await api.credits();
    const used = creditDiff(before, after);
    check(used !== null && used <= ceiling, "Reconcile this credit change before continuing.");
    await agent(
      env,
      async (ctx) => {
        const { row: current } = await lookupAllowed(ctx, task);
        const { db } = ctx;
        if (person) {
          const keys = suppressionKeys(env.key, { ...current, contact: person }).map((k) => k.digest);
          check(
            !(await db`select 1 from suppression where digest=any(${keys}::text[])`).length,
            "Suppressed company or address.",
          );
          if (current.contact) {
            check(
              current.contact.address === person.address,
              "Close the existing contact before replacing it.",
            );
            await db`update contacts set person=${asJson(db, person)} where id=${current.contactId} and closed_at is null`;
          } else {
            check(
              !(await db`select 1 from contacts where address=${person.address}`).length,
              "Resolve a prior contact before using that address.",
            );
            await db`insert into contacts(mecg_id,address,person) values(${row.id},${person.address},${asJson(db, person)})`;
          }
        }
        const record = { ...company, checked: ctx.today, outcome };
        await db`update companies set apollo_org=${asJson(db, record)},
        stage=case when ${!!person} then 'Review' else stage end,
        reason=case when ${!!person} then '' else ${outcome} end,version=version+1,updated_at=${ctx.now} where mecg_id=${row.id}`;
        await db`update jobs set payload=payload||${asJson(db, { observedAccountDelta: used })} where id=${task.id}`;
        await audit(
          ctx,
          row.id,
          person ? "Apollo verified a contact" : "Apollo lookup",
          null,
          { staff, outcome, observedAccountDelta: used, group: task.payload.group },
          row.version + 1,
        );
      },
      true,
    );
  }
  if (staff < 10) return finishLookup("Fewer than 10 employees. No person lookup.");
  const previous = new Set(
    await agent(env, async ({ db }) =>
      (
        await db`select person->>'apolloPersonId' as id from contacts
    where mecg_id=${row.id} and closed_at is not null`
      )
        .map((r) => r.id)
        .filter(Boolean),
    ),
  );
  const people = await api.people(domain, lookupTitles(staff, policy));
  const matches = people.filter(
    (c) =>
      c.has_email === true &&
      str(c.id) &&
      !previous.has(c.id) &&
      titleMatch(str(c.title), staff, policy) &&
      (!row.contact ||
        (str(c.first_name).toLowerCase() === row.contact.first.toLowerCase() &&
          str(c.title).toLowerCase() === row.contact.title.toLowerCase())),
  );
  // A known alum or warm introduction is kept on the active contact. Never
  // infer an alumni relationship from the company's location or a last name.
  matches.sort(
    (a, b) =>
      sponsorOrder(str(a.title), row, policy) - sponsorOrder(str(b.title), row, policy) ||
      str(a.id).localeCompare(str(b.id)),
  );
  const preferred = matches.find((c) => c.id === row.contact?.apolloPersonId) ?? matches[0];
  if (!preferred) return finishLookup("No new contact matches the size and title rules.");
  await agent(env, (ctx) => lookupAllowed(ctx, task));
  const match = await api.match(str(preferred.id));
  check(
    match.id === preferred.id && (!match.organization_id || match.organization_id === org.id),
    "Apollo returned a different person or employer.",
  );
  if (match.email_unsubscribed === true) {
    // Apply a withdrawal before the credit check. A stale edit or an outage
    // on the billing endpoint must never erase this provider decision.
    const email = contactSchema.shape.address.safeParse(match.email);
    await agent(
      env,
      async (ctx) => {
        await persistSuppression(ctx, row, "Opt-out during lookup", email.success ? email.data : undefined);
        const current = (await book(ctx)).byId.get(row.id);
        if (current) await applyEvent(ctx, current, eventFor(current, "opt_out", "lookup:" + task.id, null));
      },
      true,
    );
    const used = creditDiff(before, await api.credits());
    check(used !== null && used <= ceiling, "Reconcile this credit change before continuing.");
    await agent(
      env,
      async ({ db }) => {
        await db`update jobs set payload=payload||${asJson(db, { observedAccountDelta: used })} where id=${task.id}`;
      },
      true,
    );
    return;
  }
  if (risk(match) || !match.email) return finishLookup("No verified work address. No enrollment.");
  if (row.contact && str(match.email).toLowerCase() !== row.contact.address)
    return finishLookup("The result differs from the manual contact. Check the introduction.");
  const person = verifiedPerson(match, row, staff, env.now().toISOString().slice(0, 10), policy);
  await finishLookup("Verified work address and role.", person);
}
export function contactBody(row: Row, variables: Record<string, string>, api: Apollo) {
  const c = row.contact!;
  return {
    first_name: c.first,
    last_name: c.last,
    title: c.title,
    organization_name: row.name,
    email: c.address,
    website_url: row.research.website,
    label_names: [...new Set([...api.settings.labelNames, "Tier " + variables.tier])],
    typed_custom_fields: Object.fromEntries(
      Object.entries(api.settings.fields).map(([name, key]) => [key, variables[name]]),
    ),
  };
}
export function fieldsMatch(contact: ApiObject, body: ReturnType<typeof contactBody>) {
  const fields = object(contact.typed_custom_fields);
  return (
    str(contact.email).toLowerCase() === body.email &&
    contact.first_name === body.first_name &&
    contact.last_name === body.last_name &&
    contact.title === body.title &&
    Object.entries(body.typed_custom_fields).every(([key, value]) => str(fields[key]) === value)
  );
}
async function authorized(
  ctx: Context,
  task: Job,
  api: Apollo,
  contract: SequenceContract,
  existing = false,
) {
  const b = await book(ctx);
  const row = rowAt(b, task.company!);
  check(
    !ctx.env.test &&
      !b.guard.blockers.length &&
      b.config.providerManifest === ctx.env.binding &&
      b.config.sender &&
      row.stage === "Approved" &&
      row.approval &&
      preparationConfirmed(row.approval, api.settings.senderApproverId) &&
      api.settings.senderApproverId === b.config.delivery?.senderApproverId &&
      row.approval.id === task.payload.approval &&
      row.contactId &&
      row.contact &&
      row.packet &&
      !row.packet.synthetic &&
      !row.suppressed,
    "No live authorization for this company.",
  );
  check(
    !row.enrollment ||
      (existing &&
        row.enrollment.status === "reserved" &&
        row.enrollment.sequenceId === api.settings.sequence),
    "An enrollment already exists.",
  );
  const { mail, hash } = getPreview(ctx, b, existing ? { ...row, enrollment: null } : row);
  check(
    !mail.problems.length &&
      hash === task.payload.digest &&
      hash === row.approval.digest &&
      mail.cases.length === api.settings.casesPerTemplate,
    "The approved content or case template changed.",
  );
  checkContract(
    api.settings,
    contract,
    b.config.sender,
    row.contact.zone,
    b.config.wave,
    b.config.followUpDay,
  );
  check(
    // Enrollment opens a manual task, so it may run before 8 am and leave
    // time to attach the packet. Delivery has its own window check.
    localClock(ctx.now, row.contact.zone).day === b.config.wave &&
      sendWindow(ctx.now, row.contact.zone, b.config.wave) !== "closed",
    "Outside this company’s approved local delivery window.",
  );
  check(
    b.config.delivery &&
      b.config.delivery.other === contract.scheduledTraffic &&
      b.config.delivery.limit === api.settings.contactLimit &&
      b.guard.plan.available >= 0,
    "The remaining mailbox capacity is too small.",
  );
  if (b.guard.plan.days[0].booked >= 3) {
    const [stats] =
      await ctx.db`select count(*)::int as decisions,count(distinct (select string_agg(value,',' order by value) from jsonb_array_elements_text(a.snapshot->'cases')))::int as combinations
      from approvals a join companies c using(mecg_id) where a.revoked_at is null and c.stage in ('Approved','Enrolled','Paused')
      and a.snapshot#>>'{messages,0,day}'=${b.config.wave}`;
    check(stats.decisions < 3 || stats.combinations > 1, "The full wave repeats a single case combination.");
  }
  return { row, mail };
}
export async function enroll(env: Runtime, api: Apollo, task: Job, contract: SequenceContract) {
  // No network request (including contact search) until exact consent is
  // present. The test runtime has no path to a real enrollment.
  demandConnection(env, api);
  const { row, mail } = await agent(env, (ctx) => authorized(ctx, task, api, contract));
  trustedRecipient(row, null);
  const campaign = await api.preflight(mail.from);
  check(campaign.active === true, "The approved sequence is not active.");
  check(
    contract.verifiedSequenceUpdatedAt &&
      Date.parse(str(campaign.updated_at)) === Date.parse(contract.verifiedSequenceUpdatedAt),
    "The Apollo sequence changed. Repeat the exact-message review.",
  );
  const duplicates = (await api.contacts(row.contact!.address)).filter(
    (c) => str(c.email).toLowerCase() === row.contact!.address,
  );
  check(
    !duplicates.length ||
      (duplicates.length === 1 && duplicates[0].id === row.apolloId && !risk(duplicates[0])),
    "Resolve the existing Apollo contact or campaign before enrollment.",
  );
  const body = contactBody(row, mail.variables, api);
  await agent(
    env,
    async (ctx) => {
      await authorized(ctx, task, api, contract);
      await ctx.db`insert into enrollments(mecg_id,contact_id,sequence_id,approval_id,status,created_at)
      values(${row.id},${row.contactId},${api.settings.sequence},${row.approval!.id},'reserved',${ctx.now})`;
    },
    true,
  );
  const remote = await api.saveContact(body, row.apolloId ?? undefined);
  const contact = str(remote.id),
    account = str(remote.account_id);
  check(
    contact && account && fieldsMatch(remote, body) && !risk(remote) && !campaignStatus(remote, api.settings),
    "Verify the Apollo contact fields or campaign conflict.",
  );
  await agent(
    env,
    async (ctx) => {
      await authorized(ctx, task, api, contract, true);
      await ctx.db`update contacts set apollo_contact_id=${contact} where id=${row.contactId}`;
      await ctx.db`update companies set apollo_account_id=${account} where mecg_id=${row.id}`;
    },
    true,
  );
  const confirmed = await api.contact(contact);
  check(
    !risk(confirmed) &&
      fieldsMatch(confirmed, body) &&
      !campaignStatus(confirmed, api.settings) &&
      confirmed.account_id === account,
    "Apollo did not confirm the approved contact.",
  );
  await agent(env, (ctx) => authorized(ctx, task, api, contract, true));
  await api.enroll(contact);
  const status = campaignStatus(await api.contact(contact), api.settings);
  check(
    status &&
      ["active", "paused"].includes(statusCode(status.status)) &&
      status.send_email_from_email_account_id === api.settings.mailbox,
    "Enrollment status is uncertain. Reconcile it without replaying the write.",
  );
  await agent(
    env,
    async (ctx) => {
      const { db } = ctx;
      const cfg = await getSettings(db);
      check(!cfg.frozen, "Enrollment paused during sync. Reconcile immediately.");
      await db`update enrollments set status=${statusCode(status.status)},provider_id=${str(status.id)},step=1 where contact_id=${row.contactId} and sequence_id=${api.settings.sequence}`;
      await db`update companies set stage=${statusCode(status.status) === "paused" ? "Paused" : "Enrolled"},version=version+1,updated_at=${ctx.now} where mecg_id=${row.id} and stage='Approved'`;
      await db`insert into dispatches(approval_id,mecg_id,state,updated_at) values(${row.approval!.id},${row.id},'drafting',${ctx.now}) on conflict do nothing`;
      await audit(
        ctx,
        row.id,
        "Apollo enrollment confirmed",
        null,
        { approval: row.approval!.id, sequence: api.settings.sequence, step: 1 },
        row.version + 1,
      );
    },
    true,
  );
}
