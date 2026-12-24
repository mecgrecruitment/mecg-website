// Seed only the disposable local fixture. All dates and counters below are
// demonstration inputs, including any successful and failed deliveries.
import { fixture, synthetic, loadPdf, approver, owner, pm, vp, other } from "./synthetic.ts";
import { asJson, scoped } from "../../../src/lib/outreach/database.ts";
import { mutate, readCompany } from "../../../src/lib/outreach/workspace.ts";
import { type Stage } from "../../../src/lib/outreach/policy.ts";

// Approved emails for the Send view, one per state a person can act on.
const outbox: Record<number, string> = {
  3: "ready",
  5: "ready",
  12: "accept",
  16: "attach",
  17: "ready",
  19: "sent",
  23: "blocked",
};
// Wave day, 8:30 am in Detroit, so the send window is open.
export const demoNow = "2026-12-23T13:30:00.000Z";
export const actors = { approver, owner, vp, pm, other };
export async function demoData() {
  const f = await fixture();
  await f.reset();
  const stages: Stage[] = [
    "Review",
    "Review",
    "Replied",
    "Review",
    "Call booked",
    "Review",
    "Review",
    "Scoped",
    "Replied",
    "Review",
    "Review",
    "Bounced",
    "Review",
    "Won",
    "Review",
    "Paused",
    "Review",
    "Review",
    "Enrolled",
    "Review",
    "Lost",
    "Review",
    "Review",
    "Review",
    "Cut",
    "Review",
    "Review",
    "Review",
    "Review",
    "Review",
  ];
  for (let i = 0; i < stages.length; i++) {
    const row = synthetic(i),
      stage = stages[i];
    if ([6, 10, 21, 28].includes(i)) {
      row.research.liveOn = "";
      row.research.weeks = null;
      row.research.reason = "Confirm the source date and the scope.";
    }
    if ([9, 14, 22, 24, 27].includes(i)) row.contact = null;
    if (i === 11) row.contact!.status = "bounced";
    if (i === 25) row.research.kind = "nonprofit";
    if (i === 29) row.research.kind = "investor";
    if (i > 1 && !outbox[i]) {
      row.choices.personalLine = "";
      row.choices.personalAuthor = "";
    }
    await f.seed(row, stage, i < 2 || outbox[i] ? loadPdf(row.name).bytes : undefined);
    if (stage === "Review" || stage === "Cut") continue;
    const replied = ["Replied", "Scoped", "Won", "Lost", "Call booked"].includes(stage);
    // Show both completed and still-open observation windows in the rehearsal.
    const month = ["Scoped", "Won", "Lost", "Bounced"].includes(stage) ? 10 : 11;
    const sent = new Date(Date.UTC(2026, month, 21, 15));
    const when = new Date(Date.UTC(2026, month, 22, 13 + (i % 3), (17 * i) % 60));
    await f.root.begin(async (db) => {
      await scoped(db);
      if (replied) {
        await db`update companies set responded_at=${when},handled_at=${stage === "Replied" ? null : when} where mecg_id=${row.id}`;
        await db`insert into activities(id,mecg_id,kind,occurred_at,seen_at,data) values(${"reply-" + i},${row.id},'reply',${when},${when},'{}')`;
      }
      await db`insert into activities(id,mecg_id,kind,occurred_at,seen_at,data) values(${"sent-" + i},${row.id},'sent',${sent},${sent},'{"step":1}')`;
      if (stage === "Bounced")
        await db`insert into activities(id,mecg_id,kind,occurred_at,data) values(${"bounce-" + i},${row.id},'bounce',${when},'{}')`;
      if (stage === "Call booked") {
        const task = {
          headline: "Review the sample device catalog",
          due: "2026-12-22T17:00:00Z",
          status: "open",
        };
        await db`insert into activities(id,mecg_id,kind,occurred_at,data) values(${"task-" + i},${row.id},'task',${when},${asJson(db, task)})`;
      }
      if (replied && stage !== "Replied") {
        const project = {
          scope: row.research.projectIdea,
          size: "Eight-week sprint",
          paidFit: "To discuss",
          kickoff: "2027-01-18",
          callAt: "2026-12-23T18:30:00Z",
          outcome: "",
        };
        await db`insert into projects(mecg_id,details) values(${row.id},${asJson(db, project)})`;
      }
    });
  }
  await f.root.begin(async (db) => {
    await scoped(db);
    await db`insert into sync_runs(started_at,finished_at,mode,status,pulled,pushed,credits)
      values('2026-12-22T15:45:00Z','2026-12-22T15:46:00Z','full','ok',6,0,'{"used":2,"remaining":98}')`;
    await db`insert into notes(mecg_id,author,body,created_at) values('sample-001',${vp.id},'Synthetic review note. Check that the sample dashboard handles readings without a cell identifier.','2026-12-22T15:00:00Z')`;
  });
  for (const [i, state] of Object.entries(outbox)) await approve(f, synthetic(+i).id, state);
  f.setNow(demoNow);
  return f;
}
// Goes through the real review, approval and acceptance commands. Only the
// Apollo side (enrollment, draft and delivery) is written directly.
async function approve(f: Awaited<ReturnType<typeof fixture>>, id: string, state: string) {
  const { env } = f;
  const { row, digest } = await readCompany(env, approver, id);
  const checks = { facts: true, copy: true, attachment: true, schedule: true };
  const reviewed = (await mutate(env, approver, {
    op: "review",
    id,
    version: row.version,
    digest,
    confirm: checks,
  })) as { value: { receipt: string } };
  await mutate(env, approver, {
    op: "approve",
    items: [{ id, version: row.version, receipt: reviewed.value.receipt }],
  });
  if (state === "accept") return;
  const { row: approved } = await readCompany(env, approver, id);
  const approval = approved.approval!;
  await mutate(env, owner, {
    op: "confirm",
    id,
    version: approved.version,
    approval: approval.id,
    digest: approval.digest,
    step: 1,
  });
  await f.root.begin(async (db) => {
    await scoped(db);
    await simulateEnrollment(db, id, approval.id, "seeded-");
    const sent = state === "sent" ? "2026-12-23T13:12:00Z" : null;
    const problem = state === "blocked" ? "The draft in Apollo differs from the approved email." : null;
    await db`update dispatches set state=${state},problem=${problem},sent_at=${sent} where approval_id=${approval.id}`;
    if (sent) await simulateDelivery(db, id, sent);
  });
}
type Db = Parameters<typeof scoped>[0];
export async function simulateEnrollment(db: Db, id: string, approval: string, prefix: string) {
  await db`update companies set stage='Enrolled',version=version+1 where mecg_id=${id}`;
  await db`insert into enrollments(mecg_id,contact_id,sequence_id,approval_id,status)
    select mecg_id,id,'simulated',${approval},'active' from contacts where mecg_id=${id} and closed_at is null`;
  await db`insert into dispatches(approval_id,mecg_id,state,message_id) values(${approval},${id},'attach',${prefix + approval})`;
  await db`update jobs set state='done' where mecg_id=${id} and kind='enroll'`;
}
export async function simulateDelivery(db: Db, id: string, at: string) {
  await db`update enrollments set step=1 where mecg_id=${id}`;
  await db`insert into activities(id,mecg_id,kind,occurred_at,seen_at,data)
    values(${"sent-" + id},${id},'sent',${at},${at},'{"step":1}') on conflict do nothing`;
}
