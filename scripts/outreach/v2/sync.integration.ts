import { test } from "node:test";
import assert from "node:assert/strict";
import { readWorkspace, mutate, readCompany } from "../../../src/lib/outreach/workspace.ts";
import { digest, scoped } from "../../../src/lib/outreach/database.ts";
import { synchronize, type AlertNotice } from "../../../src/lib/outreach/sync.ts";
import { pipelineGroups } from "../../../src/app/member/outreach/grid-data.ts";
import { simulator } from "./simulator.ts";
import { fixture, synthetic, approver, owner, vp, loadPdf, manual } from "./synthetic.ts";

test("Apollo contract simulation · network disabled", async (t) => {
  const f = await fixture();
  t.after(f.close);
  const env = f.env;
  const agent = f.agentEnv;
  const a = synthetic(0),
    pdf = loadPdf().bytes;
  const notices: AlertNotice[] = [];
  const channel = async (n: AlertNotice) => {
    notices.push(n);
  };
  const first = "2026-12-23T14:00:00.000Z";
  const reply = "2026-12-23T14:10:00.000Z";
  const next = "2026-12-23T14:14:00.000Z";
  async function begin(enrolled = true) {
    await f.reset();
    notices.length = 0;
    const mock = simulator();
    Object.assign(env, { connected: true, binding: digest(mock.s) });
    Object.assign(agent, { connected: true, binding: digest(mock.s) });
    await f.seed(a, "Review", pdf);
    if (!enrolled) return mock;
    const company = await readCompany(env, approver, a.id);
    await mutate(env, approver, {
      op: "review",
      id: a.id,
      version: 1,
      digest: company.digest,
      confirm: { facts: true, attachment: true, schedule: true, copy: true },
    });
    const receipt = (await readCompany(env, approver, a.id)).receipt;
    await mutate(env, approver, { op: "approve", items: [{ id: a.id, version: 1, receipt }] });
    const signed = await readCompany(env, owner, a.id);
    const consent = {
      op: "confirm",
      approval: signed.row.approval!.id,
      id: a.id,
      version: 2,
      digest: signed.digest,
    };
    await mutate(env, owner, { ...consent, step: 1 });
    f.setNow("2026-12-22T16:02:00Z");
    // These cases start from a delivered email, so record its Send permission.
    await f.root.begin(async (db) => {
      await scoped(db);
      await db`insert into confirmations(approval_id,actor_id,step,created_at) values(${consent.approval},${owner.id},2,${env.now()})`;
    });
    const remote = mock.record(a, signed.approvedPreview!.variables);
    await f.root.begin(async (db) => {
      await scoped(db);
      await db`update companies set stage='Enrolled',apollo_account_id=${String(remote.account_id)} where mecg_id=${a.id}`;
      await db`update contacts set apollo_contact_id=${String(remote.id)} where mecg_id=${a.id}`;
      await db`insert into enrollments(mecg_id,contact_id,sequence_id,approval_id,status) values(${a.id},${signed.row.contactId},${mock.s.sequence},${signed.row.approval!.id},'active')`;
      await db`update jobs set state='done' where kind='enroll'`;
    });
    f.setNow(first);
    return mock;
  }
  async function run(mock: ReturnType<typeof simulator>, mode: "full" | "events" | "control" = "full") {
    const result = await synchronize(agent, mock.api, { mode, channel });
    assert.equal(result.status, "ok", "problem" in result ? (result.problem ?? "") : result.status);
  }
  await t.test("T9 · unapproved rows cannot be pushed or searched", async () => {
    const m = await begin(false);
    await run(m);
    assert.equal(m.contacts.length, 0);
    assert.equal(
      m.calls.filter(
        (c) => c.path === "/contacts" || c.path.endsWith("add_contact_ids") || c.path.includes("match"),
      ).length,
      0,
    );
  });
  function candidate(m: ReturnType<typeof simulator>, id = "new-match", staff = 155, verified = true) {
    m.data.organization = { id: "org-1", primary_domain: a.domain, estimated_num_employees: staff };
    m.data.people = [
      { id: "ceo", title: "CEO", has_email: true },
      { id: "other", title: "Director of Sales", has_email: true },
      { id, title: "VP of Operations", first_name: "Example", has_email: true },
    ];
    m.data.person = {
      ...m.data.people.at(-1),
      last_name: "Fixture",
      email: id + "@" + a.domain,
      email_status: verified ? "verified" : "invalid",
      organization_id: "org-1",
      organization: m.data.organization,
    };
  }
  async function lookup(m: ReturnType<typeof simulator>, maxCredits = 2) {
    const d = await readCompany(env, approver, a.id);
    const ask = { op: "enrich", rows: [{ id: a.id, version: d.row.version }], maxCredits };
    await assert.rejects(mutate(env, vp, ask));
    await assert.rejects(mutate(env, owner, ask));
    await mutate(env, approver, ask);
    return synchronize(agent, m.api, { mode: "full", allowLookup: true, channel });
  }
  async function prospect() {
    const m = await begin(false);
    await f.reset();
    await f.seed({ ...a, choices: { ...a.choices, timeZone: "America/Detroit" }, contact: null });
    return m;
  }
  await t.test(
    "T2 · reserve lookup credits, filter titles, enrich one and stop before any contact creation",
    async () => {
      const m = await prospect();
      candidate(m);
      const result = await lookup(m);
      assert.equal(result.status, "ok");
      assert.equal("credits" in result && result.credits?.used, 2);
      assert.equal(m.data.used, 2);
      assert.equal(m.contacts.length, 0);
      const c = await readCompany(env, owner, a.id);
      assert.equal(c.row.contact?.title, "VP of Operations");
      assert.equal(c.result.verified, true);
      assert.equal(c.row.organization?.staff, 155);
      await assert.rejects(lookup(m));
      await run(m);
      assert.equal(m.data.used, 2);
    },
  );
  await t.test(
    "T2 · the paid match prioritizes the eligible service owner even when listed second",
    async () => {
      const m = await prospect();
      candidate(m);
      m.data.people.unshift({ id: "first", title: "VP of Strategy", has_email: true });
      assert.equal((await lookup(m)).status, "ok");
      const d = await readCompany(env, owner, a.id);
      assert.equal(d.row.contact?.title, "VP of Operations");
      assert.equal(m.data.used, 2);
    },
  );
  await t.test(
    "T4/T5 · low headcount, no titles and failed verification are recorded without enrollment",
    async () => {
      for (const scenario of ["small", "empty", "invalid"]) {
        const m = await prospect();
        candidate(m, "synthetic", scenario === "small" ? 7 : 155, false);
        if (scenario === "empty") m.data.people = [];
        assert.equal((await lookup(m)).status, "ok");
        assert.equal(m.data.used, scenario === "invalid" ? 2 : 1);
        const c = await readCompany(env, owner, a.id);
        assert.equal(c.row.contact, null);
        assert.equal(c.result.tier, scenario === "small" ? "X" : "C");
        assert.equal(c.row.organization?.staff, scenario === "small" ? 7 : 155);
        assert.equal(m.contacts.length, 0);
        if (scenario === "small")
          assert.equal(
            m.calls.some((v) => v.path.includes("people/")),
            false,
          );
      }
    },
  );
  await t.test(
    "An Apollo opt-out found during a match is permanent without importing the address",
    async () => {
      const m = await prospect();
      candidate(m);
      m.data.person.email_unsubscribed = true;
      assert.equal((await lookup(m)).status, "ok");
      const d = await readCompany(env, owner, a.id);
      assert.equal(d.row.contact, null);
      assert.equal(d.row.stage, "Opted out");
      assert.equal(d.result.tier, "X");
      assert.equal(m.contacts.length, 0);
      await f.root.begin(async (db) => {
        await scoped(db);
        assert.equal((await db`select * from suppression`).length, 3);
        assert.equal((await db`select * from contacts`).length, 0);
        assert.equal((await db`select * from enrollments`).length, 0);
      });
      await assert.rejects(lookup(m));
      assert.equal(m.data.used, 2);
    },
  );
  await t.test("Credit reporting failure cannot discard an opt-out or import the recipient", async () => {
    const m = await prospect();
    candidate(m);
    m.data.person.email_unsubscribed = true;
    const read = m.api.credits;
    m.api.credits = async () => {
      if (m.data.used === 2) throw Error("Synthetic billing outage");
      return read();
    };
    assert.equal((await lookup(m)).status, "failed");
    const d = await readCompany(env, owner, a.id);
    assert.equal(d.row.stage, "Opted out");
    assert.equal(d.row.contact, null);
    await assert.rejects(lookup(m));
    assert.equal(m.data.used, 2);
  });
  await t.test("Lookup credit ceiling is enforced before chargeable requests", async () => {
    const m = await prospect();
    candidate(m);
    assert.equal((await lookup(m, 1)).status, "failed");
    assert.equal(m.data.used, 0);
    assert.equal(
      m.calls.some((v) => v.path.includes("organizations/")),
      false,
    );
  });
  await t.test(
    "T15 · a closed contact is excluded before paid matching and the replacement needs new approval",
    async () => {
      const m = await begin();
      m.deliver(first);
      Object.assign(m.messages[0], { bounce: true, failed_at: reply });
      f.setNow(next);
      await run(m);
      await f.root.begin(async (db) => {
        await scoped(db);
        await db`update companies set choices=jsonb_set(choices,'{timeZone}','"America/Detroit"') where mecg_id=${a.id}`;
      });
      assert.equal(m.status(m.contacts[0]).status, "finished");
      candidate(m);
      m.data.people.unshift({ id: a.contact!.apolloPersonId, title: a.contact!.title, has_email: true });
      assert.equal((await lookup(m)).status, "ok");
      assert.equal(m.calls.filter((v) => v.path === "/people/match")[0]?.params.id, "new-match");
      const v = await readCompany(env, approver, a.id);
      assert.equal(v.row.approval, null);
      assert.equal(v.row.stage, "Review");
      assert.equal(v.pastContacts.length, 1);
      assert.equal(v.row.contact?.apolloPersonId, "new-match");
      assert.equal(v.row.enrollment, null);
      assert.equal(m.contacts.length, 1);
      const manualContact = manual(a).contact;
      await assert.rejects(
        mutate(env, vp, { op: "contact", id: a.id, version: v.row.version, contact: manualContact }),
      );
    },
  );
  await t.test("T10 and T11 · modeled dates, same thread, holiday gap and no early restart", async () => {
    const m = await begin();
    m.deliver(first);
    f.setNow("2026-12-23T17:00:00Z");
    Object.assign(m.status(m.contacts[0]), { status: "paused", auto_unpause_at: "2027-01-05T13:00:00Z" });
    await run(m);
    const pause = await readCompany(env, owner, a.id);
    assert.equal(pause.row.stage, "Paused");
    for (let n = 0; n < 12; n++) {
      const dt = new Date("2026-12-24T14:00:00Z");
      dt.setUTCDate(dt.getUTCDate() + n);
      m.deliver(dt.toISOString());
    }
    assert.equal(m.messages.length, 1);
    for (const day of ["2027-01-05", "2027-01-14"]) {
      const at = day + "T14:00:00Z";
      f.setNow(at);
      m.deliver(at);
      await run(m);
    }
    assert.deepEqual(
      m.messages.map((v) => String(v.completed_at).slice(0, 10)),
      ["2026-12-23", "2027-01-05", "2027-01-14"],
    );
    assert.equal(new Set(m.messages.map((x) => x.provider_thread_id)).size, 1);
    assert.equal((await readCompany(env, vp, a.id)).activities.filter((x) => x.kind === "sent").length, 3);
  });
  await t.test(
    "A missing holiday pause freezes delivery and is never described as an auto-restart",
    async () => {
      const m = await begin();
      m.deliver(first);
      f.setNow("2026-12-23T17:00:00Z");
      const result = await synchronize(agent, m.api, { mode: "full", channel });
      assert.equal(result.status, "failed");
      assert.equal(m.status(m.contacts[0]).status, "paused");
      const d = await readCompany(env, approver, a.id);
      assert.equal(d.row.stage, "Paused");
      assert.match(d.row.reason, /verified restart/);
    },
  );
  for (const colleague of [false, true])
    await t.test(
      colleague
        ? "T13 · colleague reply closes the account"
        : "T12 · reply finishes the contact and alerts the designated VP",
      async () => {
        const m = await begin();
        m.deliver(first);
        m.respond(m.contacts[0], "willing_to_meet", reply, colleague);
        f.setNow(next);
        await run(m, "events");
        const d = await readCompany(env, vp, a.id);
        assert.equal(d.row.stage, "Replied");
        assert.equal(d.row.respondedAt, reply);
        assert.equal(m.status(m.contacts[0]).status, "finished");
        assert.equal(d.row.enrollment?.status, "finished");
        assert.equal(notices.length, 1);
        assert.equal(notices[0].audience, "approver");
        assert.ok(Date.parse(notices[0].created) - Date.parse(reply) <= 15 * 60_000);
        assert.ok(d.row.provider.thread?.startsWith("https://app.apollo.io/"));
        for (const day of ["2027-01-05", "2027-01-14"]) m.deliver(day + "T14:00:00Z");
        assert.equal(m.messages.filter((r) => r.contact_id === m.contacts[0].id).length, 1);
      },
    );
  await t.test("An unavailable task or credit API cannot hide a reply or prevent a stop", async () => {
    for (const endpoint of ["tasks", "credits"] as const) {
      const m = await begin();
      m.deliver(first);
      m.respond(m.contacts[0], "willing_to_meet", reply);
      f.setNow(next);
      const unavailable = async () => {
        throw Error("synthetic provider outage");
      };
      const result = await synchronize(
        agent,
        { ...m.api, [endpoint]: unavailable },
        { mode: "full", channel },
      );
      assert.equal(result.status, "failed");
      assert.equal(notices[0].kind, "Reply");
      assert.equal(m.status(m.contacts[0]).status, "finished");
      assert.equal((await readCompany(env, vp, a.id)).row.stage, "Replied");
    }
  });
  await t.test("Separate outbound failures cannot turn off replies or emergency controls", async () => {
    const m = await begin();
    m.deliver(first);
    m.respond(m.contacts[0], "willing_to_meet", reply);
    f.setNow(next);
    const broken = {
      outboundProblem: "Synthetic missing relay",
      channel: async () => {
        throw Error("No relay");
      },
    };
    const run1 = await synchronize(agent, m.api, { ...broken, mode: "full" });
    assert.equal(run1.status, "failed");
    assert.equal((await readCompany(env, vp, a.id)).row.stage, "Replied");
    assert.equal(m.status(m.contacts[0]).status, "finished");
    await mutate(env, owner, { op: "kill" });
    assert.equal((await synchronize(agent, m.api, { ...broken, mode: "control" })).status, "ok");
    assert.equal(m.sequence.active, false);
    await run(m);
    assert.equal(notices.filter((n) => n.kind === "Reply").length, 1);
  });
  await t.test(
    "A mismatch stops the whole sequence and repeat pulls preserve stop confirmation",
    async () => {
      for (const change of [
        { attachment_ids: [] },
        { enable_click_tracking: true },
        { to_email: "different@" + a.domain },
      ]) {
        const m = await begin();
        m.deliver(first);
        Object.assign(m.messages[0], change);
        for (let i = 0; i < 2; i++) {
          assert.equal((await synchronize(agent, m.api, { mode: "full", channel })).status, "failed");
          assert.equal(m.sequence.active, false);
          assert.ok((await readWorkspace(env, owner)).config.killConfirmed);
        }
        assert.equal(m.calls.filter((c) => c.path.endsWith("/abort")).length, 1);
      }
    },
  );
  await t.test("Metrics preserve the approved send group after verification expires", async () => {
    const m = await begin();
    m.deliver(first);
    await run(m);
    const original = await readWorkspace(env, owner);
    assert.equal(original.rows[0].sentGroup?.tier, "A");
    f.setNow("2027-02-01T16:00:00Z");
    const late = await readWorkspace(env, owner);
    assert.notEqual(late.rows[0].tier, "A");
    for (const dimension of ["tier", "service", "packet"] as const)
      assert.deepEqual(
        pipelineGroups(late.rows, dimension, late),
        pipelineGroups(original.rows, dimension, original),
      );
    await f.root.begin(async (db) => {
      await scoped(db);
      await db`update companies set stage='Lost' where mecg_id=${a.id}`;
    });
    assert.equal((await readWorkspace(env, owner)).rows[0].called, false);
  });
  await t.test("Only a successful pull past the cutoff closes a response window", async () => {
    const m = await begin();
    m.deliver(first);
    m.respond(m.contacts[0], "willing_to_meet", reply);
    f.setNow(next);
    await run(m);
    const early = await readWorkspace(env, owner);
    assert.equal(early.rows[0].response, "pending");
    assert.deepEqual(pipelineGroups(early.rows, "tier", early, true), []);
    f.setNow("2027-01-21T16:00:00Z");
    assert.equal((await readWorkspace(env, owner)).rows[0].response, "pending");
    await run(m, "events");
    const late = await readWorkspace(env, owner);
    assert.equal(late.rows[0].response, "reply");
    assert.deepEqual(pipelineGroups(late.rows, "tier", late, true), [
      ["A", { sent: 1, replied: 1, calls: 0, delivery: 1 }],
    ]);
    await f.root.begin(async (db) => {
      await scoped(db);
      await db`update activities set occurred_at=null where kind='reply'`;
    });
    assert.equal((await readWorkspace(env, owner)).rows[0].response, "unconfirmed");
  });
  await t.test("T14 · out-of-office requires human resumption", async () => {
    const m = await begin();
    m.deliver(first);
    m.respond(m.contacts[0], "out_of_office", reply);
    f.setNow(next);
    await run(m);
    const d = await readCompany(env, vp, a.id);
    assert.equal(d.row.stage, "Paused");
    assert.ok(d.row.enrollment?.outOfOffice);
    assert.equal(d.row.respondedAt, null);
    assert.equal(notices.length, 0);
    m.deliver("2027-01-05T15:00:00Z");
    assert.equal(m.messages.length, 1);
  });
  await t.test("A real reply after an automatic absence reaches the queue exactly once", async () => {
    for (const colleague of [false, true]) {
      const m = await begin();
      m.deliver(first);
      m.respond(m.contacts[0], "out_of_office", reply);
      f.setNow(next);
      await run(m);
      const back = "2026-12-23T16:10:00.000Z";
      m.respond(m.contacts[0], "willing_to_meet", back, colleague);
      f.setNow("2026-12-23T16:12:00.000Z");
      await run(m, "events");
      await run(m);
      const d = await readCompany(env, vp, a.id);
      assert.equal(d.row.stage, "Replied");
      assert.equal(d.row.respondedAt, back);
      assert.equal(d.row.handledAt, null);
      assert.equal(d.row.enrollment?.outOfOffice, false);
      assert.equal(d.row.enrollment?.status, "finished");
      assert.equal(notices.length, 1);
      assert.equal(notices[0].kind, "Reply");
      assert.equal((await readWorkspace(env, vp)).rows[0].outOfOffice, false);
    }
  });
  await t.test("A simultaneous unsubscribe takes priority over reply alerts", async () => {
    const m = await begin();
    m.deliver(first);
    m.respond(m.contacts[0], "not_interested", reply);
    m.contacts[0].email_unsubscribed = true;
    f.setNow(next);
    await run(m);
    assert.equal((await readCompany(env, vp, a.id)).row.stage, "Opted out");
    assert.equal(notices.length, 0);
  });
  await t.test(
    "T15 · hard bounce stops future steps, preserves the old contact and releases the slot",
    async () => {
      const m = await begin();
      m.deliver(first);
      Object.assign(m.messages[0], { bounce: true, failed_at: reply });
      f.setNow(next);
      await run(m);
      const d = await readCompany(env, vp, a.id);
      await run(m);
      assert.equal(m.sequence.active, true, "An old bounce should not trigger an orphan-message alarm.");
      assert.equal(d.row.stage, "Bounced");
      assert.equal(d.row.contact, null);
      assert.equal(d.pastContacts[0].person.status, "bounced");
      m.deliver("2027-01-05T15:00:00Z");
      assert.equal(m.messages.length, 1);
    },
  );
  await t.test("T16 · emergency stop prevents all ten simulated queued sends", async () => {
    const m = await begin();
    for (let i = 1; i < 10; i++) m.record(synthetic(i));
    await mutate(env, owner, { op: "kill" });
    await run(m, "control");
    assert.equal(m.sequence.active, false);
    assert.equal(m.contacts.filter((c) => m.status(c).status === "active").length, 0);
    m.deliver(first);
    assert.equal(m.messages.length, 0);
    const ws = await readWorkspace(env, owner);
    assert.ok(ws.config.frozen && ws.config.killConfirmed);
    await assert.rejects(
      f.agentEnv.sql.begin(async (db) => {
        await scoped(db);
        await db`update settings set frozen=false`;
      }),
      /restart dispatch/,
    );
  });
  await t.test(
    "January capacity includes pending follow-ups without disturbing December approvals",
    async () => {
      const m = await begin();
      m.deliver(first);
      await run(m);
      const dec = await readWorkspace(env, owner);
      assert.deepEqual(
        dec.guard.plan.days.map((slot) => slot.booked),
        [1, 1, 1],
      );
      f.setNow("2026-12-28T14:01:00Z");
      const change = {
        op: "configure",
        wave: "2027-01-05",
        version: dec.config.version,
        policy: dec.config.policy,
        sender: dec.config.sender,
      };
      await assert.rejects(mutate(env, owner, { ...change, policy: { ...dec.config.policy, capacity: 75 } }));
      await mutate(env, owner, change);
      const jan = await readWorkspace(env, owner);
      assert.equal(jan.config.frozen, true);
      assert.equal(jan.guard.plan.available, 49);
      assert.equal(jan.rows[0].stage, "Enrolled");
      assert.equal(jan.rows[0].approval?.id, dec.rows[0].approval?.id);
      assert.equal(jan.guard.plan.days[0].day, "2027-01-05");
      // The December return date stays put; the January cohort gets its own email 2.
      assert.equal(jan.config.followUpDay, "2027-01-05");
      assert.equal(jan.guard.plan.days[1].day, "2027-01-12");
    },
  );
  await t.test(
    "T17 · repeated pulls preserve one message, one reply, one task, one enrollment and one alert",
    async () => {
      const m = await begin();
      m.deliver(first);
      m.respond(m.contacts[0], "follow_up_question", reply);
      m.tasks.push({
        id: "due",
        contact_id: m.contacts[0].id,
        due_at: next,
        status: "open",
        title: "Synthetic task",
      });
      f.setNow(next);
      await run(m);
      await run(m);
      const detail = await readCompany(env, vp, a.id);
      assert.deepEqual(detail.activities.map((e) => e.kind).sort(), ["reply", "sent", "task"]);
      assert.equal(m.contacts.length, 1);
      assert.equal(notices.length, 1);
      assert.equal((await readWorkspace(env, owner)).tasks.length, 1);
      await f.root.begin(async (db) => {
        await scoped(db);
        assert.equal((await db`select id from enrollments`).length, 1);
      });
      m.tasks[0].status = "completed";
      await run(m);
      assert.equal((await readWorkspace(env, owner)).tasks.length, 0);
    },
  );
  await t.test("T24 · stage change propagates on sync, repeat is idempotent", async () => {
    const m = await begin();
    m.deliver(first);
    m.respond(m.contacts[0], "willing_to_meet", reply);
    f.setNow(next);
    await run(m);
    const d = await readCompany(env, vp, a.id);
    await mutate(env, vp, { op: "stage", id: a.id, version: d.row.version, stage: "Call booked" });
    await run(m);
    await run(m);
    assert.equal(m.contacts[0].contact_stage_id, m.s.stageIds["Call booked"]);
    assert.equal((await readCompany(env, owner, a.id)).row.stage, "Call booked");
    assert.equal(m.calls.filter((c) => c.path === "/contacts/update_stages").length, 1);
  });
  await t.test(
    "T25 · revoked key surfaces after the first failure, alerts both after the second",
    async () => {
      const m = await begin(false);
      m.data.revoked = true;
      for (const n of [1, 2, 3]) {
        f.setNow("2026-12-22T17:0" + n + ":00Z");
        const result = await synchronize(agent, m.api, { mode: "full", channel });
        assert.equal(result.status, "failed");
        const ws = await readWorkspace(env, owner);
        assert.equal(ws.runs[0].failed, 1);
        assert.match(ws.runs[0].problem!, /denied/);
        assert.equal(notices.length, n === 1 ? 0 : 1);
      }
      assert.equal(notices[0].audience, "signers");
    },
  );
  await t.test("Permanent company and address suppression outlives data deletion", async () => {
    const m = await begin();
    m.deliver(first);
    m.respond(m.contacts[0], "unsubscribe", reply);
    f.setNow(next);
    await run(m);
    const d = await readCompany(env, vp, a.id);
    assert.equal(d.row.stage, "Opted out");
    assert.equal(d.result.tier, "X");
    assert.equal(notices.length, 0);
    await assert.rejects(mutate(env, vp, { op: "edit", id: a.id, version: d.row.version, name: "New name" }));
    await f.root.begin(async (db) => {
      await scoped(db);
      await db`update enrollments set status='finished'`;
      await db`update companies set retain_until=current_date-1`;
      await db`select erase_expired()`;
      assert.equal((await db`select * from contacts`).length, 0);
      assert.equal((await db`select * from suppression`).length, 3);
    });
    await assert.rejects(
      mutate(env, vp, { op: "add", entries: [{ name: a.name, domain: a.domain }], csv: false }),
      /suppressed/,
    );
  });
});
