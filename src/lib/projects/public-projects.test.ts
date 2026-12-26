import assert from "node:assert/strict";
import test from "node:test";

test("a failed read throws in production instead of publishing no projects", async (t) => {
  t.mock.module("@/lib/supabase/public", { namedExports: { createPublicClient: () => ({ rpc: async () => ({ data: null, error: { message: "down" } }) }) } });
  t.mock.method(console, "error", () => {});
  const before = { NODE_ENV: process.env.NODE_ENV, NEXT_PHASE: process.env.NEXT_PHASE };
  t.after(() => {
    for (const [name, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[name];
      else Object.assign(process.env, { [name]: value });
    }
  });
  const { listPublicProjectCards } = await import("./public-projects.ts");

  Object.assign(process.env, { NODE_ENV: "production" });
  delete process.env.NEXT_PHASE;
  await assert.rejects(listPublicProjectCards(), /unavailable/);

  // The build has no earlier page to keep, so it renders without projects.
  process.env.NEXT_PHASE = "phase-production-build";
  assert.deepEqual(await listPublicProjectCards(), []);
});
