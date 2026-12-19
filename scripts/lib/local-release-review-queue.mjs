import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { result } from "./local-release-target.mjs";

export async function rehearseReviewQueue({ browser, service, officer, reviewer, rpc, transition }) {
  const cycleId = randomUUID();
  const alternateCycleId = randomUUID();
  await result("create synthetic review queue cycles", service.from("rush_cycles").insert([
    { id: cycleId, name: "Synthetic review queue cycle", status: "IN_PROCESS" },
    { id: alternateCycleId, name: "Synthetic closed queue cycle", status: "CLOSED" },
  ]));
  await result("grant the reviewer access to both synthetic cycles", service.from("memberships").insert([
    { cycle_id: cycleId, user_id: officer.appId, role: "OWNER" },
    { cycle_id: cycleId, user_id: reviewer.appId, role: "BOARD" },
    { cycle_id: alternateCycleId, user_id: reviewer.appId, role: "MEMBER" },
  ]));
  const people = ["A", "B"].map((letter) => ({
    id: randomUUID(), name: `Synthetic applicant ${letter}`, contact: `synthetic-queue-${letter.toLowerCase()}@example.invalid`,
  }));
  await result("seed two synthetic applicants", service.from("pnms").insert(people.map((person) => ({
    ...person, normalized_contact: person.contact,
  }))));
  const applications = people.map(({ id }) => ({ id: randomUUID(), pnm_id: id, cycle_id: cycleId, status: "SUBMITTED" }));
  await result("seed the submitted applications", service.from("applications").insert(applications));

  async function configureRound(name, kind, closesIn, candidates) {
    const roundId = randomUUID();
    await result("seed the synthetic queue round", service.from("rounds").insert({
      id: roundId, cycle_id: cycleId, kind, name, weight: 0,
      status: "DRAFT", closes_at: new Date(Date.now() + closesIn).toISOString(),
    }));
    await transition("cmd_rubric_set_criteria", {
      p_cycle_id: cycleId, p_round_id: roundId, p_criteria: [{
        key: "evidence", name: "Evidence", description: "Use synthetic observable evidence.", weight: 100, required: true,
      }],
    });
    const change = (from, to) => transition("transition_round", { p_round_id: roundId, p_expected_status: from, p_to: to });
    await change("DRAFT", "PUBLISHED");
    const assignments = [];
    for (const { id } of candidates) {
      assignments.push(await rpc(officer.client, "assign_evaluator", {
        target_cycle_id: cycleId, target_round_id: roundId, target_application_id: id, target_evaluator_id: reviewer.appId,
      }));
    }
    await change("PUBLISHED", "ACTIVE");
    return { roundId, assignments };
  }

  // The unrelated round comes first by deadline so a lost round hint changes what opens.
  const earlier = await configureRound("Synthetic earlier round", "EARLIER_REHEARSAL", 3_600_000, applications.slice(0, 1));
  const { roundId, assignments } = await configureRound("Synthetic review round", "QUEUE_REHEARSAL", 7_200_000, applications);
  await browser.reviewQueue(reviewer, { cycleId, alternateCycleId, roundId, firstAssignmentId: assignments[0] });
  const saved = await result("read the two review queue assignments", service.from("evaluation_assignments")
    .select("id,status").in("id", assignments));
  assert.deepEqual(Object.fromEntries(saved.map((row) => [row.id, row.status])), {
    [assignments[0]]: "SUBMITTED", [assignments[1]]: "ASSIGNED",
  });
  // Release the synthetic cycle slot before the mail rehearsal opens its own cycle.
  for (const pendingRound of [earlier.roundId, roundId]) {
    await transition("transition_round", {
      p_round_id: pendingRound, p_expected_status: "ACTIVE", p_to: "FROZEN",
      p_override_reason: "Synthetic rehearsal complete. Remaining fixture assignments were deliberately left open.",
    });
  }
  await transition("transition_cycle", { p_cycle_id: cycleId, p_expected_status: "IN_PROCESS", p_to: "DECISION_LOCK" });
  await transition("transition_cycle", { p_cycle_id: cycleId, p_expected_status: "DECISION_LOCK", p_to: "CLOSED" });
  console.log("A reviewer calibrated, recovered the round from an older calibration link, and locked the first review. Refresh opened the second assigned applicant in the same round. Switching cycles cleared the round and task and showed no reviews.");
}
