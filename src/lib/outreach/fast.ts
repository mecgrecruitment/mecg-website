import "server-only";
import postgres from "postgres";
import { z } from "zod";
import { cases, emailCases, exampleFor, followUpExample } from "./cases.ts";
import { emailIdea, plainName, screenText, templates, type Sender } from "./mail.ts";
import { initialPolicy, lines, packets, type Line, type Packet } from "./policy.ts";

export const ALLOWED_STAGES = [
  "Review",
  "Approved",
  "Cut",
  "Enrolled",
  "Paused",
  "Replied",
  "Bounced",
  "Opted out",
  "Call booked",
  "Scoped",
  "Won",
  "Lost",
  "Closed",
] as const;

export type OutreachStage = (typeof ALLOWED_STAGES)[number];

export type OutreachCounts = {
  review: number;
  reviewDrafted: number;
  approved: number;
  cut: number;
  active: number;
  total: number;
};

export type OutreachListItem = {
  id: string;
  name: string;
  domain: string;
  stage: OutreachStage;
  version: number;
  reason: string;
  updatedAt: string;
  service: Line | null;
  sector: string;
  fitReason: string;
  michigan: boolean;
  staff: number | null;
  hasDraft: boolean;
  personalLine: string;
  caseIds: string[];
  contactName: string | null;
  contactTitle: string | null;
  contactEmail: string | null;
};

export type OutreachSource = {
  label: string;
  url: string;
  quote: string;
  date: string;
};

export type OutreachEmail = {
  step: number;
  subject: string;
  body: string;
};

export type OutreachCompany = {
  id: string;
  name: string;
  domain: string;
  stage: OutreachStage;
  version: number;
  reason: string;
  updatedAt: string;
  service: Line | null;
  sector: string;
  fitReason: string;
  projectIdea: string;
  measure: string;
  stop: string;
  staff: number | null;
  michigan: boolean;
  personalLine: string;
  caseIds: string[];
  sources: OutreachSource[];
  contact: {
    name: string;
    title: string;
    email: string;
    verified: boolean;
  } | null;
  emails: OutreachEmail[];
  warnings: string[];
};

export type OutreachListResult = {
  items: OutreachListItem[];
  counts: OutreachCounts;
  totalMatching: number;
  page: number;
  limit: number;
  actorAuthorized: boolean;
};

export class OutreachError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

let sqlInstance: postgres.Sql | null = null;

function getSql(): postgres.Sql {
  if (sqlInstance) return sqlInstance;
  const raw = process.env.MECG_OUTREACH_WEB_DATABASE_URL?.trim();
  if (!raw) {
    throw new OutreachError(
      "MECG_OUTREACH_WEB_DATABASE_URL is not configured in this environment.",
      503,
    );
  }
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new OutreachError("MECG_OUTREACH_WEB_DATABASE_URL is not a valid Postgres URL.", 503);
  }
  parsed.search = "";
  parsed.hash = "";
  const ca = process.env.MECG_OUTREACH_DB_CA?.trim();
  sqlInstance = postgres(parsed.href, {
    ssl: ca ? { ca, rejectUnauthorized: true } : "require",
    max: 4,
    idle_timeout: 20,
    connect_timeout: 8,
    prepare: false,
    onnotice: () => {},
    connection: {
      application_name: "mecg_outreach_web_fast",
      statement_timeout: 15000,
    },
  });
  return sqlInstance;
}

async function withFastDb<T>(
  actorId: string,
  write: boolean,
  fn: (db: postgres.TransactionSql) => Promise<T>,
): Promise<T> {
  const sql = getSql();
  const result = await sql.begin(write ? "read write" : "read only", async (db) => {
    await db`set local search_path = pg_catalog, mecg_outreach`;
    await db`select set_config('mecg.actor', ${actorId}, true)`;
    return await fn(db);
  });
  return result as T;
}

const DEFAULT_SENDER: Sender = {
  name: "[sender]",
  title: "[role]",
  email: "mecg@umich.edu",
  replyTo: "mecg@umich.edu",
  monitored: false,
};

const VALID_CASE_IDS = new Set<string>(cases.map((c) => c.id));

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asLine(value: unknown): Line | null {
  return typeof value === "string" && (lines as readonly string[]).includes(value)
    ? (value as Line)
    : null;
}

function asCaseIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const valid = value.filter((v): v is string => typeof v === "string" && VALID_CASE_IDS.has(v));
  return valid.slice(0, 2);
}

// The packet and the examples email 1 shows for this company.
function chosenExamples(research: Record<string, unknown>, choices: Record<string, unknown>) {
  const service = asLine(research.service);
  const picked = packets.find((p) => p === choices.packet) ?? null;
  const packet: Packet = picked ?? (service ? initialPolicy.services[service].packet : packets[0]);
  const match = { sector: asString(research.sector), service };
  const caseIds = emailCases(
    {
      caseIds: asCaseIds(choices.caseIds),
      packet: picked,
      personalAuthor: asString(choices.personalAuthor),
    },
    packet,
    match,
  );
  return { packet, match, caseIds };
}

function extractSources(
  research: Record<string, unknown>,
  choices: Record<string, unknown>,
): OutreachSource[] {
  const out: OutreachSource[] = [];
  const push = (label: string, raw: unknown) => {
    const obj = asRecord(raw);
    const url = asString(obj.url).trim();
    const quote = asString(obj.quote).trim();
    const date = asString(obj.date).trim();
    if (url || quote) out.push({ label, url, quote, date });
  };
  push("Opening line quote", choices.lineProof);
  push("Project idea quote", choices.ideaProof);
  push("Fit evidence", research.evidence);
  push("Recent activity", research.activity);
  push("Funding", research.funding);
  push("Staff source", research.staffSource);
  return out;
}

function renderEmails(
  companyName: string,
  { packet, match, caseIds: ids }: ReturnType<typeof chosenExamples>,
  personalLine: string,
  firstName: string | null,
  service: Line | null = null,
): OutreachEmail[] {
  const line = service ? initialPolicy.services[service] : null;
  const case1 = exampleFor(ids[0] ?? "gm", packet)?.text ?? "";
  const case2 = ids[1] ? (exampleFor(ids[1], packet)?.text ?? "") : "";
  const case3 = followUpExample(ids, packet, match)?.text ?? "";
  const first = firstName || "[name]";
  const rendered = templates(
    {
      prospect_name: plainName(companyName),
      personal_line: personalLine.trim() || "[Write a 1-sentence opening line]",
      project_idea: "",
      service_line_phrase: line?.phrase || "[choose a service line]",
      service_line_area: line?.area || "[choose a service line]",
      case_line_1: case1,
      case_line_2: case2,
      case_line_3: case3,
    },
    DEFAULT_SENDER,
    first,
  );
  return rendered.map((m, idx) => ({
    step: idx + 1,
    subject: m.subject,
    body: m.body,
  }));
}

// Contacts are saved with separate first and last names.
const fullName = (person: Record<string, unknown>) =>
  [person.first, person.last].map((part) => asString(part).trim()).filter(Boolean).join(" ");

export function mapCompanyDetail(row: postgres.Row): OutreachCompany {
  const research = asRecord(row.research);
  const choices = asRecord(row.choices);
  const person = row.person ? asRecord(row.person) : null;
  const service = asLine(research.service);
  const personalLine = asString(choices.personalLine);
  const projectIdea = asString(research.projectIdea);
  const examples = chosenExamples(research, choices);

  const contact = person || row.contact_address
    ? {
        name: fullName(person ?? {}),
        title: asString(person?.title),
        email: asString(row.contact_address) || asString(person?.address),
        verified: person?.status === "verified",
      }
    : null;

  const warnings: string[] = [];
  if (personalLine.trim()) {
    for (const issue of screenText(personalLine)) warnings.push(`Opening line: ${issue}`);
  }
  if (projectIdea.trim()) {
    for (const issue of screenText(projectIdea)) warnings.push(`Project idea: ${issue}`);
  }

  return {
    id: String(row.mecg_id),
    name: String(row.name),
    domain: String(row.domain),
    stage: String(row.stage) as OutreachStage,
    version: Number(row.version),
    reason: asString(row.reason),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
    service,
    sector: asString(research.sector),
    fitReason: asString(research.reason),
    projectIdea,
    measure: asString(research.measure),
    stop: asString(research.stop),
    staff: asNumber(research.staff),
    michigan: Boolean(research.michigan),
    personalLine,
    caseIds: examples.caseIds,
    sources: extractSources(research, choices),
    contact,
    emails: renderEmails(String(row.name), examples, personalLine, asString(person?.first).trim() || null, service),
    warnings,
  };
}

export const listQuerySchema = z.object({
  view: z.enum(["review", "pipeline"]).default("review"),
  stage: z.string().default("all"),
  service: z.string().default("all"),
  draft: z.enum(["all", "yes", "no"]).default("all"),
  q: z.string().max(120).default(""),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export type ListQuery = z.infer<typeof listQuerySchema>;

export async function listOutreachCompanies(
  actorId: string,
  rawQuery: Partial<ListQuery> = {},
): Promise<OutreachListResult> {
  const query = listQuerySchema.parse(rawQuery);
  const offset = (query.page - 1) * query.limit;
  const search = query.q.trim() ? `%${query.q.trim()}%` : null;
  const serviceFilter =
    query.service !== "all" && (lines as readonly string[]).includes(query.service)
      ? query.service
      : null;

  return withFastDb(actorId, false, async (db) => {
    const [[actorRow], [countsRow]] = await Promise.all([
      db`select id, role from users where id = ${actorId} and active limit 1`,
      db`
        select
          count(*)::int as total,
          count(*) filter (where stage = 'Review')::int as review,
          count(*) filter (where stage = 'Review' and coalesce(nullif(trim(choices->>'personalLine'), ''), '') <> '')::int as review_drafted,
          count(*) filter (where stage = 'Approved')::int as approved,
          count(*) filter (where stage = 'Cut')::int as cut,
          count(*) filter (where stage not in ('Review', 'Approved', 'Cut'))::int as active
        from companies
      `,
    ]);

    const counts: OutreachCounts = {
      total: Number(countsRow?.total ?? 0),
      review: Number(countsRow?.review ?? 0),
      reviewDrafted: Number(countsRow?.review_drafted ?? 0),
      approved: Number(countsRow?.approved ?? 0),
      cut: Number(countsRow?.cut ?? 0),
      active: Number(countsRow?.active ?? 0),
    };

    const stageMode =
      query.view === "review"
        ? "Review"
        : query.stage === "all"
          ? null
          : query.stage === "active"
            ? "__ACTIVE__"
            : query.stage;

    const draftMode = query.draft;

    const rows = await db`
      select
        c.mecg_id,
        c.name,
        c.domain,
        c.stage,
        c.version,
        c.reason,
        c.updated_at,
        c.research->>'service' as service,
        coalesce(c.research->>'sector', '') as sector,
        coalesce(c.research->>'reason', '') as fit_reason,
        coalesce((c.research->>'michigan')::boolean, false) as michigan,
        case when jsonb_typeof(c.research->'staff') = 'number' then (c.research->>'staff')::int else null end as staff,
        coalesce(c.choices->>'personalLine', '') as personal_line,
        c.choices->'caseIds' as case_ids,
        ct.person as contact_person,
        ct.person->>'title' as contact_title,
        ct.address as contact_email,
        count(*) over()::int as total_matching
      from companies c
      left join lateral (
        select address, person
        from contacts
        where mecg_id = c.mecg_id and closed_at is null
        limit 1
      ) ct on true
      where
        (${stageMode}::text is null
          or (${stageMode} = '__ACTIVE__' and c.stage not in ('Review', 'Approved', 'Cut'))
          or (${stageMode} <> '__ACTIVE__' and c.stage = ${stageMode}))
        and (${serviceFilter}::text is null or c.research->>'service' = ${serviceFilter})
        and (${draftMode} = 'all'
          or (${draftMode} = 'yes' and coalesce(nullif(trim(c.choices->>'personalLine'), ''), '') <> '')
          or (${draftMode} = 'no' and coalesce(nullif(trim(c.choices->>'personalLine'), ''), '') = ''))
        and (${search}::text is null
          or c.name ilike ${search}
          or c.domain ilike ${search}
          or coalesce(c.research->>'sector', '') ilike ${search}
          or c.mecg_id ilike ${search})
      order by
        (case when c.stage = 'Approved' then 0 when c.stage = 'Review' then 1 when c.stage = 'Cut' then 3 else 2 end) asc,
        (coalesce(nullif(trim(c.choices->>'personalLine'), ''), '') <> '') desc,
        c.updated_at desc,
        c.name asc
      limit ${query.limit}
      offset ${offset}
    `;

    const totalMatching = rows.length ? Number(rows[0].total_matching ?? 0) : 0;
    const items: OutreachListItem[] = rows.map((r) => {
      const personalLine = asString(r.personal_line);
      return {
        id: String(r.mecg_id),
        name: String(r.name),
        domain: String(r.domain),
        stage: String(r.stage) as OutreachStage,
        version: Number(r.version),
        reason: asString(r.reason),
        updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
        service: asLine(r.service),
        sector: asString(r.sector),
        fitReason: asString(r.fit_reason),
        michigan: Boolean(r.michigan),
        staff: r.staff === null || r.staff === undefined ? null : Number(r.staff),
        hasDraft: personalLine.trim().length > 0,
        personalLine,
        caseIds: asCaseIds(r.case_ids),
        contactName: fullName(asRecord(r.contact_person)) || null,
        contactTitle: r.contact_title ? String(r.contact_title) : null,
        contactEmail: r.contact_email ? String(r.contact_email) : null,
      };
    });

    return {
      items,
      counts,
      totalMatching,
      page: query.page,
      limit: query.limit,
      actorAuthorized: Boolean(actorRow),
    };
  });
}

export async function getOutreachCompany(
  actorId: string,
  id: string,
): Promise<OutreachCompany | null> {
  return withFastDb(actorId, false, async (db) => {
    const [row] = await db`
      select c.*, ct.person, ct.address as contact_address
      from companies c
      left join lateral (
        select address, person
        from contacts
        where mecg_id = c.mecg_id and closed_at is null
        limit 1
      ) ct on true
      where c.mecg_id = ${id}
      limit 1
    `;
    return row ? mapCompanyDetail(row) : null;
  });
}

export const updateCompanySchema = z.object({
  id: z.string().min(1).max(60),
  version: z.number().int().min(1).optional(),
  stage: z.enum(ALLOWED_STAGES).optional(),
  service: z.enum(lines).nullable().optional(),
  personalLine: z.string().max(500).optional(),
  projectIdea: z.string().max(400).optional(),
  reason: z.string().max(500).optional(),
  caseIds: z.array(z.string()).max(2).optional(),
});

export type UpdateCompanyInput = z.infer<typeof updateCompanySchema>;

export async function updateOutreachCompany(
  actorId: string,
  actorName: string,
  rawInput: UpdateCompanyInput,
): Promise<{ company: OutreachCompany; counts: OutreachCounts }> {
  const input = updateCompanySchema.parse(rawInput);

  if (input.stage !== "Cut") {
    if (input.personalLine !== undefined && input.personalLine.trim()) {
      const issues = screenText(input.personalLine);
      if (issues.length) {
        throw new OutreachError(`Opening line: ${issues.join("; ")}`, 400);
      }
    }
    if (input.projectIdea !== undefined && input.projectIdea.trim()) {
      const issues = screenText(input.projectIdea);
      if (issues.length) {
        throw new OutreachError(`Project idea: ${issues.join("; ")}`, 400);
      }
    }
  }

  return withFastDb(actorId, true, async (db) => {
    const [existing] = await db`
      select c.*, ct.person, ct.address as contact_address
      from companies c
      left join lateral (
        select address, person
        from contacts
        where mecg_id = c.mecg_id and closed_at is null
        limit 1
      ) ct on true
      where c.mecg_id = ${input.id}
      for update of c
    `;
    if (!existing) throw new OutreachError("Company not found.", 404);
    if (input.version !== undefined && Number(existing.version) !== input.version) {
      throw new OutreachError("This company was updated elsewhere. Reload and try again.", 409);
    }

    const nextResearch = { ...asRecord(existing.research) };
    const nextChoices = { ...asRecord(existing.choices) };
    const lockSet = new Set<string>(Array.isArray(existing.locks) ? existing.locks : []);

    if (input.service !== undefined) {
      nextResearch.service = input.service;
      nextResearch.judgment = "human";
      lockSet.add("service");
    }
    if (input.projectIdea !== undefined) {
      nextResearch.projectIdea = input.projectIdea.trim().replace(/\.+$/, "");
      lockSet.add("projectIdea");
    }
    if (input.personalLine !== undefined) {
      // Saving an author marks the examples as chosen, so keep the matched pair.
      nextChoices.caseIds = chosenExamples(nextResearch, nextChoices).caseIds;
      nextChoices.personalLine = input.personalLine.trim();
      nextChoices.personalAuthor = actorId;
      lockSet.add("personalLine");
    }
    if (input.caseIds !== undefined) {
      nextChoices.caseIds = asCaseIds(input.caseIds);
    }

    const nextStage = input.stage ?? String(existing.stage);
    const nextReason = input.reason !== undefined ? input.reason.trim() : asString(existing.reason);
    const nextLocks = [...lockSet];

    const [updated] = await db`
      update companies
      set
        stage = ${nextStage},
        reason = ${nextReason},
        research = ${db.json(nextResearch as never)},
        choices = ${db.json(nextChoices as never)},
        locks = ${nextLocks},
        version = version + 1,
        updated_at = now()
      where mecg_id = ${input.id}
      returning *
    `;

    const [countsRow] = await db`
      select
        count(*)::int as total,
        count(*) filter (where stage = 'Review')::int as review,
        count(*) filter (where stage = 'Review' and coalesce(nullif(trim(choices->>'personalLine'), ''), '') <> '')::int as review_drafted,
        count(*) filter (where stage = 'Approved')::int as approved,
        count(*) filter (where stage = 'Cut')::int as cut,
        count(*) filter (where stage not in ('Review', 'Approved', 'Cut'))::int as active
      from companies
    `;

    // Lightweight audit entry (best-effort; never blocks review edits).
    await db`
      insert into audit_log (mecg_id, actor_id, actor_name, action, before_value, after_value, revision, created_at)
      values (
        ${input.id},
        ${actorId},
        ${actorName},
        ${`Updated (${nextStage})`},
        ${db.json({ stage: String(existing.stage), reason: asString(existing.reason) } as never)},
        ${db.json({ stage: nextStage, reason: nextReason } as never)},
        ${Number(updated.version)},
        now()
      )
    `.catch(() => {});

    return {
      company: mapCompanyDetail({ ...updated, person: existing.person, contact_address: existing.contact_address }),
      counts: {
        total: Number(countsRow?.total ?? 0),
        review: Number(countsRow?.review ?? 0),
        reviewDrafted: Number(countsRow?.review_drafted ?? 0),
        approved: Number(countsRow?.approved ?? 0),
        cut: Number(countsRow?.cut ?? 0),
        active: Number(countsRow?.active ?? 0),
      },
    };
  });
}
