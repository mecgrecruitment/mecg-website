import { formatEasternDateTime } from "@/lib/date-time";
import { parseSendHistory } from "@/lib/message-contract";
import { createClient } from "@/lib/supabase/server";
import { reportWorkspaceReadError } from "@/lib/workspace-read";

// Receipt RLS is actor-only. A committee member can follow up on their own
// send even when they cannot read the cycle-wide message log.
export default async function RecentSends({ cycleId, actorId }: { cycleId: string; actorId: string }) {
  const supabase = await createClient();
  const { data, error } = await supabase.from("mutation_receipts")
    .select("mutation_key,created_at,result")
    .eq("actor_id", actorId).eq("operation", "BULK_MESSAGE").eq("result->>cycleId", cycleId)
    .order("created_at", { ascending: false }).order("mutation_key").limit(10);
  const sends = error ? null : parseSendHistory(data, cycleId);
  if (!sends) {
    reportWorkspaceReadError(error ?? "INVALID_RECEIPT", cycleId, "send_history");
    return <p role="alert" className="message-warning">Your send records couldn’t be verified. Check with the Board before sending again.</p>;
  }
  return <section className="message-panel" aria-labelledby="recent-sends">
    <header>
      <h2 id="recent-sends">Your recent sends</h2>
      <p>Up to 10 sends in this cycle. Provider acceptance doesn’t confirm inbox delivery.</p>
    </header>
    {sends.length ? <ul>
      {sends.map(({ id, startedAt, accepted, total, recorded }) => (
        <li className="delivery-row send-record" key={id}>
          <div>
            <strong><time dateTime={startedAt}>{formatEasternDateTime(startedAt)}</time></strong>
            <p>Reference <code>{id}</code></p>
          </div>
          <div>
            <strong data-attention={accepted !== total || undefined}>{accepted} of {total} accepted</strong>
            {recorded > accepted && <p>{recorded - accepted} unconfirmed</p>}
            {recorded < total && <p>{total - recorded} without a recorded outcome</p>}
          </div>
        </li>
      ))}
    </ul> : <p className="message-empty">You haven’t started a send in this cycle.</p>}
    {sends.some((send) => send.accepted !== send.total) && <p className="message-warning">
      A send may still be running. Refresh to check progress. If the counts stay the same, ask the Board to check the provider before sending again.
    </p>}
  </section>;
}
