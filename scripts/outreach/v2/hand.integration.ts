// Synthetic people and companies against a disposable PostgreSQL.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type postgres from "postgres";
import { applyHand, mapHand, shownText, type HandCommand } from "../../../src/lib/outreach/hand.ts";
import { scoped } from "../../../src/lib/outreach/database.ts";
import { csv, holdReason, loadHandBatch, type Entry } from "./hand-batch.ts";
import { approver, owner, vp, fixture, synthetic, testConnection } from "./synthetic.ts";

const emails = [1, 2, 3].map((step) => ({ step, subject: step === 1 ? "Hello" : "", body: "Body " + step }));
type Op = HandCommand extends infer C ? (C extends unknown ? Omit<C, "id" | "slot" | "version"> : never) : never;

test("split rows keep empty and quoted fields", () => {
  assert.deepEqual(csv(",New Co,first40-ready,A B,VP"), ["", "New Co", "first40-ready", "A B", "VP"]);
  assert.deepEqual(csv('x-1,"Co, ""Inc""",other-draft,A B,VP'), [
    "x-1",
    'Co, "Inc"',
    "other-draft",
    "A B",
    "VP",
  ]);
});
test("only marks that still matter hold a company", () => {
  assert.equal(holdReason({}), "");
  assert.equal(holdReason({ priorHold: "Board hold · Find a dated update." }), "");
  assert.match(holdReason({ priorHold: "Identity hold · Confirm the parent." }), /Identity/);
  assert.match(holdReason({ priorHold: "Category hold · Check for a conflict." }), /Category/);
  assert.match(holdReason({ excluded: "Do not contact.", conflict: "F500" }), /Do not contact/);
  assert.match(holdReason({ conflict: "F500 council" }), /campaign.*F500 council/);
  assert.match(holdReason({ client: true }), /client/);
});
test("hand sends in PostgreSQL", async (t) => {
  const f = await fixture();
  const root = testConnection("postgres");
  t.after(async () => {
    await root.end();
    await f.close();
  });
  const a = synthetic(0),
    b = synthetic(1);
  const worker = { ...f.env, sql: testConnection("mecg_outreach_worker") };
  t.after(() => worker.sql.end());
  const as = <T>(id: string, fn: (db: postgres.TransactionSql) => Promise<T>) =>
    f.env.sql.begin(async (db) => {
      await scoped(db, id);
      return await fn(db);
    }) as Promise<T>;
  const row = async (id: string) =>
    (
      await root`select h.*,u.display_name sender_name from mecg_outreach.hand_sends h join mecg_outreach.users u on u.id=h.sender_id where mecg_id=${id}`
    )[0];
  const run = async (
    user: string,
    id: string,
    op: Op,
    now = new Date("2027-01-04T15:00:00Z"),
    shown = emails,
  ) => {
    const hand = await row(id);
    return as(user, async (db) =>
      applyHand(
        db,
        user,
        { stage: "Review", blocked: false, blocks: async () => false, hand, emails: shown },
        { ...op, id, version: hand.version } as HandCommand,
        now,
      ),
    );
  };
  const entry = (c: typeof a, sender: string, address = ""): Entry => ({
    id: c.id,
    company: c.name,
    sender,
    first: true,
    hold: false,
    person: { firstName: "Test", fullName: "Test Recipient", title: "Director", address, note: "" },
  });
  const state = async (id: string, now = new Date("2027-01-04T15:00:00Z")) =>
    mapHand(await row(id), approver.id, { stage: "Review", blocked: false }, now).state;

  await f.reset();
  await f.seed({ ...a, contact: null });
  await f.seed({ ...b, contact: null });

  await t.test("the migration can run again on an existing database", async () => {
    // The first file holds older versions of two guards, so the last one always runs after it.
    for (const file of ["20261222_hand_sends", "20261223_hand_people", "20261223_cron_links", "20261224_drop_click_to_send"])
      await root.unsafe(readFileSync(new URL(`./migrations/${file}.sql`, import.meta.url), "utf8"));
    const [guard] = await root`select prosrc from pg_proc where proname='block_double_send'`;
    assert.match(guard.prosrc, /automatic_at/);
  });
  await t.test("the batch previews, loads once and adds missing companies", async () => {
    const extra: Entry = {
      ...entry(synthetic(2), owner.name),
      id: "hand-new",
      company: "New Co",
      lead: {
        domain: "new.example.test",
        sector: "robotics",
        service: "data",
        line: "Line.",
        url: "https://new.example.test/a",
        quote: "A quoted line here.",
        date: "2026-12-01",
      },
    };
    const all = [entry(a, approver.name, "one@example.test"), entry(b, owner.name), extra];
    assert.equal((await loadHandBatch(worker, all)).companiesAdded.length, 1);
    assert.equal((await root`select 1 from mecg_outreach.hand_sends`).length, 0);
    const done = await loadHandBatch(worker, all, true);
    assert.deepEqual(done.assigned, { [approver.name]: 1, [owner.name]: 2 });
    assert.equal((await loadHandBatch(worker, all, true)).alreadyLoaded, 3);
  });
  await t.test("a later run fills missing recipients and adds holds, and keeps what people set", async () => {
    await assert.rejects(
      worker.sql`update mecg_outreach.hand_sends set address='x@example.test' where mecg_id=${a.id}`,
      /already set/,
    );
    const contact = {
      ...synthetic(1).contact!,
      address: "verified@example.test",
      status: "verified" as const,
    };
    await root`insert into mecg_outreach.contacts(mecg_id,address,person) values(${b.id},${contact.address},${root.json(contact as never)})`;
    const report = await loadHandBatch(
      worker,
      [entry(a, approver.name, "replacement@example.test"), { ...entry(b, owner.name), hold: true }],
      true,
    );
    assert.deepEqual([report.recipientsFilled, report.holdsAdded], [[b.name], [b.name]]);
    assert.equal((await row(a.id)).address, "one@example.test");
    const filled = await row(b.id);
    assert.deepEqual(
      [filled.address, filled.first_name, filled.hold],
      ["verified@example.test", "Test", true],
    );
    await root`update mecg_outreach.hand_sends set address='',hold=false,note='verified@example.test bounced on 2027-01-05.' where mecg_id=${b.id}`;
    // A person saved this recipient without the hold, so the file no longer decides.
    await root`insert into mecg_outreach.audit_log(mecg_id,actor_name,action) values(${b.id},'Test','Hand send: recipient')`;
    const again = await loadHandBatch(worker, [{ ...entry(b, owner.name), hold: true }], true);
    assert.deepEqual([again.recipientsFilled, again.holdsAdded, again.holdsLeftToPeople], [[], [], [b.name]]);
    assert.equal((await row(b.id)).hold, false);
    assert.equal((await row(b.id)).address, "");
  });
  await t.test("an unconfirmed address is used last, checked like any other, and logged", async () => {
    const leads = [21, 22, 23, 24].map((n) => synthetic(n));
    const [plain, sure, taken, bounced] = leads;
    for (const lead of leads) await f.seed({ ...lead, contact: null });
    const doubt = (address: string) => ({
      firstName: "Test",
      fullName: "Test Maybe",
      title: "",
      note: "May bounce",
      address,
    });
    const verified = { ...synthetic(22).contact!, address: "sure@example.test", status: "verified" as const };
    await root`insert into mecg_outreach.contacts(mecg_id,address,person) values(${sure.id},${verified.address},${root.json(verified as never)})`;
    const batch = [
      { ...entry(plain, owner.name), unconfirmed: doubt("maybe@example.test") },
      { ...entry(taken, owner.name), unconfirmed: doubt("sure@example.test") },
      { ...entry(sure, owner.name), unconfirmed: doubt("other@example.test") },
      { ...entry(bounced, owner.name), unconfirmed: doubt("gone@example.test") },
    ];
    await loadHandBatch(worker, [entry(bounced, owner.name)], true);
    await root`update mecg_outreach.hand_sends set note='gone@example.test bounced on 2027-01-05.' where mecg_id=${bounced.id}`;
    const report = await loadHandBatch(worker, batch, true);
    assert.deepEqual(report.unconfirmedFilled, [plain.name]);
    assert.deepEqual(report.unconfirmedRefused.sort(), [taken.name, bounced.name].sort());
    assert.equal((await row(plain.id)).address, "maybe@example.test");
    assert.equal((await row(sure.id)).address, "sure@example.test");
    const logged =
      await root`select mecg_id,after_value from mecg_outreach.audit_log where action='Hand send: unconfirmed address'`;
    assert.deepEqual(
      logged.map((r) => [r.mecg_id, r.after_value.address]),
      [[plain.id, "maybe@example.test"]],
    );
    // A hold stays on, even with an address. A later verified contact is only reported.
    const held = synthetic(26);
    await f.seed({ ...held, contact: null });
    const late = { ...synthetic(21).contact!, address: "late@example.test", status: "verified" as const };
    await root`insert into mecg_outreach.contacts(mecg_id,address,person) values(${plain.id},${late.address},${root.json(late as never)})`;
    const next = await loadHandBatch(
      worker,
      [...batch, { ...entry(held, owner.name), hold: true, unconfirmed: doubt("held@example.test") }],
      true,
    );
    assert.deepEqual(next.verifiedNowAvailable, [plain.name]);
    assert.equal((await row(plain.id)).address, "maybe@example.test");
    assert.deepEqual([(await row(held.id)).address, (await row(held.id)).hold], ["held@example.test", true]);
    await root`delete from mecg_outreach.contacts where mecg_id=${plain.id}`;
    // It never becomes a contact, so the Apollo path can't pick it up.
    assert.equal((await root`select 1 from mecg_outreach.contacts where mecg_id=${plain.id}`).length, 0);
  });
  await t.test("earlier marks hold a company once, and a person's decision stands", async () => {
    const [first, site, settled, approved] = [51, 52, 53, 54].map((n) => synthetic(n));
    for (const lead of [first, settled, approved]) await f.seed({ ...lead, contact: null });
    await f.seed({ ...site, contact: null, research: { ...site.research, conflict: "Other list" } });
    const e = (lead: typeof a, more: object = {}) => ({
      ...entry(lead, owner.name, `m-${lead.id}@example.test`),
      ...more,
    });
    const mark = "Excluded. Do not contact.";
    await loadHandBatch(worker, [e(approved)], true);
    await root`update mecg_outreach.hand_sends set approved_at=now(),approved='{}' where mecg_id=${approved.id}`;
    const batch = [e(first, { mark }), e(site), e(settled, { mark, cleared: true }), e(approved, { mark })];
    const preview = await loadHandBatch(worker, batch);
    const report = await loadHandBatch(worker, batch, true);
    assert.equal(preview.markedButApproved[0], approved.name);
    assert.deepEqual(
      report.marksHeld.sort(),
      [`${first.name}: ${mark}`, `${site.name}: Another campaign covers this company: Other list`].sort(),
    );
    assert.deepEqual(report.markedButApproved, [approved.name]);
    const holds = await Promise.all(
      [first, site, settled, approved].map(async (x) => (await row(x.id)).hold),
    );
    assert.deepEqual(holds, [true, true, false, false]);
    assert.equal(
      (await root`select reason from mecg_outreach.companies where mecg_id=${first.id}`)[0].reason,
      mark,
    );
    // A hold from the split file that a person cleared also stays cleared.
    const listed = synthetic(55);
    await f.seed({ ...listed, contact: null });
    await loadHandBatch(worker, [e(listed, { hold: true })], true);
    await root`update mecg_outreach.hand_sends set hold=false where mecg_id=${listed.id}`;
    await root`insert into mecg_outreach.audit_log(mecg_id,actor_id,actor_name,action,before_value,after_value)
      values(${listed.id},${owner.id},'Test','Hand send: recipient','{"hand":{"hold":true}}','{"hold":false}')`;
    assert.deepEqual((await loadHandBatch(worker, [e(listed, { hold: true, mark })], true)).marksHeld, []);
    // Someone clears it on the page. The next load leaves it alone.
    await root`update mecg_outreach.hand_sends set hold=false where mecg_id=${first.id}`;
    assert.deepEqual((await loadHandBatch(worker, batch, true)).marksHeld, []);
    assert.equal((await row(first.id)).hold, false);
  });
  await t.test("companies on the automatic list never become ready here", async () => {
    const [known, fresh, unlisted] = [71, 72, 73].map((n) => synthetic(n));
    for (const lead of [known, fresh, unlisted]) {
      await f.seed({ ...lead, contact: null });
      const c = { ...lead.contact!, address: `v-${lead.id}@example.test`, status: "verified" as const };
      await root`insert into mecg_outreach.contacts(mecg_id,address,person) values(${lead.id},${c.address},${root.json(c as never)})`;
    }
    for (const lead of [known, unlisted])
      await root`insert into mecg_outreach.hand_sends(mecg_id,sender_id,sender_title) values(${lead.id},${owner.id},'VP')`;
    const auto = (lead: typeof a) => ({ ...entry(lead, owner.name), person: undefined, owner: "auto" as const });
    const report = await loadHandBatch(worker, [auto(known), auto(fresh)], true);
    assert.deepEqual([report.recipientsFilled, report.assigned, report.leftToAuto], [[], {}, 3]);
    assert.equal((await row(known.id)).address, "");
    assert.equal((await row(unlisted.id)).address, "");
    assert.equal(await row(fresh.id), undefined);
    // The same company fills in as soon as it is on the hand list.
    const mine = await loadHandBatch(worker, [{ ...auto(known), owner: "hand" }], true);
    assert.deepEqual(mine.recipientsFilled, [known.name]);
    await root`delete from mecg_outreach.hand_sends where mecg_id=${unlisted.id}`;
  });
  await t.test("the hand-picked details replace the bulk version of the same company", async () => {
    const c = synthetic(3);
    await f.seed({ ...c, contact: null });
    const lead = {
      domain: c.domain,
      sector: "picked sector",
      service: "product",
      line: "Line.",
      url: "https://a.example.test",
      quote: "A quoted line here.",
      date: "2026-12-01",
    };
    // Matched by id, and by domain when the split has no id.
    const report = await loadHandBatch(worker, [{ ...entry(c, owner.name), id: "hand-other", lead }], true);
    assert.deepEqual([report.detailsReplaced, report.companiesAdded], [[c.name], []]);
    const [saved] = await root`select research,locks from mecg_outreach.companies where mecg_id=${c.id}`;
    assert.deepEqual([saved.research.service, saved.research.sector], ["product", "picked sector"]);
    assert.deepEqual(saved.locks, ["service", "sector"]);
    assert.equal((await root`select 1 from mecg_outreach.hand_sends where mecg_id=${c.id}`).length, 1);
  });
  await t.test("only the assigned sender approves, and only what they read", async () => {
    assert.equal(await state(a.id), "approve");
    assert.equal(await state(b.id), "address");
    const approve: Op = { op: "approve", shown: shownText(emails) };
    await assert.rejects(run(owner.id, a.id, approve), /Only Test approver/);
    await assert.rejects(run(approver.id, a.id, { op: "approve", shown: "other" }), /changed/);
    const blank = [{ ...emails[0], body: "Hi [name]" }, ...emails.slice(1)];
    await assert.rejects(
      run(approver.id, a.id, { op: "approve", shown: shownText(blank) }, undefined, blank),
      /blank/,
    );
    await run(approver.id, a.id, approve);
    assert.equal(await state(a.id), "send");
    assert.deepEqual((await row(a.id)).approved.emails, emails);
  });
  await t.test("the database enforces the same limits without the app", async () => {
    const direct = (id: string, set: string) =>
      as(id, async (db) =>
        (db as { unsafe(q: string): Promise<unknown> }).unsafe(
          `update hand_sends set ${set},version=version+1 where mecg_id='${a.id}'`,
        ),
      );
    await assert.rejects(direct(owner.id, "sent_1_at=now()"), /assigned sender/);
    await assert.rejects(direct(approver.id, "address='x@example.test'"), /Withdraw/);
    await assert.rejects(direct(approver.id, `sender_id='${owner.id}'`), /permission/);
    await assert.rejects(worker.sql`update mecg_outreach.hand_sends set approved_at=now()`, /permission/);
    const receipt = "20000000-0000-4000-8000-000000000001";
    await assert.rejects(
      root`insert into mecg_outreach.approvals(mecg_id,actor_id,actor_name,receipt,digest,revision,snapshot) values(${a.id},${approver.id},'x',${receipt},'x',1,'{}')`,
      /emailed by hand/,
    );
  });
  await t.test("a company that leaves Review cannot be marked sent, even without the app", async () => {
    await root`update mecg_outreach.companies set stage='Opted out' where mecg_id=${a.id}`;
    await assert.rejects(run(approver.id, a.id, { op: "sent", step: 1 }), /closed to hand emails/);
    await root`update mecg_outreach.companies set stage='Review' where mecg_id=${a.id}`;
  });
  await t.test("sends are recorded in order and follow-ups come due on business days", async () => {
    await assert.rejects(run(approver.id, a.id, { op: "sent", step: 2 }), /in order/);
    await run(approver.id, a.id, { op: "sent", step: 1 });
    assert.equal(await state(a.id), "waiting");
    assert.deepEqual(mapHand(await row(a.id), approver.id, { stage: "Review", blocked: false }).next, {
      step: 2,
      day: "2027-01-11",
    });
    assert.equal(await state(a.id, new Date("2027-01-11T15:00:00Z")), "followup");
    await run(approver.id, a.id, { op: "undo", step: 1 });
    assert.equal(await state(a.id), "send");
    await run(approver.id, a.id, { op: "sent", step: 1 });
  });
  await t.test("a bounce needs a new address and approval, a no closes the company", async () => {
    await run(approver.id, a.id, { op: "outcome", outcome: "bounced" });
    assert.equal(await state(a.id), "address");
    // Any outreach leader can fix a recipient, not only the sender.
    await run(vp.id, a.id, {
      op: "recipient",
      firstName: "Test",
      fullName: "Test R",
      personTitle: "",
      address: "two@example.test",
      hold: false,
    });
    await run(approver.id, a.id, { op: "approve", shown: shownText(emails) });
    await run(approver.id, a.id, { op: "sent", step: 1 });
    assert.equal((await run(approver.id, a.id, { op: "outcome", outcome: "declined" })).stage, "Opted out");
    assert.equal(await state(a.id), "done");
  });
});
