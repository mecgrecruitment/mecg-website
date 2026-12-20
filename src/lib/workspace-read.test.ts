import test from "node:test";
import assert from "node:assert/strict";

test("workspace totals include all pages and reject partial or replayed results", async (t) => {
  t.mock.module("server-only", {});
  const { readWorkspaceRows } = await import("./workspace-read");
  const page = Array.from({ length: 1_000 }, (_, i) => ({ id: String(i).padStart(4,"0") }));
  const rows = await readWorkspaceRows(async (after, size) => {
    assert.equal(size, 1_000);
    if (after) assert.equal(after, "0999");
    return { data: after ? [{ id: "1000" }] : page, error: null };
  });
  assert.equal(rows.length, 1_001);
  await assert.rejects(readWorkspaceRows(async () => ({ data: page, error: null })), /Invalid workspace cursor/);
  await assert.rejects(readWorkspaceRows(async (after) => ({
    data: after ? null : page, error: after ? new Error("failed page") : null,
  })), /failed page/);
});

test("a degraded section cannot hide an authorization failure", async (t) => {
  t.mock.module("server-only", {});
  const { optionalWorkspaceRead } = await import("./workspace-read");
  for (const code of ["42501", "28000", "PGRST301", "PGRST302", "PGRST303"]) {
    await assert.rejects(optionalWorkspaceRead("cycle", "rounds", Promise.reject({ code })), { code });
  }
});
