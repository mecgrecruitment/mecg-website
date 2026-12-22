import { test } from "node:test";
import assert from "node:assert/strict";
import { attach, verifyPacket, download } from "../../../src/lib/outreach/attachments.ts";
import { mutate, readCompany, readWorkspace } from "../../../src/lib/outreach/workspace.ts";
import { scoped } from "../../../src/lib/outreach/database.ts";
import { approver, owner, vp, fixture, synthetic, pm } from "./synthetic.ts";

import { loadPdf } from "./synthetic.ts";
const checked = { facts: true, copy: true, attachment: true, schedule: true };

test("W27 approval gate in PostgreSQL", async (t) => {
  const f = await fixture();
  t.after(f.close);
  const a = synthetic(),
    { env } = f;
  const packet = loadPdf();
  await t.test(
    "T19 · verify rendered PDFs at upload, match sender and reject stale, unsigned or forged content",
    async () => {
      await f.reset();
      await f.seed(a);
      const { name, bytes, manifest } = packet;
      for (const p of [packet, loadPdf("Lakeview")])
        assert.equal((await verifyPacket(p.bytes, p.manifest, true)).pages, 2);
      await assert.rejects(
        verifyPacket(
          bytes,
          { ...manifest, company: a.name + "s", name: name.replace(a.name, a.name + "s") },
          true,
        ),
        /cover/,
      );
      await assert.rejects(
        verifyPacket(bytes, { ...manifest, sender: { ...manifest.sender, title: "Other Role" } }, true),
        /sender/,
      );
      await assert.rejects(verifyPacket(bytes, manifest, false));
      await assert.rejects(verifyPacket(bytes, { ...manifest, digest: "f".repeat(64) }, true));
      await assert.rejects(attach(env, pm, a.id, 1, name, bytes, manifest));
      await attach(env, vp, a.id, 1, name, bytes, manifest);
      const v = await readCompany(env, approver, a.id);
      assert.deepEqual(v.preview.problems, []);
      assert.equal(v.preview.messages.length, 3);
      assert.deepEqual(v.preview.messages[0].attachments, [name]);
      assert.deepEqual(v.preview.messages[1].attachments, []);
      assert.equal(v.preview.pdf?.digest, manifest.digest);
      const fetched = await download(env, approver, v.row.packet!.id, "packet");
      assert.deepEqual(Buffer.from(fetched.bytes), bytes);
    },
  );
  await t.test(
    "T9 · only Ayaan can sign a reviewed snapshot, account owner actions are separate, edits invalidate",
    async () => {
      await f.reset();
      await f.seed(a, "Review", packet.bytes);
      const { id } = a;
      const detail = await readCompany(env, approver, id);
      assert.equal(detail.preview.problems.length, 0);
      const commit = { op: "review", id, version: 1, confirm: checked, digest: detail.digest };
      await assert.rejects(mutate(env, vp, commit), /designated/);
      await assert.rejects(mutate(env, approver, { ...commit, confirm: { ...checked, copy: false } }));
      await assert.rejects(
        mutate(env, approver, { op: "approve", items: [{ id, version: 1, receipt: vp.id }] }),
        /review/,
      );
      await mutate(env, approver, commit);
      const receipt = (await readCompany(env, approver, id)).receipt!;
      assert.ok(receipt);
      await assert.rejects(
        mutate(env, approver, {
          op: "approve",
          items: Array.from({ length: 21 }, () => ({ id, version: 1, receipt })),
        }),
      );
      await mutate(env, approver, { op: "approve", items: [{ id, version: 1, receipt }] });
      const review = await readCompany(env, owner, id);
      assert.equal(review.row.stage, "Approved");
      assert.deepEqual(review.approvedPreview, detail.preview);
      const confirm = {
        op: "confirm",
        version: 2,
        id,
        digest: review.digest,
        approval: review.row.approval!.id,
        step: 1,
      };
      await assert.rejects(mutate(env, owner, { ...confirm, step: 2 }));
      await assert.rejects(mutate(env, approver, confirm));
      await mutate(env, owner, confirm);
      await assert.rejects(mutate(env, owner, confirm), /already accepted/);
      f.setNow("2026-12-22T16:00:05Z");
      const press = { ...confirm, op: "send", step: undefined };
      delete press.step;
      await assert.rejects(mutate(env, owner, press), /not ready/);
      const ws = await readWorkspace(env, owner);
      assert.equal(ws.config.frozen, true);
      assert.equal(ws.guard.missing.length, 25);
      await assert.rejects(
        mutate(env, approver, {
          op: "release",
          manifest: ws.guard.manifest,
          version: ws.config.version,
          signOff: true,
        }),
      );
      await mutate(env, vp, {
        op: "edit",
        version: 2,
        id,
        choices: { personalLine: "A changed opening needs fresh review." },
      });
      const changed = await readCompany(env, owner, id);
      assert.equal(changed.row.approval, null);
      assert.equal(changed.row.stage, "Review");
      assert.equal(changed.receipt, null);
      assert.equal(changed.row.choices.personalAuthor, vp.id);
      assert.notEqual(changed.digest, detail.digest);
      // The opening is an internal note now, so an edit never reaches the emails.
      assert.ok(!changed.preview.messages.some((m) => m.body.includes("A changed opening")));
      await f.root.begin(async (db) => {
        await scoped(db);
        assert.equal((await db`select * from enrollments`).length, 0);
      });
    },
  );
  await t.test("Random 20+20 review prevents premature model tiering", async () => {
    await f.reset();
    for (let i = 0; i < 44; i++) {
      const c = synthetic(i);
      c.research.judgment = "model";
      if (i > 21) c.research.kind = "law";
      await f.seed(c);
    }
    const ws = await readWorkspace(env, approver);
    assert.equal(ws.guard.sampleComplete, false);
    assert.equal(ws.rows.filter((r) => r.tier === "H").length, 22);
    await mutate(env, approver, { op: "sample" });
    let current = await readWorkspace(env, approver);
    const items = current.config.sample!.items;
    assert.equal(new Set(items.map((i) => i.id)).size, 40);
    assert.equal(items.filter((i) => i.kind === "pass").length, 20);
    for (const item of items) {
      await mutate(env, approver, {
        op: "spot",
        id: item.id,
        version: current.config.version,
        decision: "agree",
        note: "Synthetic review exercise",
      });
      current = await readWorkspace(env, approver);
    }
    assert.equal(current.guard.sampleComplete, true);
    assert.ok(current.rows.some((r) => r.tier === "A"));
    const first = current.rows[0];
    await mutate(env, vp, { op: "edit", id: first.id, version: first.version, research: { weeks: 14 } });
    assert.equal((await readWorkspace(env, approver)).guard.sampleComplete, false);
  });
});
