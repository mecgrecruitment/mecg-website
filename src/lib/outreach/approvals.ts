import { lookupStage } from "./vocabulary.ts";
import { randomInt } from "node:crypto";
import { check, uniqueRefs, type Command, type Sample } from "./contract.ts";
import {
  asJson,
  audit,
  digest,
  getPreview,
  job,
  rowAt,
  sampleDigest,
  type Context,
  type Book,
} from "./database.ts";
import { recordLink } from "./links.ts";
import { admin, approver, available, board, leadership, revoke, touch } from "./leads.ts";
import { lookupReady } from "./targeting.ts";
import { repeatsExamples } from "./cases.ts";

export function drawSample(b: Book): Sample {
  const items: Sample["items"] = [];
  for (const kind of ["pass", "cut"] as const) {
    const pool = [...b.results.values()].filter((g) => g.gate.status === kind);
    check(pool.length >= 20, "The sample needs at least 20 passes and 20 cuts.");
    for (let n = 0; n < 20; n++) {
      const index = randomInt(n, pool.length);
      [pool[n], pool[index]] = [pool[index], pool[n]];
      items.push({ id: pool[n].id, kind });
    }
  }
  return { items, digest: sampleDigest(b.rows, b.config.policy) };
}
export async function reviewCommands(ctx: Context, b: Book, cmd: Command) {
  const { db, actor } = ctx;
  switch (cmd.op) {
    case "review": {
      board(ctx);
      const row = rowAt(b, cmd.id, cmd.version);
      const { mail, hash } = getPreview(ctx, b, row);
      check(cmd.digest === hash, "The preview has changed. Reopen the email and the PDF.", 409);
      check(
        !mail.problems.length && row.packet && row.stage === "Review",
        mail.problems[0] ?? "This record is outside review.",
      );
      const [receipt] = await db`insert into previews(mecg_id,actor_id,revision,digest,packet_id,reviewed_at)
        values(${row.id},${actor.id},${row.version},${hash},${row.packet.id},${ctx.now}) returning id`;
      await audit(
        ctx,
        row.id,
        "Preview reviewed",
        null,
        { receipt: receipt.id, digest: hash, confirm: cmd.confirm },
        row.version,
      );
      return { receipt: receipt.id };
    }
    case "approve": {
      board(ctx);
      uniqueRefs(cmd.items);
      // Approval queues the company for sending. The daily plan picks the
      // highest-scored approvals that fit the mailbox cap, so no capacity check here.
      const examples: string[][] = [];
      for (const item of cmd.items) {
        const row = rowAt(b, item.id, item.version);
        check(!row.byHand, "This company isn't on the automatic list, it's on hold, or its contact changed.", 409);
        const { mail, hash } = getPreview(ctx, b, row);
        check(
          row.stage === "Review" && !row.approval && !mail.problems.length,
          mail.problems[0] ?? "An earlier approval already exists.",
        );
        const [receipt] =
          await db`select 1 from previews where id=${item.receipt} and mecg_id=${row.id} and actor_id=${actor.id}
          and revision=${row.version} and digest=${hash} and packet_id=${row.packet!.id}`;
        check(receipt, "Individually review the current messages and packet for every company first.", 409);
        examples.push(mail.cases);
        const senderApproverId = b.config.delivery?.senderApproverId;
        if (senderApproverId)
          check(
            senderApproverId === actor.id && !b.senderConflict,
            "Only the verified sender can authorize this sequence.",
            403,
          );
        const snapshot = senderApproverId ? { ...mail, senderApproverId } : mail;
        const [approval] =
          await db`insert into approvals(mecg_id,actor_id,actor_name,receipt,digest,revision,snapshot,created_at)
          values(${row.id},${actor.id},${actor.name},${item.receipt},${hash},${row.version},${asJson(db, snapshot)},${ctx.now}) returning id`;
        check(
          await recordLink(db, approval.id, row.id, row.packet!, mail.variables.packet_link, ctx.now),
          "The packet link could not be created. Check the link settings.",
        );
        await db`update companies set stage='Approved',reason='',version=version+1,updated_at=${ctx.now} where mecg_id=${row.id}`;
        await audit(
          ctx,
          row.id,
          "Sequence approved",
          null,
          {
            approval: approval.id,
            digest: hash,
            cases: mail.cases,
            senderApproverId: senderApproverId ?? null,
          },
          row.version + 1,
        );
      }
      check(
        !repeatsExamples(examples),
        "The entire batch repeats the same examples. Review the case choices.",
      );
      return { approved: cmd.items.length };
    }
    case "revoke": {
      leadership(ctx);
      const row = rowAt(b, cmd.id, cmd.version);
      available(row);
      check(row.stage === "Approved" && row.approval, "No approval to revoke.");
      await revoke(ctx, row, cmd.reason);
      await db`update companies set stage='Review',reason=${cmd.reason} where mecg_id=${row.id}`;
      await touch(ctx, row);
      return;
    }
    case "sample": {
      approver(ctx);
      admin(ctx);
      const sample = drawSample(b);
      check(
        !b.config.sample || sample.digest !== b.config.sample.digest,
        "This set already has a sample. Finish that review or fix the rejected rows.",
      );
      await db`update settings set spot_check=${asJson(db, sample)},revision=revision+1,release=null,updated_at=${ctx.now} where id`;
      await audit(ctx, null, "Random gate sample", null, sample);
      return;
    }
    case "spot": {
      approver(ctx);
      const sample = b.config.sample;
      check(
        cmd.version === b.config.version && sample && sample.digest === sampleDigest(b.rows, b.config.policy),
        "The sample is outdated. Draw a new one.",
        409,
      );
      const item = sample.items.find((e) => e.id === cmd.id);
      check(item && !item.decision, "Choose a pending sample record.");
      Object.assign(item, {
        actor: actor.id,
        at: ctx.now.toISOString(),
        decision: cmd.decision,
        note: cmd.note,
      });
      await db`update settings set spot_check=${asJson(db, sample)},revision=revision+1,updated_at=${ctx.now} where id`;
      await audit(ctx, cmd.id, "Fit spot-check", null, item);
      return;
    }
    case "enrich": {
      approver(ctx);
      uniqueRefs(cmd.rows);
      const group = digest([ctx.now.toISOString(), cmd.rows]);
      for (const ref of cmd.rows) {
        const r = rowAt(b, ref.id, ref.version);
        available(r);
        const assessment = b.results.get(r.id);
        check(
          lookupReady(assessment?.gate) &&
            !assessment?.verified &&
            lookupStage(r) &&
            !r.apolloId &&
            !r.approval &&
            b.guard.sampleComplete,
          "Use lookup credits only for unverified gate passes with no active sequence or conversation.",
        );
        check(
          !!r.contact?.zone || !!r.choices.timeZone,
          "Confirm the target office time zone before using credits.",
        );
        await job(
          db,
          "enrich",
          r.id,
          "enrich:" + r.id + ":" + r.version + ":" + (r.screen?.digest ?? "initial"),
          {
            by: actor.id,
            group,
            version: r.version,
            register: r.screen?.digest ?? null,
            limit: cmd.maxCredits,
          },
        );
        await audit(ctx, r.id, "Lookup approved", null, { group, limit: cmd.maxCredits }, r.version);
      }
      return;
    }
    default:
      check(false, "Unsupported review operation.");
  }
}
