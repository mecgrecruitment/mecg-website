import Link from "@/components/workspace-link";
import { formatEasternDateTime } from "@/lib/date-time";
import { statusLabel } from "@/lib/labels";
import { createClient } from "@/lib/supabase/server";
import { reportWorkspaceReadError } from "@/lib/workspace-read";
import RetryButton from "../notifications/retry-button";
import { deliveryBacklog, deliveryGuidance, deliveryQueue, MAX_SEND_ATTEMPTS, parseDeliverySummary, queues, type DeliverySummary, type Queue } from "./delivery-summary";
import MessagePages, { MESSAGE_PAGE_SIZE, messageHref } from "./message-pages";

const outcomeLabel = {
  SUCCESS: "Last run succeeded",
  DEGRADED: "Last run needs attention",
  RUNNING: "Running",
  INTERRUPTED: "Last run was interrupted",
};

const templateLabels: Record<string, string> = {
  APPLICATION_RECEIVED: "Application receipt",
  DECISION_RELEASED: "Decision release",
  EVENT_CANCELLED: "Event cancellation",
  SPEED_DATING_INVITATION: "Speed Dating invitation",
  EVALUATION_ASSIGNED: "Evaluation assignment",
};

function Stamp({ date }: { date: string }) {
  return <time dateTime={date}>{formatEasternDateTime(date)}</time>;
}

function WorkerStatus({ summary, cycleId }: { summary: DeliverySummary; cycleId: string }) {
  const { worker } = summary;
  const backlog = deliveryBacklog(summary);
  return <section className="message-panel delivery-health" aria-labelledby="worker-status">
    <details>
      <summary>
        <span id="worker-status">Delivery worker</span>
        <strong data-attention={worker?.outcome === "DEGRADED" || worker?.outcome === "INTERRUPTED" || undefined}>
          {worker ? outcomeLabel[worker.outcome] : "No recorded run"}
        </strong>
        <span className="delivery-checked">Checked <Stamp date={summary.checkedAt} /></span>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
          <path d="m4 6 4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </summary>
      <dl>
        <div><dt>Shared worker started</dt>
          <dd>{worker ? <Stamp date={worker.startedAt} /> : "No recorded run"}</dd>
        </div>
        <div><dt>Last successful run</dt>
          <dd>{worker?.lastSuccessAt ? <Stamp date={worker.lastSuccessAt} /> : "None recorded"}</dd>
        </div>
        <div><dt>Oldest due in this cycle</dt>
          <dd>{summary.oldestDueAt ? <Stamp date={summary.oldestDueAt} /> : "Nothing due"}</dd>
        </div>
      </dl>
    </details>
    {backlog && <p className="message-warning">{backlog}</p>}
    {summary.held > 0 && <p className="message-warning">
      {summary.held} {summary.held === 1 ? "email needs" : "emails need"} a provider check before any further send.
      {" "}<Link href={messageHref(cycleId, 1, "failed")}>Review failures →</Link>
    </p>}
  </section>;
}

export default async function Delivery({ cycleId, requestedQueue, page }: {
  cycleId: string; requestedQueue?: string; page: number;
}) {
  const supabase = await createClient();
  const result = await supabase.rpc("notification_delivery_summary", { target_cycle_id: cycleId });
  if (result.error) reportWorkspaceReadError(result.error, cycleId, "delivery_summary");
  const summary = result.error ? null : parseDeliverySummary(result.data);
  const queue = deliveryQueue(requestedQueue, summary);
  const start = (page - 1) * MESSAGE_PAGE_SIZE;
  const base = "id,recipient,template_key,status,attempt_count,max_attempts,last_error_category,next_attempt_at,last_attempt_at,sent_at,created_at,provider_message_id";
  const table = supabase.from("notification_outbox");
  const query = (summary ? table.select(`${base},uncertain_since`) : table.select(base)).eq("cycle_id", cycleId);
  if (queue === "due" && summary) {
    query.in("status", ["PENDING", "PROCESSING"]).lte("next_attempt_at", summary.checkedAt).order("next_attempt_at");
  } else if (queue !== "all") {
    query.eq("status", queue.toUpperCase());
  }
  const rows = await query.order("created_at", { ascending: false }).order("id").range(start, start + MESSAGE_PAGE_SIZE);
  const pastEnd = rows.error?.code === "PGRST103";
  if (rows.error && !pastEnd) reportWorkspaceReadError(rows.error, cycleId, "delivery_queue");
  const items = rows.data ?? [];
  const visibleItems = items.slice(0, MESSAGE_PAGE_SIZE);
  const hasDeliveryAction = Boolean(summary && visibleItems.some((item) => item.status === "FAILED"));
  const total = summary ? summary.pending + summary.processing + summary.failed + summary.sent : null;
  return <>
    {summary ? <WorkerStatus summary={summary} cycleId={cycleId} /> :
      <p className="message-warning" role="alert">Worker status and queue totals are unavailable. Refresh to check them. Retries are disabled until the checks return.</p>}
    <section className="message-panel delivery-list" aria-labelledby="delivery-history">
      <header>
        <h2 id="delivery-history">Automated emails</h2>
        <p>Accepted means the provider received the message. Inbox delivery is unconfirmed.</p>
      </header>
      <nav className="delivery-queues" aria-label="Filter automated emails">
        {(Object.keys(queues) as Queue[]).filter((key) => key !== "due").map((key) => {
          const count = key === "all" ? total : summary?.[key];
          return <Link key={key} aria-current={queue === key ? "page" : undefined} href={messageHref(cycleId, 1, key)}>
            {queues[key]}{count != null && <span>{count}</span>}
          </Link>;
        })}
        {summary && <Link className="delivery-due" aria-current={queue === "due" ? "page" : undefined} href={messageHref(cycleId, 1, "due")}>
          {queues.due}<span>{summary.due}</span>
        </Link>}
      </nav>
      {queue === "due" && summary && <p className="delivery-explanation">
        Queued emails and processing attempts due for another check as of <Stamp date={summary.checkedAt} />.
      </p>}
      {rows.error && !pastEnd ? <p className="message-warning" role="alert">Couldn’t load these emails. Refresh before attempting another send.</p> : <>
        {visibleItems.length > 0 && <div className="delivery-columns" data-action={hasDeliveryAction ? "" : undefined} aria-hidden="true">
          <span>Recipient and email</span><span>Status and attempts</span>
          {hasDeliveryAction && <span>Next step</span>}
        </div>}
        <ul>
          {visibleItems.map((item) => {
            const failed = item.status === "FAILED";
            const accepted = item.status === "SENT";
            const uncertain = "uncertain_since" in item && Boolean(item.uncertain_since || item.provider_message_id);
            const canRetry = failed && summary && !uncertain && item.attempt_count < MAX_SEND_ATTEMPTS;
            return <li className="delivery-row" key={item.id}>
              <div className="delivery-person">
                <strong>{item.recipient}</strong>
                <p>{templateLabels[item.template_key] ?? statusLabel(item.template_key)}</p>
                <details>
                  <summary>Trace details</summary>
                  <p>Email ID <code>{item.id}</code></p>
                  {item.provider_message_id && <p>Provider ID <code>{item.provider_message_id}</code></p>}
                  <p>Created <Stamp date={item.created_at} /></p>
                  {item.last_error_category && <p>Last error <code>{item.last_error_category}</code></p>}
                </details>
              </div>
              <div>
                <strong data-attention={failed || undefined}>{failed && uncertain ? "Check provider" :
                  failed ? "Failed" : accepted ? "Accepted" : item.status === "PENDING" ? "Queued" : "Processing"}</strong>
                <p>{item.attempt_count} of {item.max_attempts} attempts</p>
                {accepted && item.sent_at ? <p><Stamp date={item.sent_at} /></p> :
                  failed ? item.last_attempt_at && <p>Last attempt <Stamp date={item.last_attempt_at} /></p> :
                  <p>{item.status === "PENDING" ? "Due" : "Lease ends"} <Stamp date={item.next_attempt_at} /></p>}
              </div>
              {failed && summary && <div className="delivery-action">
                <p>{deliveryGuidance(item.last_error_category, uncertain, item.attempt_count)}</p>
                {canRetry && <RetryButton key={item.attempt_count} notificationId={item.id} expectedAttempt={item.attempt_count} recipient={item.recipient} />}
              </div>}
            </li>;
          })}
        </ul>
        {!items.length && <p className="message-empty">{page > 1 ? "No further messages on this page." :
          queue === "failed" ? "No failed notifications." : "No emails in this view."}</p>}
        <MessagePages page={page} more={items.length > MESSAGE_PAGE_SIZE} cycleId={cycleId} queue={queue} />
      </>}
    </section>
  </>;
}
