import assert from "node:assert/strict";
import test from "node:test";
import { workspaceCycleFixture } from "@/lib/workspace-cycle-fixture";
import type { CurrentUser } from "@/lib/auth";

test("the initial deck receives a capability flag only and never fetches private votes", async (t) => {
  let user: CurrentUser = workspaceCycleFixture;
  let access: { data: unknown; error: unknown } = { data: false, error: null };
  let stage = "FINAL";
  let tables: Record<string, unknown[]> = {};
  let votesError: Error | null = null;
  let scoresError = false;
  const calls: string[] = [];
  // The deck imports CSS, which plain Node cannot load.
  t.mock.module(new URL("./deliberation-deck.tsx", import.meta.url).href, { defaultExport: () => null });
  t.mock.module("@/lib/auth", { namedExports: { requireAdmin: async () => user } });
  t.mock.module("@/lib/workspace-cycle", { namedExports: { selectWorkspaceCycle: async () => "live-cycle" } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => {
    if (stage === "FINAL") assert.fail("no service client for private votes");
    return { from(table: string) {
      assert.equal(table, "hash_votes");
      const q = {
        data: votesError ? null : [{ application_id: "voted" }], error: votesError,
        select(columns: string) { assert.equal(columns, "application_id"); calls.push("votes started"); return q; },
        eq: () => q,
      };
      return q;
    } };
  } } });
  t.mock.module("next/navigation", { namedExports: { redirect: () => assert.fail("unexpected redirect") } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => ({
    from(table: string) {
      const q = { data: tables[table] ?? [], error: null, select: () => q, eq: () => q, order: () => q };
      return q;
    },
    async rpc(name: string, args: unknown) {
      if (name === "speed_dating_results") {
        await new Promise((resolve) => setImmediate(resolve));
        calls.push("scores settled");
        if (scoresError) return { data: null, error: { code: "XX000", message: "scores unavailable" } };
        return { data: { applicants: [] }, error: null };
      }
      assert.deepEqual(args, { target_cycle_id: "live-cycle" });
      calls.push(name);
      if (name === "can_view_hash_live_split") return access;
      assert.equal(name, "admin_hash_live");
      const blind = { application_id: "one", yes_count: 0, no_count: 0, unsure_count: 0, total_votes: 22, quorum: 18, outcome: "BLIND" };
      return { data: { stage, presentingId: "one", tally: [blind] }, error: null };
    },
  }) } });
  const { default: Page } = await import("./page.tsx");
  for (const [data, error, expected] of [[false, null, false], [true, null, true], [true, "gate error", false], ["true", null, false]]) {
    access = { data, error };
    calls.length = 0;
    const { props } = await Page();
    assert.equal(props.canViewLiveSplit, expected);
    assert.deepEqual(props.initialTally, [{ applicationId: "one", yes: 0, no: 0, unsure: 0, total: 22, quorum: 18, outcome: "BLIND" }]);
    assert.deepEqual(calls, ["admin_hash_live", "can_view_hash_live_split"]);
  }
  user = { ...user, memberships: user.memberships.map((m) => ({ ...m, role: "PANEL" })) };
  access = { data: true, error: null };
  calls.length = 0;
  const { props } = await Page();
  assert.equal(props.canViewLiveSplit, false);
  assert.deepEqual(calls, ["admin_hash_live"]);

  // A stage vote reads who was voted on beside the round scores, not after them.
  const application = (id: string) => ({ id, status: "REJECTED", pnms: { id, name: id, major: null, class_year: "FRESHMAN" }, evaluation_assignments: [] });
  stage = "SPEED_DATING";
  tables = {
    rounds: [{ id: "round", name: "Speed Dating", kind: "SPEED_DATING", status: "ACTIVE", weight: 1, rubrics: [] }],
    applications: [application("voted"), application("never-voted")],
  };
  calls.length = 0;
  const stagePage = await Page();
  assert.deepEqual(calls, ["admin_hash_live", "votes started", "scores settled"]);
  assert.deepEqual(stagePage.props.entries.map((entry: { id: string }) => entry.id), ["voted"]);
  votesError = new Error("votes unavailable");
  await assert.rejects(Page(), /votes unavailable/);

  // Voters must not be shown "Not graded" when the scores simply failed to load.
  votesError = null;
  scoresError = true;
  await assert.rejects(Page(), /scores unavailable/);
});
