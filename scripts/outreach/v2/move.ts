import { z } from "zod";
import { audit, type Context } from "../../../src/lib/outreach/database.ts";
import { bouncedAction } from "../../../src/lib/outreach/hand.ts";

// The private list-owner file: "hand" companies stay with Ayaan and Giada.
const ownerFile = z
  .array(z.object({ id: z.string().min(1).max(120), company: z.string(), owner: z.enum(["hand", "auto"]) }))
  .min(1)
  .max(5000);

// Hand the "auto" companies to the automatic list. A company that is approved,
// sent, on hold, past review or has bounced stays where it is, and the report
// says why.
export async function moveToAutomatic(ctx: Context, input: unknown, apply: boolean) {
  const entries = ownerFile.parse(input);
  const byHand = new Set(entries.filter((e) => e.owner === "hand").map((e) => e.id));
  const ids = [...new Set(entries.filter((e) => e.owner === "auto").map((e) => e.id))].filter((id) => !byHand.has(id));
  const { db, now } = ctx;
  const companies = await db`select mecg_id,stage,automatic_at from companies where mecg_id=any(${ids}) for update`;
  const hands = await db`select h.*,h.note like '% bounced on %' or exists(
      select 1 from audit_log a where a.mecg_id=h.mecg_id and a.action=${bouncedAction}) as bounced
    from hand_sends h where h.mecg_id=any(${ids}) for update of h`;
  // A company can have several people. One of them approved, held or bounced
  // keeps the whole company where it is.
  const kept = { approvedOrSent: 0, onHold: 0, bounced: 0, pastReview: 0 };
  const move: string[] = [];
  let already = 0;
  for (const c of companies) {
    const people = hands.filter((h) => h.mecg_id === c.mecg_id);
    if (c.automatic_at) already++;
    else if (people.some((h) => h.approved_at || h.sent_1_at || h.outcome)) kept.approvedOrSent++;
    else if (people.some((h) => h.hold)) kept.onHold++;
    else if (people.some((h) => h.bounced)) kept.bounced++;
    else if (c.stage !== "Review") kept.pastReview++;
    else move.push(String(c.mecg_id));
  }
  if (apply && move.length) {
    await db`update companies set automatic_at=${now},version=version+1,updated_at=${now} where mecg_id=any(${move})`;
    await db`update hand_sends set moved_at=${now},version=version+1,updated_at=${now} where mecg_id=any(${move})`;
    await audit(ctx, null, "Moved to the automatic list", null, { companies: move });
  }
  return { committed: apply, moved: move.length, already, kept, notOnTheSite: ids.length - companies.length };
}
