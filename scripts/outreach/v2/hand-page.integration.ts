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
  process.env.MECG_OUTREACH_FINGERPRINT_KEY = f.env.key;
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

  // Someone says no. The address and the company stay blocked for good.
  const root = testConnection("postgres");
  t.after(() => root.end());
  const reset = (id: string, address: string) =>
    root`update mecg_outreach.hand_sends set address=${address},first_name='Test',outcome=null,approved_at=null,approved=null,sent_1_at=null where mecg_id=${id}`;
  await root`update mecg_outreach.companies set stage='Review' where mecg_id=${a.id}`;
  await reset(a.id, "one@example.test");
  company = (await getOutreachCompany(approver.id, a.id))!;
  await act(approver.id, { op: "approve", shown: shownText(company.emails) });
  await act(approver.id, { op: "sent", step: 1 });
  assert.equal(await act(approver.id, { op: "outcome", outcome: "declined" }), "done");
  assert.equal(company.stage, "Opted out");
  assert.equal((await root`select 1 from mecg_outreach.suppression`).length, 4);
  // Moving the company back does not reopen it.
  await root`update mecg_outreach.companies set stage='Review' where mecg_id=${a.id}`;
  await reset(a.id, "one@example.test");
  company = (await getOutreachCompany(approver.id, a.id))!;
  assert.deepEqual([company.hand!.state, company.hand!.closed], ["done", "On the do-not-contact list"]);
  await assert.rejects(act(approver.id, { op: "approve", shown: shownText(company.emails) }), /do-not-contact/);

  await root`update mecg_outreach.hand_sends set sender_id=${approver.id} where mecg_id=${b.id}`;
  // The same person cannot be added under another company.
  const second = async (op: object) =>
    updateHandSend(approver.id, "Test", {
      id: b.id,
      version: (await getOutreachCompany(approver.id, b.id))!.hand!.version,
      ...op,
    });
  const recipient = { op: "recipient", firstName: "Test", fullName: "", personTitle: "", hold: false };
  await assert.rejects(second({ ...recipient, address: "one@example.test" }), /asked not to be contacted/);
  // An opt-out after approval closes the email in the list and the panel.
  const ready = (await second({ ...recipient, address: "two@example.test" })).company;
  assert.equal((await second({ op: "approve", shown: shownText(ready.emails) })).company.hand!.state, "send");
  await root`update mecg_outreach.companies set stage='Opted out' where mecg_id=${b.id}`;
  assert.equal((await listOutreachCompanies(approver.id, { view: "send" })).items.find((x) => x.id === b.id)?.hand?.state, "done");
  assert.equal((await getOutreachCompany(approver.id, b.id))!.hand!.closed, "Company is marked Opted out");
  await assert.rejects(second({ op: "sent", step: 1 }), /Opted out/);

  // They replied, then asked us to stop: from the panel, or as a stage change.
  const third = { op: "recipient", firstName: "Test", fullName: "", personTitle: "", hold: false };
  for (const [n, viaStage] of [[3, true], [4, false]] as const) {
    const lead = { ...synthetic(n), contact: null };
    await f.seed(lead);
    await loadHandBatch(worker, [{ id: lead.id, company: lead.name, sender: approver.name, first: false, hold: false }], true);
    const go = async (op: object) => {
      const { hand } = (await getOutreachCompany(approver.id, lead.id))!;
      return (await updateHandSend(approver.id, "Test", { id: lead.id, version: hand!.version, ...op })).company;
    };
    const address = `stop${n}@example.test`;
    const saved = await go({ ...third, address });
    await go({ op: "approve", shown: shownText(saved.emails) });
    await go({ op: "sent", step: 1 });
    await go({ op: "outcome", outcome: "replied" });
    if (viaStage) await updateOutreachCompany(approver.id, "Test", { id: lead.id, stage: "Opted out" });
    else assert.equal((await go({ op: "outcome", outcome: "declined" })).stage, "Opted out");
    // Moving it back doesn't reopen it, and the person can't be added elsewhere.
    await updateOutreachCompany(approver.id, "Test", { id: lead.id, stage: "Review" });
    assert.equal((await getOutreachCompany(approver.id, lead.id))!.hand!.closed, "On the do-not-contact list");
    await f.seed({ ...synthetic(n + 10), contact: null });
    const elsewhere = synthetic(n + 10);
    await loadHandBatch(worker, [{ id: elsewhere.id, company: elsewhere.name, sender: approver.name, first: false, hold: false }], true);
    await assert.rejects(
      updateHandSend(approver.id, "Test", { ...third, id: elsewhere.id, version: 1, address }),
      /asked not to be contacted/,
    );
  }

  // The label follows the address: shown in the list and panel, gone once a person changes it.
  const maybe = synthetic(25);
  await f.seed({ ...maybe, contact: null });
  const doubt = { firstName: "Test", fullName: "Test Maybe", title: "", note: "May bounce", address: "maybe@example.test" };
  await loadHandBatch(worker, [{ id: maybe.id, company: maybe.name, sender: approver.name, first: false, hold: false, unconfirmed: doubt }], true);
  const listed = (await listOutreachCompanies(approver.id, { view: "send" })).items;
  assert.deepEqual(listed.filter((x) => x.hand?.mayBounce).map((x) => x.id), [maybe.id]);
  const shown = (await getOutreachCompany(approver.id, maybe.id))!.hand!;
  assert.deepEqual([shown.state, shown.mayBounce], ["approve", true]);
  const changed = await updateHandSend(approver.id, "Test", { ...third, id: maybe.id, version: shown.version, address: "real@example.test" });
  assert.equal(changed.company.hand!.mayBounce, false);

  // A website with a different key refuses to show or change anything.
  process.env.MECG_OUTREACH_FINGERPRINT_KEY = "a-different-synthetic-key-".repeat(2);
  await assert.rejects(listOutreachCompanies(approver.id, { view: "send" }), /can't be checked/);
  await assert.rejects(updateHandSend(approver.id, "Test", { ...third, id: b.id, version: 1, address: "" }), /can't be checked/);
});
