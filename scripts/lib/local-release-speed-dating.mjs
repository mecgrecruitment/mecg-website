import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { result } from "./local-release-target.mjs";

export async function rehearseSpeedDating({ browser, service, officer, reviewer, outsider, cycleId, applicationId, rpc, transition, expectCode }) {
  const roundId = randomUUID();
  await result("seed the Speed Dating round", service.from("rounds").insert({
    id: roundId, cycle_id: cycleId, name: "Synthetic Speed Dating", kind: "SPEED_DATING", status: "DRAFT", weight: 0,
  }));
  const { id: rubricId } = await transition("cmd_rubric_set_criteria", {
    p_cycle_id: cycleId, p_round_id: roundId, p_criteria: [{
      key: "conversation", name: "Conversation", description: "Use evidence from the synthetic conversation.",
      required: true, weight: 100,
    }],
  });

  const target = { target_round_id: roundId };
  const changeRound = (from, to) => transition("transition_round", { p_round_id: roundId, p_expected_status: from, p_to: to });
  const roster = (user) => rpc(user.client, "my_speed_dating_roster", target);
  const scores = () => rpc(officer.client, "speed_dating_results", target);
  const coverage = () => rpc(officer.client, "round_close_summary", target);
  const assignments = () => result("read the Speed Dating evaluator assignments", service.from("evaluation_assignments")
    .select("id,evaluator_id,status").eq("round_id", roundId).eq("application_id", applicationId));

  await changeRound("DRAFT", "PUBLISHED");
  assert.deepEqual((await roster(reviewer)).applicants, []);
  const advanced = await browser.advanceSpeedDating(officer, cycleId, applicationId);
  assert.equal(advanced.newParticipations, 1);
  assert.equal(advanced.newAssignments, 0);
  assert.equal(advanced.roundId, roundId);
  assert.equal(advanced.rubricId, rubricId);
  const enrollment = await result("read the Speed Dating enrollment", service.from("stage_enrollments")
    .select("rubric_id,required_evaluators").eq("round_id", roundId).eq("application_id", applicationId).single());
  assert.deepEqual(enrollment, { rubric_id: rubricId, required_evaluators: 2 });
  assert.deepEqual(await assignments(), []);

  await changeRound("PUBLISHED", "ACTIVE");
  await expectCode("my_speed_dating_roster", target, outsider.client, "42501");
  await browser.rateSpeedDating(officer, await roster(officer), 4);
  assert.equal((await roster(officer)).applicants[0].score, 4);
  const beforePeer = await roster(reviewer);
  assert.deepEqual(beforePeer.applicants.map((row) => [row.applicationId, row.score]), [[applicationId, null]]);
  const open = await scores();
  assert.equal(open.scoresVisible, false);
  assert.equal(open.applicants[0].count, 1);
  assert.deepEqual(open.applicants[0].scores, []);
  assert.equal((await coverage()).applicantsIncomplete, 1);
  await expectCode("transition_round", {
    p_command_id: randomUUID(), p_round_id: roundId, p_expected_status: "ACTIVE", p_to: "FROZEN",
  }, officer.client, "P0001");

  await browser.finishSpeedDatingInQueue(reviewer, cycleId, applicationId, 3);
  assert.equal((await roster(reviewer)).applicants[0].score, 3);
  assert.equal((await coverage()).applicantsReady, 1);
  await changeRound("ACTIVE", "FROZEN");
  const closed = await scores();
  assert.equal(closed.scoresVisible, true);
  assert.deepEqual(closed.applicants[0].scores.map((row) => row.score).sort(), [3, 4]);
  const lockedAssignments = await assignments();
  assert.deepEqual(lockedAssignments.map((row) => row.evaluator_id).sort(), [officer.appId, reviewer.appId].sort());
  assert.ok(lockedAssignments.every((row) => row.status === "LOCKED"));
  const locked = await result("read canonical Speed Dating assessments", service.from("assessments")
    .select("status,rubric_id").eq("source", "evaluation").in("assignment_id", lockedAssignments.map((row) => row.id)));
  assert.deepEqual(locked, Array.from({ length: 2 }, () => ({ status: "LOCKED", rubric_id: rubricId })));
  console.log("The Board advancement replay returned the same receipt and created one Speed Dating enrollment. The first rating created its assignment and left peer scores hidden. Two independent browser ratings locked in the shared assessment store and became visible after close. The shared review queue advanced after the grader’s last rating was confirmed.");
}
