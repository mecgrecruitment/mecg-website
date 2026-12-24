// Isolated branch coverage only. Nothing produced here is an acceptance
// receipt. The test has no HTTP transport, provider credentials or live data.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { approver, fixture, loadPdf, owner, sender, synthetic, team, vp } from "./synthetic.ts";
import { applyRegister } from "./register.ts";
import { simulator } from "./simulator.ts";
import {
  bind,
  bootstrap,
  boundSettings,
  bytes,
  hashFile,
  location,
  ownerTransaction,
  recordEvidence,
  saveFile,
} from "./provision.ts";
import { canonicalJson, digest, scoped, testIds } from "../../../src/lib/outreach/database.ts";
import { attach, verifyPacket } from "../../../src/lib/outreach/attachments.ts";
import { sequenceDraft, type SequenceContract } from "../../../src/lib/outreach/sequence.ts";
import { mutate, readCompany, readWorkspace } from "../../../src/lib/outreach/workspace.ts";
import { deliver } from "../../../src/lib/outreach/send.ts";
import { synchronize } from "../../../src/lib/outreach/sync.ts";
import { apollo, ApolloFailure } from "../../../src/lib/outreach/apollo.ts";
import { relay } from "../../../src/lib/outreach/alerts.ts";

const tokens = {
  first_name: "{{first_name}}",
  prospect_name: "{{company}}",
  personal_line: "{{opening}}",
  case_line_1: "{{case1}}",
  case_line_2: "{{case2}}",
  case_line_3: "{{case3}}",
  project_idea: "{{idea}}",
  service_line_phrase: "{{phrase}}",
  service_line_area: "{{area}}",
};
const contract: SequenceContract = {
  tokens,
  zones: ["America/Detroit"],
  approvalDate: "2026-12-21",
  scheduledTraffic: 0,
  verifiedSequenceUpdatedAt: "2026-12-21T12:34:00Z",
};
const checked = { facts: true, copy: true, attachment: true, schedule: true };
function isolatedProvider() {
  const mock = simulator();
  const m = mock.s;
  m.test = false;
  m.sequenceName = "MECG W27 Outreach";
  m.templateHash = digest(sequenceDraft(m, sender, tokens));
  m.contractHash = digest(contract);
  Object.assign(mock.sequence, { name: m.sequenceName, updated_at: contract.verifiedSequenceUpdatedAt });
  return mock;
}
test("Setup, proof gates and the dispatch boundary · isolated PostgreSQL + synthetic transport", async (t) => {
  const f = await fixture();
  t.after(f.close);
  const folder = mkdtempSync(join(tmpdir(), "mecg-synthetic-test-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const never: typeof fetch = async () => {
    throw Error("External requests forbidden in the test suite");
  };
  const noNetwork = t.mock.method(globalThis, "fetch", never);
  const mock = isolatedProvider();
  const m = mock.s;
  const originalBinding = boundSettings.parse({ manifest: m, contract });
  const env = { ...f.env, binding: digest(m), test: false, connected: true };
  const worker = { ...env, sql: f.agentEnv.sql };
  const op = <T>(fn: Parameters<typeof ownerTransaction<T>>[2]) => ownerTransaction(f.root, env, fn);
  const row = synthetic();
  const id = row.id;
  const packet = loadPdf();
  const key = randomBytes(32).toString("hex");
  // These variables exist in this test process only. Exercise the actual
  // signed-packet path with a disposable key and synthetic cover pages.
  process.env.MECG_OUTREACH_PACKET_KEY = key;
  process.env.MECG_OUTREACH_SOFTWARE_DECK_SHA256 = packet.manifest.sourceHash;
  t.after(() => {
    delete process.env.MECG_OUTREACH_PACKET_KEY;
    delete process.env.MECG_OUTREACH_SOFTWARE_DECK_SHA256;
  });
  const source = { ...packet.manifest, synthetic: false };
  const signed = {
    ...source,
    signature: createHmac("sha256", key).update(canonicalJson(source)).digest("hex"),
  };
  const receipts = testIds.map((test, i) => {
    const file = "synthetic-" + test + ".test";
    const path = join(folder, file);
    saveFile(path, { synthetic: true, test, fixtureNumber: i });
    return {
      test,
      file,
      sha256: hashFile(path),
      verdict: "pass",
      observed: "Test double for the evidence validation code only.",
      checkedAt: "2026-12-21T18:02:00Z",
      expiresAt: "2027-01-20T18:02:00Z",
      surface:
        test === "T19"
          ? "reviewed-pdf"
          : ["T22", "T23"].includes(test)
            ? "controlled-workspace"
            : "controlled-apollo",
    };
  });
  await t.test(
    "Local inputs require private folders and files. Initial signers and their IDs are protected",
    async () => {
      assert.throws(() => location("relative"));
      assert.throws(() => location(join(process.cwd(), "example.json")));
      const p = join(folder, "wrong-mode.test");
      writeFileSync(p, "x");
      chmodSync(p, 0o644);
      assert.throws(() => bytes(p));
      assert.throws(() => saveFile(p, {}));
      await f.reset();
      await f.root.begin(async (db) => {
        await scoped(db);
        await db`truncate users cascade`;
      });
      const roster = team.map((u) => ({
        id: u.id,
        name: u.name,
        role: u.role,
        email: u.email,
        authority: u.approver ? "approver" : u.principal ? "principal" : "member",
      }));
      await assert.rejects(op((ctx) => bootstrap(ctx, roster.slice(1))));
      assert.equal((await op((ctx) => bootstrap(ctx, roster))).created, team.length);
      await assert.rejects(
        op((ctx) => bootstrap(ctx, roster)),
        /already/,
      );
      assert.ok((await readWorkspace(env, owner)).actor.principal);
      await assert.rejects(readWorkspace(env, { ...vp, email: approver.email }));
      await assert.rejects(
        mutate(env, owner, {
          op: "member",
          id: approver.id,
          name: "Test",
          email: vp.email,
          role: "vp",
          active: false,
          version: 1,
        }),
      );
    },
  );
  await t.test(
    "The private register screens aliases, retains former clients and requires current board review",
    async () => {
      await f.reset();
      const candidates = [0, 1, 2, 3].map((i) => synthetic(i));
      candidates[0].aliases = ["us.products.example.test"];
      candidates[2].parent = "family.example.test";
      for (const c of candidates) {
        c.research.ledgerCheckedOn = "";
        await f.seed(c);
      }
      const source = {
        date: "2026-12-21",
        clients: ["products.example.test"],
        conversations: [candidates[1].domain],
        campaigns: ["family.example.test"],
      };
      const plan = await ownerTransaction(f.root, env, (ctx) => applyRegister(ctx, source));
      assert.equal(plan.matched, 3);
      assert.equal(plan.committed, false);
      assert.equal((await readWorkspace(env, owner)).config.register, null);
      await assert.rejects(
        op((ctx) => applyRegister(ctx, { ...source, clients: [row.contact!.address] }, true)),
      );
      await assert.rejects(op((ctx) => applyRegister(ctx, { ...source, date: "2026-11-01" }, true)));
      const confirm = async () => {
        const view = await readWorkspace(env, owner);
        return {
          op: "confirmRegister",
          digest: view.config.register!.digest,
          version: view.config.version,
          checkedClients: true,
          checkedSuppression: true,
          checkedConversations: true,
        };
      };
      await op((ctx) => applyRegister(ctx, source, true));
      const checks = await confirm();
      const report = async () =>
        Promise.all(candidates.map(async (c) => (await readCompany(env, owner, c.id)).result.gate));
      const before = await report();
      assert.deepEqual(
        before.map((g) => g.status),
        ["cut", "cut", "hold", "hold"],
      );
      assert.match(before[2].reason, /campaign/);
      await assert.rejects(mutate(env, owner, checks));
      await assert.rejects(mutate(env, vp, checks));
      await assert.rejects(mutate(env, approver, { ...checks, checkedSuppression: false }));
      await mutate(env, approver, checks);
      assert.equal((await report())[3].status, "pass");
      const unchanged = await ownerTransaction(f.root, env, (ctx) => applyRegister(ctx, source, true));
      assert.equal(unchanged.unchanged, true);
      assert.equal((await report())[3].status, "pass");
      const refresh = { date: "2026-12-22", clients: ["new.example.test"], campaigns: [], conversations: [] };
      await op((ctx) => applyRegister(ctx, refresh, true));
      assert.equal((await report())[0].status, "cut");
      assert.equal((await report())[3].status, "hold");
      await assert.rejects(mutate(env, approver, checks));
      await mutate(env, approver, await confirm());
      assert.equal((await report())[3].status, "pass");
      const persisted = await f.root.begin(async (db) => {
        await scoped(db);
        return db`select * from company_register`;
      });
      assert.equal(persisted.length, 2);
      assert.ok(
        persisted.every((v) => v.digest.length === 64 && !JSON.stringify(v).includes("example.test")),
      );
      f.setNow("2027-01-22T19:00:00Z");
      assert.equal((await report())[3].status, "hold");
    },
  );
  async function releaseFixture(m = mock.s) {
    const binding = m.senderApproverId ? boundSettings.parse({ manifest: m, contract }) : originalBinding;
    env.binding = worker.binding = digest(m);
    await f.reset();
    await f.seed(row);
    await assert.rejects(
      verifyPacket(packet.bytes, { ...signed, sender: { ...sender, name: "Altered" } }, false),
      /Regenerate/,
    );
    await assert.rejects(verifyPacket(packet.bytes, { ...signed, sourceHash: digest("other") }, false));
    assert.ok((await verifyPacket(packet.bytes, signed, false)).checked);
    await assert.rejects(
      op((ctx) => bind(ctx, { ...binding, contract: { ...contract, zones: ["America/Chicago"] } })),
    );
    if (m.senderApproverId) {
      // A private proof is mandatory. A signer whose name differs from the
      // monitored mailbox is rejected, even when the entire contract matches.
      await assert.rejects(
        op((ctx) => bind(ctx, binding)),
        /verified sender/,
      );
      // Seed a new, matching fixture instead of editing a protected identity.
      await f.reset(sender.name);
      await f.seed(row);
      const wrong = { ...binding, manifest: { ...binding.manifest, senderApproverId: owner.id } };
      env.binding = digest(wrong.manifest);
      await assert.rejects(
        op((ctx) => bind(ctx, wrong)),
        /verified sender/,
      );
      env.binding = worker.binding;
    }
    const bound = await op((ctx) => bind(ctx, binding));
    const results = {
      manifest: bound.manifest,
      reviewer: approver.id,
      testSequence: "separate-controlled-simulation",
      controlledInboxes: true,
      testOnly: true,
      results: receipts,
    };
    await assert.rejects(
      op((ctx) => recordEvidence(ctx, { ...results, testSequence: m.sequence }, folder, m)),
    );
    await assert.rejects(op((ctx) => recordEvidence(ctx, { ...results, reviewer: owner.id }, folder, m)));
    await assert.rejects(
      op((ctx) =>
        recordEvidence(
          ctx,
          {
            ...results,
            results: receipts.map((r) => (r.test === "T12" ? { ...r, surface: "isolated-database" } : r)),
          },
          folder,
          m,
        ),
      ),
      /simulation/,
    );
    await assert.rejects(
      op((ctx) =>
        recordEvidence(
          ctx,
          {
            ...results,
            results: receipts.map((r) => (r.test === "T25" ? { ...r, sha256: digest("wrong") } : r)),
          },
          folder,
          m,
        ),
      ),
      /changed/,
    );
    assert.equal((await readWorkspace(env, approver)).guard.missing.length, 25);
    await ownerTransaction(f.root, env, (ctx) => recordEvidence(ctx, results, folder, m));
    const w = await readWorkspace(env, approver);
    assert.equal(w.guard.tests.length, 25);
    await assert.rejects(
      mutate(env, owner, {
        op: "release",
        manifest: w.guard.manifest,
        version: w.config.version,
        signOff: true,
      }),
    );
    await mutate(env, approver, {
      op: "release",
      manifest: w.guard.manifest,
      version: w.config.version,
      signOff: true,
    });
    await attach(env, vp, id, 1, packet.name, packet.bytes, signed);
    assert.ok((await readCompany(env, approver, id)).preview.problems.some((s) => s.includes("Synthetic")));
  }
  await t.test("Test flag, hash, reviewer, origin, copy and PDF gates all fail closed", async () => {
    await releaseFixture();
    assert.equal(mock.calls.length, 0);
  });
  async function readyToDispatch(mock: ReturnType<typeof simulator>) {
    await releaseFixture(mock.s);
    // Emulate the manual intake boundary only inside the disposable database.
    await f.root.begin(async (db) => {
      await scoped(db);
      await db`update companies set origin='manual' where mecg_id=${id}`;
    });
    const before = await readCompany(env, approver, id);
    assert.deepEqual(before.preview.problems, []);
    const version = before.row.version;
    await mutate(env, approver, { op: "review", id, version, confirm: checked, digest: before.digest });
    const reviewed = await readCompany(env, approver, id);
    await mutate(env, approver, { op: "approve", items: [{ id, version, receipt: reviewed.receipt }] });
    const approved = await readCompany(env, owner, id);
    const confirm = {
      op: "confirm",
      id,
      version: approved.row.version,
      digest: approved.digest,
      approval: approved.row.approval!.id,
    };
    if (mock.s.senderApproverId) {
      assert.equal(approved.row.approval?.senderApproverId, approver.id);
      assert.equal(approved.row.approval?.confirmations, 0);
      await assert.rejects(mutate(env, owner, { ...confirm, step: 1 }));
      await f.root.begin(async (db) => {
        await scoped(db);
        assert.equal((await db`select * from jobs where kind='enroll'`).length, 1);
        assert.equal((await db`select * from confirmations`).length, 0);
      });
    } else {
      await f.root.begin(async (db) => {
        await scoped(db);
        assert.equal((await db`select * from jobs where kind='enroll'`).length, 0);
      });
      await mutate(env, owner, { ...confirm, step: 1 });
      await assert.rejects(mutate(env, owner, { ...confirm, step: 2 }));
      f.setNow("2026-12-22T16:01:00Z");
    }
    const controls = async () => (await readWorkspace(env, owner)).config;
    const resume = async () =>
      mutate(env, owner, { op: "resume", version: (await controls()).version, acknowledge: true });
    await resume();
    const freeze = { op: "freeze", version: (await controls()).version };
    await assert.rejects(mutate(env, vp, freeze));
    await mutate(env, owner, freeze);
    f.setNow("2026-12-23T13:05:00Z");
    await f.root.begin(async (db) => {
      await scoped(db);
      await db`update jobs set available_at=${env.now()}`;
    });
    const sync = () => synchronize(worker, mock.api, { mode: "full", contract });
    assert.equal((await sync()).status, "ok");
    assert.equal(mock.contacts.length, 0);
    await resume();
    f.setNow("2026-12-23T13:15:00Z");
    return sync;
  }
  const state = async () => (await readCompany(env, owner, id)).row.dispatch;
  const step = (mock: ReturnType<typeof simulator>) => deliver(worker, mock.api);
  const press = async (who = owner, op = "send") => {
    const { row } = await readCompany(env, owner, id);
    const ref = { op, id, version: row.version };
    return mutate(
      env,
      who,
      op === "send" ? { ...ref, approval: row.approval!.id, digest: row.approval!.digest } : ref,
    );
  };
  const later = (seconds: number) => f.setNow(new Date(+env.now() + seconds * 1000).toISOString());
  const sends = (mock: ReturnType<typeof simulator>) =>
    mock.calls.filter((c) => c.path.endsWith("/send_now")).length;
  async function toReady(mock: ReturnType<typeof simulator>) {
    await step(mock);
    assert.equal((await state())?.state, "attach");
    mock.drafts[0].attachment_ids = ["packet"];
    later(61);
    await step(mock);
    assert.equal((await state())?.state, "ready");
  }
  async function pressSend(mock: ReturnType<typeof simulator>) {
    await toReady(mock);
    await press();
    later(21);
    mock.data.now = env.now().toISOString();
    assert.deepEqual(await step(mock), { status: "ok", sent: 1 });
  }
  async function enrolled(change?: (m: ReturnType<typeof simulator>) => void) {
    const m = isolatedProvider();
    change?.(m);
    const sync = await readyToDispatch(m);
    assert.equal((await sync()).status, "ok");
    return { m, sync };
  }
  await t.test("Send · nothing leaves without the click, and one click sends one exact email", async () => {
    const { m, sync } = await enrolled();
    await toReady(m);
    const draft = m.calls.find((c) => c.path === "/emailer_messages")!.body;
    assert.equal(draft.enable_tracking, false);
    assert.equal(m.drafts.length, 1);
    for (let i = 0; i < 3; i++) {
      later(60);
      await step(m);
    }
    assert.equal(sends(m), 0);
    for (const who of [approver, vp]) await assert.rejects(press(who), /account owner|sender/);
    await press();
    assert.equal((await state())?.state, "requested");
    await assert.rejects(press(), /not ready/);
    await step(m);
    assert.equal(sends(m), 0, "The undo window holds the email.");
    await press(owner, "unsend");
    later(30);
    await step(m);
    assert.equal(sends(m), 0);
    assert.equal((await state())?.state, "ready");
    await press();
    later(21);
    m.data.now = env.now().toISOString();
    await Promise.all([step(m), step(m)]);
    await step(m);
    assert.equal(sends(m), 1);
    const done = await readCompany(env, owner, id);
    assert.equal(done.row.dispatch?.state, "sent");
    assert.equal(done.activities.filter((e) => e.kind === "sent").length, 1);
    await assert.rejects(press(owner, "unsend"), /already/);
    await assert.rejects(press(), /not ready/);
    later(60);
    assert.equal((await sync()).status, "ok");
    const synced = await readCompany(env, owner, id);
    assert.equal(synced.row.stage, "Enrolled");
    assert.equal(synced.activities.filter((e) => e.kind === "sent").length, 1);
  });
  await t.test("Send · a changed draft, a missing file or an extra file stops before Apollo", async () => {
    const { m } = await enrolled();
    await toReady(m);
    const draft = m.drafts[0];
    const attempts: [Record<string, unknown>, RegExp][] = [
      [{ subject: "Changed" }, /differs/],
      [{ body_html: "Hi" }, /differs/],
      [{ to_email: "someone@example.test" }, /recipient/],
      [{ cc_emails: ["someone@example.test"] }, /recipient/],
      [{ email_account_id: "other" }, /mailbox/],
      [{ enable_tracking: true }, /Tracking/],
      [{ attachment_ids: [] }, /one PDF/],
      [{ attachment_ids: ["a", "b"] }, /one PDF/],
    ];
    for (const [edit, message] of attempts) {
      const original = { ...draft };
      await press();
      Object.assign(draft, edit);
      later(21);
      await step(m);
      const d = await state();
      assert.equal(d?.state, "ready");
      assert.match(d!.problem!, message);
      Object.assign(draft, original);
    }
    assert.equal(sends(m), 0);
  });
  await t.test("T16 · an emergency stop empties the send queue for good", async () => {
    const { m } = await enrolled();
    await toReady(m);
    await press();
    await mutate(env, owner, { op: "kill" });
    const d = await state();
    assert.equal(d?.state, "ready");
    assert.match(d!.problem!, /paused/);
    later(30);
    await step(m);
    assert.equal(sends(m), 0);
    await assert.rejects(press());
  });
  await t.test("Send · a queued email waits for 8 am and expires at 11", async () => {
    const { m } = await enrolled();
    await toReady(m);
    await press();
    f.setNow("2026-12-23T16:01:00Z");
    await step(m);
    assert.equal(sends(m), 0);
    assert.match((await state())!.problem!, /window/);
    await assert.rejects(press(), /window/);
  });
  await t.test("Send · a lost response never sends twice", async () => {
    const { m } = await enrolled();
    await toReady(m);
    for (const arrived of [false, true]) {
      await press();
      later(21);
      m.data.now = env.now().toISOString();
      const lossy = apollo(m.s, async (method, path, options) => {
        if (path.endsWith("/send_now")) {
          if (arrived) await m.handler(method, path, options);
          throw new ApolloFailure(0, true);
        }
        return m.handler(method, path, options);
      });
      await deliver(worker, lossy);
      if (!arrived) {
        assert.equal((await state())?.state, "sending");
        await assert.rejects(press(), /not ready/);
        later(130);
        await step(m);
        assert.equal((await state())?.state, "ready");
        assert.match((await state())!.problem!, /did not receive/);
      }
    }
    assert.equal((await state())?.state, "sent");
    assert.equal(sends(m), 1);
    assert.equal(m.messages.length, 1);
  });
  await t.test("Send · the website role cannot forge a state or a sender", async () => {
    const { m } = await enrolled();
    await step(m);
    const attempt = (user: string, set: string) =>
      env.sql.begin(async (db) => {
        await scoped(db, user);
        const rows = await db.unsafe("update dispatches set " + set + " returning approval_id");
        if (!rows.length) throw Error("No visible row");
      });
    await assert.rejects(attempt(owner.id, "state='ready'"));
    await assert.rejects(attempt(owner.id, "state='sent'"));
    m.drafts[0].attachment_ids = ["packet"];
    later(61);
    await step(m);
    const queue = (by: string) => `state='requested',requested_at=now(),requested_by='${by}'`;
    await assert.rejects(attempt(owner.id, queue(vp.id)));
    await assert.rejects(attempt(approver.id, queue(approver.id)));
    await assert.rejects(attempt(vp.id, queue(vp.id)));
    await assert.rejects(attempt(owner.id, "message_id='other'"), /permission/);
  });
  await t.test(
    "Exact approvals → separate owner actions → freeze → release → one enrollment → one synced thread",
    async () => {
      const sync = await readyToDispatch(mock);
      const outcome = await sync();
      assert.equal(outcome.status, "ok", JSON.stringify(outcome));
      const enrolled = await readCompany(env, owner, id);
      assert.equal(enrolled.row.stage, "Enrolled");
      assert.equal(enrolled.row.apolloId, mock.contacts[0].id);
      assert.equal(mock.contacts.length, 1);
      assert.equal(mock.calls.filter((c) => c.path.endsWith("add_contact_ids")).length, 1);
      f.setNow("2026-12-23T13:16:00Z");
      await pressSend(mock);
      f.setNow("2026-12-23T13:20:00Z");
      const again = await sync();
      assert.equal(again.status, "ok", JSON.stringify(again));
      assert.equal((await sync()).status, "ok");
      assert.equal(mock.calls.filter((c) => c.path.endsWith("add_contact_ids")).length, 1);
      await f.root.begin(async (db) => {
        await scoped(db);
        assert.equal((await db`select * from enrollments`).length, 1);
        assert.equal((await db`select * from activities where kind='sent'`).length, 1);
      });
    },
  );
  await t.test(
    "T16/T17 · a lost write response stops the sequence and cannot replay enrollment",
    async () => {
      const lost = isolatedProvider();
      await readyToDispatch(lost);
      const api = apollo(lost.s, async (method, path, options) => {
        const response = await lost.handler(method, path, options);
        if (path.endsWith("add_contact_ids")) throw new ApolloFailure(0, true);
        return response;
      });
      const failure = await synchronize(worker, api, { mode: "full", contract });
      assert.equal(failure.status, "failed");
      const { config } = await readWorkspace(env, owner);
      assert.equal(config.frozen, true);
      assert.ok(config.killRequested && config.killConfirmed);
      assert.equal(config.release, null);
      assert.equal(lost.sequence.active, false);
      f.setNow("2026-12-23T13:35:00Z");
      await synchronize(worker, api, { mode: "full", contract });
      assert.equal(lost.calls.filter((c) => c.path.endsWith("add_contact_ids")).length, 1);
      await f.root.begin(async (db) => {
        await scoped(db);
        assert.equal((await db`select state from jobs where kind='enroll'`)[0].state, "uncertain");
      });
      lost.deliver("2026-12-23T14:00:00Z");
      assert.equal(lost.messages.length, 0);
    },
  );
  await t.test(
    "T9 · a verified sender's single approval covers the sequence only when the pinned mailbox belongs to that approver",
    async () => {
      const direct = isolatedProvider();
      direct.s.senderApproverId = approver.id;
      assert.throws(() => boundSettings.parse({ manifest: direct.s, contract }), /separate proof/);
      direct.s.proof.approverMailbox = digest("synthetic sender identity verification");
      const sync = await readyToDispatch(direct);
      assert.equal((await sync()).status, "ok");
      assert.equal(direct.contacts.length, 1);
      assert.equal((await sync()).status, "ok");
      assert.equal(direct.calls.filter((c) => c.path.endsWith("add_contact_ids")).length, 1);
      const enrolled = await readCompany(env, owner, id);
      assert.equal(enrolled.row.stage, "Enrolled");
      assert.equal(enrolled.row.approval?.senderApproverId, approver.id);
      assert.equal(enrolled.row.approval?.confirmations, 0);
      await toReady(direct);
      await assert.rejects(press(vp), /sender/);
      await press(approver);
      later(21);
      direct.data.now = env.now().toISOString();
      assert.deepEqual(await step(direct), { status: "ok", sent: 1 });
    },
  );
  assert.equal(noNetwork.mock.callCount(), 0);
});
test("Alert relay restricts the destination and retries with the same idempotency key", async () => {
  const requests: RequestInit[] = [];
  const target = "https://alerts.example.test/receive",
    origin = new URL(target).origin;
  const fetchStub: typeof fetch = async (_, init) => {
    requests.push(init!);
    return new Response("", { status: requests.length === 1 ? 503 : 202 });
  };
  const bearer = randomBytes(20).toString("hex");
  assert.throws(() => relay(target, "https://different.example.test", bearer, fetchStub));
  const post = relay(target, origin, bearer, fetchStub);
  const n = {
    id: "test-alert-1",
    audience: "approver",
    kind: "Reply",
    company: "opaque-id",
    created: "2026-12-23T15:00:00Z",
  } as const;
  await assert.rejects(post(n), /queued/);
  await post(n);
  assert.equal(requests.length, 2);
  for (const r of requests) {
    assert.equal(new Headers(r.headers).get("Idempotency-Key"), n.id);
    assert.deepEqual(JSON.parse(String(r.body)), {
      id: n.id,
      audience: n.audience,
      event: n.kind,
      occurred: n.created,
      mecgId: n.company,
    });
  }
});
