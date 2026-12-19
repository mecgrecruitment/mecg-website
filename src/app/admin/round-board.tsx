import { withWorkspaceCycle } from "@/lib/workspace-cycle-url";
import { isInRoundCohort } from "@/lib/round-cohort";
import Link from "@/components/workspace-link";
import { notFound, redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { hasPermission } from "@/lib/authorization";
import { createClient } from "@/lib/supabase/server";
import { requestedWorkspaceCycleId } from "@/lib/workspace-cycle";
import { initials } from "@/lib/initials";
import SectionLabel from "@/components/section-label";
import StatusPill from "@/components/status-pill";
import WorkspaceHeader from "@/components/workspace-header";
import { RoundControls } from "./rush-controls";
import { memberAccountsFor } from "./member-accounts";
import RubricEditor, { type Criterion, type RoundRubric } from "./rounds/rubric-editor";
import GroupForms from "./groups/group-forms";
import { assignmentStatusLabel, cycleStatusLabel, roundStatusLabel } from "@/lib/labels";
import { countsTowardCoverage, groupCaseCoverageRank, groupCaseCoverageState, groupCaseEvidenceState, groupCaseStaffingLabel, REQUIRED_GROUP_CASE_EVALUATORS } from "./group-case-coverage";
import { screeningRpc } from "@/lib/screening-rpc";
import { roundScoresReleased } from "@/lib/transitions";
import { loadTransitionHints } from "@/lib/transitions-server";
import SpeedDatingResultsTable, { type SpeedDatingResults } from "./speed-dating-results";
import GroupCaseResultsTable, { type GroupCaseResults } from "./group-case-results";

function parseRoundRubric(value: unknown, cycleId: string, round: { id: string; name: string; status: string }): RoundRubric | null {
  if (!Array.isArray(value)) return null;
  const entry = value.find((item) => item && typeof item === "object" && !Array.isArray(item) && (item as Record<string, unknown>).roundId === round.id);
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
  const row = entry as Record<string, unknown>;
  const criteria = Array.isArray(row.criteria)
    ? row.criteria.flatMap((item): Criterion[] => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return [];
      const criterion = item as Record<string, unknown>;
      if (typeof criterion.key !== "string" || typeof criterion.name !== "string") return [];
      return [{
        key: criterion.key,
        name: criterion.name,
        description: typeof criterion.description === "string" ? criterion.description : "",
        weight: typeof criterion.weight === "number" ? criterion.weight : 1,
        required: criterion.required === true,
      }];
    })
    : [];
  return {
    cycleId,
    roundId: round.id,
    roundName: round.name,
    roundStatus: round.status,
    rubricVersion: typeof row.rubricVersion === "number" ? row.rubricVersion : null,
    criteria,
  };
}

export default async function RoundBoardPage({ roundId }: { roundId: string }) {
  const user = await requireAdmin();
  const requestedCycle = await requestedWorkspaceCycleId();
  if (requestedCycle && !hasPermission(user.memberships, requestedCycle, "WORKSPACE_ACCESS")) notFound();
  const supabase = await createClient();
  // Explicit entity links use the row's actual authorized cycle, even when a
  // different cohort has the default priority or an authorized query is stale.
  const context = await supabase.from("rounds").select("cycle_id").eq("id", roundId).maybeSingle();
  if (context.error) throw context.error;
  const cycleId = context.data?.cycle_id;
  if (!cycleId || !(["RECRUITMENT_OPERATIONS", "HASH_PANEL_ACCESS", "MANAGE_CYCLE"] as const).some((permission) =>
    hasPermission(user.memberships, cycleId, permission))) notFound();
  const canOperate = hasPermission(user.memberships, cycleId, "RECRUITMENT_OPERATIONS");
  const canManage = hasPermission(user.memberships, cycleId, "MANAGE_CYCLE");
  const canExport = hasPermission(user.memberships, cycleId, "EXPORT");
  const [cycleResult, roundResult] = await Promise.all([
    supabase.from("rush_cycles").select("id,name,status").eq("id", cycleId).single(),
    supabase
      .from("rounds")
      .select("id,name,status,kind,weight,evaluation_assignments(id,status,evaluator_id,applications(id,pnms(name)),evaluator:profiles(display_name),evaluations(id))")
      .eq("cycle_id", cycleId)
      .eq("id", roundId)
      .maybeSingle(),
  ]);
  const { data: cycle, error: cycleError } = cycleResult;
  if (cycleError) throw cycleError;
  if (roundResult.error) throw roundResult.error;
  if (!cycle) redirect("/member");
  const round = roundResult.data;
  if (!round) notFound();
  // Application screening has its own stepper page; the coverage board is for interview rounds.
  if (round.kind === "APPLICATION_SCREEN") redirect(withWorkspaceCycle("/admin/screening", cycleId));
  const canManageGroups = round.kind === "GROUP_CASE" && (canOperate || canManage);
  const [applicationsResult, membersResult, groupMembersResult, groupsResult, rubricsResult, speedDatingResultsResult, groupCaseResultsResult, enrollmentsResult, transitionHints] = await Promise.all([
    supabase.from("applications").select("id,status,pnms!inner(name)").eq("cycle_id", cycleId),
    supabase.from("memberships").select("user_id,role,active,profiles!inner(display_name)").eq("cycle_id", cycleId).eq("active", true),
    round.kind === "GROUP_CASE"
      ? supabase.from("case_group_members").select("group_id,application_id,case_groups!inner(cycle_id,name)").eq("case_groups.cycle_id", cycleId)
      : Promise.resolve({ data: [], error: null }),
    canManageGroups
      ? supabase.from("case_groups").select("id,name,prompt").eq("cycle_id", cycleId)
      : Promise.resolve({ data: [], error: null }),
    canOperate
      ? supabase.rpc("cycle_rubrics", { target_cycle_id: cycleId })
      : Promise.resolve({ data: [], error: null }),
    round.kind === "SPEED_DATING" && canManage
      ? screeningRpc<SpeedDatingResults>(supabase, "speed_dating_results", { target_round_id: round.id })
      : Promise.resolve({ data: null, error: null }),
    round.kind === "GROUP_CASE" && canManage
      ? screeningRpc<GroupCaseResults>(supabase, "group_case_results", { target_round_id: round.id })
      : Promise.resolve({ data: null, error: null }),
    supabase.from("round_participations").select("application_id,required_evaluators").eq("round_id", round.id),
    canManage ? loadTransitionHints() : Promise.resolve(null),
  ]);
  for (const result of [applicationsResult, membersResult, groupMembersResult, groupsResult, enrollmentsResult]) if (result.error) throw result.error;
  if (rubricsResult.error) console.error("cycle_rubrics failed", rubricsResult.error);
  if (speedDatingResultsResult.error) throw new Error(speedDatingResultsResult.error.message);
  if (groupCaseResultsResult.error) throw new Error(groupCaseResultsResult.error.message);
  const rubric = parseRoundRubric(rubricsResult.data, cycleId, round);
  const assignments = canOperate ? round?.evaluation_assignments ?? [] : [];
  const allApplications = (applicationsResult.data ?? [])
    .map((application) => ({ id: application.id, status: application.status, name: application.pnms.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const requirementsByApplication = new Map((enrollmentsResult.data ?? []).map((enrollment) => [enrollment.application_id, enrollment.required_evaluators]));
  const staffingMinimum = ["SPEED_DATING", "GROUP_CASE"].includes(round.kind) ? REQUIRED_GROUP_CASE_EVALUATORS : 1;
  const activeApplications = allApplications
    .filter((application) => round.kind === "TAKE_HOME"
      ? requirementsByApplication.has(application.id) && !["DRAFT", "WITHDRAWN"].includes(application.status)
      : isInRoundCohort(round.kind, application.status))
    .map((application) => ({
      id: application.id, label: application.name,
      requiredEvaluators: Math.max(staffingMinimum, requirementsByApplication.get(application.id) ?? REQUIRED_GROUP_CASE_EVALUATORS),
    }));
  const accounts = memberAccountsFor(membersResult.data ?? []);
  const memberNameById = new Map(accounts.map((account) => [account.id, account.name]));
  const untouchedAssignments = assignments
    .filter((assignment) => assignment.evaluations.length === 0)
    .map((assignment) => {
      const application = Array.isArray(assignment.applications) ? assignment.applications[0] : assignment.applications;
      const person = application?.pnms && (Array.isArray(application.pnms) ? application.pnms[0] : application.pnms);
      return {
        id: assignment.id,
        label: round.name,
        evaluatorId: assignment.evaluator_id,
        evaluatorName: memberNameById.get(assignment.evaluator_id) ?? "Unknown evaluator",
        applicationName: person?.name ?? "Applicant",
      };
    });
  const groupByApplication = new Map((groupMembersResult.data ?? []).map((member) => [
    member.application_id,
    Array.isArray(member.case_groups) ? member.case_groups[0]?.name : member.case_groups.name,
  ]));
  const assignmentsByApplication = new Map<string, typeof assignments>();
  for (const assignment of assignments) {
    const application = Array.isArray(assignment.applications) ? assignment.applications[0] : assignment.applications;
    if (!application) continue;
    const applicationAssignments = assignmentsByApplication.get(application.id) ?? [];
    applicationAssignments.push(assignment);
    assignmentsByApplication.set(application.id, applicationAssignments);
  }
  const coverageByApplication = new Map(activeApplications.map((application) => [
    application.id,
    groupCaseCoverageState((assignmentsByApplication.get(application.id) ?? []).map((assignment) => assignment.status), application.requiredEvaluators),
  ]));
  const coveredApplicants = activeApplications.filter((application) => (coverageByApplication.get(application.id)?.assigned ?? 0) >= application.requiredEvaluators).length;
  const submittedAssignments = assignments.filter((assignment) => ["SUBMITTED", "LOCKED"].includes(assignment.status)).length;
  const openAssignments = assignments.filter((assignment) => ["ASSIGNED", "IN_PROGRESS"].includes(assignment.status)).length;
  const undercoveredApplicants = activeApplications.filter((application) => (coverageByApplication.get(application.id)?.assigned ?? 0) < application.requiredEvaluators);
  const evaluatorLoad = new Map<string, { name: string; open: number; total: number }>();
  for (const assignment of assignments) {
    if (!countsTowardCoverage(assignment.status)) continue;
    const evaluatorName = Array.isArray(assignment.evaluator) ? assignment.evaluator[0]?.display_name : assignment.evaluator?.display_name;
    const entry = evaluatorLoad.get(assignment.evaluator_id) ?? { name: evaluatorName ?? "Unassigned", open: 0, total: 0 };
    entry.total += 1;
    if (["ASSIGNED", "IN_PROGRESS"].includes(assignment.status)) entry.open += 1;
    evaluatorLoad.set(assignment.evaluator_id, entry);
  }
  const evaluatorLoadList = Array.from(evaluatorLoad.entries()).sort(([, a], [, b]) => b.open - a.open);
  const canonicalGroupCaseEvidence = new Map((groupCaseResultsResult.data?.applicants ?? []).map((applicant) => [applicant.applicationId, applicant]));
  const groupCaseCoverageRows = round.kind === "GROUP_CASE"
    ? activeApplications.map((application) => ({
      ...application,
      groupName: groupByApplication.get(application.id) ?? "Unassigned group",
      assignments: (assignmentsByApplication.get(application.id) ?? []).filter((assignment) => countsTowardCoverage(assignment.status)),
      coverage: coverageByApplication.get(application.id) ?? groupCaseCoverageState([], application.requiredEvaluators),
      evidence: groupCaseEvidenceState(canonicalGroupCaseEvidence.get(application.id)),
    })).sort((a, b) =>
      a.evidence.rank - b.evidence.rank
      || groupCaseCoverageRank(a.coverage.state) - groupCaseCoverageRank(b.coverage.state)
      || a.groupName.localeCompare(b.groupName)
      || a.label.localeCompare(b.label))
    : [];
  // Speed Dating has no pre-assignment: every member present grades every
  // applicant they meet, so workload counts graded applicants and graders.
  const speedDating = round.kind === "SPEED_DATING";
  const speedDatingResults = speedDating ? speedDatingResultsResult.data : null;
  const groupCaseResults = round.kind === "GROUP_CASE" ? groupCaseResultsResult.data : null;
  const scoresReleased = roundScoresReleased(round.status);
  // Results carry group names; GroupForms keys teams by id.
  const groupIdByName = new Map((groupsResult.data ?? []).map((group) => [group.name, group.id]));
  const graderSetsByGroup = new Map<string, Set<string>>();
  for (const applicant of groupCaseResults?.applicants ?? []) {
    const groupId = applicant.groupName ? groupIdByName.get(applicant.groupName) : undefined;
    if (!groupId) continue;
    const set = graderSetsByGroup.get(groupId) ?? new Set<string>();
    for (const evaluation of applicant.evaluations) set.add(evaluation.evaluatorId);
    graderSetsByGroup.set(groupId, set);
  }
  const gradersByGroup = groupCaseResults
    ? Object.fromEntries([...graderSetsByGroup].map(([groupId, set]) => [groupId, set.size]))
    : undefined;
  const speedDatingGraded = speedDatingResults?.summary.graded ?? 0;
  const speedDatingGraders = speedDatingResults?.summary.graders ?? 0;

  return (
    <main className="workspace-stack mx-auto flex w-full max-w-7xl flex-col">
      <WorkspaceHeader
        eyebrow={`${cycle.name} · ${cycleStatusLabel(cycle.status)}`}
        title={round.name}
        description="Manage this round's readiness, assignments, scoring guide, and results in one place."
        action={canOperate
          ? <Link href={withWorkspaceCycle("/admin/rounds", cycleId)} className="button-secondary text-sm">All interviews</Link>
          : <Link href={withWorkspaceCycle("/admin", cycleId)} className="button-secondary text-sm">Overview</Link>}
      />
      <nav aria-label="Round sections" className="flex flex-wrap gap-2">
        <a href="#round-overview" className="button-secondary">Overview</a>
        {canOperate && round.kind === "GROUP_CASE" && <a href="#round-evidence" className="button-secondary">Evidence and staffing</a>}
        {canOperate && <a href="#round-controls" className="button-secondary">{speedDating ? "Round lifecycle" : "Staffing and lifecycle"}</a>}
        {canManageGroups && <a href="#round-groups" className="button-secondary">Group placement</a>}
        {canManage && (groupCaseResults || speedDatingResults) && <a href="#round-results" className="button-secondary">Results</a>}
        {canOperate && <a href="#round-assignments" className="button-secondary">Assignment records</a>}
        {canOperate && rubric && <a href="#round-settings" className="button-secondary">Scoring guide</a>}
      </nav>
      <section id="round-overview" className="flex flex-col gap-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
          <p className="text-pretty text-sm leading-6 text-muted">
            Round status: {roundStatusLabel(round.status)}.
          </p>
          {canOperate ? (
            <p className="tabular text-xs text-muted">
              {assignments.length} assignment{assignments.length === 1 ? "" : "s"} in this round
            </p>
          ) : null}
        </div>
        {canOperate && (
          <>
            <SectionLabel>Round workload</SectionLabel>
            <dl className="workspace-metrics" aria-label="Round workload">
                {[
                  [String(activeApplications.length), "applicants"],
                  speedDating
                    ? [`${speedDatingGraded}/${activeApplications.length}`, "graded"]
                    : [`${coveredApplicants}/${activeApplications.length}`, "meeting staffing requirements"],
                  speedDating ? [String(speedDatingGraders), "graders"] : [String(openAssignments), "open forms"],
                  [String(submittedAssignments), "forms submitted"],
                ].map(([value, label]) => (
                  <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
                ))}
            </dl>
            <p className="text-sm text-muted">Assigned coverage measures staffing. Submitted forms can contain partial observations; qualifying evidence is checked separately in results.</p>
            {(undercoveredApplicants.length > 0 || evaluatorLoadList.length > 0) && !speedDating && (
              <div className="grid gap-3 sm:grid-cols-2 sm:gap-3">
                  {undercoveredApplicants.length > 0 && (
                    <div className="rounded-xl bg-paper p-4 sm:p-4">
                      <p className="text-sm font-semibold text-muted">Needs coverage · {undercoveredApplicants.length}</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {undercoveredApplicants.map((application) => (
                          <Link
                            key={application.id}
                            href={withWorkspaceCycle(`/admin/applications/${application.id}`, cycleId)}
                            className="inline-flex min-h-8 items-center rounded-[2px] bg-white px-3 py-1 text-xs font-medium text-mecg-navy inset-ring inset-ring-line-strong hover:bg-mecg-blue/10"
                          >
                            {application.label} · {coverageByApplication.get(application.id)?.assigned ?? 0}/{application.requiredEvaluators}
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
                  {evaluatorLoadList.length > 0 && (
                    <div className="rounded-xl bg-paper p-4 sm:p-4">
                      <p className="text-sm font-semibold text-muted">Evaluator load</p>
                      <div className="mt-2 flex flex-col gap-2">
                        {evaluatorLoadList.map(([evaluatorId, evaluator]) => (
                          <div key={evaluatorId} className="flex items-center justify-between gap-3 rounded-xl bg-white px-3 py-2 text-sm inset-ring inset-ring-line">
                            <span className="font-medium text-mecg-navy">{evaluator.name}</span>
                            <span className="tabular text-xs text-muted">{evaluator.open} open · {evaluator.total} total</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
              </div>
            )}
          </>
        )}
      </section>

      {canOperate && round.kind === "GROUP_CASE" && (
        <section id="round-evidence">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <SectionLabel>Group Case coverage</SectionLabel>
              <h2 className="mt-2 text-[22px] font-semibold tracking-heading">Who still needs attention</h2>
              <p className="mt-1 text-sm text-muted">Staffing counts assigned forms. Evidence status uses valid independent evaluations where results access is permitted; incomplete and unknown evidence appears first.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-mecg-orange/15 px-3 py-1 text-xs font-semibold text-mecg-orange-ink">
                {groupCaseCoverageRows.filter((row) => row.evidence.needsAttention).length} need evidence review
              </span>
              {canExport && ["PUBLISHED", "ACTIVE"].includes(round.status) && (
                <>
                  <a
                    href={`/api/admin/export?kind=group-case&format=xlsx&cycleId=${encodeURIComponent(cycleId)}&roundId=${encodeURIComponent(round.id)}`}
                    className="button-primary text-sm"
                    download
                  >
                    Download Excel backup
                  </a>
                  <a
                    href={`/api/admin/export?kind=group-case&cycleId=${encodeURIComponent(cycleId)}&roundId=${encodeURIComponent(round.id)}`}
                    className="button-secondary text-sm"
                    download
                  >
                    Excel-ready CSV
                  </a>
                </>
              )}
            </div>
          </div>
          <div className="mt-4 overflow-hidden rounded-xl inset-ring inset-ring-line">
            <div className="hidden grid-cols-[minmax(10rem,1fr)_minmax(8rem,0.8fr)_minmax(12rem,1fr)_minmax(12rem,1fr)] gap-3 border-b border-line bg-paper px-4 py-3 text-sm font-semibold text-muted md:grid">
              <span>Applicant</span>
              <span>Group</span>
              <span>Judges</span>
              <span>Evidence and staffing</span>
            </div>
            <div className="divide-y divide-line">
              {groupCaseCoverageRows.map((row) => {
                const stateLabel = row.evidence.label;
                return (
                  <article key={row.id} className="grid gap-3 bg-white px-4 py-4 md:grid-cols-[minmax(10rem,1fr)_minmax(8rem,0.8fr)_minmax(12rem,1fr)_minmax(12rem,1fr)] md:items-center md:py-3">
                    <div className="flex items-center gap-3">
                      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-mecg-navy text-xs font-semibold text-white">{initials(row.label)}</span>
                      <Link href={withWorkspaceCycle(`/admin/applications/${row.id}`, cycleId)} className="text-sm font-semibold text-mecg-navy hover:text-mecg-orange-ink">{row.label}</Link>
                    </div>
                    <p className="text-xs text-muted"><span className="mr-1 font-semibold md:hidden">Group:</span>{row.groupName}</p>
                    <div className="flex flex-wrap gap-2">
                      {row.assignments.map((assignment) => {
                        const evaluator = Array.isArray(assignment.evaluator) ? assignment.evaluator[0]?.display_name : assignment.evaluator?.display_name;
                        return (
                          <span key={assignment.id} className="inline-flex items-center gap-2 rounded-full bg-wash px-3 py-1 text-xs text-muted">
                            <span className="font-semibold">{evaluator ?? "Unknown judge"}</span>
                            <span aria-hidden="true">·</span>
                            {assignmentStatusLabel(assignment.status)}
                          </span>
                        );
                      })}
                      {!row.assignments.length && <span className="text-xs font-semibold text-danger">No grader yet</span>}
                    </div>
                    <div className="min-w-0 text-xs leading-5">
                      <StatusPill tone={row.evidence.state === "complete" ? "navy" : "orange"}>{stateLabel}</StatusPill>
                      <p className="mt-2 text-muted">{row.evidence.detail}</p>
                      <p className="mt-2 text-muted">Staffing: {groupCaseStaffingLabel(row.coverage, row.requiredEvaluators)}</p>
                    </div>
                  </article>
                );
              })}
              {!groupCaseCoverageRows.length && (
                <p className="bg-white p-6 text-center text-sm text-muted">No active Group Case applicants yet.</p>
              )}
            </div>
          </div>
        </section>
      )}

      {canOperate && (
        <section id="round-controls" aria-label="Staffing and round lifecycle">
        <RoundControls
          canManageStatus={canManage}
          hints={transitionHints}
          cycleId={cycleId}
          rounds={[{ id: round.id, label: round.name, status: round.status }]}
          memberAccounts={accounts}
          applications={activeApplications}
          assignments={untouchedAssignments}
          assignable={!speedDating}
        />
        </section>
      )}

      {canManageGroups && (
        <section id="round-groups">
          <SectionLabel>Group setup</SectionLabel>
          <p className="mt-1 text-sm text-muted">Create the case teams, set their prompt, and place applicants before the interview begins.</p>
          <div className="mt-4">
            <GroupForms
              cycleId={cycleId}
              groups={groupsResult.data ?? []}
              applications={allApplications
                .filter((application) => ["GROUP_CASE", "IN_PROCESS", "FINAL_REVIEW"].includes(application.status))
                .map((application) => ({ id: application.id, name: application.name }))}
              members={(groupMembersResult.data ?? []).map((member) => ({ group_id: member.group_id, application_id: member.application_id }))}
              gradersByGroup={gradersByGroup}
            />
          </div>
        </section>
      )}

      {canManage && (groupCaseResults || speedDatingResults) && !scoresReleased && (
        <section id="round-results">
          <SectionLabel>Results</SectionLabel>
          <p className="mt-1 text-sm text-muted">Peer scores are available after grading closes.</p>
        </section>
      )}
      {round.kind === "GROUP_CASE" && canManage && groupCaseResults && scoresReleased && (
        <section id="round-results">
          <SectionLabel>Results</SectionLabel>
          <p className="mt-1 text-sm text-muted">The mean uses valid independent evaluations once the enrollment’s review requirement is met. Each evaluation must meet the rubric minimum, required criteria, and 75% weighted coverage.</p>
          <div className="mt-4">
            <GroupCaseResultsTable
              results={groupCaseResults}
              canViewNotes={canOperate || canManage}
            />
          </div>
        </section>
      )}

      {speedDating && canManage && speedDatingResults && scoresReleased && (
        <section id="round-results">
          <SectionLabel>Results</SectionLabel>
          <p className="mt-1 text-sm text-muted">Every member present grades every applicant they meet. Adjusted corrects for lenient and harsh graders; stars are the raw mean.</p>
          <div className="mt-4">
            <SpeedDatingResultsTable results={speedDatingResults} canViewNotes={canOperate || canManage} canExport={canExport} />
          </div>
        </section>
      )}


      {canOperate && (
        <section id="round-assignments">
          <SectionLabel>Assignment records</SectionLabel>
          <p className="mt-1 text-sm text-muted">Track who is assigned and whether each evaluation is still open or submitted.</p>
          {assignments.length === 0 ? (
            <div className="mt-4 rounded-xl border-[1.5px] border-dashed border-line p-6 text-center">
              <p className="text-sm text-muted">No assignments yet</p>
            </div>
          ) : (
            <>
              <div className="mt-4 flex flex-col gap-3 md:hidden">
                {assignments.map((assignment) => {
                  const application = Array.isArray(assignment.applications) ? assignment.applications[0] : assignment.applications;
                  const person = application?.pnms && (Array.isArray(application.pnms) ? application.pnms[0] : application.pnms);
                  const applicantName = person?.name ?? "Applicant";
                  const submitted = ["SUBMITTED", "LOCKED"].includes(assignment.status);
                  const evaluationState = submitted
                    ? "Submitted"
                    : ["RECUSED", "MISSED"].includes(assignment.status)
                      ? assignmentStatusLabel(assignment.status)
                      : "Open";
                  const evaluator = Array.isArray(assignment.evaluator) ? assignment.evaluator[0]?.display_name : assignment.evaluator?.display_name;
                  return (
                    <article key={assignment.id} className="rounded-xl bg-white p-4 inset-ring inset-ring-line">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-mecg-navy text-xs font-semibold text-white">{initials(applicantName)}</span>
                          <p className="font-semibold text-mecg-navy">{applicantName}</p>
                        </div>
                        <StatusPill tone={submitted ? "navy" : "neutral"}>{evaluationState}</StatusPill>
                      </div>
                      <dl className="mt-3 grid grid-cols-2 gap-3 text-xs">
                        <div>
                          <dt className="text-sm text-muted">Evaluator</dt>
                          <dd className="mt-1 text-muted">{evaluator ?? "Unassigned"}</dd>
                        </div>
                        <div>
                          <dt className="text-sm text-muted">Assignment</dt>
                          <dd className="mt-1 text-muted">{assignmentStatusLabel(assignment.status)}</dd>
                        </div>
                        {round.kind === "GROUP_CASE" && (
                          <div className="col-span-2">
                            <dt className="text-sm text-muted">Group interview</dt>
                            <dd className="mt-1 text-muted">{groupByApplication.get(application?.id ?? "") ?? "Unassigned"}</dd>
                          </div>
                        )}
                      </dl>
                    </article>
                  );
                })}
              </div>
            <div className="scroll-cue -mx-4 mt-4 hidden overflow-x-auto px-4 pb-1 md:block sm:mx-0 sm:px-0" tabIndex={0} role="region" aria-label={`${round.name} assignments`}>
              <div className="min-w-[42rem] overflow-hidden rounded-xl inset-ring inset-ring-line">
              <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line">
                  <th className="px-4 py-3 text-sm font-semibold text-muted">Applicant</th>
                  {round.kind === "GROUP_CASE" && <th className="px-4 py-3 text-sm font-semibold text-muted">Group interview</th>}
                  <th className="px-4 py-3 text-sm font-semibold text-muted">Evaluator</th>
                  <th className="px-4 py-3 text-sm font-semibold text-muted">Assignment</th>
                  <th className="px-4 py-3 text-sm font-semibold text-muted">Evaluation</th>
                </tr>
              </thead>
              <tbody>
                {assignments.map((assignment) => {
                  const application = Array.isArray(assignment.applications) ? assignment.applications[0] : assignment.applications;
                  const person = application?.pnms && (Array.isArray(application.pnms) ? application.pnms[0] : application.pnms);
                  const applicantName = person?.name ?? "Applicant";
                  const submitted = ["SUBMITTED", "LOCKED"].includes(assignment.status);
                  const evaluationState = submitted
                    ? "Submitted"
                    : ["RECUSED", "MISSED"].includes(assignment.status)
                      ? assignmentStatusLabel(assignment.status)
                      : "Open";
                  return (
                    <tr key={assignment.id} className="border-b border-line">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="inline-flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full bg-mecg-navy text-xs font-semibold text-white">
                            {initials(applicantName)}
                          </span>
                          <span className="text-sm font-semibold text-mecg-navy">{applicantName}</span>
                        </div>
                      </td>
                      {round.kind === "GROUP_CASE" && <td className="px-4 py-3 text-sm text-muted">{groupByApplication.get(application?.id ?? "") ?? "Unassigned"}</td>}
                      <td className="px-4 py-3 text-sm text-muted">{Array.isArray(assignment.evaluator) ? assignment.evaluator[0]?.display_name : assignment.evaluator?.display_name}</td>
                      <td className="px-4 py-3 text-sm text-muted">{assignmentStatusLabel(assignment.status)}</td>
                      <td className="px-4 py-3">
                        <StatusPill tone={submitted ? "navy" : "neutral"}>{evaluationState}</StatusPill>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              </table>
              </div>
            </div>
            </>
          )}
        </section>
      )}

      {canOperate && rubric && <details id="round-settings" className="workspace-panel"><summary className="min-h-11 cursor-pointer text-base font-semibold">Scoring guide and rubric settings</summary><p className="my-3 text-sm text-muted">Review the current criteria here. Editing remains limited by the round’s existing lifecycle rules.</p><RubricEditor round={rubric} /></details>}
    </main>
  );
}
