// Synthetic rows and a stand-in for Postgres. No network.
import assert from "node:assert/strict";
import { mock, test } from "node:test";

mock.module("server-only", { namedExports: {} });

const key = "synthetic-fingerprint-key-000000000000";
process.env.MECG_OUTREACH_FINGERPRINT_KEY = key;
process.env.MECG_OUTREACH_WEB_DATABASE_URL = "postgres://unused:unused@localhost/unused";

let company: Record<string, unknown> = {};
let blocked: { digest: string }[] = [];
let queries: string[] = [];
let written: unknown[] = [];
const db = Object.assign(
  (strings: TemplateStringsArray, ...values: unknown[]) => {
    const text = strings.join("?");
    queries.push(text);
    if (text.includes("from suppression")) return Promise.resolve(blocked);
    if (text.includes("update companies")) {
      written = values;
      return Promise.resolve([{ ...company, research: values[2], choices: values[3], version: 2 }]);
    }
    if (text.includes("select c.*, ct.person")) return Promise.resolve([company]);
    return Promise.resolve([]);
  },
  { json: (value: unknown) => value },
);
mock.module("postgres", {
  defaultExport: () => ({ begin: (_mode: string, run: (tx: typeof db) => unknown) => run(db) }),
});

const { listOutreachCompanies, updateOutreachCompany } = await import("./fast.ts");
const { fingerprint, suppressionKeys } = await import("./database.ts");
const { keyCheckAddress } = await import("./hand.ts");

const address = "dana@example.test";
const emails = [1, 2, 3].map((step) => ({ step, subject: "Hello", body: "Synthetic" }));
function reset(research: object = { service: "data", judgment: "model" }) {
  queries = [];
  company = {
    mecg_id: "synthetic-1",
    name: "Synthetic Credit Union",
    domain: "example.test",
    parent_domain: "example.test",
    aliases: [],
    stage: "Review",
    version: 1,
    research,
    choices: {},
    locks: [],
    hand: null,
  };
  blocked = [{ digest: fingerprint(key, "address", keyCheckAddress) }];
}

test("saving a note keeps a do-not-contact recipient closed", async () => {
  reset();
  company.hand = {
    slot: 1,
    version: 1,
    sender_id: "U00001",
    sender_name: "Dana",
    address,
    first_name: "Dana",
    full_name: "Dana Sample",
    person_title: "",
    note: "",
    approved_at: "2026-12-20T12:00:00Z",
    approved: { to: address, emails },
  };
  blocked.push(
    ...suppressionKeys(key, {
      domain: "other.test",
      parent: "other.test",
      aliases: [],
      contact: { address } as never,
    }),
  );
  const { company: saved } = await updateOutreachCompany("U00001", "Dana", {
    id: "synthetic-1",
    personalLine: "",
  });
  assert.equal(saved.hand?.closed, "On the do-not-contact list");
  assert.equal(saved.hand?.state, "done");
});

test("an unchanged service is not recorded as a person's judgment", async () => {
  reset();
  await updateOutreachCompany("U00001", "Dana", { id: "synthetic-1", service: "data" });
  assert.deepEqual(written[2], { service: "data", judgment: "model" });
  assert.deepEqual(written[4], []);
  reset({});
  await updateOutreachCompany("U00001", "Dana", { id: "synthetic-1", service: null });
  assert.deepEqual(written[4], []);
  reset();
  await updateOutreachCompany("U00001", "Dana", { id: "synthetic-1", service: "operations" });
  assert.deepEqual(written[2], { service: "operations", judgment: "human" });
  assert.deepEqual(written[4], ["service"]);
});

test("the send list searches sectors", async () => {
  reset();
  await listOutreachCompanies("U00001", { view: "send", q: "banking" });
  const list = queries.find((q) => q.includes("where hs.hand is not null"))!;
  assert.match(list, /coalesce\(c\.research->>'sector', ''\) ilike/);
});
