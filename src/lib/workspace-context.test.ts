import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

type RpcResult = { data: unknown; error: { code?: string; message: string } | null };

function importModule(testCase: string) {
  return import(`./workspace-context.ts?case=${testCase}`) as Promise<typeof import("./workspace-context.ts")>;
}

function mockClient(t: TestContext, rpc: (name: string) => RpcResult) {
  t.mock.module("server-only", { namedExports: {} });
  t.mock.module("@/lib/supabase/server", {
    namedExports: {
      createClient: async () => ({ rpc: async (name: string) => rpc(name) }),
    },
  });
}

test("real workspace context failures remain visible", async (t) => {
  const unavailable = { code: "57014", message: "database request timed out" };
  mockClient(t, (name) => {
    assert.equal(name, "workspace_context");
    return { data: null, error: unavailable };
  });

  const { loadWorkspaceContext } = await importModule("real-error");
  assert.deepEqual(await loadWorkspaceContext("cycle-2"), { data: null, error: unavailable });
});
