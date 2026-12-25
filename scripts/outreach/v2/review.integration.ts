import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { attach, verifyPacket, download } from "../../../src/lib/outreach/attachments.ts";
import { mutate, readCompany, readWorkspace } from "../../../src/lib/outreach/workspace.ts";
import { automaticCompany, automaticList, runAutomatic } from "../../../src/lib/outreach/automatic.ts";
import { stopAutomatic } from "../../../src/lib/outreach/stop.ts";
import { ownerTransaction } from "./provision.ts";
import { bouncedAction, mailboxToday, switchAction } from "../../../src/lib/outreach/hand.ts";
import { loadPackets } from "./load-packets.ts";
import { moveToAutomatic } from "./move.ts";
import { agent } from "../../../src/lib/outreach/pull.ts";
import { asJson, book, fingerprint, scoped } from "../../../src/lib/outreach/database.ts";
import { approver, owner, vp, fixture, linkSettings, synthetic, pm } from "./synthetic.ts";

import { approvePdf, loadPdf } from "./synthetic.ts";
const checked = { facts: true, copy: true, schedule: true };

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
      for (const p of [packet, loadPdf("Strategy")])
        assert.equal((await verifyPacket(p.bytes, p.manifest, true)).pages, 2);
      const other = { ...manifest.signer, name: "Someone Else" };
      await assert.rejects(
        verifyPacket(bytes, { ...manifest, signer: other, name: name.replace(manifest.signer.name, other.name) }, true),
        /signer/,
      );
      await assert.rejects(
        verifyPacket(bytes, { ...manifest, signer: { ...manifest.signer, title: "Other Role" } }, true),
        /signer/,
      );
      await assert.rejects(
        verifyPacket(bytes, { ...manifest, signer: { ...manifest.signer, email: "other@umich.edu" } }, true),
        /signer/,
      );
      const hashes = process.env.MECG_OUTREACH_PACKET_HASHES;
      delete process.env.MECG_OUTREACH_PACKET_HASHES;
      await assert.rejects(verifyPacket(bytes, manifest, true), /approved list/);
      process.env.MECG_OUTREACH_PACKET_HASHES = hashes;
      await assert.rejects(verifyPacket(bytes, manifest, false));
      await assert.rejects(verifyPacket(bytes, { ...manifest, digest: "f".repeat(64) }, true));
      await assert.rejects(attach(env, pm, a.id, 1, name, bytes, manifest));
      await attach(env, vp, a.id, 1, name, bytes, manifest);
      const v = await readCompany(env, approver, a.id);
      assert.deepEqual(v.preview.problems, []);
      assert.equal(v.preview.messages.length, 1);
      const link = v.preview.variables.packet_link;
      assert.match(link, /^https:\/\/mecg\.example\.test\/p\/[\w-]{43}$/);
      assert.ok(v.preview.messages[0].body.includes(link));
      for (const m of v.preview.messages) {
        assert.deepEqual(m.attachments, []);
        assert.ok(m.body.includes(linkSettings.MECG_OUTREACH_POSTAL_ADDRESS) && /Reply "stop"/.test(m.body));
      }
      delete process.env.MECG_OUTREACH_POSTAL_ADDRESS;
      const unset = await readCompany(env, approver, a.id);
      Object.assign(process.env, linkSettings);
      assert.deepEqual(unset.preview.problems, ["Set the mailing address for the email footer"]);
      assert.equal(v.preview.pdf?.digest, manifest.digest);
      const fetched = await download(env, approver, v.row.packet!.id, "packet");
      assert.deepEqual(Buffer.from(fetched.bytes), bytes);
    },
  );
  await t.test(
    "T9 · only a board member can sign a reviewed snapshot, account owner actions are separate, edits invalidate",
    async () => {
      await f.reset();
      await f.seed(a, "Review", packet.bytes);
      const { id } = a;
      const detail = await readCompany(env, approver, id);
      assert.equal(detail.preview.problems.length, 0);
      const commit = { op: "review", id, version: 1, confirm: checked, digest: detail.digest };
      await assert.rejects(mutate(env, pm, commit), /board member/);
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
      // The retired accept and Send clicks are gone. Approval is the permission.
      for (const op of ["confirm", "send"])
        await assert.rejects(mutate(env, owner, { op, version: 2, id, digest: review.digest }));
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
  await t.test("Automatic emails page · one press approves exactly what was shown, and only for the board", async () => {
    await f.reset();
    await f.seed(a, "Review", packet.bytes);
    await f.seed(synthetic(1)); // no PDF, so it is not offered
    const list = await automaticList(env, approver);
    assert.deepEqual(list.rows.map((r) => [r.id, r.state]), [[a.id, "review"]]);
    assert.deepEqual([list.canApprove, list.paused, list.stop], [true, true, "none"]);
    assert.equal((await automaticList(env, vp)).canApprove, true);
    assert.equal((await automaticList(env, pm)).canApprove, false);
    const seen = await automaticCompany(env, approver, a.id);
    const press = { op: "approve", id: a.id, version: seen.version, digest: seen.digest };
    await assert.rejects(runAutomatic(env, pm, press), /board member/);
    await assert.rejects(runAutomatic(env, approver, { ...press, digest: "0".repeat(64) }), /changed/);
    await assert.rejects(runAutomatic(env, approver, { op: "kill" }));
    assert.equal((await automaticList(env, approver)).counts.review, 1);
    // A VP who is not the designated approver can approve.
    await runAutomatic(env, vp, press);
    const after = await automaticCompany(env, approver, a.id);
    assert.equal(after.approved, true);
    assert.deepEqual(after.messages, seen.messages);
    assert.equal((await automaticList(env, approver)).counts.queued, 1);
    await runAutomatic(env, owner, { op: "revoke", id: a.id, version: after.version });
    assert.equal((await automaticList(env, approver)).counts.review, 1);
    // Resuming still needs a signed release.
    const { version } = await automaticList(env, owner);
    await assert.rejects(runAutomatic(env, owner, { op: "resume", version }), /release check/);
  });
  await t.test("One list owns each company · a VP's company stays off the automatic list until it is moved", async () => {
    await f.reset();
    await f.seed(a, "Review", packet.bytes);
    const seen = await automaticCompany(env, approver, a.id);
    const press = { op: "approve", id: a.id, version: seen.version, digest: seen.digest };
    const own = <T>(fn: (db: Parameters<typeof scoped>[0]) => Promise<T>) =>
      f.root.begin(async (db) => {
        await scoped(db);
        return fn(db);
      }) as Promise<T>;
    // On neither list is not enough. The owner has to mark it.
    await own((db) => db`update companies set automatic_at=null`);
    assert.deepEqual((await automaticList(env, approver)).rows, []);
    await assert.rejects(runAutomatic(env, approver, press), /automatic list/);
    await own((db) => db`insert into hand_sends(mecg_id,sender_id,sender_title) values(${a.id},${vp.id},'VP')`);
    assert.deepEqual((await automaticList(env, approver)).rows, []);
    await assert.rejects(runAutomatic(env, approver, press), /automatic list/);
    const move = (apply: boolean, owner = "auto", contacts?: unknown[], renames: unknown[] = []) =>
      ownerTransaction(f.root, env, (ctx) => moveToAutomatic(
          ctx,
          {
            owners: [
              { id: a.id, company: a.name, owner },
              { id: "not-listed", company: "Other", owner: "auto" },
            ],
            contacts: contacts ?? [{ id: a.id, address: a.contact!.address.toUpperCase(), status: "verified", signer: vp.name }],
            renames,
          },
          apply,
        ),
      );
    await own((db) => db`update hand_sends set hold=true`);
    assert.deepEqual(await move(true), {
      committed: true,
      moved: 0,
      bySigner: { [vp.name]: 0 },
      already: 0,
      kept: {
        approvedOrSent: 0,
        onHold: 1,
        bounced: 0,
        pastReview: 0,
        notInContactsFile: 0,
        notVerified: 0,
        noContactOnSite: 0,
      },
      differentContact: [],
      renamed: [],
      notOnTheSite: 1,
    });
    await own((db) => db`update hand_sends set hold=false`);
    // One held person keeps the whole company back.
    await own((db) => db`insert into hand_sends(mecg_id,slot,sender_id,sender_title,hold) values(${a.id},2,${vp.id},'VP',true)`);
    assert.equal((await move(true)).kept.onHold, 1);
    await own((db) => db`delete from hand_sends where slot=2`);
    assert.equal((await move(true, "hand")).moved, 0, "A hand company never moves.");
    await own((db) => db`update hand_sends set note='x@example.test bounced on Dec 1. '`);
    assert.equal((await move(true)).kept.bounced, 1);
    await own((db) => db`update hand_sends set note=''`);
    // Only the listed, verified address may be used.
    const listed = (address: string, status = "verified") => [{ id: a.id, address, status, signer: vp.name }];
    const wrong = await move(true, "auto", listed("someone.else@example.test"));
    assert.deepEqual([wrong.moved, wrong.differentContact], [0, [a.id]]);
    assert.deepEqual((await move(true, "auto", [])).differentContact, [a.id]);
    assert.equal((await move(true, "auto", listed(a.contact!.address, "may bounce"))).kept.notVerified, 1);
    await assert.rejects(move(true, "auto", [...listed(a.contact!.address), ...listed("b@example.test")]), /twice/);
    assert.equal((await move(false)).moved, 1);
    assert.equal((await automaticList(env, approver)).rows.length, 0, "A preview moves nothing.");
    assert.equal((await move(true)).moved, 1);
    assert.equal((await move(true)).already, 1);
    const again = await automaticCompany(env, approver, a.id);
    // A hold placed after the move still blocks it.
    await own((db) => db`update hand_sends set hold=true`);
    assert.deepEqual((await automaticList(env, approver)).rows, []);
    await assert.rejects(runAutomatic(env, approver, { ...press, version: again.version, digest: again.digest }), /on hold/);
    await own((db) => db`update hand_sends set hold=false`);
    await assert.rejects(runAutomatic(env, approver, press), /./, "The move changed the version.");
    await runAutomatic(env, approver, { ...press, version: again.version, digest: again.digest });
    // The database refuses too, whatever the website code does.
    for (const undo of ["companies set automatic_at=null", "companies set automatic_address='someone.else@example.test'", "hand_sends set moved_at=null", "hand_sends set hold=true"])
      await assert.rejects(
        own(async (db) => {
          await db`update approvals set revoked_at=now()`;
          await db.unsafe("update " + undo);
          await db`insert into approvals(mecg_id,actor_id,actor_name,receipt,digest,revision,snapshot)
            select mecg_id,actor_id,actor_name,gen_random_uuid(),digest,revision,snapshot from approvals limit 1`;
        }),
        /automatic list|by hand|not the one approved/,
        undo,
      );
  });
  await t.test("Swapping the contact after the move blocks the company, and a name fix applies once", async () => {
    await f.reset();
    await f.seed(a, "Review", packet.bytes);
    assert.equal((await automaticList(env, approver)).rows.length, 1);
    const own = (sql: string) =>
      f.root.begin(async (db) => {
        await scoped(db);
        await db.unsafe(sql);
      });
    await own("update contacts set address='someone.else@example.test'");
    assert.deepEqual((await automaticList(env, approver)).rows, []);
    const files = {
      owners: [{ id: a.id, company: a.name, owner: "auto" }],
      contacts: [],
      renames: [{ id: a.id, from: a.name, to: "Juniper" }],
    };
    const run = () => ownerTransaction(f.root, env, (ctx) => moveToAutomatic(ctx, files, true));
    assert.deepEqual((await run()).renamed, [a.id]);
    assert.equal((await readCompany(env, vp, a.id)).row.name, "Juniper");
    assert.deepEqual((await run()).renamed, []);
  });
  await t.test("Each company is signed by its own VP, and a PDF naming someone else is refused", async () => {
    await f.reset();
    await f.seed(a, "Review", packet.bytes);
    const own = (sql: string) =>
      f.root.begin(async (db) => {
        await scoped(db);
        await db.unsafe(sql);
      });
    const mine = await automaticCompany(env, approver, a.id);
    assert.equal(mine.signer, vp.name);
    assert.match(mine.messages[0].body, new RegExp("I'm " + vp.name + ","));
    await runAutomatic(env, approver, { op: "approve", id: a.id, version: mine.version, digest: mine.digest });
    // Reassigning after approval changes the text, so the approval no longer matches.
    await own(`update companies set automatic_signer='${owner.id}'`);
    const other = await readCompany(env, approver, a.id);
    assert.notEqual(other.digest, mine.digest);
    assert.equal(other.preview.variables.signer_name, owner.name);
    assert.ok(other.preview.problems.some((p) => /packet and signer/.test(p)));
    await own("update companies set automatic_signer=null");
    assert.equal((await readCompany(env, approver, a.id)).row.byHand, true);
  });
  await t.test("The shared mailbox leaves room for hand emails first", async () => {
    await f.reset();
    await f.seed(a);
    const c = synthetic(1);
    await f.seed(c);
    const reserved = async (email: string) => {
      await f.root.begin(async (db) => {
        await scoped(db);
        await db`update settings set sender=sender || ${asJson(db, { email })}`;
      });
      return (await agent(f.agentEnv, (ctx) => book(ctx))).reserved;
    };
    await f.root.begin(async (db) => {
      await scoped(db);
      await db`insert into hand_sends(mecg_id,sender_id,sender_title,first_name,address,approved_at,approved)
        values(${c.id},${vp.id},'VP','T','t@example.test',${"2026-12-22T12:00:00Z"},'{}')`;
    });
    assert.equal(await reserved("mecgrecruitment@gmail.com"), 0, "Approved but unsent takes no extra room.");
    await f.root.begin(async (db) => {
      await scoped(db);
      await db`update hand_sends set sent_1_at=${"2026-12-22T15:00:00Z"}`;
    });
    assert.equal(await reserved("mecgrecruitment@gmail.com"), 1);
    assert.equal(await reserved("another@example.test"), 0, "A separate mailbox has its own limit.");
    await f.root.begin(async (db) => {
      await scoped(db);
      await db`revoke select on hand_sends from mecg_outreach_worker`;
    });
    await assert.rejects(reserved("mecgrecruitment@gmail.com"), /permission/, "No count, no plan.");
    await f.root.begin(async (db) => {
      await scoped(db);
      await db`grant select on hand_sends to mecg_outreach_worker`;
    });
  });
  await t.test("A real PDF whose last page still says [NAME], [TITLE] is refused, even when its hash is approved", async () => {
    await f.reset();
    await f.seed(a);
    const bytes = readFileSync(join(process.env.MECG_FIXTURES!, "unfinished/packet.pdf"));
    const digest = createHash("sha256").update(bytes).digest("hex");
    approvePdf(digest);
    const manifest = { ...packet.manifest, digest };
    await assert.rejects(verifyPacket(bytes, manifest, true), /placeholder.*page 2/);
    const r = await loadPackets(f.root, env, [{ name: packet.name, bytes, manifest }], true);
    assert.deepEqual([r.loaded, r.missing], [{}, [a.id]]);
    assert.match(r.refused.join(), /placeholder/);
  });
  await t.test("Loading the general PDFs previews first and refuses the wrong signer, an unapproved file or an approved company", async () => {
    await f.reset();
    await f.seed(a);
    const c = synthetic(5); // the same service, so the same PDF
    await f.seed(c);
    const byHand = synthetic(10);
    await f.seed(byHand);
    const file = { name: packet.name, bytes: packet.bytes, manifest: packet.manifest };
    const load = (apply: boolean, files = [file]) => loadPackets(f.root, env, files, apply);
    const own = (sql: string) =>
      f.root.begin(async (db) => {
        await scoped(db);
        await db.unsafe(sql);
      });
    await own(`update companies set automatic_at=null where mecg_id='${byHand.id}'`);
    const stored = async (id = a.id) => (await readCompany(env, vp, id)).row.packet?.digest ?? null;
    const preview = await load(false);
    assert.deepEqual(preview, { committed: false, loaded: { [packet.name]: 2 }, unchanged: 0, locked: 0, refused: [], missing: [] });
    assert.equal(await stored(), null, "A preview stores nothing.");
    assert.match((await load(true, [{ ...file, bytes: Buffer.concat([file.bytes, Buffer.from("x")]) }])).refused.join(), /differs from its manifest/);
    assert.match((await load(true, [{ ...file, name: "renamed.pdf" }])).refused.join(), /filename/);
    const hashes = process.env.MECG_OUTREACH_PACKET_HASHES;
    delete process.env.MECG_OUTREACH_PACKET_HASHES;
    assert.match((await load(true)).refused.join(), /approved list/);
    process.env.MECG_OUTREACH_PACKET_HASHES = hashes;
    // The other VP's companies need the other VP's PDF.
    await own(`update companies set automatic_signer='${owner.id}' where mecg_id='${c.id}'`);
    assert.deepEqual((await load(false)).missing, [c.id]);
    // Same name, but the PDF shows an address that isn't theirs on the site.
    const register = (digest: string) =>
      f.root.begin(async (db) => {
        await scoped(db, owner.id);
        await db`update users set email_digest=${digest} where id=${vp.id}`;
      });
    await register("0".repeat(64));
    const stranger = await load(true);
    assert.deepEqual([stranger.loaded[packet.name], stranger.missing.length], [0, 2]);
    assert.match(stranger.refused.join(), /registered/);
    await register(fingerprint(env.key, "user", vp.email));
    assert.equal(await stored(), null);
    await own(`update companies set automatic_signer='${vp.id}'`);
    assert.equal((await load(true)).loaded[packet.name], 2);
    assert.equal(await stored(), packet.manifest.digest);
    assert.equal(await stored(byHand.id), null);
    assert.equal((await load(true)).unchanged, 2);
    // Two companies, one copy of the file, and each opens it intact.
    const [size] = await f.root`select (select count(*)::int from mecg_outreach.packet_parts) parts,
      (select sum(octet_length(pdf))::int from mecg_outreach.packets_sent) heads`;
    assert.deepEqual({ ...size }, { parts: 1, heads: 200 });
    for (const id of [a.id, c.id]) {
      const { packet: saved } = (await readCompany(env, vp, id)).row;
      assert.deepEqual(Buffer.from((await download(env, vp, saved!.id, "packet")).bytes), packet.bytes);
    }
    const seen = await automaticCompany(env, approver, a.id);
    assert.deepEqual(seen.problems, []);
    await runAutomatic(env, approver, { op: "approve", id: a.id, version: seen.version, digest: seen.digest });
    assert.deepEqual([(await load(true)).locked, (await automaticCompany(env, approver, a.id)).approved], [1, true]);
    // Taking a file off the approved list blocks it everywhere at once.
    delete process.env.MECG_OUTREACH_PACKET_HASHES;
    assert.ok((await readCompany(env, vp, c.id)).preview.problems.some((p) => /approved list/.test(p)));
    process.env.MECG_OUTREACH_PACKET_HASHES = hashes;
  });
  await t.test("Today's mailbox count uses Eastern days, counts each email once and never breaks the page", async () => {
    await f.reset();
    await f.seed(a, "Review", packet.bytes);
    const hand = synthetic(1);
    await f.seed(hand);
    const own = (sql: string) =>
      f.root.begin(async (db) => {
        await scoped(db);
        await db.unsafe(sql);
      });
    // As a VP on the website, with another query after it in the same transaction.
    const count = (at: string) =>
      env.sql.begin(async (db) => {
        await scoped(db, vp.id);
        const today = await mailboxToday(db, new Date(at));
        const [still] = await db`select 1 as ok`;
        assert.equal(still.ok, 1);
        return today;
      });
    const noon = "2027-01-12T17:00:00Z";
    assert.deepEqual(await count(noon), { sent: 0, scheduled: 0, limit: 50 });
    await own(`insert into hand_sends(mecg_id,sender_id,sender_title,first_name,address,approved_at,approved,sent_1_at,sent_2_at)
      values('${hand.id}','${vp.id}','VP','T','t@example.test','2027-01-04T15:00:00Z','{}','2027-01-12T04:59:00Z','2027-01-13T04:59:00Z')`);
    // 11:59 pm on the 11th and 11:59 pm on the 12th, Eastern.
    assert.equal((await count(noon))!.sent, 1);
    assert.equal((await count("2027-01-12T04:30:00Z"))!.sent, 1, "Still the 11th in Eastern time.");
    assert.equal((await count("2027-01-13T17:00:00Z"))!.sent, 0);
    const seen = await automaticCompany(env, approver, a.id);
    await runAutomatic(env, approver, { op: "approve", id: a.id, version: seen.version, digest: seen.digest });
    await own(`insert into enrollments(mecg_id,contact_id,sequence_id,approval_id,status,planned_day)
      select p.mecg_id,t.id,'seq',p.id,'active','2027-01-12' from approvals p join contacts t using(mecg_id)`);
    await own(`update settings set sender=sender || '{"email":"mecgrecruitment@gmail.com"}'`);
    assert.deepEqual(await count(noon), { sent: 1, scheduled: 1, limit: 50 });
    await own(`insert into activities(id,mecg_id,contact_id,kind,occurred_at,seen_at,data)
      select 'sent-x',mecg_id,contact_id,'sent','2027-01-12T14:00:00Z','2027-01-12T14:05:00Z','{"step":1}' from enrollments`);
    assert.deepEqual(await count(noon), { sent: 2, scheduled: 0, limit: 50 }, "Scheduled and then sent is one email.");
    await own("update enrollments set status='stopped'");
    assert.equal((await count(noon))!.sent, 2, "It left before the stop.");
    await own("delete from activities");
    assert.deepEqual(await count(noon), { sent: 1, scheduled: 0, limit: 50 }, "Stopped before sending.");
    await own("update enrollments set status='active'");
    await own(`update settings set sender=sender || '{"email":"another@example.test"}'`);
    assert.deepEqual(await count(noon), { sent: 1, scheduled: 0, limit: 50 }, "A separate mailbox has its own limit.");
    // A second person at the same company, and a bounce that cleared its dates.
    await own(`insert into hand_sends(mecg_id,slot,sender_id,sender_title,first_name,address,approved_at,approved,sent_1_at)
      values('${hand.id}',2,'${vp.id}','VP','U','u@example.test','2027-01-04T15:00:00Z','{}','2027-01-12T15:00:00Z')`);
    assert.equal((await count(noon))!.sent, 2);
    for (const action of [bouncedAction, switchAction, "Hand send: recipient"])
      await own(`insert into audit_log(mecg_id,actor_name,action,before_value)
        values('${hand.id}','Test','${action}','{"hand":{"sent":["2027-01-12T15:30:00.000Z",null,null]}}')`);
    assert.equal((await count(noon))!.sent, 4, "Only a bounce or a switch clears dates.");
    assert.equal((await count("2027-01-13T17:00:00Z"))!.sent, 0);
    await own("alter table activities rename to activities_gone");
    try {
      assert.equal(await count(noon), null);
    } finally {
      await own("alter table activities_gone rename to activities");
    }
  });
  await t.test("Packets share images, and a missing or changed part is refused", async () => {
    await f.reset();
    await f.seed(a);
    await attach(env, vp, a.id, 1, packet.name, packet.bytes, packet.manifest);
    const { packet: stored } = (await readCompany(env, vp, a.id)).row;
    // Rebuild the stored file around one shared piece, as large images are kept.
    const cut = 5000;
    const part = packet.bytes.subarray(cut, cut + 7000);
    const digest = createHash("sha256").update(part).digest("hex");
    const owner = (fn: (db: Parameters<typeof scoped>[0]) => Promise<unknown>) =>
      f.root.begin(async (db) => {
        await scoped(db);
        await fn(db);
      });
    await owner(async (db) => {
      await db`insert into packet_parts(digest,contents) values(${digest},${part}) on conflict do nothing`;
      const own = Buffer.concat([packet.bytes.subarray(0, cut), packet.bytes.subarray(cut + 7000)]);
      await db`update packets_sent set pdf=${own},layout=${asJson(db, [cut, digest, packet.bytes.length - cut - 7000])}`;
    });
    assert.deepEqual(Buffer.from((await download(env, vp, stored!.id, "packet")).bytes), packet.bytes);
    await owner((db) => db`delete from packet_parts where digest=${digest}`);
    await assert.rejects(download(env, vp, stored!.id, "packet"), /integrity/);
  });
  await t.test("Leaving the list on the main page withdraws the approval and queues an Apollo stop", async () => {
    await f.reset();
    await f.seed(a, "Review", packet.bytes);
    const seen = await automaticCompany(env, approver, a.id);
    await runAutomatic(env, approver, { op: "approve", id: a.id, version: seen.version, digest: seen.digest });
    await f.root.begin(async (db) => {
      await scoped(db);
      await db`update contacts set apollo_contact_id='remote-1'`;
      await db`insert into enrollments(mecg_id,contact_id,sequence_id,approval_id,status,planned_day)
        select a.mecg_id,t.id,'seq',a.id,'active','2026-12-23' from approvals a join contacts t using(mecg_id)`;
    });
    // As the website role of a VP, the way the page runs it.
    const queued = await f.env.sql.begin(async (db) => {
      await scoped(db, vp.id);
      return stopAutomatic(db, a.id, "Opted out");
    });
    assert.equal(queued, true);
    await f.root.begin(async (db) => {
      await scoped(db);
      const [job] = await db`select kind,state,payload from jobs`;
      assert.deepEqual([job.kind, job.state, job.payload.contact], ["suppress", "pending", "remote-1"]);
      assert.equal((await db`select 1 from approvals where revoked_at is null`).length, 0);
      assert.equal((await db`select 1 from packet_links where revoked_at is null`).length, 0);
    });
  });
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
