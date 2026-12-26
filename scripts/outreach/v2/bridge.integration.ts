// Verifies that reviewed fits, AI drafts, and verified contacts from the T3
// SQLite store bridge cleanly into Postgres for Ayaan's approval and Send queue.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { choicesSchema, researchSchema } from "../../../src/lib/outreach/policy.ts";
import { mutate, readCompany } from "../../../src/lib/outreach/workspace.ts";
import { scoped } from "../../../src/lib/outreach/database.ts";
import { bridgeLink } from "./link/bridge.ts";
import { saveDraft } from "./link/drafts.ts";
import { openStore } from "./link/store.ts";
import { approver, fixture, synthetic } from "./synthetic.ts";

test("T3 outreach-link bridge imports fits, drafts, and contacts without overwriting human edits", async (t) => {
  const f = await fixture();
  const root = mkdtempSync(join(homedir(), "scratch/mecg-website/bridge-test-"));
  t.after(async () => {
    rmSync(root, { recursive: true, force: true });
    await f.close();
  });

  await f.reset();
  // Already on the site under another ID, with a domain the research also lists.
  const onSite = { ...synthetic(70), contact: null };
  await f.seed(onSite);
  const folder = join(root, "link");
  const auditPath = join(root, "audit.json");
  const day = "2026-12-21";
  const url = "https://cobalt-data.example/news";
  const quote = "Cobalt Data launched a live telemetry warehouse for 45 manufacturing plants.";

  writeFileSync(
    auditPath,
    JSON.stringify({
      results: [
        {
          id: "w27-9001",
          name: "Cobalt Data",
          domain: "cobalt-data.example",
          parent: "cobalt-data.example",
          aliases: [],
          suppressed: false,
          retainUntil: "2027-12-01",
          contact: null,
          research: researchSchema.parse({
            website: "https://cobalt-data.example/",
            liveOn: day,
            evidence: { url, quote, date: day },
          }),
          choices: choicesSchema.parse({}),
          result: { tier: "H", gate: { status: "hold", issues: [] }, reason: "" },
          provenance: {},
        },
        {
          id: "w27-9002",
          name: "Synthetic Twin",
          domain: onSite.domain,
          parent: onSite.domain,
          aliases: [],
          suppressed: false,
          retainUntil: "2027-12-01",
          contact: null,
          research: researchSchema.parse({ website: "https://" + onSite.domain + "/" }),
          choices: choicesSchema.parse({}),
          result: { tier: "H", gate: { status: "hold", issues: [] }, reason: "" },
          provenance: {},
        },
      ],
      review: ["w27-9001"],
    }),
  );

  const store = openStore(folder, auditPath, () => new Date(day + "T15:00:00Z"));
  t.after(() => store.db.close());
  writeFileSync(
    join(folder, "clients.json"),
    JSON.stringify({ date: day, clients: [], conversations: [], campaigns: [] }),
    { mode: 0o600 },
  );

  store.saveFact("w27-9001", "fit", {
    kind: "company",
    service: "data",
    sector: "b2b software",
    depth: "technical",
    weeks: 10,
    projectIdea: "build a plant telemetry anomaly pipeline",
    measure: "Detect missing plant feeds within 5 minutes",
    stop: "Stop if anomaly alerts already cover all 45 plants",
    reason: "Concrete data engineering scope under 12 weeks",
    judgment: "model",
    evidence: { url, quote, date: day },
    staff: 45,
    staffSource: { url, quote, date: day },
    activity: { url, quote, date: day },
    liveOn: day,
  });

  saveDraft(store, {
    id: "w27-9001",
    personal_line: "I saw Cobalt Data launched a live telemetry warehouse for 45 manufacturing plants.",
    personal_line_url: url,
    personal_line_quote: quote,
    project_idea: "build a plant telemetry anomaly pipeline for 45 manufacturing plants",
    project_idea_url: url,
    project_idea_quote: quote,
  });

  store.saveFact("w27-9001", "contact", {
    staff: 45,
    org: "org-9001",
    person: {
      apolloPersonId: "ap-9001",
      first: "Morgan",
      last: "Rivera",
      title: "Chief Technology Officer",
      address: "morgan@cobalt-data.example",
      status: "verified",
      verifiedOn: day,
      zone: "America/Detroit",
      employer: "cobalt-data.example",
      alumReference: "",
    },
    note: "Apollo verified",
    checked: day,
  });

  store.saveFact("w27-9002", "fit", { kind: "company" });

  // Dry run changes nothing.
  const dry = await bridgeLink(f.agentEnv, store, false);
  assert.equal(dry.created, 1);
  assert.equal(dry.contactsAdded, 1);
  assert.equal(dry.skippedDuplicate, 1);
  assert.equal(dry.committed, false);

  // Apply commits company, draft (including GM case), and contact.
  const applied = await bridgeLink(f.agentEnv, store, true);
  assert.equal(applied.created, 1);
  assert.equal(applied.contactsAdded, 1);
  assert.equal(applied.committed, true);

  let detail = await readCompany(f.env, approver, "w27-9001");
  assert.equal(detail.row.stage, "Review");
  // No pair is stored by default. The site matches it to the company.
  assert.deepEqual(detail.row.choices.caseIds, []);
  assert.equal(detail.preview.cases[0], "gm");
  assert.equal(detail.row.choices.personalAuthor, "");
  assert.equal(detail.row.contact?.address, "morgan@cobalt-data.example");
  // A person ID is not a contact ID, so no contact is assumed to exist in Apollo.
  const [contact] = await f.root.begin(async (db) => {
    await scoped(db);
    return db`select apollo_contact_id from contacts where mecg_id='w27-9001'`;
  });
  assert.equal(contact.apollo_contact_id, null);

  // Re-running is idempotent.
  const second = await bridgeLink(f.agentEnv, store, true);
  assert.equal(second.created, 0);
  assert.equal(second.updated, 0);
  assert.equal(second.unchanged, 1);
  assert.equal(second.contactsAdded, 0);

  // A new agent pair replaces the agent pair on the site.
  const swap = (case_ids: string[]) =>
    saveDraft(store, {
      id: "w27-9001",
      personal_line: "I saw Cobalt Data launched a live telemetry warehouse for 45 manufacturing plants.",
      personal_line_url: url,
      personal_line_quote: quote,
      project_idea: "build a plant telemetry anomaly pipeline for 45 manufacturing plants",
      project_idea_url: url,
      project_idea_quote: quote,
      case_ids,
    });
  swap(["gm", "koops"]);
  assert.equal((await bridgeLink(f.agentEnv, store, true)).updated, 1);
  detail = await readCompany(f.env, approver, "w27-9001");
  assert.deepEqual(detail.row.choices.caseIds, ["gm", "koops"]);

  // Human edits by the approver are preserved on subsequent bridge runs.
  await mutate(f.env, approver, {
    op: "edit",
    id: "w27-9001",
    version: detail.row.version,
    choices: {
      personalLine: "Ayaan reviewed this opening for Cobalt Data.",
      caseIds: ["events", "reports"],
    },
  });
  swap(["gm", "scheduling"]);
  const afterHuman = await bridgeLink(f.agentEnv, store, true);
  assert.equal(afterHuman.unchanged, 1);
  const preserved = await readCompany(f.env, approver, "w27-9001");
  assert.equal(preserved.row.choices.personalLine, "Ayaan reviewed this opening for Cobalt Data.");
  assert.equal(preserved.row.choices.personalAuthor, approver.id);
  assert.deepEqual(preserved.row.choices.caseIds, ["events", "reports"]);
});
