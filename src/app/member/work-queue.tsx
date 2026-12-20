import Link from "@/components/workspace-link";
import { TallySegments } from "@/components/tally-strip";
import { withWorkspaceCycle } from "@/lib/workspace-cycle-url";
import { formatEasternDateTime } from "@/lib/date-time";
import type { MemberWorkTask } from "./work-tasks";

function WorkLink({ task, cycleId, ballot = false }: { task: MemberWorkTask; cycleId: string; ballot?: boolean }) {
  return (
    <Link className="member-task" data-kind={ballot ? "ballot" : undefined}
      href={withWorkspaceCycle(task.href, cycleId)}>
      {ballot ? (
        <span className="member-task-symbol" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 10h16v9H3zM6 10V3h10v7M9 6l1.5 1.5L13 5M7 14h8" />
          </svg>
        </span>
      ) : null}
      <div className="member-task-copy">
        <strong>{task.label}</strong>
        {Number.isFinite(task.dueAt) && <div className="member-task-deadline">
          <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
            <circle cx="10" cy="10" r="7.5" /><path d="M10 6v4l3 2" />
          </svg>
          <span>Due <time dateTime={new Date(task.dueAt).toISOString()}>{formatEasternDateTime(new Date(task.dueAt))}</time></span>
        </div>}
        {task.detail && <p>{task.detail}</p>}
        {task.progress && <TallySegments items={task.progress} />}
      </div>
      <span className="member-task-action">{task.action ?? "Open"} <span aria-hidden="true">→</span></span>
    </Link>
  );
}

type Props = {
  tasks: MemberWorkTask[];
  cycleId: string;
  missingSources: string[];
  ballot: MemberWorkTask | undefined;
  screening: { completed: number; total: number } | null;
};

export default function WorkQueue({ tasks, cycleId, ballot, screening, missingSources }: Props) {
  const first = tasks[0];
  const incomplete = missingSources.length > 0;
  return <>
    <section className="member-panel member-queue" aria-labelledby="member-next-task">
      <div className="member-section-heading">
        <h2 id="member-next-task">{first ? "Up next" : incomplete ? "Work list incomplete" : "No assigned work waiting"}</h2>
        {first && <span>{tasks.length} {incomplete ? "visible" : "assigned"} {tasks.length === 1 ? "task" : "tasks"}</span>}
      </div>
      {incomplete && <p className="member-read-error" role="status">
        Couldn’t check {missingSources.join(", ")}. Refresh to check for more work.
      </p>}
      {screening && <Link className="member-reading-progress" href={withWorkspaceCycle("/member/screening", cycleId)}>
        <span>Application review <span aria-hidden="true">→</span></span>
        <span>{screening.completed} of {screening.total} complete</span>
        {screening.total > 0 && <progress aria-hidden="true" value={screening.completed} max={screening.total} />}
      </Link>}
      {first ? <ol className="member-task-list">
        {tasks.map((task) => <li key={task.href}><WorkLink task={task} cycleId={cycleId} /></li>)}
      </ol> : !incomplete && <p className="member-empty">Reviews and event observations appear here when they open.</p>}
    </section>
    {ballot && <section className="member-panel member-ballot" aria-labelledby="member-available">
      <div className="member-section-heading">
        <h2 id="member-available">{ballot.progress?.length ? "Voting open" : "Hash room"}</h2>
        <span>Private ballot</span>
      </div>
      <WorkLink task={ballot} cycleId={cycleId} ballot />
    </section>}
  </>;
}
