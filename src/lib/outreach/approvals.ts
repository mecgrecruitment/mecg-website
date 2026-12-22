import { lookupStage, maySend } from "./vocabulary.ts";
import { randomInt } from "node:crypto";
import { check, uniqueRefs, type Command, type Sample } from "./contract.ts";
import {
  asJson,
  audit,
  checkCapacity,
  digest,
  getPreview,
  job,
  rowAt,
  sampleDigest,
  type Context,
  type Book,
} from "./database.ts";
import { dayCapacity, followUpDateForReturn, isBusinessDay, returnDay, sendWindow } from "./schedule.ts";
import { admin, approver, available, leadership, revoke, touch } from "./leads.ts";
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
      approver(ctx);
      const row = rowAt(b, cmd.id, cmd.version);
      const { mail, hash } = getPreview(ctx, b, row);
      check(cmd.digest === hash, "The preview has changed. Reopen all three steps and the PDF.", 409);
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
      approver(ctx);
      uniqueRefs(cmd.items);
      checkCapacity(b, cmd.items.length);
      const examples: string[][] = [];
      for (const item of cmd.items) {
        const row = rowAt(b, item.id, item.version);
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
        if (senderApproverId)
          await job(db, "enroll", row.id, "enroll:" + approval.id, { approval: approval.id, digest: hash });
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
    case "confirm": {
      check(
        actor.principal && !b.config.delivery?.senderApproverId,
        "Only a delegated delivery requires account owner confirmation.",
        403,
      );
      const row = rowAt(b, cmd.id, cmd.version);
      const { mail, hash } = getPreview(ctx, b, row);
      const a = row.approval;
      check(
        row.stage === "Approved" &&
          a &&
          a.id === cmd.approval &&
          cmd.digest === hash &&
          hash === a.digest &&
          !mail.problems.length,
        "The approved sequence has changed. Return it to review.",
        409,
      );
      check(
        a.confirmations === 0,
        "This draft is already accepted. Use Send when Apollo has prepared it.",
        409,
      );
      await db`insert into confirmations(approval_id,actor_id,step,created_at) values(${a.id},${actor.id},${cmd.step},${ctx.now})`;
      await audit(ctx, row.id, "Draft accepted", null, { approval: a.id, digest: hash }, row.version);
      // Enrollment only opens Apollo's manual first step. Delivery needs the
      // separate Send action below.
      await job(db, "enroll", row.id, "enroll:" + a.id, {
        approval: a.id,
        digest: hash,
      });
      return;
    }
    case "send": {
      const row = rowAt(b, cmd.id, cmd.version);
      const a = row.approval;
      check(maySend(actor, a), "Only the account owner or the verified sender can send this email.", 403);
      check(
        a && a.id === cmd.approval && a.digest === cmd.digest && getPreview(ctx, b, row).hash === a.digest,
        "This email no longer matches the approval. Reload it before sending.",
        409,
      );
      check(
        ["ready", "failed"].includes(row.dispatch?.state ?? ""),
        "This email is not ready to send. Reload to see its current state.",
        409,
      );
      check(
        !row.suppressed && !row.respondedAt && row.stage === "Enrolled" && row.contact,
        "This company replied, opted out or was paused. Nothing was sent.",
      );
      check(ctx.env.test || !b.guard.blockers.length, b.guard.blockers[0] ?? "");
      check(
        sendWindow(ctx.now, row.contact.zone, b.config.wave) !== "closed",
        "The 8 to 11 am local window for this email has passed.",
      );
      if (!a.senderApproverId) {
        check(a.confirmations >= 1, "Accept the exact draft before sending it.", 409);
        await db`insert into confirmations(approval_id,actor_id,step,created_at) values(${a.id},${actor.id},2,${ctx.now}) on conflict do nothing`;
      }
      await db`update dispatches set state='requested',requested_by=${actor.id},requested_at=${ctx.now},problem=null,updated_at=${ctx.now} where approval_id=${a.id}`;
      await audit(ctx, row.id, "Send requested", null, { approval: a.id, digest: a.digest }, row.version);
      return;
    }
    case "unsend": {
      const row = rowAt(b, cmd.id, cmd.version);
      check(maySend(actor, row.approval), "Only a designated sender can cancel this email.", 403);
      // The worker locks the same row before it calls Apollo, so exactly one
      // of the cancellation and the delivery can win.
      const cancelled =
        await db`update dispatches set state='ready',requested_by=null,requested_at=null,updated_at=${ctx.now}
        where approval_id=${row.approval!.id} and state='requested' returning approval_id`;
      check(cancelled.length, "Apollo already has this email. It cannot be recalled.", 409);
      await audit(ctx, row.id, "Send cancelled", null, { approval: row.approval!.id }, row.version);
      return;
    }
    case "scheduleFollowUp": {
      leadership(ctx);
      const row = rowAt(b, cmd.id, cmd.version);
      const a = row.approval;
      check(a, "Approve the sequence before scheduling a return-to-work follow-up.");
      check(
        !row.suppressed &&
          !row.respondedAt &&
          !["Replied", "Opted out", "Bounced", "Cut", "Closed", "Won", "Lost"].includes(row.stage),
        "This company already replied, bounced, opted out, or closed.",
      );
      check(
        !row.followUp || !["sending", "sent"].includes(row.followUp.state),
        "This follow-up is already sending or sent.",
        409,
      );
      const sendDay = followUpDateForReturn(cmd.returnDay, cmd.offset);
      check(
        sendDay >= returnDay && isBusinessDay(sendDay) && sendDay >= ctx.today,
        "Choose a return-to-work date on or after January 4.",
      );
      const cap = dayCapacity(
        sendDay,
        b.commitments.filter((c) => c.id !== a.id),
        b.config.delivery?.other,
        b.config.delivery?.limit,
      );
      check(
        cap.remaining >= 1,
        "No mailbox capacity remains on " + sendDay + ". Pick another day or check Settings.",
      );
      const source = cmd.source ?? (row.enrollment?.outOfOffice ? "ooo" : "manual");
      const nextState = row.dispatch?.state === "sent" ? "ready" : "scheduled";
      const threadId = row.followUp?.threadId ?? row.provider.thread ?? null;
      await db`insert into follow_ups(approval_id,mecg_id,state,send_day,return_day,return_offset,source,thread_id,updated_at)
        values(${a.id},${row.id},${nextState},${sendDay},${cmd.returnDay},${cmd.offset},${source},${threadId},${ctx.now})
        on conflict(approval_id) do update set
          state=${nextState},send_day=${sendDay},return_day=${cmd.returnDay},return_offset=${cmd.offset},
          source=${source},thread_id=coalesce(follow_ups.thread_id,${threadId}),
          requested_by=null,requested_at=null,problem=null,updated_at=${ctx.now}`;
      await audit(
        ctx,
        row.id,
        "Follow-up scheduled",
        row.followUp
          ? {
              sendDay: row.followUp.sendDay,
              returnDay: row.followUp.returnDay,
              returnOffset: row.followUp.returnOffset,
              source: row.followUp.source,
            }
          : null,
        { sendDay, returnDay: cmd.returnDay, returnOffset: cmd.offset, source },
        row.version,
      );
      return { sendDay };
    }
    case "sendFollowUp": {
      const row = rowAt(b, cmd.id, cmd.version);
      const a = row.approval;
      check(maySend(actor, a), "Only the account owner or the verified sender can send this follow-up.", 403);
      check(
        a && a.id === cmd.approval && a.digest === cmd.digest,
        "This follow-up no longer matches the approval. Reload it before sending.",
        409,
      );
      check(row.dispatch?.state === "sent", "Send email 1 before queueing the follow-up.", 409);
      const f = row.followUp;
      check(
        f && ["ready", "failed"].includes(f.state),
        "This follow-up is not ready to queue. Reload to see its current state.",
        409,
      );
      const allowedStage =
        row.stage === "Enrolled" ||
        (row.stage === "Paused" && (row.enrollment?.outOfOffice || row.reason === "Holiday pause"));
      check(
        !row.suppressed && !row.respondedAt && allowedStage && row.contact,
        "This company replied, opted out or was stopped. Nothing was queued.",
      );
      check(ctx.env.test || !b.guard.blockers.length, b.guard.blockers[0] ?? "");
      check(
        sendWindow(ctx.now, row.contact.zone, f.sendDay) !== "closed",
        "The 8 to 11 am local window for " + f.sendDay + " has passed. Reschedule the follow-up date first.",
      );
      await db`update follow_ups set state='requested',requested_by=${actor.id},requested_at=${ctx.now},problem=null,updated_at=${ctx.now} where approval_id=${a.id}`;
      await audit(
        ctx,
        row.id,
        "Follow-up send requested",
        null,
        { approval: a.id, sendDay: f.sendDay, source: f.source },
        row.version,
      );
      return;
    }
    case "unsendFollowUp": {
      const row = rowAt(b, cmd.id, cmd.version);
      check(maySend(actor, row.approval), "Only a designated sender can cancel this follow-up.", 403);
      const cancelled =
        await db`update follow_ups set state='ready',requested_by=null,requested_at=null,updated_at=${ctx.now}
        where approval_id=${row.approval!.id} and state='requested' returning approval_id`;
      check(cancelled.length, "Apollo already has this follow-up. It cannot be recalled.", 409);
      await audit(ctx, row.id, "Follow-up send cancelled", null, { approval: row.approval!.id }, row.version);
      return;
    }
    case "skipFollowUp": {
      leadership(ctx);
      const row = rowAt(b, cmd.id, cmd.version);
      const a = row.approval;
      check(a, "No approved sequence for this company.");
      check(
        !row.followUp || !["sending", "sent"].includes(row.followUp.state),
        "This follow-up is already sending or sent.",
        409,
      );
      const fallbackDay = row.followUp?.sendDay ?? b.config.followUpDay;
      await db`insert into follow_ups(approval_id,mecg_id,state,send_day,problem,updated_at)
        values(${a.id},${row.id},'skipped',${fallbackDay},${cmd.reason},${ctx.now})
        on conflict(approval_id) do update set
          state='skipped',requested_by=null,requested_at=null,problem=${cmd.reason},updated_at=${ctx.now}`;
      await audit(
        ctx,
        row.id,
        "Follow-up skipped",
        null,
        { approval: a.id, reason: cmd.reason },
        row.version,
      );
      return;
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
