import assert from "node:assert/strict";
import test from "node:test";
import { requestPipelineMove } from "./pipeline-move";

const move = { cycleId: "fall", applicationId: "a", expectedStatus: "SUBMITTED", status: "ELIGIBLE" } as const;
const receipt = { ok: true, action: "SET_APPLICATION_STATUS", cycleId: "fall", applicationId: "a", previousStatus: "SUBMITTED", status: "ELIGIBLE" };

test("a saved stage is tied to the exact transition the operator reviewed", async () => {
  const result = await requestPipelineMove(move, async (_, init) => {
    assert.deepEqual(JSON.parse(String(init?.body)), { action: "SET_APPLICATION_STATUS", ...move });
    return Response.json(receipt);
  });
  assert.equal(result.kind, "saved");
  for (const wrong of [{ ok: true }, { ...receipt, previousStatus: "NEEDS_INFO" }, { ...receipt, cycleId: "spring" },
    { ...receipt, applicationId: "b" }, { ...receipt, status: "GROUP_CASE" }]) {
    assert.equal((await requestPipelineMove(move, async () => Response.json(wrong))).kind, "unknown");
  }
});

test("a lost stage response is never replayed, while a conflict explains recovery", async () => {
  let calls = 0;
  const lost = await requestPipelineMove(move, async () => { calls++; throw new Error("offline"); });
  assert.equal(lost.kind, "unknown");
  assert.equal(calls, 1);
  const conflict = await requestPipelineMove(move, async () => Response.json({ error: "Stage changed" }, { status: 409 }));
  assert.deepEqual(conflict, { kind: "declined", message: "Stage changed" });
});

test("a Speed Dating move shows only the assignments created by this operation", async () => {
  const invitation = { ...move, expectedStatus: "ELIGIBLE", status: "INVITED" } as const;
  const id = { roundId: "speed", selectedApplications: 1, newAssignments: 0, notificationsEnqueued: 0 };
  for (const newAssignments of [0, 1, 2]) {
    const result = await requestPipelineMove(invitation, async () => Response.json({ id: { ...id, newAssignments } }));
    assert.equal(result.kind, "saved");
    assert.ok(result.message.includes(`Created ${newAssignments} new assignment`));
  }
  assert.equal((await requestPipelineMove(invitation, async () => Response.json({ id: { ...id, selectedApplications: 2 } }))).kind, "unknown");
});
