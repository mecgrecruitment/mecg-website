import { withWorkspaceCycle } from "@/lib/workspace-cycle-url";
import { roundEvidence } from "@/lib/round-evidence";
import type { Metadata } from "next";
import Link from "@/components/workspace-link";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { hasPermission } from "@/lib/authorization";
import { createClient } from "@/lib/supabase/server";
import { combineRoundScores } from "@/lib/evaluation.js";
import { selectWorkspaceCycle } from "@/lib/workspace-cycle";
import { applicantCode } from "@/lib/applicant-code";
import { canonicalMajor } from "@/lib/major";
import { screeningRpc } from "@/lib/screening-rpc";
import { readRoomSnapshot, HASH_STAGE_RULES } from "@/lib/hash-tally";
import { GROUP_CASE_SCORE_BANDS } from "@/lib/rubrics";
import { CLASS_YEAR_LABELS, type ClassYear } from "@/lib/workflow";
import type { GroupCaseResults } from "../../group-case-results";
import type { SpeedDatingResults } from "../../speed-dating-results";
import DeliberationDeck, { type DeckEntry } from "./deliberation-deck";
import { readHashBoard, readVotedApplicationIds } from "../hash-board";

export const metadata: Metadata = { title: "Hash room" };

export default async function DeliberationPage() {
  const user = await requireAdmin();
  const cycleId = await selectWorkspaceCycle(user.memberships, ["HASH_PANEL_ACCESS", "MANAGE_CYCLE"]);
  if (!cycleId) redirect("/member");
  const canPanel = hasPermission(user.memberships, cycleId, "HASH_PANEL_ACCESS");
  const canManageCycle = hasPermission(user.memberships, cycleId, "MANAGE_CYCLE");
  if (!canPanel && !canManageCycle) redirect("/access-denied");
  const canOperate = hasPermission(user.memberships, cycleId, "RECRUITMENT_OPERATIONS");
  // Blind Hash review: never send a PANEL-only viewer's real name into the deck's
  // client-side props, since deliberation-deck.tsx is a "use client" component.
  const panelOnly = canPanel && !canManageCycle && !canOperate;
  const supabase = await createClient();
  const stageEvidence = "id,status,evaluation_assignments(id,round_id,evaluator_id,evaluations(id,status,rubric_id,version,voided_at,criterion_ratings(criterion_id,score,note)))";
  const applicationsQuery = panelOnly
    ? supabase.from("applications").select(stageEvidence)
    : supabase.from("applications").select(`${stageEvidence},pnms!inner(name,major,class_year)`);
  const [snapshotResult, roundsResult, appsResult, decisionsResult, impressionsResult, blindBoard, privateAccess] = await Promise.all([
    supabase.rpc("admin_hash_live", { target_cycle_id: cycleId }),
    supabase.from("rounds").select("id,name,kind,status,weight,rubrics!rubrics_round_id_fkey(id,version,minimum_observed_criteria,rubric_criteria(id,name,description,weight,required,position))").eq("cycle_id", cycleId).order("name"),
    applicationsQuery.eq("cycle_id", cycleId),
    supabase.from("decisions").select("id,application_id,outcome,status").eq("cycle_id", cycleId).order("created_at", { ascending: false }),
    panelOnly ? { data: [], error: null } : supabase.from("event_impressions").select("application_id,tags,note,events!inner(cycle_id)").eq("events.cycle_id", cycleId),
    panelOnly ? supabase.rpc("q_hash_board", { p_cycle_id: cycleId }) : null,
    canManageCycle ? supabase.rpc("can_view_hash_live_split", { target_cycle_id: cycleId }) : null,
  ]);
  for (const result of [snapshotResult, roundsResult, appsResult, decisionsResult, impressionsResult, blindBoard]) if (result?.error) throw result.error;
  const snapshot = readRoomSnapshot(snapshotResult.data);
  if (!snapshot) throw new Error("Could not confirm the Hash stage and ballot");
  const { stage } = snapshot;
  if (stage === null) {
    return (
      <main className="mx-auto flex max-w-3xl flex-col gap-4 p-6 sm:p-10">
        <h1 className="text-3xl font-semibold tracking-display">Hash room</h1>
        <p className="rounded-xl border-[1.5px] border-dashed border-line p-6 text-muted">The Hash room opens when the board opens a stage vote or moves the cycle into voting and decisions.</p>
        <Link href={withWorkspaceCycle("/admin/hash", cycleId)} className="button-secondary self-start text-sm">Back to Hash</Link>
      </main>
    );
  }
  const rounds = (roundsResult.data ?? []).flatMap((round) =>
    ["SPEED_DATING", "GROUP_CASE"].includes(round.kind)
      ? [{ ...round, rubric: [...round.rubrics].sort((a, b) => b.version - a.version)[0] }]
      : [],
  );
  const speedDatingRound = rounds.find((round) => round.kind === "SPEED_DATING");
  const groupCaseRound = rounds.find((round) => round.kind === "GROUP_CASE");
  const [speedDatingResult, groupCaseResult] = await Promise.all([
    speedDatingRound ? screeningRpc<SpeedDatingResults>(supabase, "speed_dating_results", { target_round_id: speedDatingRound.id }) : null,
    groupCaseRound ? screeningRpc<GroupCaseResults>(supabase, "group_case_results", { target_round_id: groupCaseRound.id }) : null,
  ]);
  if (speedDatingResult?.error) console.error("speed_dating_results failed", speedDatingResult.error);
  if (groupCaseResult?.error) console.error("group_case_results failed", groupCaseResult.error);
  const speedDatingByApplication = new Map((speedDatingResult?.data?.applicants ?? []).map((applicant) => [applicant.applicationId, applicant]));
  const groupCaseByApplication = new Map((groupCaseResult?.data?.applicants ?? []).map((applicant) => [applicant.applicationId, applicant]));
  const groupCaseCriteria = [...(groupCaseResult?.data?.criteria ?? [])].sort((a, b) => a.position - b.position);
  const cleanNotes = (notes: string[]) => panelOnly ? [] : notes.map((note) => note.trim()).filter(Boolean);

  // An applied stage result moves the status off the ballot, but the board goes
  // through the deck more than once, so anyone this stage voted on stays in it.
  // hash_votes is voter-only under RLS, so the application ids come from a query
  // function that runs as the caller and returns ids alone: no voter, vote or note.
  // Include every sealed result from this snapshot even in a large room
  // with more individual votes than fit in one PostgREST response.
  const voted = new Set(snapshot.tally.filter((row) => row.total > 0).map((row) => row.applicationId));
  if (stage !== "FINAL") {
    const { data, error } = await supabase.rpc("q_hash_deliberation", { p_cycle_id: cycleId, p_stage: stage });
    if (error) throw error;
    for (const applicationId of readVotedApplicationIds(data)) voted.add(applicationId);
  }
  const resultOf = (status: string) =>
    stage !== "FINAL" && [HASH_STAGE_RULES[stage].pass, "REJECTED"].includes(status) ? status : null;
  const applicationRows: (NonNullable<typeof appsResult.data>[number] & {
    pnms?: { name: string; major: string | null; class_year: string | null };
  })[] = appsResult.data ?? [];
  const applications = applicationRows.filter((application) =>
    stage === "FINAL"
      ? !["DRAFT", "WITHDRAWN"].includes(application.status)
      : HASH_STAGE_RULES[stage].ballot.includes(application.status) || (resultOf(application.status) !== null && voted.has(application.id)));
  const decisionByApplication = new Map<string, NonNullable<typeof decisionsResult.data>[number]>();
  for (const decision of decisionsResult.data ?? []) {
    if (!decisionByApplication.has(decision.application_id)) decisionByApplication.set(decision.application_id, decision);
  }
  const impressionGroups = new Map<string, { count: number; tagCounts: Map<string, number>; notes: string[] }>();
  if (blindBoard) {
    for (const [applicationId, count] of readHashBoard(blindBoard.data).impressionCounts) {
      impressionGroups.set(applicationId, { count, tagCounts: new Map(), notes: [] });
    }
  }
  for (const impression of impressionsResult.data ?? []) {
    const group = impressionGroups.get(impression.application_id) ?? { count: 0, tagCounts: new Map<string, number>(), notes: [] as string[] };
    group.count += 1;
    for (const tag of impression.tags) group.tagCounts.set(tag, (group.tagCounts.get(tag) ?? 0) + 1);
    if (!panelOnly && impression.note.trim()) group.notes.push(impression.note.trim());
    impressionGroups.set(impression.application_id, group);
  }
  const entries: DeckEntry[] = applications.map((application) => {
    // The weighted final score only means something for the final vote; a stage
    // hash shows the raw round results instead.
    const byRound = stage === "FINAL" ? rounds.map((round) => {
      const { aggregate } = roundEvidence({ roundId: round.id, rubric: round.rubric, assignments: application.evaluation_assignments });
      return { round, aggregate };
    }) : [];
    const group = impressionGroups.get(application.id);
    const decision = decisionByApplication.get(application.id);
    const groupCase = groupCaseByApplication.get(application.id);
    const speedDating = speedDatingByApplication.get(application.id);
    const rounded = groupCase?.mean == null ? null : Math.round(groupCase.mean);
    return {
      id: application.id,
      name: application.pnms?.name ?? applicantCode(application.id),
      // Major plus year identifies someone in a small cohort, so a blind viewer gets neither.
      major: application.pnms?.major ? canonicalMajor(application.pnms.major) || null : null,
      classYear: CLASS_YEAR_LABELS[application.pnms?.class_year as ClassYear] ?? application.pnms?.class_year ?? null,
      status: application.status,
      result: resultOf(application.status),
      groupName: groupCase?.groupName ?? null,
      groupCase: groupCase
        ? {
            mean: groupCase.mean,
            band: rounded === null ? null : GROUP_CASE_SCORE_BANDS.find((band) => rounded >= band.min && rounded <= band.max)?.label ?? null,
            count: groupCase.count,
            criteria: groupCaseCriteria.map((criterion) => ({ name: criterion.name, mean: groupCase.criterionMeans[criterion.id] ?? null })),
            notes: cleanNotes(groupCase.evaluations.map((evaluation) => evaluation.note)),
          }
        : null,
      speedDating: speedDating
        ? { adjusted: speedDating.adjusted, mean: speedDating.mean, count: speedDating.count, notes: cleanNotes(speedDating.scores.map((score) => score.note)) }
        : null,
      rounds: byRound.map(({ round, aggregate }) => ({ name: round.name, score: aggregate.score, count: aggregate.count, spread: aggregate.spread, status: aggregate.status })),
      finalScore: stage === "FINAL" ? combineRoundScores(byRound.map(({ round, aggregate }) => ({ score: aggregate.score, weight: round.weight }))) : null,
      impressions: group
        ? {
            count: group.count,
            topTags: [...group.tagCounts].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([tag]) => tag),
            notes: group.notes,
          }
        : null,
      decision: decision ? { outcome: decision.outcome, status: decision.status } : null,
    };
  }).sort((a, b) => (b.finalScore ?? b.groupCase?.mean ?? -1) - (a.finalScore ?? a.groupCase?.mean ?? -1) || a.name.localeCompare(b.name));

  return (
    <DeliberationDeck
      entries={entries}
      cycleId={cycleId}
      stage={stage}
      canOperate={canManageCycle}
      canDecide={hasPermission(user.memberships, cycleId, "DECIDE")}
      canViewLiveSplit={privateAccess?.data === true && !privateAccess.error}
      showIdentity={!panelOnly}
      initialPresentingId={snapshot.presentingId}
      initialTally={snapshot.tally}
    />
  );
}
