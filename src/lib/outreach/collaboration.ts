import { check, canEdit, type Command, type Row } from "./contract.ts";
import { asJson, audit, digest, job, rowAt, reversible, type Context, type Book } from "./database.ts";
import { humanStages, type Project, type Stage } from "./policy.ts";
import { available, editable, leadership, saveEdit, touch } from "./leads.ts";

function assigned(ctx: Context, row: Row) {
  check(canEdit(ctx.actor, row), "This project belongs to another PM.", 403);
}
const projectStages: readonly string[] = ["Replied", ...humanStages];
async function move(ctx: Context, row: Row, stage: Stage, undo = false) {
  assigned(ctx, row);
  check(
    !row.suppressed && projectStages.includes(row.stage) && projectStages.includes(stage),
    "Record the reply or a confirmed call before changing this stage.",
  );
  check(
    !row.enrollment || ["finished", "stopped", "failed"].includes(row.enrollment.status),
    "Wait for Apollo to confirm the sequence stopped.",
  );
  const { db } = ctx;
  await db`update companies set stage=${stage},handled_at=${stage === "Replied" ? null : ctx.now} where mecg_id=${row.id}`;
  await touch(ctx, row);
  if (row.apolloId)
    await job(db, "stage", row.id, "stage:" + row.id + ":" + (row.version + 1), {
      stage,
      contact: row.apolloId,
    });
  await audit(ctx, row.id, undo ? "Undo stage" : "Stage", { stage: row.stage }, { stage }, row.version + 1);
}
async function changeProject(ctx: Context, row: Row, data: Project | null, undo = false) {
  assigned(ctx, row);
  check(projectStages.includes(row.stage), "A project needs a conversation or call.");
  const { db } = ctx;
  await db`insert into projects(mecg_id,details) values(${row.id},${asJson(db, data)}) on conflict(mecg_id) do update set details=excluded.details`;
  await touch(ctx, row);
  await audit(ctx, row.id, undo ? "Undo project" : "Project", row.project, data, row.version + 1);
}
function partialUndo<T extends object>(current: T, before: T, after: T) {
  const output = { ...current };
  for (const key of Object.keys(after) as (keyof T)[]) {
    if (digest(after[key]) === digest(before[key])) continue;
    check(
      digest(after[key]) === digest(current[key]),
      "A newer edit changed the same field. Undo it first.",
      409,
    );
    output[key] = before[key];
  }
  return output;
}
export async function collaborate(ctx: Context, b: Book, cmd: Command) {
  const { db, actor } = ctx;
  check("id" in cmd && "version" in cmd, "Choose a company.");
  const row = rowAt(b, cmd.id, cmd.version);
  assigned(ctx, row);
  switch (cmd.op) {
    case "stage":
      return await move(ctx, row, cmd.stage);
    case "project":
      return await changeProject(ctx, row, cmd.details);
    case "note": {
      const mentions = [...new Set(cmd.mentions)];
      for (const id of mentions)
        check(
          b.people.some((u) => u.active && u.id === id),
          "Only active teammates can be mentioned.",
        );
      const [note] =
        await db`insert into notes(mecg_id,author,body,mentions,created_at) values(${row.id},${actor.id},${cmd.text},${mentions}::uuid[],${ctx.now}) returning id`;
      for (const id of mentions)
        await db`insert into alerts(mecg_id,audience,kind,event_key) values(${row.id},${id},'Mention',${note.id + ":" + id}) on conflict do nothing`;
      await touch(ctx, row);
      await audit(ctx, row.id, "Note", null, { id: note.id, mentions }, row.version + 1);
      return;
    }
    case "handled": {
      check(row.respondedAt && !row.handledAt, "The reply is already handled.");
      await db`update companies set handled_at=${ctx.now} where mecg_id=${row.id}`;
      await touch(ctx, row);
      await audit(ctx, row.id, "Resolve reply", null, { at: ctx.now.toISOString() }, row.version + 1);
      return;
    }
    case "undo": {
      const [change] = await db`select * from audit_log where mecg_id=${row.id} and id=${cmd.change}`;
      check(change && reversible.includes(change.action), "This event cannot be undone here.");
      const { action, before_value: before, after_value: after } = change;
      if (action === "Note" || action === "File") {
        check(change.actor_id === actor.id, "Only the author can remove this item.", 403);
        const removed =
          action === "Note"
            ? await db`update notes set removed=true where id=${after.id} and mecg_id=${row.id} and not removed returning id`
            : await db`update files set removed=true where id=${after.id} and mecg_id=${row.id} and not removed returning id`;
        check(removed.length, "This item was already removed.");
        await touch(ctx, row);
        await audit(ctx, row.id, "Removed " + action.toLowerCase(), after, null, row.version + 1);
        return;
      }
      if (action === "Resolve reply") {
        check(row.handledAt === after.at, "The conversation has changed.", 409);
        await db`update companies set handled_at=null where mecg_id=${row.id}`;
        await touch(ctx, row);
        await audit(ctx, row.id, "Reopen reply", after, null, row.version + 1);
        return;
      }
      if (action === "Stage" || action === "Undo stage") {
        check(row.stage === after.stage, "Undo the newer stage change first.", 409);
        return await move(ctx, row, before.stage, true);
      }
      if (action === "Project" || action === "Undo project") {
        check(digest(row.project) === digest(after), "Undo the newer project change first.", 409);
        return await changeProject(ctx, row, before, true);
      }
      leadership(ctx);
      available(row);
      const current = editable(row);
      const choices = partialUndo(current.choices, before.choices, after.choices);
      const research = partialUndo(current.research, before.research, after.research);
      const next = partialUndo(current, { ...before, choices, research }, { ...after, choices, research });
      // Restoring any draft version always returns it to review.
      if (next.stage === "Approved") next.stage = "Review";
      return await saveEdit(ctx, row, { ...next, choices, research }, "Undo edit");
    }
    default:
      check(false, "Unsupported project operation.");
  }
}
