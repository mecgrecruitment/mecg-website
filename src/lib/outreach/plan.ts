// The daily plan. Each business morning it fills the mailbox: capacity is the
// 50-a-day cap minus scheduled traffic and anything already planned that day.
// The highest-scored companies approved before today win.
// Running it twice the same day plans nothing new: jobs are keyed by
// approval and day, and queued approvals are skipped.
import { approvalLive, type Row } from "./contract.ts";
import { audit, book, getPreview, job, type Book, type Context, type Runtime } from "./database.ts";
import { agent } from "./pull.ts";
import {
  approvedBefore,
  chooseForDay,
  deliveryPlan,
  isBusinessDay,
  localClock,
  planningZone,
  roomMessage,
  type Candidate,
  type Commitment,
} from "./schedule.ts";
import { withLease } from "./sync.ts";

const liveEnrollment = ["reserved", "uncertain", "active", "paused"];

export function planFor(input: {
  day: string;
  candidates: Candidate[];
  queued: Set<string>;
  committed: Commitment[];
  other: number;
  limit: number;
}) {
  const capacity = deliveryPlan(input.day, input.committed, input.other, input.limit);
  const open = input.candidates.filter((c) => !input.queued.has(c.approval));
  return {
    capacity: capacity.available,
    chosen: chooseForDay(open, capacity.available),
    note: roomMessage(capacity, open.length, input.day),
  };
}

export function eligible(ctx: Context, b: Book, row: Row, today: string) {
  const delivery = b.config.delivery;
  if (
    !delivery ||
    row.stage !== "Approved" ||
    !row.approval ||
    !approvalLive(row.approval, delivery.senderApproverId) ||
    !approvedBefore(row.approval.at, today) ||
    row.byHand ||
    row.suppressed ||
    row.respondedAt ||
    !row.contact ||
    !delivery.zones.includes(row.contact.zone) ||
    (row.enrollment && liveEnrollment.includes(row.enrollment.status))
  )
    return false;
  // A stale approval (anything changed since the board signed) never sends.
  const { mail, hash } = getPreview(ctx, b, row);
  return hash === row.approval.digest && !mail.problems.length;
}

export async function plan(env: Runtime) {
  return withLease(env, "plan", () =>
    agent(
      env,
      async (ctx) => {
        const { db, now } = ctx;
        const first = await book(ctx);
        const today = localClock(now, planningZone).day;
        if (!isBusinessDay(today, first.config.holidays))
          return { status: "idle" as const, day: today, planned: 0 };
        // A planned day that passed without enrollment goes back to the pool.
        await db`update jobs set state='cancelled',problem='Planned day passed. Replanned.'
          where kind='enroll' and state in ('pending','failed') and coalesce(payload->>'day','')<${today}`;
        const b = await book(ctx);
        if (b.guard.blockers.length)
          return { status: "blocked" as const, day: today, planned: 0, problem: b.guard.blockers[0] };
        const queued = new Set(
          (
            await db`select payload->>'approval' as approval from jobs
              where kind='enroll' and state in ('pending','leased','failed','uncertain')`
          ).map((r) => String(r.approval)),
        );
        const candidates: Candidate[] = b.rows
          .filter((row) => eligible(ctx, b, row, today))
          .map((row) => {
            const result = b.results.get(row.id);
            return {
              id: row.id,
              approval: row.approval!.id,
              score: result?.score ?? 0,
              rank: result?.rank ?? null,
              name: row.name,
            };
          });
        const { capacity, chosen, note } = planFor({
          day: today,
          candidates,
          queued,
          committed: b.commitments,
          other: b.reserved,
          limit: b.config.delivery!.limit,
        });
        for (const c of chosen) {
          const row = b.byId.get(c.id)!;
          await job(db, "enroll", c.id, "enroll:" + c.approval + ":" + today, {
            approval: c.approval,
            digest: row.approval!.digest,
            day: today,
          });
        }
        await audit(ctx, null, "Daily plan", null, {
          day: today,
          capacity,
          note,
          waiting: candidates.length,
          planned: chosen.map((c) => c.id),
        });
        return { status: "ok" as const, day: today, capacity, planned: chosen.length, note };
      },
      true,
    ),
  );
}
