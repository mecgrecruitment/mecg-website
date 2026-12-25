import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

function setup(t: TestContext, role: string, readinessError: Error | null = null) {
  const cycle = { id: "cycle", name: "Synthetic cycle", status: "DECISION_LOCK", hash_stage: null, hash_quorum: 1 };
  const query = (table: string) => {
    const result = { data: table === "rush_cycles" ? cycle : table === "rounds" ? [{ id: "round", name: "Case", kind: "CASE", status: "FROZEN", weight: 1, rubrics: [] }] : [], error: null };
    const q = { ...result, select: () => q, eq: () => q, in: () => q, order: () => q, single: () => q };
    return q;
  };
  t.mock.module("@/lib/auth", { namedExports: { requireAdmin: async () => ({ id: "viewer", memberships: [{ cycleId: "cycle", active: true, role }] }) } });
  t.mock.module("@/lib/workspace-cycle", { namedExports: { selectWorkspaceCycle: async () => "cycle" } });
  t.mock.module("next/navigation", { namedExports: { redirect: () => assert.fail("unexpected redirect"), useRouter: () => ({ refresh() {} }) } });
  t.mock.module("@/components/workspace-nav", { defaultExport: () => null });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => ({ from: query, rpc: async () => ({ data: [], error: null }) }) } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => ({
    from: query, rpc: async () => ({ data: readinessError ? null : {}, error: readinessError }),
  }) } });
}

async function render(caseName: string) {
  const { default: Page } = await import(`./page.tsx?case=${caseName}`) as typeof import("./page");
  return renderToStaticMarkup(await Page());
}

test("a failed readiness check does not fall back to the local one", async (t) => {
  setup(t, "OWNER", new Error("readiness unavailable"));
  await assert.rejects(render("readiness-failed"), /readiness unavailable/);
});

test("a viewer outside the decision panel is not told there are 0 blockers", async (t) => {
  setup(t, "BOARD");
  const html = await render("board-only");
  assert.match(html, />Decision panel only</);
  assert.match(html, /Only the decision panel can see scores/);
  assert.doesNotMatch(html, /0 blockers|blockers above are cleared/);
});
