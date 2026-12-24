import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type postgres from "postgres";
import {
  check,
  Refused,
  type Person,
  type Row,
  type Config,
  type Workspace,
  type CompanyView,
  type SyncRun,
  type Timeline,
  type History,
  type SavedView,
  type SummaryRow,
} from "./contract.ts";
import { rank, domainsOf, sponsorPlan, type Result } from "./targeting.ts";
import { preview, type Preview } from "./mail.ts";
import { cases } from "./cases.ts";
import { family, isoDay, initialPolicy, type Actor } from "./policy.ts";
import { responseWindow } from "./response.ts";
import { deliveryPlan, restartDay } from "./schedule.ts";

export type Tx = postgres.TransactionSql;
export type Runtime = {
  sql: postgres.Sql;
  key: string;
  test: boolean;
  binding: string | null;
  now: () => Date;
  connected: boolean;
};
export type Identity = { id: string; email: string };
export type Context = { db: Tx; env: Runtime; actor: Actor; now: Date; today: string };
export const stamp = (value: Date | string | null | undefined) =>
  value ? new Date(value).toISOString() : null;
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  if (value && typeof value === "object")
    return (
      "{" +
      Object.entries(value)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => JSON.stringify(k) + ":" + canonicalJson(v))
        .join(",") +
      "}"
    );
  return JSON.stringify(value) ?? "null";
}
export const digest = (value: unknown) => createHash("sha256").update(canonicalJson(value)).digest("hex");
export const fingerprint = (key: string, kind: string, value: string) =>
  createHmac("sha256", key)
    .update(kind + "\0" + value.trim().toLowerCase())
    .digest("hex");
export function equal(a: string, b: string) {
  return Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));
}
export function asJson(db: Tx, value: unknown) {
  return db.json(JSON.parse(canonicalJson(value)));
}
export async function scoped(db: Tx, id?: string) {
  await db`set local search_path=pg_catalog,mecg_outreach`;
  await db`select set_config('mecg.actor',${id ?? ""},true)`;
}
export async function writer(db: Tx) {
  // One short mutation transaction at a time. Provider I/O never runs here.
  await db`select pg_advisory_xact_lock(137426178,27)`;
}
export function userActor(row: postgres.Row): Person {
  return {
    id: row.id,
    name: row.display_name,
    role: row.role,
    active: row.active,
    approver: row.approver,
    principal: row.principal,
    version: row.revision,
  };
}
export async function withActor<T>(
  env: Runtime,
  user: Identity,
  write: boolean,
  fn: (ctx: Context) => Promise<T>,
): Promise<T> {
  check(
    !!user.id && /^[^@\s]+@umich\.edu$/i.test(user.email),
    "An active university identity is required.",
    403,
  );
  const result = await env.sql.begin(
    write ? "read write" : "isolation level repeatable read read only",
    async (db) => {
      await scoped(db, user.id);
      if (write) await writer(db);
      const [row] = await db`select * from users where id=${user.id} and active`;
      check(
        row && equal(row.email_digest, fingerprint(env.key, "user", user.email)),
        "This workspace is restricted to the outreach team.",
        403,
      );
      const now = env.now();
      return await fn({ db, actor: userActor(row), env, now, today: isoDay(now) });
    },
  );
  return result as T;
}
export async function audit(
  ctx: Context,
  company: string | null,
  action: string,
  before: unknown,
  after: unknown,
  revision?: number,
) {
  const { db, actor, now } = ctx;
  await db`insert into audit_log(mecg_id,actor_id,actor_name,action,before_value,after_value,revision,created_at)
    values(${company},${actor.id || null},${actor.name},${action},${asJson(db, before)},${asJson(db, after)},${revision ?? null},${now})`;
}
export async function job(db: Tx, kind: string, id: string | null, key: string, data: unknown = {}) {
  await db`insert into jobs(kind,mecg_id,dedupe_key,payload,available_at) values(${kind},${id},${key},${asJson(db, data)},to_timestamp(0)) on conflict do nothing`;
}
export async function requestEmergency(ctx: Context, key: string) {
  const { db, now } = ctx;
  const [previous] =
    await db`select frozen,kill_requested_at,kill_confirmed_at from settings where id for update`;
  if (previous?.frozen && previous.kill_requested_at && !previous.kill_confirmed_at) return;
  // The same incident may appear on every historical pull, or reoccur
  // after an explicit restart. Never clear a confirmed stop without a job.
  const [old] = await db`select state from jobs where dedupe_key=${"integrity:" + key}`;
  if (previous?.frozen && previous.kill_confirmed_at && old?.state === "done") return;
  await db`update settings set frozen=true,kill_requested_at=${now},kill_confirmed_at=null,updated_at=${now} where id`;
  await db`insert into jobs(kind,dedupe_key,payload,available_at) values('kill',${"integrity:" + key},'{}',to_timestamp(0))
    on conflict(dedupe_key) do update set state='pending',attempts=0,available_at=to_timestamp(0),problem=null where jobs.state<>'leased'`;
  await db`select pg_notify('mecg_outreach_control','kill')`;
}
export async function getSettings(db: Tx): Promise<Config> {
  const [s] = await db`select *,wave::text as wave_date,follow_up_day::text as follow_up_date from settings where id=true`;
  check(s, "Outreach needs its private setup before use.", 503);
  return {
    register: s.register_summary,
    registerConfirmation: s.register_confirmation,
    version: s.revision,
    policy: s.policy,
    sender: s.sender,
    wave: s.wave_date,
    followUpDay: s.follow_up_date ?? restartDay,
    returnOffset: s.return_offset ?? "next_business_day",
    frozen: s.frozen,
    killRequested: stamp(s.kill_requested_at),
    killConfirmed: stamp(s.kill_confirmed_at),
    syncRequested: stamp(s.sync_requested_at),
    sample: s.spot_check,
    release: s.release,
    providerManifest: s.provider_manifest?.digest ?? null,
    delivery: s.provider_manifest?.delivery ?? null,
  };
}
export function suppressionKeys(key: string, c: Pick<Row, "parent" | "domain" | "aliases" | "contact">) {
  const pairs = domainsOf(c).flatMap((d) => [
    ["domain", d],
    ["parent", d],
  ]);
  if (c.contact) pairs.push(["address", c.contact.address]);
  return pairs.map(([kind, v]) => ({ kind, digest: fingerprint(key, kind, v) }));
}
// Keep only keyed fingerprints, including when a lookup discovers an opt-out
// before there is a contact to store. These survive normal record expiry.
export async function persistSuppression(ctx: Context, row: Row, reason: string, additionalAddress?: string) {
  const { db, env, now } = ctx;
  const blocks = suppressionKeys(env.key, row);
  if (additionalAddress && additionalAddress !== row.contact?.address)
    blocks.push({ kind: "address", digest: fingerprint(env.key, "address", additionalAddress) });
  for (const block of blocks)
    await db`insert into suppression(digest,kind,reason,created_at) values(${block.digest},${block.kind},${reason},${now}) on conflict do nothing`;
}
export function registerKeys(key: string, c: Pick<Row, "parent" | "domain" | "aliases">) {
  const keys = new Set<string>();
  for (const d of domainsOf(c)) {
    const parts = d.split(".");
    for (let i = 0; i < parts.length - 1; i++) keys.add(family(parts.slice(i).join(".")));
  }
  return [...keys].map((d) => fingerprint(key, "company-register", d));
}
export type RegisterHit = NonNullable<Row["screen"]>["hit"];
export function registerMatch(
  key: string,
  c: Pick<Row, "parent" | "domain" | "aliases">,
  rules: Map<string, Set<string>>,
): RegisterHit {
  const entries = registerKeys(key, c).map((hash) => rules.get(hash));
  for (const kind of ["client", "conversation", "campaign"] as const)
    if (entries.some((k) => k?.has(kind))) return kind;
  return null;
}
export async function getRows(ctx: Context): Promise<Row[]> {
  const db = ctx.db;
  const [records, blocks, entries, settings] = await Promise.all([
    db`select c.*,c.retain_until::text expiry,ct.id as cid,ct.person,ct.apollo_contact_id,ct.apollo_status,pr.details,
        m.manifest,m.id as packet_id,e.id as eid,e.status as estate,e.next_at,e.step,e.out_of_office,e.sequence_id,
        a.id as aid,a.actor_name,a.digest as signed_digest,a.created_at as approved_at,
        case when a.snapshot->>'senderApproverId'=a.actor_id::text then a.actor_id::text end as sender_approver,
        (select count(*)::int from confirmations cf where cf.approval_id=a.id) as confirmations,
        d.state as dstate,d.requested_at,d.sent_at as dispatched_at,d.problem as dproblem,
        (select display_name from users u where u.id=d.requested_by) as requested_name,
        f.state as fstate,f.send_day::text as fsend_day,f.return_day::text as freturn_day,
        f.return_offset as freturn_offset,f.source as fsource,f.thread_id as fthread_id,
        f.requested_at as frequested_at,f.sent_at as fsent_at,f.problem as fproblem,
        (select display_name from users u where u.id=f.requested_by) as frequested_name
      from companies c left join contacts ct on ct.mecg_id=c.mecg_id and ct.closed_at is null
      left join projects pr on pr.mecg_id=c.mecg_id
      left join lateral (select id,manifest from packets_sent p where p.mecg_id=c.mecg_id order by p.created_at desc,p.id desc limit 1) m on true
      left join lateral (select * from enrollments en where en.mecg_id=c.mecg_id and (ct.id is null or en.contact_id=ct.id) order by en.created_at desc limit 1) e on true
      left join approvals a on a.mecg_id=c.mecg_id and a.revoked_at is null
      left join dispatches d on d.approval_id=a.id
      left join follow_ups f on f.approval_id=a.id
      order by c.created_at desc,c.mecg_id`,
    db`select digest from suppression`,
    db`select digest,kind from company_register`,
    db`select register_summary,register_confirmation from settings where id`,
  ]);
  const register = settings[0]?.register_summary;
  const confirmed = !!register && settings[0]?.register_confirmation?.digest === register.digest;
  const rules = new Map<string, Set<string>>();
  for (const entry of entries) {
    const hits = rules.get(entry.digest) ?? new Set<string>();
    hits.add(entry.kind);
    rules.set(entry.digest, hits);
  }
  const suppression = new Set(blocks.map((b) => b.digest));
  return records.map((c) => {
    const row: Row = {
      id: c.mecg_id,
      name: c.name,
      domain: c.domain,
      parent: c.parent_domain,
      aliases: c.aliases,
      origin: c.origin,
      retainUntil: c.expiry,
      organization: c.apollo_org ?? null,
      research: c.research,
      choices: c.choices,
      stage: c.stage,
      reason: c.reason,
      version: c.version,
      updated: stamp(c.updated_at)!,
      respondedAt: stamp(c.responded_at),
      handledAt: stamp(c.handled_at),
      locks: c.locks,
      contactId: c.cid,
      contact: c.person,
      apolloId: c.apollo_contact_id ?? null,
      accountId: c.apollo_account_id,
      provider: c.apollo_status ?? {},
      provenance: c.provenance,
      project: c.details,
      suppressed: false,
      packet: c.packet_id ? { ...c.manifest, id: c.packet_id } : null,
      enrollment: c.eid
        ? {
            id: c.eid,
            status: c.estate,
            step: c.step,
            nextAt: stamp(c.next_at),
            outOfOffice: c.out_of_office,
            sequenceId: c.sequence_id,
          }
        : null,
      approval: c.aid
        ? {
            id: c.aid,
            actor: c.actor_name,
            digest: c.signed_digest,
            at: stamp(c.approved_at)!,
            confirmations: c.confirmations,
            ...(c.sender_approver ? { senderApproverId: c.sender_approver } : {}),
          }
        : null,
      dispatch: c.dstate
        ? {
            state: c.dstate,
            requestedAt: stamp(c.requested_at),
            requestedBy: c.requested_name ?? null,
            sentAt: stamp(c.dispatched_at),
            problem: c.dproblem,
          }
        : null,
      followUp: c.fstate
        ? {
            state: c.fstate,
            sendDay: c.fsend_day,
            returnDay: c.freturn_day ?? null,
            returnOffset: c.freturn_offset ?? "next_business_day",
            source: c.fsource ?? "wave",
            threadId: c.fthread_id ?? null,
            requestedAt: stamp(c.frequested_at),
            requestedBy: c.frequested_name ?? null,
            sentAt: stamp(c.fsent_at),
            problem: c.fproblem ?? null,
          }
        : null,
    };
    if (register)
      row.screen = {
        hit: registerMatch(ctx.env.key, row, rules),
        confirmed,
        date: register.date,
        digest: register.digest,
      };
    row.suppressed =
      c.stage === "Opted out" ||
      (suppression.size > 0 && suppressionKeys(ctx.env.key, row).some((k) => suppression.has(k.digest)));
    return row;
  });
}
export const testIds = Array.from({ length: 25 }, (_, i) => "T" + (i + 1));
export function sampleDigest(rows: Row[], policy: Config["policy"]) {
  return digest([
    policy,
    rows
      .map((c) => [
        c.id,
        c.name,
        c.parent,
        c.research,
        c.suppressed,
        c.screen,
        (c.organization?.staff ?? c.contact?.apolloStaff ?? Infinity) < 10,
      ])
      .sort(([a], [b]) => String(a).localeCompare(String(b))),
  ]);
}
export function manifestHash(env: Runtime, config: Config) {
  return digest({
    version: "w27-outreach-2.0",
    test: env.test,
    binding: env.binding,
    provider: config.providerManifest,
    policy: config.policy,
    sender: config.sender,
    wave: config.wave,
    followUpDay: config.followUpDay,
    returnOffset: config.returnOffset,
    cases,
  });
}
export async function book(ctx: Context) {
  const { db, env, now } = ctx;
  const [config, rows, users, evidence, commitments] = await Promise.all([
    getSettings(db),
    getRows(ctx),
    db`select * from users order by display_name`,
    db`select * from provider_evidence where expires_at>${now} and checked_at<=${now}`,
    db`select a.id::text id,
         case when m.ord=2 and f.send_day is not null then f.send_day::text else m.msg->>'day' end as day
       from approvals a join companies c using(mecg_id)
       left join follow_ups f on f.approval_id=a.id
       cross join lateral jsonb_array_elements(a.snapshot->'messages') with ordinality as m(msg,ord)
       where a.revoked_at is null and c.stage in ('Approved','Enrolled','Paused')
         and not (m.ord=2 and f.state='skipped')
       union
       select coalesce(en.approval_id::text,e.id),coalesce(e.data->>'localDay',to_char(e.occurred_at at time zone 'America/Detroit','YYYY-MM-DD'))
       from activities e left join enrollments en on en.contact_id=e.contact_id
       where e.kind='sent'`,
  ]);
  const commitmentList = commitments.map((c) => ({ id: c.id, day: c.day }));
  const plan = deliveryPlan(
    config.wave,
    commitmentList,
    config.delivery?.other,
    config.delivery?.limit,
    config.followUpDay,
  );
  const people = users.map(userActor);
  const approverIds = people.filter((u) => u.approver && u.active).map((u) => u.id);
  const approver = people.find((u) => u.approver && u.active);
  const views: SavedView[] = users.find((u) => u.id === ctx.actor.id)?.views ?? [];
  const sampleNeeded = rows.some((r) => r.research.judgment === "model");
  const sampleComplete =
    !sampleNeeded ||
    (!!config.sample &&
      config.sample.digest === sampleDigest(rows, config.policy) &&
      ["pass", "cut"].every(
        (kind) =>
          config.sample!.items.filter(
            (x) => x.kind === kind && x.decision === "agree" && !!x.actor && approverIds.includes(x.actor),
          ).length === 20,
      ));
  const computed = rank(
    rows.map((r) =>
      r.stage === "Cut"
        ? { ...r, research: { ...r.research, excluded: r.reason || "Cut during review" } }
        : r,
    ),
    ctx.today,
    config.policy,
    sampleComplete,
  );
  const results = new Map(computed.map((r) => [r.id, r]));
  const byId = new Map(rows.map((r) => [r.id, r]));
  const manifest = manifestHash(env, config);
  const tests = evidence.filter((t) => t.manifest === manifest).map((t) => String(t.test));
  const missing = testIds.filter((t) => !tests.includes(t));
  const blockers: string[] = [];
  if (env.test) blockers.push("Test workspace. External delivery is disabled.");
  if (!env.connected || !env.binding || config.providerManifest !== env.binding)
    blockers.push("Verify the MECG Apollo account, sequence, mailbox and rules.");
  if (!config.sender?.monitored) blockers.push("Confirm the sender and monitored reply inbox.");
  if (!approver || !people.some((u) => u.principal && u.active))
    blockers.push("Bind both designated signers.");
  const senderConflict =
    !!config.delivery?.senderApproverId &&
    (approver?.id !== config.delivery.senderApproverId ||
      approver.name !== config.sender?.name ||
      config.delivery.senderDigest !== digest(config.sender));
  if (senderConflict) blockers.push("The approver and pinned sending mailbox no longer match.");
  if (!sampleComplete) blockers.push("Finish the random fit review.");
  if (missing.length) blockers.push(`${missing.length} acceptance results still need independent evidence.`);
  if (!config.release || config.release.manifest !== manifest || !approverIds.includes(config.release.by))
    blockers.push("Ayaan’s release sign-off is outstanding.");
  if (config.frozen) blockers.push("Enrollment is paused.");
  return {
    config,
    people,
    views,
    rows,
    byId,
    results,
    approver,
    approverIds,
    senderConflict,
    commitments: commitmentList,
    guard: {
      plan,
      sampleNeeded,
      sampleComplete,
      manifest,
      tests,
      missing,
      blockers,
      connection: env.connected,
    },
  };
}
export type Book = Awaited<ReturnType<typeof book>>;
export function rowAt(b: Book, id: string, version?: number) {
  const r = b.byId.get(id);
  check(r, "Company not found.", 404);
  if (version !== undefined)
    check(r.version === version, "Someone changed this company. Reload it before saving your edits.", 409);
  return r;
}
export function getPreview(ctx: Context, b: Book, row: Row) {
  const result = b.results.get(row.id)!;
  const mail = preview(row, result, {
    policy: b.config.policy,
    sender: b.config.sender,
    approverId: b.approver?.id ?? "",
    approverIds: b.approverIds,
    asOf: ctx.today,
    start: b.config.wave,
    followUpDay: b.config.followUpDay,
    packet: row.packet,
    test: ctx.env.test,
    duplicate:
      !!row.enrollment && ["reserved", "uncertain", "active", "paused"].includes(row.enrollment.status),
  });
  const delivery = b.config.delivery;
  if (
    typeof row.provenance?.priorCompanyName === "string" &&
    row.provenance.priorCompanyName.trim().toLowerCase() === row.name.trim().toLowerCase() &&
    row.provenance.currentCompanyName !== row.name
  )
    mail.problems.push(
      "The company now uses a different name. Check its website and update the draft and packet.",
    );
  if (b.senderConflict) mail.problems.push("Verify this sender and mailbox again before review.");
  if (delivery) {
    if (mail.cases.length !== delivery.slots)
      mail.problems.push(
        "The verified Apollo template uses " +
          delivery.slots +
          " case " +
          (delivery.slots === 1 ? "line" : "lines") +
          ". Match the preview to this template.",
      );
    if (row.contact && !delivery.zones.includes(row.contact.zone))
      mail.problems.push("Verify the contact time zone against the approved Apollo schedule.");
  }
  if (row.stage === "Review" && b.guard.plan.available < 1)
    mail.problems.push("No mailbox capacity remains across all three dates");
  if (!["Review", "Approved"].includes(row.stage))
    mail.problems.push("This company is outside the review queue");
  // Recompute immutable content on every approval, confirmation and dispatch.
  // Exclude volatile status, version and relative rank; include the actual tier.
  const hash = digest({
    manifest: b.guard.manifest,
    senderApproverId: delivery?.senderApproverId ?? null,
    id: row.id,
    company: row.name,
    domain: row.domain,
    parent: row.parent,
    screen: row.screen,
    organization: row.organization,
    aliases: row.aliases,
    retain: row.retainUntil,
    contact: row.contact,
    choices: row.choices,
    research: row.research,
    score: result.factors,
    messages: mail.messages,
    variables: mail.variables,
    pdf: row.packet,
    zone: mail.zone,
    to: mail.to,
    cc: mail.cc,
    bcc: mail.bcc,
    from: mail.from,
    replyTo: mail.replyTo,
  });
  return { mail, hash, result };
}
export async function detail(ctx: Context, b: Book, id: string): Promise<CompanyView> {
  const { db } = ctx,
    row = rowAt(b, id);
  const { mail, hash, result } = getPreview(ctx, b, row);
  const [history, notes, files, activity, old, packets, receipts, approvals] = await Promise.all([
    db`select * from audit_log where mecg_id=${id} order by id desc`,
    db`select n.*,u.display_name from notes n join users u on u.id=n.author where mecg_id=${id} and not removed order by created_at desc`,
    db`select f.id,f.name,f.created_at,u.display_name,octet_length(contents) bytes from files f join users u on u.id=f.author where mecg_id=${id} and not removed order by created_at desc`,
    db`select * from activities where mecg_id=${id} order by coalesce(occurred_at,seen_at) desc`,
    db`select closed_at,person from contacts where mecg_id=${id} and closed_at is not null order by closed_at desc`,
    db`select id,manifest,sent_at from packets_sent where mecg_id=${id} order by created_at desc`,
    db`select id from previews where mecg_id=${id} and revision=${row.version} and digest=${hash} and actor_id=${ctx.actor.id} order by reviewed_at desc limit 1`,
    db`select snapshot from approvals where mecg_id=${id} and revoked_at is null`,
  ]);
  return {
    row,
    result,
    preview: mail,
    sponsorPlan: sponsorPlan(row, ctx.today, b.config.policy),
    digest: hash,
    receipt: receipts[0]?.id ?? null,
    approvedPreview: (approvals[0]?.snapshot ?? null) as Preview | null,
    history: history.map(
      (h) =>
        ({
          id: String(h.id),
          actor: h.actor_name,
          action: h.action,
          time: stamp(h.created_at)!,
          before: h.before_value,
          after: h.after_value,
          revision: h.revision,
          reversible: reversible.includes(h.action),
        }) satisfies History,
    ),
    notes: notes.map((n) => ({
      id: n.id,
      author: n.display_name,
      time: stamp(n.created_at)!,
      text: n.body,
      mentions: n.mentions,
    })),
    files: files.map((f) => ({
      id: f.id,
      name: f.name,
      author: f.display_name,
      time: stamp(f.created_at)!,
      bytes: f.bytes,
    })),
    activities: activity.map(timeline),
    pastContacts: old.map((c) => ({ closed: stamp(c.closed_at)!, person: c.person })),
    packetHistory: packets.map((p) => ({ ...p.manifest, id: p.id, sent: stamp(p.sent_at) })),
  };
}
export const reversible = [
  "Edit",
  "Bulk edit",
  "Stage",
  "Project",
  "Note",
  "File",
  "Cut",
  "Undo edit",
  "Undo project",
  "Undo stage",
  "Resolve reply",
];
export function timeline(a: postgres.Row): Timeline {
  return {
    id: a.id,
    kind: a.kind,
    time: stamp(a.occurred_at ?? a.seen_at)!,
    seen: stamp(a.seen_at)!,
    data: a.data,
  };
}
export function summary(
  r: Row,
  score: Result,
  config: Config,
  receipt: string | null,
  events: Set<string>,
  sentGroup: SummaryRow["sentGroup"],
  response: SummaryRow["response"],
): SummaryRow {
  const {
    id,
    name,
    domain,
    version,
    stage,
    origin,
    updated,
    respondedAt,
    handledAt,
    project,
    enrollment,
    approval,
    dispatch,
    followUp,
  } = r;
  const service = r.research.service;
  return {
    id,
    name,
    domain,
    version,
    stage,
    origin,
    updated,
    respondedAt,
    handledAt,
    project,
    enrollment,
    approval,
    dispatch,
    followUp,
    tier: score.tier,
    score: score.factors.length ? score.score : null,
    service,
    owner: r.choices.owner,
    pm: r.choices.pm,
    reason: r.reason || score.reason,
    rank: score.rank,
    reviewOrder: typeof r.provenance?.reviewOrder === "number" ? r.provenance.reviewOrder : null,
    packet: r.choices.packet ?? (service ? config.policy.services[service].packet : null),
    status: r.provider.emailStatus ?? r.contact?.status ?? "No contact",
    nextAt: r.enrollment?.nextAt ?? null,
    verified: score.verified,
    sent: events.has("sent"),
    response,
    replied: events.has("reply") || events.has("company_reply"),
    bounced: events.has("bounce"),
    called: !!project?.callAt || ["Call booked", "Scoped", "Won"].includes(stage),
    approved: !!r.approval,
    hasPdf: !!r.packet,
    alum: score.alum,
    thread: r.provider.thread ?? null,
    reviewed: receipt,
    outOfOffice: !!r.enrollment?.outOfOffice,
    packetSent: sentGroup?.packet ?? null,
    sentGroup,
  };
}
export async function workspace(ctx: Context, b: Book): Promise<Workspace> {
  const { db, actor } = ctx;
  const [runs, receipts, events, alerts, tasks, packet] = await Promise.all([
    db`select * from sync_runs order by started_at desc limit 30`,
    db`select distinct on (mecg_id) id,mecg_id,revision,digest from previews where actor_id=${actor.id} order by mecg_id,reviewed_at desc`,
    db`select mecg_id,array_agg(distinct kind) kinds,
       min(occurred_at) filter(where kind='sent') as first_send,
       min(occurred_at) filter(where kind in ('reply','company_reply')) as first_reply,
       bool_or(occurred_at is null and kind in ('sent','reply','company_reply')) as missing,
       (select max(started_at) from sync_runs where status='ok' and mode in ('events','full') and finished_at is not null and finished_at<=${ctx.now}) as through
       from activities group by mecg_id`,
    db`select * from alerts where acknowledged_at is null and (audience=${actor.id} or (audience='signers' and ${actor.approver || actor.principal}) or (audience='approver' and ${actor.approver})) order by created_at desc limit 100`,
    db`select * from activities where kind='task' and coalesce(data->>'status','open') not in ('completed','done','cancelled','deleted')`,
    // Preserve the original group even if a later refresh changes the score,
    // service, or contact. A lost opportunity does not itself prove a call.
    db`select distinct on (ev.mecg_id) ev.mecg_id,a.snapshot->>'packet' as packet,
          a.snapshot->'variables'->>'tier' as tier,a.snapshot->'variables'->>'service_line' as service
        from activities ev join enrollments en on en.contact_id=ev.contact_id and ev.mecg_id=en.mecg_id
        join approvals a on a.id=en.approval_id and a.mecg_id=ev.mecg_id
        where ev.kind='sent' order by ev.mecg_id,ev.occurred_at,ev.seen_at,en.created_at`,
  ]);
  const windows = new Map(
    events.map((e) => [
      e.mecg_id,
      responseWindow(e.first_send, e.first_reply, e.missing, e.through, ctx.now),
    ]),
  );
  const ev = new Map(events.map((e) => [e.mecg_id, new Set<string>(e.kinds)])),
    groups = new Map(packet.map((p) => [p.mecg_id, { tier: p.tier, service: p.service, packet: p.packet }]));
  const receiptsByCompany = new Map(receipts.map((p) => [p.mecg_id, p]));
  return {
    actor,
    now: ctx.now.toISOString(),
    test: ctx.env.test,
    config: b.config,
    people: b.people,
    views: b.views,
    guard: b.guard,
    rows: b.rows.map((r) => {
      const receipt = receiptsByCompany.get(r.id);
      const valid = receipt?.revision === r.version && receipt.digest === getPreview(ctx, b, r).hash;
      return summary(
        r,
        b.results.get(r.id)!,
        b.config,
        valid ? receipt!.id : null,
        ev.get(r.id) ?? new Set(),
        groups.get(r.id) ?? null,
        windows.get(r.id),
      );
    }),
    tasks: tasks.map((t) => ({ ...timeline(t), company: t.mecg_id })),
    runs: runs.map(
      (r) =>
        ({
          id: r.id,
          time: stamp(r.started_at)!,
          finished: stamp(r.finished_at),
          mode: r.mode,
          status: r.status,
          pulled: r.pulled,
          pushed: r.pushed,
          failed: r.failed,
          credits: r.credits,
          problem: r.problem,
        }) satisfies SyncRun,
    ),
    alerts: alerts.map((a) => ({ id: a.id, company: a.mecg_id, kind: a.kind, time: stamp(a.created_at)! })),
  };
}
export function conflict(): never {
  throw new Refused("This record changed. Reload before saving.", 409);
}
export function checkCapacity(b: Book, count: number) {
  check(
    b.guard.plan.available >= count,
    "A send or follow-up date would exceed the mailbox limit. Review the calendar in Settings.",
  );
}
export async function initialize(db: Tx) {
  await scoped(db);
  await db`insert into settings(policy) values(${asJson(db, initialPolicy)}) on conflict do nothing`;
  for (const c of cases)
    await db`insert into case_library(id,definition,source_revision) values(${c.id},${asJson(db, c)},'w27-2026-12-21') on conflict do nothing`;
}
