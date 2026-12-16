import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { workspaceCycleFixture } from "@/lib/workspace-cycle-fixture";

// The member poll gates its cohort inside member_hash_live (supabase/tests/member_hash_live.sql).
test("admin live Hash polling honors an authorized older selected cohort and rejects foreign/conflicting selectors", async (t) => {
  const cycles: string[] = [];
  const sealed = { application_id: "one", yes_count: 0, no_count: 0, unsure_count: 0, total_votes: 7, quorum: 5, outcome: "SEALED" };
  const snapshot = { stage: "GROUP_CASE", presentingId: "one", tally: [sealed] };
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => workspaceCycleFixture } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => ({
    rpc: async (name: string, args: { target_cycle_id: string }) => {
      assert.equal(name, "admin_hash_live");
      cycles.push(args.target_cycle_id);
      return { data: snapshot, error: null };
    },
  }) } });
  const path = "./route.ts?case=admin-cohort";
  const { GET } = await import(path) as typeof import("./route");
  const response = await GET(new NextRequest("http://localhost/api/admin/hash/live?cycleId=old-cycle"));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), {
    stage: "GROUP_CASE", presentingId: "one",
    tally: [{ applicationId: "one", yes: 0, no: 0, unsure: 0, total: 7, quorum: 5, outcome: "SEALED" }],
  });
  assert.deepEqual(cycles, ["old-cycle"]);
  assert.equal((await GET(new NextRequest("http://localhost/api/admin/hash/live?cycleId=foreign-cycle"))).status, 403);
  assert.equal((await GET(new NextRequest("http://localhost/api/admin/hash/live?cycle=old-cycle&cycleId=live-cycle"))).status, 400);
  assert.deepEqual(cycles, ["old-cycle"], "denied selectors cannot cause data reads");
});

test("a live poll cannot expose premature splits or mix a closed stage with old results", async (t) => {
  const revealed = { application_id: "a", yes_count: 4, no_count: 0, unsure_count: 1, total_votes: 5, quorum: 5, outcome: "OFFER", voter: "private identity" };
  let data: unknown;
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => workspaceCycleFixture } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => ({ rpc: async () => ({ data, error: null }) }) } });
  const path = "./route.ts?case=admin-live-gate";
  const { GET } = await import(path) as typeof import("./route");
  const poll = () => GET(new NextRequest("http://localhost/api/admin/hash/live?cycleId=live-cycle"));
  for (data of [
    null, { stage: null, presentingId: null, tally: [revealed] }, { stage: "OTHER", presentingId: null, tally: [] },
    { stage: "FINAL", presentingId: "a", tally: [revealed, revealed] },
    { stage: "FINAL", presentingId: "a", tally: [{ ...revealed, outcome: "BLIND" }] },
    { stage: "FINAL", presentingId: "a", tally: [{ ...revealed, outcome: "SEALED" }] },
  ]) {
    const response = await poll();
    assert.equal(response.status, 502);
    assert.doesNotMatch(await response.text(), /private identity|yes|OFFER/);
  }
  data = { stage: "FINAL", presentingId: "a", tally: [revealed] };
  assert.deepEqual(await (await poll()).json(), {
    stage: "FINAL", presentingId: "a",
    tally: [{ applicationId: "a", yes: 4, no: 0, unsure: 1, total: 5, quorum: 5, outcome: "OFFER" }],
  });
  data = { stage: null, presentingId: null, tally: [] };
  assert.deepEqual(await (await poll()).json(), data);
});
