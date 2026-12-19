import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as nodeModule from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { workspaceCycleFixture } from "@/lib/workspace-cycle-fixture";
import type { CurrentUser } from "@/lib/auth";

type LoadResult = { format: string; shortCircuit?: boolean; source?: string };
type LoadHook = (url: string, context: unknown, next: (url: string, context: unknown) => LoadResult) => LoadResult;
const { registerHooks } = nodeModule as unknown as { registerHooks: (hooks: { load: LoadHook }) => void };
registerHooks({ load(url, context, next) {
  if (!url.endsWith(".tsx")) return next(url, context);
  if (url.endsWith("/deliberation-deck.tsx") || url.endsWith("/workspace-link.tsx")) {
    return { format: "module", shortCircuit: true, source: "export default function Stub(){return null}" };
  }
  const source = readFileSync(fileURLToPath(url), "utf8");
  return { format: "module", shortCircuit: true, source: ts.transpileModule(source, { compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext,
  } }).outputText };
} });

test("the initial deck receives a capability flag only and never fetches private votes", async (t) => {
  let user: CurrentUser = workspaceCycleFixture;
  let access: { data: unknown; error: unknown } = { data: false, error: null };
  const calls: string[] = [];
  const tables: string[] = [];
  t.mock.module("@/lib/auth", { namedExports: { requireAdmin: async () => user } });
  t.mock.module("@/lib/workspace-cycle", { namedExports: { selectWorkspaceCycle: async () => "live-cycle" } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => assert.fail("no service client for private votes") } });
  t.mock.module("next/navigation", { namedExports: { redirect: () => assert.fail("unexpected redirect") } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => ({
    from(table: string) {
      tables.push(table);
      const data = table === "applications" ? [{ id: "one", status: "FINAL_REVIEW", evaluation_assignments: [] }] : [];
      const q = { data, error: null, select: () => q, eq: () => q, order: () => q };
      return q;
    },
    rpc(name: string, args: unknown) {
      calls.push(name);
      if (name === "q_hash_board") {
        assert.deepEqual(args, { p_cycle_id: "live-cycle" });
        return { data: { impressionCounts: { one: 2 } }, error: null };
      }
      assert.deepEqual(args, { target_cycle_id: "live-cycle" });
      if (name === "can_view_hash_live_split") return access;
      assert.equal(name, "admin_hash_live");
      const blind = { application_id: "one", yes_count: 0, no_count: 0, unsure_count: 0, total_votes: 22, quorum: 18, outcome: "BLIND" };
      return { data: { stage: "FINAL", presentingId: "one", tally: [blind] }, error: null };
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
  tables.length = 0;
  const { props } = await Page();
  assert.equal(props.canViewLiveSplit, false);
  assert.deepEqual(calls, ["admin_hash_live", "q_hash_board"]);
  assert.ok(!tables.includes("event_impressions"));
  assert.deepEqual(props.entries[0].impressions, { count: 2, topTags: [], notes: [] });
});
