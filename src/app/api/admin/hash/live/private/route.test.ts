import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { workspaceCycleFixture } from "@/lib/workspace-cycle-fixture";
import type { CurrentUser } from "@/lib/auth";

test("the private poll requires an explicit ballot and a fresh session-scoped authorization", async (t) => {
  const ballot = { cycleId: "live-cycle", applicationId: "synthetic", stage: "FINAL" };
  const counts = { ...ballot, yes: 4, unsure: 2, no: 1, total: 7 };
  let user: CurrentUser | null = null;
  let data: unknown = null;
  let error: { code: string; message: string } | null = null;
  let calls = 0;
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => user } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => ({
    rpc: async (name: string, args: unknown) => {
      assert.equal(name, "hash_live_split");
      assert.deepEqual(args, { target_cycle_id: ballot.cycleId, target_application_id: ballot.applicationId, expected_stage: ballot.stage });
      calls++;
      return { data, error };
    },
  }) } });
  const path = "./route.ts?case=private-live-split";
  const { GET } = await import(path) as typeof import("./route");
  async function read(status: number, query = new URLSearchParams(ballot).toString()) {
    const response = await GET(new NextRequest(`http://localhost/api/admin/hash/live/private?${query}`));
    assert.equal(response.status, status);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    const result = await response.json();
    if (status !== 200) assert.deepEqual(result, { error: "Private tally unavailable" });
    return result;
  }
  await read(401);
  user = { ...workspaceCycleFixture, active: false };
  await read(403);
  user = { ...workspaceCycleFixture, memberships: workspaceCycleFixture.memberships.map((m) => ({ ...m, role: "PANEL" })) };
  await read(403);
  user = workspaceCycleFixture;
  for (const query of [
    "stage=FINAL&applicationId=synthetic", "cycleId=live-cycle&stage=FINAL",
    "cycleId=live-cycle&stage=UNKNOWN&applicationId=synthetic",
    "cycleId=live-cycle&cycle=old-cycle&stage=FINAL&applicationId=synthetic",
    "cycleId=live-cycle&stage=FINAL&stage=APPLICATION&applicationId=synthetic",
    "cycleId=live-cycle&stage=FINAL&applicationId=synthetic&applicationId=other",
  ]) await read(400, query);
  await read(403, "cycleId=foreign&applicationId=synthetic&stage=FINAL");
  assert.equal(calls, 0);
  error = { code: "42501", message: "private detail" };
  data = counts;
  await read(403); // A normal owner gets no split even if the backend included data.
  error = { code: "other", message: "private detail" };
  await read(502);
  error = null;
  data = null;
  await read(409);
  for (data of [
    {}, { ...counts, total: 8 }, { ...counts, no: -1, total: 5 }, { ...counts, yes: 4.25, total: 7.25 },
    { ...counts, stage: "GROUP_CASE" }, { ...counts, cycleId: "old-cycle" }, { ...counts, applicationId: "different" },
  ]) await read(502);
  data = { ...counts, voterId: "sensitive", note: "sensitive", outcome: "OFFER" };
  assert.deepEqual(await read(200), counts);
  data = { ...ballot, yes: 0, unsure: 0, no: 0, total: 0 };
  assert.deepEqual(await read(200), data);
  assert.equal(calls, 12);

  user = { ...workspaceCycleFixture, memberships: workspaceCycleFixture.memberships.map((m) => ({ ...m, role: "MEMBER" })) };
  await read(403, "cycleId=live-cycle&stage=APPLICATION&applicationId=synthetic");
  assert.equal(calls, 12);
  error = { code: "42501", message: "unlisted member" };
  await read(403);
  error = null;
  assert.deepEqual(await read(200), data);
  assert.equal(calls, 14);
});
