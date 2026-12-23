// All names, evidence, labels, dates, activity and roles here are synthetic.
// Domain suffixes are reserved fixtures. No recipients are loaded from a file.
import { randomBytes } from "node:crypto";
import postgres from "postgres";
import { asJson, fingerprint, initialize, scoped, type Runtime } from "../../../src/lib/outreach/database.ts";
import {
  choicesSchema,
  contactSchema,
  researchSchema,
  initialPolicy,
  lines,
  type Contact,
  type Lead,
  type Line,
  type Stage,
} from "../../../src/lib/outreach/policy.ts";
import { generalPacketName, type Sender } from "../../../src/lib/outreach/mail.ts";

export const fixtureDay = "2026-12-22";
export const clockStart = fixtureDay + "T16:00:00.000Z";
export const sender: Sender = {
  name: "Sample Sender",
  title: "VP of Consulting",
  email: ["sender", "example.test"].join("@"),
  replyTo: ["sender", "example.test"].join("@"),
  monitored: true,
};
function testUser(seq: number, role: "admin" | "vp" | "pm", name: string) {
  const id = "10000000-0000-4000-8000-" + String(seq).padStart(12, "0");
  return {
    id,
    email: "test-only-" + id + String.fromCharCode(64) + "umich.edu",
    name,
    role,
    approver: seq === 1,
    principal: seq === 2,
  };
}
export const approver = testUser(1, "admin", "Test approver");
export const owner = testUser(2, "admin", "Test admin");
export const vp = testUser(3, "vp", sender.name);
export const pm = testUser(4, "pm", "Project lead 1");
export const other = testUser(5, "pm", "Project lead 2");
export const team = [approver, owner, vp, pm, other];
const names = [
  "Juniper Robotics",
  "Lakeview Components",
  "Pine Street Systems",
  "Copperline Energy",
  "Beacon Fabrication",
  "Harbor Transit",
  "Cedar Instruments",
  "Northwind Devices",
  "Meadow Logistics",
  "Summit Diagnostics",
  "Bridgeway Circuits",
  "Westfield Assembly",
  "Walnut Data",
  "Parker Freight",
  "Aspen Manufacturing",
  "Riverbend Motion",
  "Hazel Automation",
  "Tamarack Storage",
  "Monroe Materials",
  "Cardinal Networks",
  "Oakline Mobility",
  "Dune Packaging",
  "Elm Instruments",
  "Bayfield Machines",
  "Evergreen Labs",
  "Pioneer Metering",
  "Foxglove Software",
  "Redwing Industries",
  "Hickory Products",
  "Linden Medical",
];
const examples: Record<Line, [string, string, string, string]> = {
  data: [
    "robotics",
    "The assembly team tracks torque readings across three robot cells.",
    "prototype a torque dashboard with an exception view by cell",
    "Count readings with an unknown cell identifier.",
  ],
  operations: [
    "manufacturing",
    "The plant publishes two packaging workflows for replacement components.",
    "map packaging handoffs and compare two possible layouts",
    "Count the transfers required for each layout.",
  ],
  product: [
    "b2b software",
    "The product guide describes a new API for enterprise integrations.",
    "compare two API onboarding paths and prototype a revised flow",
    "Measure setup steps before and after.",
  ],
  automation: [
    "industrial",
    "Operators manually enter each inspection result into an engineering log.",
    "prototype an inspection intake tool that flags incomplete fields",
    "Measure correctly flagged omissions in a labeled sample.",
  ],
  diligence: [
    "medtech",
    "The device catalog lists a mobile monitoring cart for outpatient clinics.",
    "compare the published battery requirements of competing monitoring carts",
    "Check the number of directly comparable specifications.",
  ],
};
export function synthetic(
  i = 0,
  service: Line = (["data", "operations", "product", "automation", "diligence"] as const)[i % lines.length],
): Lead {
  const [sector, quote, projectIdea, measure] = examples[service];
  const id = "sample-" + String(i + 1).padStart(3, "0"),
    domain = id + ".example.test",
    website = "https://" + domain;
  const evidence = { url: website + "/updates", date: "2026-12-09", quote };
  const staff = [155, 70, 1600][i % 3];
  const title = staff < 100 ? "CTO" : staff <= 1000 ? "Director of Engineering" : "Director of Innovation";
  const person = contactSchema.parse({
    first: "Test",
    last: "Recipient",
    title,
    address: ["recipient" + i, domain].join("@"),
    employer: domain,
    zone: "America/Detroit",
    apolloPersonId: "synthetic-person-" + i,
    status: "verified",
    verifiedOn: "2026-12-21",
    apolloStaff: staff,
    alumReference: i % 7 === 0 ? "Synthetic alumni entry" : "",
  });
  return {
    id,
    name: names[i] ?? "Test Company " + String(i + 1),
    domain,
    parent: domain,
    aliases: [],
    origin: "synthetic",
    retainUntil: "2027-05-31",
    suppressed: false,
    contact: person,
    research: researchSchema.parse({
      kind: "company",
      sector,
      service,
      depth: i % 6 === 4 ? "some" : "technical",
      website,
      liveOn: "2026-12-21",
      evidence,
      activity: evidence,
      projectIdea,
      weeks: 8,
      measure,
      stop: "Stop if the public source does not describe comparable inputs.",
      staff,
      staffSource: { url: website + "/about", quote: staff + " people work here.", date: "2026-12-01" },
      funding:
        i % 4 === 0
          ? { url: website + "/updates", date: "2025-10-10", quote: "A synthetic round closed." }
          : {},
      trigger: quote,
      warmReference: i % 5 === 0 ? "Synthetic introduction record" : "",
      ledgerCheckedOn: "2026-12-21",
      judgment: "rules",
      reason: "Synthetic product evidence and an eight-week prototype.",
    }),
    choices: choicesSchema.parse({
      owner: vp.id,
      pm: i % 2 ? other.id : pm.id,
      personalLine: quote,
      lineProof: evidence,
      ideaProof: evidence,
      personalAuthor: approver.id,
    }),
  };
}
export function manual(c: Lead) {
  const contact = c.contact as Contact;
  return {
    name: c.name,
    domain: c.domain,
    contact: {
      first: contact.first,
      last: contact.last,
      title: contact.title,
      address: contact.address,
      employer: contact.employer,
      zone: contact.zone,
      alumReference: "",
    },
  };
}
export function testConnection(username: string) {
  const host = process.env.MECG_TEST_SOCKET;
  if (
    !host?.startsWith("/") ||
    host.includes("..") ||
    process.env.PGDATABASE !== "outreach_test" ||
    process.env.PGHOST !== host
  )
    throw Error("An isolated outreach_test Unix socket is required");
  return postgres({
    host,
    username,
    database: "outreach_test",
    max: 3,
    connect_timeout: 5,
    onnotice: () => {},
  });
}
// Every fixture gets the link and footer settings a configured instance has.
export const linkSettings = {
  MECG_OUTREACH_LINK_KEY: "l".repeat(48),
  MECG_OUTREACH_LINK_ORIGIN: "https://mecg.example.test",
  MECG_OUTREACH_POSTAL_ADDRESS: "100 Example Street, Testville, MI 00000",
};
// Stand-in for Rahil approving an exact file.
export function approvePdf(digest: string) {
  const listed = process.env.MECG_OUTREACH_PACKET_HASHES;
  process.env.MECG_OUTREACH_PACKET_HASHES = listed ? listed + "," + digest : digest;
}
export async function fixture() {
  Object.assign(process.env, linkSettings);
  for (const kind of ["Software", "Strategy"]) approvePdf(loadPdf(kind).manifest.digest);
  const root = testConnection("postgres"),
    web = testConnection("mecg_outreach_web"),
    worker = testConnection("mecg_outreach_worker");
  let now = new Date(clockStart);
  const env: Runtime = {
    key: randomBytes(32).toString("hex"),
    sql: web,
    test: true,
    binding: null,
    connected: false,
    now: () => now,
  };
  const agentEnv = { ...env, sql: worker };
  async function reset(approverName = approver.name) {
    await root.begin(async (db) => {
      await scoped(db);
      await db`truncate table packet_parts,users,settings,companies,case_library,suppression,company_register,provider_evidence,sync_runs,jobs,alerts,audit_log,cron_leases,apollo_requests restart identity cascade`;
      await initialize(db);
      await db`update settings set sender=${asJson(db, sender)}`;
      for (const u of team)
        await db`insert into users(id,display_name,email_digest,role,approver,principal)
        values(${u.id},${u.approver ? approverName : u.name},${fingerprint(env.key, "user", u.email)},${u.role},${u.approver},${u.principal})`;
    });
    now = new Date(clockStart);
  }
  async function seed(c: Lead, stage: Stage = "Review", pdf?: Uint8Array) {
    await root.begin(async (db) => {
      await scoped(db);
      await db`insert into companies(mecg_id,name,domain,parent_domain,aliases,origin,retain_until,research,choices,stage,created_at,updated_at,automatic_at,automatic_address,automatic_signer)
        values(${c.id},${c.name},${c.domain},${c.parent},${c.aliases},'synthetic',${c.retainUntil},${asJson(db, c.research)},${asJson(db, c.choices)},${stage},${now},${now},${now},${c.contact?.address.toLowerCase() ?? null},(select id from users where id=${vp.id}))`;
      if (c.contact)
        await db`insert into contacts(mecg_id,address,person) values(${c.id},${c.contact.address},${asJson(db, c.contact)})`;
      if (pdf) {
        const packet = initialPolicy.services[c.research.service!].packet;
        const { createHash } = await import("node:crypto");
        const digest = createHash("sha256").update(pdf).digest("hex");
        approvePdf(digest);
        const manifest = {
          name: generalPacketName(packet, vp.name),
          packet,
          signer: { name: vp.name, title: sender.title, email: vp.email },
          digest,
          sourceHash: digest,
          pages: 2,
          checked: true,
          synthetic: true,
        };
        await db`insert into packets_sent(mecg_id,pdf,manifest,digest,created_at) values(${c.id},${Buffer.from(pdf)},${asJson(db, manifest)},${digest},${now})`;
      }
    });
  }
  const close = async () => {
    await Promise.all([web.end(), root.end(), worker.end()]);
  };
  return {
    reset,
    seed,
    root,
    env,
    agentEnv,
    close,
    setNow: (d: string) => {
      now = new Date(d);
    },
  };
}

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
export function loadPdf(condition = "Software") {
  const path = process.env.MECG_FIXTURES!;
  const name = readdirSync(path).find((s) => s.includes(condition) && s.endsWith(".pdf"))!;
  return {
    name,
    bytes: readFileSync(join(path, name)),
    manifest: JSON.parse(readFileSync(join(path, name + ".json"), "utf8")),
  };
}
