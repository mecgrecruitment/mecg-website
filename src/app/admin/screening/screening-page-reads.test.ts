import assert from "node:assert/strict";
import test from "node:test";

for (const failing of ["memberships", "applications"]) {
  test(`screening page fails loudly when the ${failing} read fails`, async (t) => {
    t.mock.module("server-only", { namedExports: {} });
    t.mock.module("@/components/workspace-nav", { defaultExport: () => null });
    t.mock.module("next/navigation", { namedExports: { redirect: () => {}, useRouter: () => ({}) } });
    t.mock.module("@/lib/auth", { namedExports: { requireAdmin: async () => ({ id: "u", memberships: [] }) } });
    t.mock.module("@/lib/workspace-cycle", { namedExports: { selectWorkspaceCycle: async () => "cycle" } });
    t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => ({
      rpc: async () => ({ data: null, error: null }),
      from(table: string) {
        const result = { data: null, count: null, error: table === failing ? new Error(`${failing} failed`) : null };
        const query = { select: () => query, eq: () => query, not: () => query, then: Promise.resolve(result).then.bind(Promise.resolve(result)) };
        return query;
      },
    }) } });
    const { default: Page } = await import(`./page.tsx?${failing}`);
    await assert.rejects(Page(), new RegExp(`${failing} failed`));
  });
}
