import DataTable, { type DataTableColumn, type DataTableRow } from "@/components/workspace/data-table";
import EmptyState from "@/components/workspace/empty-state";
import { formatEasternDateTime } from "@/lib/date-time";
import { createClient } from "@/lib/supabase/server";
import JobRetryButton from "./job-retry-button";

const KIND_LABELS: Record<string, string> = {
  "mail.application_receipt": "Application receipt",
  "mail.decision": "Decision email",
  "mail.event_cancelled": "Event cancellation",
  "mail.speed_dating_invitation": "Speed Dating invitation",
  "mail.evaluation_assigned": "Evaluation assignment",
  "mail.board_message": "Board message",
  "mail.reminder": "Reminder",
  "mail.contact": "Contact form message",
  "mail.checkin_thanks": "Check-in thanks",
  "storage.headshot_cleanup": "Remove retired headshot",
  "storage.resume_cleanup": "Remove retired résumé",
};

const COLUMNS: readonly DataTableColumn[] = [
  { key: "kind", header: "Job", primary: true },
  { key: "error", header: "What failed", secondary: true },
  { key: "attempts", header: "Attempts", align: "end", tertiary: true },
  { key: "failedAt", header: "Failed", tertiary: true },
  { key: "action", header: "Retry", hideHeader: true, align: "end" },
];

// Postgres returns "HH:MM:SS[.ffff]" or "N days HH:MM:SS".
function parseInterval(interval: string): { days: number; hours: number; minutes: number } | null {
  const match = /^(?:(\d+) days? )?(\d+):(\d{2}):(\d{2})/.exec(interval);
  return match ? { days: Number(match[1] ?? 0), hours: Number(match[2]), minutes: Number(match[3]) } : null;
}

function age(interval: string | null): string {
  if (!interval) return "None";
  const parts = parseInterval(interval);
  if (!parts) return interval;
  if (parts.days > 0) return `${parts.days} d ${parts.hours} h`;
  if (parts.hours > 0) return `${parts.hours} h ${parts.minutes} min`;
  return `${parts.minutes} min`;
}

function Stat({ label, value, tone = "default" }: { label: string; value: string | number; tone?: "default" | "bad" }) {
  return (
    <div className="rounded-xl bg-white p-4 inset-ring inset-ring-line">
      <dt className="text-xs font-semibold text-muted">{label}</dt>
      <dd className={`mt-1 tabular text-xl font-semibold ${tone === "bad" ? "text-danger" : "text-mecg-navy"}`}>{value}</dd>
    </div>
  );
}

/** Queue health and the jobs that ran out of attempts, for people who can retry them. */
export default async function JobHealthPanel() {
  const supabase = await createClient();
  const [health, dead] = await Promise.all([supabase.rpc("job_health"), supabase.rpc("job_dead_list", { p_limit: 50 })]);
  const row = health.data?.[0];
  if (health.error || !row) {
    return (
      <section aria-labelledby="job-health-title">
        <h2 id="job-health-title" className="text-lg font-semibold text-mecg-navy">Background jobs</h2>
        <p role="alert" className="mt-2 text-sm text-danger">Job health is unavailable. Reload; no jobs were changed.</p>
      </section>
    );
  }

  // A per-minute drain that has gone quiet for five minutes is not running; the daily cron is the only fallback.
  const sinceDrain = row.last_success_age ? parseInterval(row.last_success_age) : null;
  const stale = !sinceDrain || sinceDrain.days > 0 || sinceDrain.hours > 0 || sinceDrain.minutes >= 5;
  const rows: DataTableRow[] = (dead.data ?? []).map((job) => {
    const name = KIND_LABELS[job.kind] ?? job.kind;
    return {
      id: job.id,
      label: name,
      cells: {
        kind: name,
        error: job.error_summary || "Unknown error",
        attempts: `${job.attempts} of ${job.max_attempts}`,
        failedAt: job.finished_at ? formatEasternDateTime(job.finished_at) : "Unknown",
        action: <JobRetryButton jobId={job.id} label={name} />,
      },
    };
  });

  return (
    <section aria-labelledby="job-health-title" className="flex flex-col gap-4">
      <div>
        <h2 id="job-health-title" className="text-lg font-semibold text-mecg-navy">Background jobs</h2>
        <p className="mt-1 text-sm text-muted">Every email waits in one queue and is sent by a drain that runs every minute. A job that fails keeps retrying, then lands here.</p>
      </div>
      <dl className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Queued" value={Number(row.queued)} />
        <Stat label="Running" value={Number(row.running)} />
        <Stat label="Overdue" value={Number(row.overdue)} tone={Number(row.overdue) > 0 ? "bad" : "default"} />
        <Stat label="Failed (dead)" value={Number(row.dead)} tone={Number(row.dead) > 0 ? "bad" : "default"} />
        <Stat label="Oldest overdue" value={age(row.oldest_overdue_age)} tone={row.oldest_overdue_age ? "bad" : "default"} />
        <Stat label="Last drain" value={row.last_success_at ? formatEasternDateTime(row.last_success_at) : "Never"} tone={stale ? "bad" : "default"} />
      </dl>
      {stale && (
        <p role="status" className="rounded-xl bg-warning-wash p-4 text-sm text-warning">
          {row.last_success_at ? "The drain has not run in over five minutes." : "No drain has been recorded."} Queued email only goes out with the daily fallback until the per-minute schedule is configured. Setup: docs/runbooks/job-drain-schedule.md.
        </p>
      )}
      {row.last_drain_error && <p role="alert" className="text-sm text-danger">The last drain could not claim jobs: {row.last_drain_error}</p>}
      {dead.error
        ? <p role="alert" className="text-sm text-danger">The list of failed jobs is unavailable. Reload before retrying anything.</p>
        : <DataTable
            caption="Failed jobs"
            columns={COLUMNS}
            rows={rows}
            hint={false}
            empty={<EmptyState title="No failed jobs">Everything that was queued has been sent or is still retrying.</EmptyState>}
          />}
    </section>
  );
}
