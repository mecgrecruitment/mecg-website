import assert from "node:assert/strict";
import test from "node:test";
import { hashLive, initialBallotVotes, openBallotIds, pollHashLive } from "./hash-live.ts";

test("resuming a stage restores a saved choice only when its ballot opens", () => {
  const live = { stage: "GROUP_CASE", openApplicationIds: ["current"], sealedApplicationIds: ["done"] };
  const current = { application_id: "current", vote: "YES", note: "On screen" };
  const prior = { application_id: "pending", vote: "UNSURE", note: "Before restart" };
  const done = { application_id: "done", vote: "NO", note: "Sealed" };
  assert.deepEqual(initialBallotVotes(live, "GROUP_CASE", [current, done]), { votes: [current], checkEarlierVotes: false });
  assert.deepEqual(initialBallotVotes(live, "GROUP_CASE", [current, prior, done]), { votes: [current], checkEarlierVotes: true });
  assert.deepEqual(initialBallotVotes({ ...live, openApplicationIds: ["current", "pending"] }, "GROUP_CASE", [current, prior, done]),
    { votes: [current, prior], checkEarlierVotes: false });
  assert.deepEqual(initialBallotVotes(live, "FINAL", [current, prior, done]).votes, []);
});

// Ballot visibility, note gating and the membership gate are member_hash_live's
// (supabase/tests/member_hash_live.sql). This covers what the phone does with the answer.
function client(result: { data: unknown; error: { code?: string } | null } | Error, calls: unknown[] = []) {
  return { rpc: async (name: "member_hash_live", args: unknown) => {
    assert.equal(name, "member_hash_live");
    calls.push(args);
    if (result instanceof Error) throw result;
    return result;
  } };
}

test("a poll is one call carrying the selected cycle and the requested applicant", async () => {
  const calls: unknown[] = [];
  const empty = { data: { presenting: null, applicationId: null, notes: [] }, error: null };
  await pollHashLive(client(empty, calls), "cycle", "other");
  await pollHashLive(client(empty, calls));
  assert.deepEqual(calls, [
    { target_cycle_id: "cycle", target_application_id: "other" },
    { target_cycle_id: null, target_application_id: "" },
  ]);
});

test("the presented applicant gets its readable major and year line", async () => {
  const result = await pollHashLive(client({ data: {
    presenting: { id: "presenter", name: "Visible applicant", major: null, class_year: null },
    applicationId: "presenter",
    openApplicationIds: ["other"],
    sealedApplicationIds: ["presenter"],
    notes: [{ source: "GROUP_CASE", note: "Evidence" }],
  }, error: null }));
  assert.deepEqual(result, { outcome: "ok", live: {
    presentingId: "presenter",
    presenting: { id: "presenter", name: "Visible applicant", meta: "", decided: null },
    applicationId: "presenter",
    openApplicationIds: ["other"],
    sealedApplicationIds: ["presenter"],
    notes: [{ source: "GROUP_CASE", note: "Evidence" }],
  } });
});

test("an unopened presenter and their notes stay out of the phone model", () => {
  const live = hashLive({
    stage: "GROUP_CASE",
    applicationId: "closed",
    presenting: { id: "closed", name: "Hidden person", major: null, class_year: null },
    notes: [{ source: "GROUP_CASE", note: "Hidden evidence" }],
    openApplicationIds: ["another"],
  });
  assert.equal(live.applicationId, null);
  assert.equal(live.presentingId, null);
  assert.equal(live.presenting, null);
  assert.deepEqual(live.notes, []);
  assert.deepEqual([...openBallotIds(live, "GROUP_CASE")], ["another"]);
});

test("a response from another cycle cannot open a ballot here", async () => {
  const data = { cycleId: "old-cycle", presenting: null, applicationId: null, notes: [], openApplicationIds: ["old-applicant"] };
  assert.deepEqual(await pollHashLive(client({ data, error: null }), "new-cycle"), { outcome: "failed", live: null });
});

for (const [code, outcome] of [["28000", "signed-out"], ["42501", "signed-out"], ["XX000", "failed"]] as const) {
  test(`a database refusal ${code} reads as ${outcome}`, async () => {
    assert.deepEqual(await pollHashLive(client({ data: null, error: { code } })), { outcome, live: null });
  });
}

test("a dropped request is a failed poll, not a lost sign-in", async () => {
  assert.deepEqual(await pollHashLive(client(new Error("offline"))), { outcome: "failed", live: null });
});
