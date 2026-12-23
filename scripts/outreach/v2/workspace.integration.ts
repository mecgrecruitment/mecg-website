import { test } from "node:test";
import assert from "node:assert/strict";
import { mutate, readCompany, readWorkspace } from "../../../src/lib/outreach/workspace.ts";
import { withActor, scoped } from "../../../src/lib/outreach/database.ts";
import { applyEngine } from "../../../src/lib/outreach/leads.ts";
import { approver, owner, vp, pm, other, fixture, manual, synthetic } from "./synthetic.ts";

test("Private Postgres workspace and RLS", async (t) => {
  const f = await fixture();
  t.after(f.close);
  const { env } = f;
  await t.test("T1 · casing and whitespace-normalized email merge, retained one and logged", async () => {
    await f.reset();
    const a = manual(synthetic()),
      b = manual(synthetic(2));
    b.contact.address = a.contact.address.toUpperCase();
    const result = await mutate(env, vp, { op: "add", entries: [a, b], csv: true });
    assert.equal((result.value as { merged: number }).merged, 1);
    const space = await readWorkspace(env, vp);
    assert.equal(space.rows.length, 1);
    const d = await readCompany(env, approver, space.rows[0].id);
    assert.equal(d.history.filter((x) => x.action === "Merge").length, 1);
    assert.equal(d.row.contact?.status, "unverified");
    assert.equal(d.result.tier, "H");
  });
  await t.test("T22 · assigned PM can edit, other PM cannot. Both can create a manual lead", async () => {
    await f.reset();
    const a = synthetic();
    await f.seed(a, "Replied");
    const note = { op: "note", id: a.id, version: 1, text: "Synthetic project note", mentions: [vp.id] };
    await assert.rejects(mutate(env, other, note), /another PM/);
    await mutate(env, pm, note);
    await assert.rejects(
      mutate(env, pm, { op: "edit", id: a.id, version: 2, choices: { personalLine: "Other" } }),
      /VP or admin/,
    );
    await mutate(env, other, { op: "add", entries: [manual(synthetic(1))], csv: false });
    const space = await readWorkspace(env, other);
    assert.equal(space.rows.find((r) => r.origin === "manual")?.pm, other.id);
    assert.equal((await readWorkspace(env, vp)).alerts[0].kind, "Mention");
    await assert.rejects(mutate(env, other, { op: "kill" }), /Admin/);
    await assert.rejects(
      mutate(env, pm, { op: "approve", items: [{ id: a.id, version: 2, receipt: pm.id }] }),
      /board member/,
    );
    await assert.rejects(
      withActor(env, pm, true, async ({ db }) => {
        await db`update users set role='admin' where id=${pm.id}`;
      }),
      /protected identity/,
    );
    await assert.rejects(
      withActor(env, pm, true, async ({ db }) => {
        await db`update companies set research='{}' where mecg_id=${a.id}`;
      }),
      /project progress/,
    );
    await assert.rejects(
      withActor(env, other, true, async ({ db }) => {
        await db`insert into notes(mecg_id,body,author) values(${a.id},'synthetic',${other.id})`;
      }),
      /row-level security/,
    );
    await assert.rejects(
      withActor(env, other, true, async ({ db }) => {
        await db`update contacts set address='blocked'`;
      }),
      /permission denied/,
    );
  });
  await t.test(
    "T23 · VP locks the engine field, no Apollo writes through typed or untyped requests",
    async () => {
      await f.reset();
      const a = synthetic();
      await f.seed(a);
      const value = "A revised scope for a synthetic organization";
      await mutate(env, vp, { op: "edit", id: a.id, version: 1, research: { projectIdea: value } });
      const view = await readCompany(env, owner, a.id);
      assert.equal(view.row.locks[0], "projectIdea");
      assert.equal(applyEngine(view.row.research, a.research, view.row.locks).projectIdea, value);
      await assert.rejects(
        mutate(env, vp, { op: "edit", id: a.id, version: 2, provider: { emailStatus: "verified" } }),
      );
      await assert.rejects(mutate(env, vp, { op: "edit", id: a.id, version: 1, name: "Outdated" }), /Reload/);
      await mutate(env, vp, { op: "undo", id: a.id, version: 2, change: view.history[0].id });
      assert.equal((await readCompany(env, owner, a.id)).row.research.projectIdea, a.research.projectIdea);
    },
  );
  await t.test("Anonymous, unlisted, off-domain and disabled users cannot read", async () => {
    await f.reset();
    await assert.rejects(readWorkspace(env, { ...vp, email: "unknown" }));
    await assert.rejects(readWorkspace(env, { ...vp, email: pm.email }));
    await mutate(env, owner, {
      op: "member",
      id: pm.id,
      name: pm.name,
      email: pm.email,
      role: "pm",
      active: false,
      version: 1,
    });
    await assert.rejects(readWorkspace(env, pm));
    await env.sql.begin(async (db) => {
      await scoped(db);
      assert.equal((await db`select * from users`).length, 0);
    });
  });
  await t.test("Concurrent writes cannot overwrite each other", async () => {
    await f.reset();
    const a = synthetic();
    await f.seed(a);
    const writes = await Promise.allSettled(
      [vp, approver].map((u) =>
        mutate(env, u, { op: "edit", id: a.id, version: 1, name: "Edited by " + u.name }),
      ),
    );
    assert.equal(writes.filter((r) => r.status === "fulfilled").length, 1);
  });
});
