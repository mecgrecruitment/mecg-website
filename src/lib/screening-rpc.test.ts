import assert from "node:assert/strict";
import test from "node:test";
import { screeningRpc } from "./screening-rpc.ts";

function client(data: unknown, error: { code?: string; message: string } | null = null) {
  return {
    async rpc() {
      return { data, error };
    },
  };
}

test("screeningRpc accepts a valid registered RPC response", async () => {
  const result = await screeningRpc<boolean>(client(true), "check_rate_limit", { p_bucket: "test" });
  assert.deepEqual(result, { data: true, error: null });
});

test("screeningRpc accepts a complete workspace context", async () => {
  const context = {
    cycleId: "cycle-1",
    isScreeningReviewer: true,
    openScreeningCount: 3,
    openEvaluationCount: 2,
    openCalibrationCount: 1,
    openLiveEventCount: 1,
    openTaskCount: 7,
    hasGradingEvent: false,
    hasSpeedDatingRound: false,
    hasGroupCaseWork: true,
  };
  const result = await screeningRpc(client(context), "workspace_context", { target_cycle_id: "cycle-1" });
  assert.deepEqual(result, { data: context, error: null });
});

test("screeningRpc rejects a malformed workspace count", async () => {
  const result = await screeningRpc(client({
    cycleId: "cycle-1",
    isScreeningReviewer: false,
    openScreeningCount: -1,
    openEvaluationCount: 0,
    openCalibrationCount: 0,
    openLiveEventCount: 0,
    openTaskCount: 0,
    hasGradingEvent: false,
    hasSpeedDatingRound: true,
    hasGroupCaseWork: false,
  }), "workspace_context", { target_cycle_id: "cycle-1" });
  assert.equal(result.data, null);
  assert.equal(result.error?.code, "RPC_SHAPE");
});

test("screeningRpc rejects a malformed registered RPC response", async () => {
  const result = await screeningRpc<boolean>(client("true"), "check_rate_limit", { p_bucket: "test" });
  assert.equal(result.data, null);
  assert.equal(result.error?.code, "RPC_SHAPE");
  assert.match(result.error?.message ?? "", /check_rate_limit/);
});

test("the board accepts a sealed ballot only when the split is still private", async () => {
  const row = { application_id: "one", yes_count: 0, unsure_count: 0, no_count: 0, total_votes: 3, quorum: 2, outcome: "SEALED" };
  const valid = await screeningRpc(client([row]), "hash_tally");
  assert.deepEqual(valid.data, [row]);
  const leaked = await screeningRpc(client([{ ...row, yes_count: 3 }]), "hash_tally");
  assert.equal(leaked.error?.code, "RPC_SHAPE");
});

test("screeningRpc validates nested screening detail fields", async () => {
  const result = await screeningRpc(
    client({
      assignmentId: "assignment-1",
      candidateCode: "APPLICANT 123456",
      status: "ASSIGNED",
      content: { responses: [] },
      hasResume: false,
      criteria: [{ id: "criterion-1", key: "judgment", name: "Judgment", description: "Uses evidence", weight: "25", required: true }],
    }),
    "screening_assignment_detail",
  );
  assert.equal(result.data, null);
  assert.equal(result.error?.code, "RPC_SHAPE");
});

test("screeningRpc preserves database errors without shape validation", async () => {
  const databaseError = { code: "42501", message: "forbidden" };
  const result = await screeningRpc(client({ unexpected: true }, databaseError), "screening_admin_overview");
  assert.equal(result.data, null);
  assert.deepEqual(result.error, databaseError);
});

test("screeningRpc leaves unconsumed mutation results unchanged", async () => {
  const payload = { id: "batch-1" };
  const result = await screeningRpc(client(payload), "create_screening_batch");
  assert.deepEqual(result, { data: payload, error: null });
});
