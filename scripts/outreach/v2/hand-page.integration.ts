// The queries behind /member/outreach against a disposable PostgreSQL. Synthetic data only.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { approver, owner, vp, fixture, synthetic, testConnection } from "./synthetic.ts";
import { loadHandBatch } from "./hand-batch.ts";

const web = testConnection("mecg_outreach_web");
mock.module("server-only", { namedExports: {} });
mock.module("postgres", { defaultExport: () => web });
process.env.MECG_OUTREACH_WEB_DATABASE_URL = "postgres://unused:unused@localhost/unused";
const { getOutreachCompany, listOutreachCompanies, updateHandSend, updateOutreachCompany } =
  await import("../../../src/lib/outreach/fast.ts");
const { shownText } = await import("../../../src/lib/outreach/hand.ts");

test("a sender approves, sends and follows up from the page", async (t) => {
  const f = await fixture();
  const worker = { ...f.env, sql: testConnection("mecg_outreach_worker") };
  t.after(async () => {
    await worker.sql.end();
    await web.end();
    await f.close();
  });
  await f.reset();
  const [a, b, c] = [synthetic(0), synthetic(1), synthetic(2)];
  for (const lead of [a, b, c]) await f.seed({ ...lead, contact: null });
  const person = { firstName: "Test", fullName: "Test Recipient", title: "Director", note: "" };
  await loadHandBatch(
    worker,
    [
      {
        id: a.id,
        company: a.name,
        sender: approver.name,
        first: true,
        hold: false,
        person: { ...person, address: "one@example.test" },
      },
      { id: b.id, company: b.name, sender: owner.name, first: false, hold: false },
    ],
    true,
  );
  const mine = await listOutreachCompanies(approver.id, { view: "send" });
  assert.deepEqual(
    mine.items.map((i) => [i.id, i.hand?.state]),
    [[a.id, "approve"]],
  );
  assert.equal(mine.sender, approver.id);
  assert.equal(mine.sendCounts?.approve, 1);
  // Someone with nothing assigned sees every sender.
  const all = await listOutreachCompanies(vp.id, { view: "send" });
  assert.deepEqual([all.sender, all.totalMatching, all.senders.length], ["all", 2, 2]);
  assert.equal(
    (await listOutreachCompanies(approver.id, { view: "send", stage: "address" })).totalMatching,
    0,
  );
  const review = await listOutreachCompanies(approver.id, { view: "review" });
  assert.equal(review.totalMatching, 3);
  assert.equal(review.items.find((i) => i.id === c.id)?.hand, null);

  let company = (await getOutreachCompany(approver.id, a.id))!;
  const first = company.emails[0].body;
  assert.match(first, /^Hi Test,\n\nI'm Test approver, VP of Consulting at/);
  assert.match(first, /Test approver\nVP of Consulting, Michigan Engineering Consulting Group/);
  assert.doesNotMatch(company.emails.map((e) => e.subject + e.body).join(), /\[|undefined/);
  const act = async (id: string, op: object) => {
    company = (await updateHandSend(id, "Test", { id: a.id, version: company.hand!.version, ...op })).company;
    return company.hand!.state;
  };
  await assert.rejects(
    updateOutreachCompany(approver.id, "Test", { id: a.id, stage: "Approved" }),
    /Send panel/,
  );
  await assert.rejects(
    act(owner.id, { op: "approve", shown: shownText(company.emails) }),
    /Only Test approver/,
  );
  assert.equal(await act(approver.id, { op: "approve", shown: shownText(company.emails) }), "send");
  await assert.rejects(updateOutreachCompany(approver.id, "Test", { id: a.id, stage: "Cut" }), /Withdraw/);
  // Later edits to the company never change approved text.
  await updateOutreachCompany(approver.id, "Test", { id: a.id, service: "operations" });
  assert.equal((await getOutreachCompany(approver.id, a.id))!.emails[0].body, first);
  assert.equal(await act(approver.id, { op: "sent", step: 1 }), "waiting");
  assert.equal(await act(approver.id, { op: "outcome", outcome: "replied" }), "done");
  assert.equal(company.stage, "Replied");
});
