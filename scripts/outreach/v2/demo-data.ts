// Seed only the disposable local fixture. All dates and counters below are
// demonstration inputs, including any successful and failed deliveries.
import { fixture, synthetic, loadPdf, approver, owner, pm, vp, other } from "./synthetic.ts";
import { asJson, scoped } from "../../../src/lib/outreach/database.ts";
import { type Stage } from "../../../src/lib/outreach/policy.ts";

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
    if (i > 1) {
      row.choices.personalLine = "";
      row.choices.personalAuthor = "";
    }
    await f.seed(row, stage, i < 2 ? loadPdf(i === 0 ? "Juniper" : "Lakeview").bytes : undefined);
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
  return f;
}
