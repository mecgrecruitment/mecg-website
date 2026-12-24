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
  await assert.rejects(
    act(approver.id, { op: "approve", shown: shownText(company.emails) }),
    /do-not-contact/,
  );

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
  assert.equal(
    (await listOutreachCompanies(approver.id, { view: "send" })).items.find((x) => x.id === b.id)?.hand
      ?.state,
    "done",
  );
  assert.equal((await getOutreachCompany(approver.id, b.id))!.hand!.closed, "Company is marked Opted out");
  await assert.rejects(second({ op: "sent", step: 1 }), /Opted out/);

  // They replied, then asked us to stop: from the panel, or as a stage change.
  const third = { op: "recipient", firstName: "Test", fullName: "", personTitle: "", hold: false };
  for (const [n, viaStage] of [
    [3, true],
    [4, false],
  ] as const) {
    const lead = { ...synthetic(n), contact: null };
    await f.seed(lead);
    await loadHandBatch(
      worker,
      [{ id: lead.id, company: lead.name, sender: approver.name, first: false, hold: false }],
      true,
    );
    const go = async (op: object) => {
      const { hand } = (await getOutreachCompany(approver.id, lead.id))!;
      return (await updateHandSend(approver.id, "Test", { id: lead.id, version: hand!.version, ...op }))
        .company;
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
    assert.equal(
      (await getOutreachCompany(approver.id, lead.id))!.hand!.closed,
      "On the do-not-contact list",
    );
    await f.seed({ ...synthetic(n + 10), contact: null });
    const elsewhere = synthetic(n + 10);
    await loadHandBatch(
      worker,
      [{ id: elsewhere.id, company: elsewhere.name, sender: approver.name, first: false, hold: false }],
      true,
    );
    await assert.rejects(
      updateHandSend(approver.id, "Test", { ...third, id: elsewhere.id, version: 1, address }),
      /asked not to be contacted/,
    );
  }

  // The label follows the address: shown in the list and panel, gone once a person changes it.
  const maybe = synthetic(25);
  await f.seed({ ...maybe, contact: null });
  const doubt = {
    firstName: "Test",
    fullName: "Test Maybe",
    title: "",
    note: "May bounce",
    address: "maybe@example.test",
  };
  await loadHandBatch(
    worker,
    [
      {
        id: maybe.id,
        company: maybe.name,
        sender: approver.name,
        first: false,
        hold: false,
        unconfirmed: doubt,
      },
    ],
    true,
  );
  const listed = (await listOutreachCompanies(approver.id, { view: "send" })).items;
  assert.deepEqual(
    listed.filter((x) => x.hand?.mayBounce).map((x) => x.id),
    [maybe.id],
  );
  const shown = (await getOutreachCompany(approver.id, maybe.id))!.hand!;
  assert.deepEqual([shown.state, shown.mayBounce], ["approve", true]);
  const changed = await updateHandSend(approver.id, "Test", {
    ...third,
    id: maybe.id,
    version: shown.version,
    address: "real@example.test",
  });
  assert.equal(changed.company.hand!.mayBounce, false);

  // Backups: never both people at once, never after a no, always a fresh approval.
  const person1 = (address: string) => ({
    firstName: "First",
    fullName: "First Person",
    title: "Director",
    note: "",
    address,
  });
  const spare = (address: string, status = "verified") => ({
    firstName: "Second",
    fullName: "Second Person",
    title: "Manager",
    status,
    address,
  });
  const hand = async (id: string) => (await getOutreachCompany(approver.id, id))!.hand!;
  const step = async (id: string, op: object) =>
    (await updateHandSend(approver.id, "Test", { id, version: (await hand(id)).version, ...op })).company;
  const start = async (id: string) => {
    await step(id, { op: "approve", shown: shownText((await getOutreachCompany(approver.id, id))!.emails) });
    return step(id, { op: "sent", step: 1 });
  };
  const add = async (n: number, more: object) => {
    const lead = synthetic(n);
    await f.seed({ ...lead, contact: null });
    const e = {
      id: lead.id,
      company: lead.name,
      sender: approver.name,
      first: false,
      hold: false,
      person: person1(`first${n}@example.test`),
      ...more,
    };
    return { id: lead.id, name: lead.name, e, report: await loadHandBatch(worker, [e], true) };
  };

  // Bounce: offered at once, with the first person kept in the history.
  const x = await add(31, { backup: spare("second31@example.test", "may bounce") });
  assert.deepEqual(x.report.backupsAdded, [x.name]);
  let h = await hand(x.id);
  assert.deepEqual(
    [h.state, h.backup!.ready, h.backup!.address, h.backup!.fullName],
    ["approve", false, "", "Second Person"],
  );
  await start(x.id);
  await assert.rejects(step(x.id, { op: "switch" }), /can't be used yet/);
  h = (await step(x.id, { op: "outcome", outcome: "bounced" })).hand!;
  assert.deepEqual([h.state, h.backup!.ready, h.backup!.address], ["backup", true, "second31@example.test"]);
  await assert.rejects(
    updateHandSend(owner.id, "Test", { id: x.id, version: h.version, op: "switch" }),
    /Only Test approver/,
  );
  const switched = await step(x.id, { op: "switch" });
  h = switched.hand!;
  assert.deepEqual(
    [h.state, h.address, h.approvedAt, h.sent, h.mayBounce, h.backup],
    ["approve", "second31@example.test", null, [null, null, null], true, null],
  );
  assert.match(switched.emails[0].body, /^Hi Second,/);
  assert.deepEqual(
    h.past.map((q) => [q.address, q.result, q.emails.length]),
    [["first31@example.test", "bounced", 1]],
  );
  assert.match(h.past[0].emails[0].body, /^Hi First,/);
  // The backup bounces too. Neither person comes back, even on the next load.
  await start(x.id);
  h = (await step(x.id, { op: "outcome", outcome: "bounced" })).hand!;
  assert.deepEqual([h.state, h.backup, h.past.length], ["address", null, 2]);
  assert.deepEqual((await loadHandBatch(worker, [x.e], true)).recipientsFilled, []);
  assert.equal((await hand(x.id)).address, "");

  // No reply: only after email 3 and its seven business days.
  const y = await add(32, { backup: spare("second32@example.test") });
  await start(y.id);
  await step(y.id, { op: "sent", step: 2 });
  h = (await step(y.id, { op: "sent", step: 3 })).hand!;
  assert.deepEqual(
    [h.state, h.backup!.ready, h.backup!.address, typeof h.backup!.from],
    ["done", false, "", "string"],
  );
  await assert.rejects(step(y.id, { op: "switch" }), /can't be used yet/);
  await root`update mecg_outreach.hand_sends set sent_3_at=now()-interval '20 days' where mecg_id=${y.id}`;
  assert.equal((await hand(y.id)).state, "backup");
  h = (await step(y.id, { op: "switch" })).hand!;
  assert.deepEqual(
    [h.past[0].result, h.past[0].emails.length, h.past[0].address],
    ["no reply", 3, "first32@example.test"],
  );
  await start(y.id);
  await step(y.id, { op: "outcome", outcome: "bounced" });
  // The first person never replied, so a reload must not start them over.
  assert.deepEqual((await loadHandBatch(worker, [y.e], true)).recipientsFilled, []);

  // A no from the first person ends it for everyone at the company.
  const z = await add(33, { backup: spare("second33@example.test") });
  await start(z.id);
  h = (await step(z.id, { op: "outcome", outcome: "declined" })).hand!;
  assert.deepEqual([h.state, h.backup], ["done", null]);
  await assert.rejects(step(z.id, { op: "switch" }), /Don't email this company/);

  // Holds, blocked people and duplicates.
  const late0 = await add(41, { backup: spare("second41@example.test") });
  const held = await add(34, { backup: spare("second34@example.test") });
  await start(held.id);
  await step(held.id, { op: "outcome", outcome: "bounced" });
  await root`update mecg_outreach.hand_sends set hold=true where mecg_id=${held.id}`;
  h = await hand(held.id);
  assert.deepEqual([h.state, h.backup!.ready], ["hold", false]);
  // A company that never had an address: the person found goes first, with the label.
  const only = await add(40, {
    person: undefined,
    hold: true,
    backup: spare("only40@example.test", "may bounce"),
  });
  assert.deepEqual([only.report.firstFromBackups, only.report.backupsAdded], [[only.name], []]);
  h = await hand(only.id);
  assert.deepEqual([h.address, h.mayBounce, h.hold, h.backup], ["only40@example.test", true, true, null]);
  assert.deepEqual((await loadHandBatch(worker, [only.e], true)).backupsRefused, []);
  // After a bounce the same file must not fill the gap. The page offers the switch instead.
  await start(late0.id);
  await step(late0.id, { op: "outcome", outcome: "bounced" });
  assert.deepEqual((await loadHandBatch(worker, [late0.e], true)).firstFromBackups, []);
  h = await hand(late0.id);
  assert.deepEqual([h.address, h.state], ["", "backup"]);
  assert.equal((await add(35, { backup: spare("one@example.test") })).report.backupsRefused.length, 1);
  assert.equal((await add(36, { backup: spare("first35@example.test") })).report.backupsRefused.length, 1);
  const same = await add(37, { backup: spare("first37@example.test") });
  assert.deepEqual([same.report.backupsAdded, same.report.backupsRefused], [[], []]);
  // Blocked after it was loaded: no longer offered.
  const late = await add(38, { backup: spare("second38@example.test") });
  await start(late.id);
  await step(late.id, { op: "outcome", outcome: "bounced" });
  const other = await add(39, { person: undefined });
  await step(other.id, {
    op: "recipient",
    firstName: "Taken",
    fullName: "",
    personTitle: "",
    hold: false,
    address: "second38@example.test",
  });
  assert.equal((await hand(late.id)).backup, null);
  await assert.rejects(step(late.id, { op: "switch" }), /can't be used yet/);
  // Backups never become contacts, and loading twice adds nothing.
  assert.equal((await root`select 1 from mecg_outreach.contacts where address like 'second%'`).length, 0);
  assert.deepEqual((await loadHandBatch(worker, [late.e], true)).backupsAdded, []);

  // A website with a different key refuses to show or change anything.
  process.env.MECG_OUTREACH_FINGERPRINT_KEY = "a-different-synthetic-key-".repeat(2);
  await assert.rejects(listOutreachCompanies(approver.id, { view: "send" }), /can't be checked/);
  await assert.rejects(
    updateHandSend(approver.id, "Test", { ...third, id: b.id, version: 1, address: "" }),
    /can't be checked/,
  );
});
