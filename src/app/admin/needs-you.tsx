// design-owner: client:mecg because the internal workspace follows docs/DESIGN.md tokens and admin patterns
import Link from "@/components/workspace-link";
import { TallySegments } from "@/components/tally-strip";
import type { NeedsItem } from "@/lib/admin-needs";
import { withWorkspaceCycle } from "@/lib/workspace-cycle-url";
import type { MemberWorkTask } from "@/app/member/work-tasks";

// Home for officers: what is assigned to you (the same list /member shows) and
// what the Board has to act on, each linking to the page that resolves it.
export default function NeedsYou({ cycleId, tasks, board }: { cycleId: string; tasks: readonly MemberWorkTask[]; board: readonly NeedsItem[] }) {
  const total = tasks.length + board.length;
  return <section aria-labelledby="needs-you" className="needs-you">
    <div className="flex items-center justify-between gap-4">
      <h2 id="needs-you" className="member-work-title">{total ? "Needs you" : "Nothing needs you right now"}</h2>
      {total > 0 && <span className="text-xs text-muted">{total} {total === 1 ? "item" : "items"}</span>}
    </div>
    <div className="member-task-list">
      {tasks.map((task, index) => <Link key={`${task.href}-${task.label}`} href={withWorkspaceCycle(task.href, cycleId)} className="member-task">
        <span className="member-task-index" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
        <div className="member-task-copy"><strong>{task.label}</strong><p>{task.detail}</p>{task.progress && <TallySegments items={task.progress} />}</div>
        <span className="member-task-action">{task.action ?? "Open"}<span aria-hidden="true">→</span></span>
      </Link>)}
      {board.map((item) => <Link key={item.key} href={item.href} className="member-task">
        <span className="member-task-index tabular" aria-hidden="true">{item.count}</span>
        <div className="member-task-copy"><strong>{item.label}</strong><p>{item.detail}</p></div>
        <span className="member-task-action">Open<span aria-hidden="true">→</span></span>
      </Link>)}
      {total === 0 && <p className="py-6 text-sm leading-6 text-muted">No assigned reviews, requests or incidents are waiting. Applicant queues are below.</p>}
    </div>
  </section>;
}
