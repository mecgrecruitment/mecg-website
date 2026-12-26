import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { elements, text } from "./hook-harness.test-helper";

const assignment = (id: string, status: string) => ({
  id, status, evaluator_id: "grader", evaluator: { display_name: "Dana" }, evaluations: [],
  applications: { id: "app", pnms: { name: "Synthetic applicant" } },
});

async function board(t: TestContext, { role = "OWNER", kind = "GROUP_CASE", rubricError = false } = {}) {
  const rows: Record<string, unknown> = {
    rounds: { id: "round", cycle_id: "cycle", name: "Interview", status: "ACTIVE", kind },
    rush_cycles: { id: "cycle", name: "Synthetic cycle", status: "IN_PROCESS" },
    evaluation_assignments: [assignment("open", "ASSIGNED"), assignment("sent", "SUBMITTED"), assignment("locked", "LOCKED")],
  };
  t.mock.module("server-only", { namedExports: {} });
  t.mock.module("@/components/workspace-nav", { defaultExport: () => null });
  t.mock.module("next/navigation", { namedExports: { redirect: () => {}, notFound: () => {}, useRouter: () => ({}) } });
  t.mock.module("@/lib/auth", { namedExports: { requireAdmin: async () => ({ id: "u", name: "Operator", memberships: [
    { id: "m", cycleId: "cycle", role, active: true, cycle: { id: "cycle", name: "Synthetic cycle", status: "IN_PROCESS" } },
  ] }) } });
  t.mock.module("@/lib/workspace-cycle", { namedExports: { requestedWorkspaceCycleId: async () => null } });
  t.mock.module("@/lib/screening-rpc", { namedExports: { screeningRpc: async () => ({ data: null, error: null }) } });
  t.mock.module("@/lib/workspace-nav-preload", { namedExports: { preloadWorkspaceNav() {} } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => ({
    rpc: async (name: string) => name === "cycle_rubrics" && rubricError
      ? { data: null, error: new Error("Synthetic rubric failure") }
      : { data: [], error: null },
    from(table: string) {
      const result = { data: rows[table] ?? [], error: null };
      const query = {
        select: () => query, eq: () => query,
        single: async () => result, maybeSingle: async () => result,
        then: Promise.resolve(result).then.bind(Promise.resolve(result)),
      };
      return query;
    },
  }) } });
  t.mock.method(console, "error", () => {});
  const { default: Page } = await import(`./round-board.tsx?${role}-${kind}-${rubricError}`);
  return elements(await Page({ roundId: "round" }));
}

test("only unstarted assignments are offered for reassigning or removal", async (t) => {
  const controls = (await board(t)).find((el) => el.props.assignments)!;
  assert.deepEqual(controls.props.assignments.map((item: { id: string }) => item.id), ["open"]);
});

test("a member who can't read Speed Dating results sees no graded counts instead of zeros", async (t) => {
  const page = text((await board(t, { role: "RECRUITMENT_COMMITTEE", kind: "SPEED_DATING" })).filter((el) => el.type === "dt"));
  assert.match(page, /forms submitted/);
  assert.doesNotMatch(page, /graded|graders/);
});

test("a failed rubric read says the scoring guide is unavailable", async (t) => {
  const page = await board(t, { rubricError: true });
  assert.ok(page.some((el) => el.type === "p" && /scoring guide is unavailable/.test(text(el))));
});
