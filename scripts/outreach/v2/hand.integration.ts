// Synthetic people and companies against a disposable PostgreSQL.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type postgres from "postgres";
import { applyHand, mapHand, shownText, type HandCommand } from "../../../src/lib/outreach/hand.ts";
import { scoped } from "../../../src/lib/outreach/database.ts";
import { csv, loadHandBatch, type Entry } from "./hand-batch.ts";
import { approver, owner, vp, fixture, synthetic, testConnection } from "./synthetic.ts";

const emails = [1, 2, 3].map((step) => ({ step, subject: step === 1 ? "Hello" : "", body: "Body " + step }));
type Op = HandCommand extends infer C ? (C extends unknown ? Omit<C, "id" | "version"> : never) : never;

test("split rows keep empty and quoted fields", () => {
  assert.deepEqual(csv(",New Co,first40-ready,A B,VP"), ["", "New Co", "first40-ready", "A B", "VP"]);
  assert.deepEqual(csv('x-1,"Co, ""Inc""",other-draft,A B,VP'), ["x-1", 'Co, "Inc"', "other-draft", "A B", "VP"]);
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
        { stage: "Review", hand, emails: shown },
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
    mapHand(await row(id), approver.id, now).state;

  await f.reset();
  await f.seed(a);
  await f.seed(b);

  await t.test("the migration can run again on an existing database", async () => {
    await root.unsafe(readFileSync(new URL("./migrations/20261222_hand_sends.sql", import.meta.url), "utf8"));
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
  await t.test("the hand-picked details replace the bulk version of the same company", async () => {
    const c = synthetic(3);
    await f.seed(c);
    const lead = { domain: c.domain, sector: "picked sector", service: "product", line: "Line.", url: "https://a.example.test", quote: "A quoted line here.", date: "2026-12-01" };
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
  await t.test("sends are recorded in order and follow-ups come due on business days", async () => {
    await assert.rejects(run(approver.id, a.id, { op: "sent", step: 2 }), /in order/);
    await run(approver.id, a.id, { op: "sent", step: 1 });
    assert.equal(await state(a.id), "waiting");
    assert.deepEqual(mapHand(await row(a.id), approver.id).next, { step: 2, day: "2027-01-11" });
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
