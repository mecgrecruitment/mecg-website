import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

test("a hidden profile is not reported as a removed account", async (t) => {
  const row = (id: number, action: string) => ({ id, actor_id: `actor-${id}`, action, resource: "Application", resource_id: null, created_at: "2026-12-01T12:00:00Z", actor: null });
  const rows = [row(1, "APPLICATION_SUBMITTED"), row(2, "APPLICATION_STATUS_CHANGED")];
  const q = { data: rows, error: null, select: () => q, eq: () => q, order: () => q, range: () => q };
  t.mock.module("@/lib/auth", { namedExports: { requireAdmin: async () => ({ id: "viewer", memberships: [{ cycleId: "cycle", active: true, role: "OWNER" }] }) } });
  t.mock.module("@/lib/workspace-cycle", { namedExports: { selectWorkspaceCycle: async () => "cycle" } });
  t.mock.module("next/navigation", { namedExports: { redirect: () => assert.fail("unexpected redirect") } });
  t.mock.module("@/components/workspace-nav", { defaultExport: () => null });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => ({ from: () => q }) } });
  const { default: Page } = await import("./page.tsx");
  const html = renderToStaticMarkup(await Page({ searchParams: Promise.resolve({}) }));
  assert.match(html, />Applicant</);
  assert.match(html, />Name unavailable</);
  assert.doesNotMatch(html, /Account removed/);
});
