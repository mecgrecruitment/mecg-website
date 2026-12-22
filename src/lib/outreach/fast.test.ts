import assert from "node:assert/strict";
import { mock, test } from "node:test";

mock.module("server-only", { namedExports: {} });
const { mapCompanyDetail } = await import("./fast.ts");

const row = (choices: object, research: object = {}) =>
  ({
    mecg_id: "synthetic-1",
    name: "Synthetic Credit Union",
    domain: "example.test",
    stage: "Review",
    version: 1,
    research: { service: "data", sector: "banking", projectIdea: "Build a sample report check", ...research },
    choices: { personalLine: "I read that Synthetic opened a branch.", ...choices },
  }) as unknown as Parameters<typeof mapCompanyDetail>[0];

test("the workspace shows the project idea and the matched example", () => {
  const { emails, caseIds } = mapCompanyDetail(row({ caseIds: ["gm", "ctrm"] }));
  assert.deepEqual(caseIds, ["gm", "reports"]);
  assert.doesNotMatch(emails[0].body, /One idea/);
  assert.match(emails[0].subject, / and a Michigan student team$/);
  assert.ok(emails.every((e) => !e.body.includes("undefined")));
});

test("a pair saved by a person stays unless it is retired, and a missing idea never reaches the email", () => {
  const kept = mapCompanyDetail(row({ caseIds: ["gm", "events"], personalAuthor: "person" }));
  assert.deepEqual(kept.caseIds, ["gm", "events"]);
  const retired = mapCompanyDetail(row({ caseIds: ["ctrm", "gm"], personalAuthor: "person" }));
  assert.deepEqual(retired.caseIds, ["gm", "reports"]);
  assert.doesNotMatch(retired.emails.map((e) => e.body).join(), /Mount Meru/);
  const empty = mapCompanyDetail(row({}, { projectIdea: "" }));
  assert.doesNotMatch(empty.emails.map((e) => e.body).join("\n"), /project idea/);
});

test("a saved contact appears by name and in the greeting", () => {
  const person = { first: "Mary Ann", last: "Synthetic", title: "Plant Manager", status: "verified" };
  const withContact = { ...row({}), person, contact_address: "mary@example.test" } as ReturnType<typeof row>;
  const { contact, emails } = mapCompanyDetail(withContact);
  assert.deepEqual(contact, {
    name: "Mary Ann Synthetic",
    title: "Plant Manager",
    email: "mary@example.test",
    verified: true,
  });
  assert.ok(emails.every((e) => e.body.startsWith("Hi Mary Ann,")));
  assert.match(mapCompanyDetail(row({})).emails[0].body, /^Hi \[name\],/);
});
