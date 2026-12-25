import type postgres from "postgres";

// A company leaving the automatic list by hand (a reply, an opt-out, a cut)
// loses its approval and PDF link, and Apollo is told to stop. Returns true when
// a stop is waiting for Apollo.
export async function stopAutomatic(db: postgres.TransactionSql, id: string, stage: string) {
  if (["Approved", "Enrolled"].includes(stage)) return false;
  await db`update packet_links set revoked_at = now()
    where revoked_at is null and approval_id in (select id from approvals where mecg_id = ${id})`;
  await db`update approvals set revoked_at = now(), revocation_reason = ${"Moved to " + stage}
    where mecg_id = ${id} and revoked_at is null`;
  const live = await db`
    select e.id, t.apollo_contact_id from enrollments e join contacts t on t.id = e.contact_id
    where e.mecg_id = ${id} and e.status in ('reserved', 'uncertain', 'active', 'paused') and t.apollo_contact_id is not null`;
  const kind = stage === "Opted out" ? "suppress" : "stop";
  for (const e of live) {
    const payload = { contact: e.apollo_contact_id, reason: "Moved to " + stage, finish: stage === "Replied" };
    await db`insert into jobs(kind, mecg_id, dedupe_key, payload, available_at)
      values (${kind}, ${id}, ${kind + ":page:" + e.id}, ${db.json(payload)}, to_timestamp(0)) on conflict do nothing`;
  }
  return live.length > 0;
}
