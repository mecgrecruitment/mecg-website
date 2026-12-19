import { withWorkspaceCycle } from "@/lib/workspace-cycle-url";
import { selectWorkspaceMembership, requestedWorkspaceCycleId } from "@/lib/workspace-cycle";
import type { Metadata } from "next";
import Link from "@/components/workspace-link";
import Image from "next/image";
import { redirect } from "next/navigation";
import { requireMember } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import EvaluationForm from "./evaluation-form";
import ConflictForm from "./conflict-form";
import ProfileForm from "./profile-form";
import BuddySlotForm from "./buddy-slot-form";
import PillNav from "@/components/pill-nav";
import { loadMemberWork, formatDeadline, isReady, isSubmitted } from "@/lib/member-work";
import { TallySegments } from "@/components/tally-strip";
import { memberTaskHref, reviewTaskHref, reviewWorkTasks, roundWorkOpen } from "./work-tasks";
import WorkspaceHeader from "@/components/workspace-header";
import SectionLabel from "@/components/section-label";
import { assignmentStatusLabel, cycleStatusLabel, roundStatusLabel } from "@/lib/labels";
import { gradTermBaseYear } from "@/lib/grad-term";

export const metadata: Metadata = { title: "My work" };

export default async function MemberPage({ searchParams }: { searchParams: Promise<{ round?: string; assignment?: string }> }) {
  const [user, { round: roundFilter, assignment: requestedAssignmentId }] = await Promise.all([requireMember(), searchParams]);
  // Group Case grading moved to its own page; old links and bookmarks still land there.
  if (roundFilter === "GROUP_CASE") redirect(withWorkspaceCycle("/member/group-case", await requestedWorkspaceCycleId()));
  const cycleMembership = await selectWorkspaceMembership(user, ["MEMBER", "BOARD", "PANEL", "OWNER", "RECRUITMENT_COMMITTEE"]);
  const cycleId = cycleMembership?.cycleId ?? await requestedWorkspaceCycleId();
  if (!cycleMembership) return null;

  const supabase = await createClient();
  const {
    tasks, availableWork, preparation, editableRoundWork, groupCaseState, canGradeRoundWork, isScreeningReviewer,
    visible, unfinishedAssignments, recentCompletions, selectedAssignmentId, acknowledgedRubrics,
    currentWorkspace, applications, buddySlots, profile, assignmentHeading, ballotProgress,
  } = await loadMemberWork({ supabase, user, membership: cycleMembership, roundFilter: roundFilter ?? null, requestedAssignmentId });
  return (
    <main className="workspace-private workspace-stack mx-auto flex max-w-7xl flex-col">
      <WorkspaceHeader
        eyebrow={`${cycleMembership.cycle.name} · ${cycleStatusLabel(cycleMembership.cycle.status)}`}
        title="My work"
        description="Your assigned reviews and the next thing to finish."
        action={reviewWorkTasks(tasks, isScreeningReviewer).length ? (
          <Link href={withWorkspaceCycle("/review", cycleId)} className="button-primary">Start reviewing</Link>
        ) : undefined}
      />

      <div className="member-work-layout">
        <div className="member-work-primary">
          <section aria-labelledby="member-next-task">
            <div className="flex items-center justify-between gap-4">
              <h2 id="member-next-task" className="member-work-title">{tasks.length ? "Needs you" : "No assigned work waiting"}</h2>
              <span className="text-xs text-muted">{tasks.length} assigned {tasks.length === 1 ? "task" : "tasks"}</span>
            </div>
            <div className="member-task-list">
              {tasks.map((task, index) => <Link key={`${task.href}-${task.label}`} href={memberTaskHref(task, cycleMembership.cycleId)} className="member-task">
                <span className="member-task-index" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                <div className="member-task-copy"><strong>{task.label}</strong><p>{task.detail}</p>{task.progress && <TallySegments items={task.progress} />}</div>
                <span className="member-task-action">{task.action ?? "Open"}<span aria-hidden="true">→</span></span>
              </Link>)}
              {!tasks.length && <p className="py-6 text-sm leading-6 text-muted">No assigned reviews are waiting. Available voting and preparation appear below when they open.</p>}
            </div>
          </section>
          {availableWork.length > 0 && <section className="mt-6 border-t border-line pt-5" aria-labelledby="member-available"><h2 id="member-available" className="member-work-title">{ballotProgress.length ? "Voting open" : "Hash room"}</h2><div className="member-task-list">{availableWork.map((task) => <Link key={task.href} href={withWorkspaceCycle(task.href, cycleId)} className="member-task" data-kind="ballot">
                <span className="member-task-index" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 9h12v8H4zM7 9V4h6v5M8.5 6.5l1.2 1.2L12 5.4" /></svg></span>
                <div className="member-task-copy"><strong>{task.label}</strong><p>{task.detail}</p>{task.progress && <TallySegments items={task.progress} />}</div>
                <span className="member-task-action">{task.action ?? "Open"}<span aria-hidden="true">→</span></span>
              </Link>)}</div></section>}
          {editableRoundWork.length > 0 && (
            <section className="mt-6 border-t border-line pt-5" aria-labelledby="member-editable-rounds">
              <h2 id="member-editable-rounds" className="member-work-title">Edit saved reviews</h2>
              <ul>
                {editableRoundWork.map(({ href, label }) => (
                  <li key={href}><Link href={withWorkspaceCycle(href, cycleId)} className="inline-flex min-h-11 items-center text-sm font-semibold">{label}</Link></li>
                ))}
              </ul>
            </section>
          )}
          {preparation.length > 0 && <section className="mt-6 border-t border-line pt-5" aria-labelledby="member-prepare"><h2 id="member-prepare" className="member-work-title">Prepare</h2>{preparation.map((task) => <div key={task.href} className="py-3"><Link href={withWorkspaceCycle(task.href, cycleId)} className="inline-flex min-h-11 items-center text-sm font-semibold">{task.label} →</Link><p className="text-sm text-muted">{task.detail}</p></div>)}</section>}
          {groupCaseState && groupCaseState.kind !== "active" && canGradeRoundWork && <section className="mt-6 border-t border-line pt-5"><h2 className="text-sm font-semibold">Group Case · {groupCaseState.label}</h2><p className="mt-2 text-xs leading-6 text-muted">{groupCaseState.detail}</p><Link href={withWorkspaceCycle("/member/group-case", cycleId)} className="mt-2 inline-flex min-h-11 items-center text-xs font-semibold">{groupCaseState.action} →</Link></section>}
      {unfinishedAssignments.length > 0 && <section className="mt-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <SectionLabel number="02">Your assignments</SectionLabel>
            <h2 className="mt-2 text-[22px] font-semibold tracking-heading">{assignmentHeading}</h2>
          </div>
        </div>
        <div className="mt-4">
          <PillNav
            ariaLabel="Filter assignments by round"
            current={currentWorkspace}
            links={[
              [withWorkspaceCycle("/member", cycleId), "All work"],
              [withWorkspaceCycle("/member/speed-dating", cycleId), "Speed Dating"],
              [withWorkspaceCycle("/member/group-case", cycleId), "Group Case"],
            ]}
          />
        </div>
        <div className="mt-4 flex flex-col gap-4">
          {unfinishedAssignments.map((assignment) => {
            const rubric = [...assignment.rounds.rubrics].sort((a, b) => b.version - a.version)[0];
            const submitted = isSubmitted(assignment);
            const ready = isReady(assignment);
            const calibrated = Boolean(rubric && acknowledgedRubrics.has(rubric.id));
            const selected = assignment.id === selectedAssignmentId;
            const criteria = (rubric?.rubric_criteria ?? []).sort((a, b) => a.position - b.position);
            const readyInRound = visible.filter((candidate) => isReady(candidate) && candidate.rounds.id === assignment.rounds.id);
            const roundPosition = readyInRound.findIndex((candidate) => candidate.id === assignment.id) + 1;
            const statusLabel = submitted
              ? "Submitted"
              : ready
                ? "Ready now"
                : ["RECUSED", "MISSED"].includes(assignment.status)
                  ? assignmentStatusLabel(assignment.status)
                  : roundStatusLabel(assignment.rounds.status);
            return (
              <article
                id={`assignment-${assignment.id}`}
                key={assignment.id}
                tabIndex={selected ? -1 : undefined}
                aria-labelledby={`assignment-heading-${assignment.id}`}
                className="scroll-mt-24 rounded-xl p-5 inset-ring inset-ring-line focus:outline-2 focus:outline-offset-3 focus:outline-mecg-navy sm:p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-mecg-orange-ink">{assignment.rounds.name}</p>
                    <h3 id={`assignment-heading-${assignment.id}`} className="mt-2 text-lg font-semibold text-mecg-navy">{assignment.applications.pnms.name}</h3>
                  </div>
                  <span className={`inline-flex items-center rounded-full px-3 py-1 text-sm font-semibold ${ready ? "bg-mecg-orange/15 text-mecg-orange-ink" : "bg-wash text-muted"}`}>
                    {statusLabel}
                  </span>
                </div>
                {assignment.rounds.closes_at && <p className="mt-2 text-xs text-muted">Closes {formatDeadline(assignment.rounds.closes_at)}</p>}
                {ready && roundPosition > 0 && (
                  <p className="mt-2 text-xs font-semibold text-muted">Applicant {roundPosition} of {readyInRound.length} in this round</p>
                )}
                {submitted ? (
                  <p className="mt-3 text-sm text-muted">Your evaluation is locked. Contact the Board if you discover an error; submitted work must not be edited directly.</p>
                ) : ready && rubric && calibrated && selected ? (
                  <details className="mt-3" open={selected}>
                    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-xl bg-wash px-4 py-3 font-semibold text-mecg-navy inset-ring inset-ring-line marker:content-none">
                      <span>{selected ? "Continue evaluation" : "Open evaluation"}</span>
                      <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="disclosure-chevron shrink-0 text-mecg-blue" aria-hidden="true">
                        <path d="M5 8l5 5 5-5" />
                      </svg>
                    </summary>
                    <div className="disclosure-panel">
                      <EvaluationForm key={assignment.id} assignmentId={assignment.id} criteria={criteria} minimumObservedCriteria={rubric.minimum_observed_criteria} />
                      <p className="mt-3 text-xs leading-5 text-muted">Saving keeps your draft. Review and lock this evaluation when it is complete; the next ready applicant then moves to the top of My Work.</p>
                    </div>
                  </details>
                ) : ready && rubric && calibrated ? (
                  <Link
                    href={reviewTaskHref({ kind: "evaluation", id: assignment.id, roundId: assignment.rounds.id }, cycleMembership.cycleId)}
                    className="button-secondary mt-3 inline-flex min-h-11 items-center justify-center text-sm"
                  >
                    Grade this applicant
                  </Link>
                ) : ready && rubric ? (
                  <div className="mt-3 rounded-xl bg-mecg-orange/15 p-4">
                    <p className="text-sm font-semibold text-mecg-navy">Calibration required before evaluation</p>
                    <p className="mt-1 text-xs leading-5 text-muted">Review the active rubric anchors once for this round. Calibration is advisory and never adjusts your score.</p>
                    <Link href={reviewTaskHref({ kind: "calibration", id: assignment.rounds.id }, cycleMembership.cycleId)} className="button-primary mt-3 inline-flex text-sm">Review calibration</Link>
                  </div>
                ) : ready ? (
                  <p className="mt-3 text-sm text-muted">This round is active, but its scoring guide is unavailable. Contact the Board before evaluating.</p>
                ) : assignment.status === "RECUSED" ? (
                  <p className="mt-3 text-sm text-muted">You are recused from this applicant. No evaluation is required.</p>
                ) : assignment.status === "MISSED" ? (
                  <p className="mt-3 text-sm text-muted">This assignment is closed and marked missed.</p>
                ) : assignment.rounds.status === "ACTIVE" && !roundWorkOpen(assignment.rounds) ? (
                  <p className="mt-3 text-sm text-muted">The grading deadline has passed or is unavailable. This evaluation cannot be edited.</p>
                ) : (
                  <p className="mt-3 text-sm text-muted">This form opens when the Board activates the round.</p>
                )}
              </article>
            );
          })}
          {!visible.length && (
            <div className="rounded-xl border-[1.5px] border-dashed border-line p-7 text-center">
              <p className="font-semibold text-mecg-navy">No assignments in this view</p>
              <p className="mt-1 text-sm text-muted">New work will appear here when the Board assigns and opens a round.</p>
            </div>
          )}
        </div>
      </section>}
        </div>
      <aside className="member-work-secondary" aria-label="Activity and account">
        <h2>Submitted and locked</h2>
        {recentCompletions.length > 0 && <p className="mt-2 text-xs leading-5 text-muted">Your evaluation is locked. Contact the Board if you discover an error; submitted work must not be edited directly.</p>}
        <div className="mt-4 flex flex-col gap-2">
          {recentCompletions.map((assignment) => (
            <div key={assignment.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-paper px-4 py-3">
              <div>
                <p className="text-sm font-semibold text-mecg-navy">{assignment.applications.pnms.name}</p>
                <p className="mt-0.5 text-xs text-muted">{assignment.rounds.name}</p>
              </div>
              <span className="text-xs font-semibold text-success">Submitted</span>
            </div>
          ))}
          {!recentCompletions.length && <p className="text-xs leading-6 text-muted">Your submitted evaluations will appear here.</p>}
        </div>
        {!isScreeningReviewer && (
          <details className="mt-6 border-t border-line pt-4">
            <summary className="min-h-11 cursor-pointer text-xs font-semibold text-mecg-navy">Report a conflict</summary>
            <div className="mt-4">
              <ConflictForm applications={(applications ?? []).map((application) => ({ id: application.id, name: application.name }))} />
            </div>
          </details>
        )}
        <details className="mt-4 border-t border-line pt-4">
          <summary className="min-h-11 cursor-pointer text-xs font-semibold text-mecg-navy">Profile and availability</summary>
          <p className="mt-2 text-sm text-muted">Update your profile or add available times for buddy meetings.</p>
          <div className="mt-4 flex flex-col gap-4">
            <BuddySlotForm cycleId={cycleMembership.cycleId} slots={(buddySlots ?? []).map((slot) => ({ id: slot.id, startsAt: slot.starts_at, endsAt: slot.ends_at }))} />
            <ProfileForm
              initial={{
                displayName: profile?.display_name ?? user.name,
                gradTerm: profile?.grad_term ?? "",
                major: profile?.major ?? "",
                position: profile?.position_title ?? "",
                bio: profile?.bio ?? "",
              }}
              gradBaseYear={gradTermBaseYear(new Date())}
            />
          </div>
        </details>
        <figure className="member-community">
          <div className="member-community-image"><Image src="/mecg/chapter-presentation-2026.jpeg" alt="MECG members together at a club presentation" fill sizes="(min-width: 1024px) 216px, 360px" /></div>
          <figcaption>MECG members at a club presentation.</figcaption>
          <Link href="/team">Meet the club <span className="ml-2" aria-hidden="true">→</span></Link>
        </figure>
      </aside>
      </div>
    </main>
  );
}
